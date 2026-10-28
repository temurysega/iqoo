import {
    AdditiveBlending,
    BackSide,
    BoxGeometry,
    CircleGeometry,
    Color,
    ConeGeometry,
    CylinderGeometry,
    DirectionalLight,
    Float32BufferAttribute,
    Fog,
    Group,
    HemisphereLight,
    IcosahedronGeometry,
    InstancedMesh,
    Material,
    Matrix4,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    Object3D,
    PerspectiveCamera,
    PlaneGeometry,
    PMREMGenerator,
    Scene,
    ShaderMaterial,
    SphereGeometry,
    TorusGeometry,
    Vector3,
    WebGLRenderer
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { lab } from '../lab/controller';
import type { TaskDef } from '../learning/tasks';
import { MISCONCEPTION_CAPTION } from '../shared/model';
import { SAMPLE_EVERY } from '../simulation/runner';
import { DT, Sample } from '../simulation/types';
import type { World } from './engine';
import { atmosphere, glowMat, mat, mesh, P, place, reducedMotion, stripeTexture } from './kit';
import type { LabelLayer } from './labels';
import { createCrystal, createLampPost, createLighthouse, createPylon, createSled, SledRig } from './models';
import { createStarfield } from './sky';

// Лаборатория: камера неподвижна, платформа движется по горизонтальному участку.
// Сцена только рисует состояние SimRunner; своей формулы движения у неё нет.
// Ось X — координата опыта в метрах, как в физической модели.

const TRACK_W = 1.4;
const LANE_Z = 1.25;

type Variant = 'sled' | 'cargo' | 'capsule';

interface Arrow
{
    root: Group;
    shaft: Mesh;
    head: Mesh;
    dot: Mesh;
}

function createArrow (color: string): Arrow
{
    const root = new Group();
    const m = glowMat(color, 0.35);
    const shaft = new Mesh(new CylinderGeometry(0.035, 0.035, 1, 10), m);
    shaft.rotation.z = Math.PI / 2;
    const head = new Mesh(new ConeGeometry(0.1, 0.24, 14), m);
    const dot = new Mesh(new SphereGeometry(0.07, 12, 10), m);
    root.add(shaft, head, dot);
    return { root, shaft, head, dot };
}

function setArrow (a: Arrow, len: number): void
{
    const show = Math.abs(len) > 0.04;
    a.shaft.visible = show;
    a.head.visible = show;
    a.dot.visible = !show;
    if (!show) return;
    const d = Math.sign(len);
    const body = Math.max(0.01, Math.abs(len) - 0.2);
    a.shaft.scale.set(1, body, 1);
    a.shaft.position.x = (d * body) / 2;
    a.head.position.x = d * (body + 0.1);
    a.head.rotation.z = -d * Math.PI / 2;
}

function skyDome (top: string, bottom: string): Mesh
{
    const m = new ShaderMaterial({
        uniforms: { top: { value: new Color(top) }, bottom: { value: new Color(bottom) } },
        vertexShader: 'varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: `uniform vec3 top; uniform vec3 bottom; varying vec3 vP;
            void main(){ float h = normalize(vP).y; gl_FragColor = vec4(mix(bottom, top, pow(max(h, 0.0), 0.55)), 1.0);
            #include <colorspace_fragment>
            }`,
        side: BackSide,
        depthWrite: false,
        fog: false
    });
    const dome = new Mesh(new SphereGeometry(260, 32, 16), m);
    dome.renderOrder = -1;
    return dome;
}

function disposeTree (o: Object3D): void
{
    o.traverse(n =>
    {
        const m = n as Mesh;
        if (m.geometry) m.geometry.dispose();
    });
}

export class LabWorld implements World
{
    readonly scene = new Scene();
    readonly camera = new PerspectiveCamera(40, 1, 0.1, 600);

    private props = new Group();
    private sleds = new Map<string, SledRig>();
    private main: SledRig | null = null;
    private hyp: SledRig | null = null;
    private ghost: SledRig | null = null;
    private arrowsMain = { v: createArrow(P.envDark), f: createArrow(P.terra) };
    private arrowsHyp = { v: createArrow(P.envDark), f: createArrow(P.terra) };
    private lighthouse = createLighthouse();
    private flying = createCrystal(0.9);
    private ground: Mesh;
    private hills = new Group();
    private fieldLamps = new Group();
    private dome: Mesh;
    private spaceDome: Mesh;
    private stars: Group;
    private spacePlanet = new Group();
    private trace: InstancedMesh;
    private traceMarks = new Group();
    private dwellBg: Mesh;
    private dwellFill: Mesh;
    private stripes = stripeTexture();
    private key = '';
    private w = 1;
    private h = 1;
    private successAt: number | null = null;
    private lastAttempt: string | null = null;
    private lanes: number[] = [0];

    constructor (private labels: LabelLayer, renderer: WebGLRenderer)
    {
        const s = this.scene;
        const pmrem = new PMREMGenerator(renderer);
        s.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
        s.environmentIntensity = 0.32;
        pmrem.dispose();

        s.add(new HemisphereLight('#C8DCF5', '#2E3B48', 0.8));
        const sun = new DirectionalLight('#FFE3BC', 2.3);
        sun.position.set(2, 10, 8);
        sun.target.position.set(6, 0, 0);
        sun.castShadow = true;
        sun.shadow.mapSize.set(1536, 1536);
        const sc = sun.shadow.camera;
        sc.left = -9; sc.right = 9; sc.top = 6; sc.bottom = -6; sc.near = 1; sc.far = 40;
        sun.shadow.bias = -0.0006;
        sun.shadow.radius = 3;
        sun.shadow.normalBias = 0.02;
        s.add(sun, sun.target);
        const rim = new DirectionalLight('#A9CCFF', 0.8);
        rim.position.set(12, 6, -10);
        s.add(rim);

        this.dome = skyDome('#0A121E', '#22344A');
        this.dome.position.set(6, 0, 0);
        this.spaceDome = skyDome('#070C14', '#16243A');
        this.spaceDome.position.set(6, 0, 0);
        s.add(this.dome, this.spaceDome);
        this.stars = createStarfield(230, 11);
        this.stars.position.set(6, 0, 0);
        s.add(this.stars);

        // Снежное поле: светлое у дорожки, темнеет к горизонту.
        const groundGeo = new CircleGeometry(80, 72, 0, Math.PI * 2);
        const gp = groundGeo.attributes.position;
        const gc: number[] = [];
        const near = new Color('#5C7282'), mid = new Color('#394E60'), far = new Color('#1C2C3E'), c = new Color();
        for (let i = 0; i < gp.count; i++)
        {
            const r = Math.hypot(gp.getX(i), gp.getY(i));
            if (r < 7) c.copy(near);
            else if (r < 18) c.copy(near).lerp(mid, (r - 7) / 11);
            else c.copy(mid).lerp(far, Math.min(1, (r - 18) / 30));
            gc.push(c.r, c.g, c.b);
        }
        groundGeo.setAttribute('color', new Float32BufferAttribute(gc, 3));
        this.ground = mesh(groundGeo, new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), false, true);
        this.ground.rotation.x = -Math.PI / 2;
        this.ground.position.set(6, -0.13, -2);
        s.add(this.ground);
        for (const [x, z] of [[-1.1, -1.3], [13.1, -1.3], [6, -2.6]])
        {
            const lp = createLampPost();
            lp.setLit(true);
            lp.root.scale.setScalar(1.6);
            lp.root.position.set(x, -0.1, z);
            this.fieldLamps.add(lp.root);
        }
        s.add(this.fieldLamps);
        for (let i = 0; i < 26; i++)
        {
            const a = (i / 26) * Math.PI * 2;
            const r = 46 + (i % 5) * 9;
            const hill = mesh(new IcosahedronGeometry(1, 1), mat(i % 3 ? '#4C6274' : '#5E7586'), false, false);
            hill.scale.set(7 + (i % 4) * 3, 2 + (i % 3) * 1.6, 6 + (i % 5) * 2);
            hill.position.set(6 + Math.cos(a) * r, -0.6, Math.sin(a) * r - 10);
            this.hills.add(hill);
        }
        s.add(this.hills);

        // Планета внизу для задачи в открытом космосе.
        const planet = mesh(new IcosahedronGeometry(46, 6), mat('#6E8C9E', { roughness: 0.95 }), false, false);
        this.spacePlanet.add(planet, atmosphere(48.5, '#9FD8E8', 1));
        this.spacePlanet.position.set(6, -66, -46);
        s.add(this.spacePlanet);

        this.lighthouse.root.scale.setScalar(0.62);
        s.add(this.lighthouse.root);
        this.flying.visible = false;
        s.add(this.flying);
        s.add(this.props);

        this.trace = new InstancedMesh(new SphereGeometry(0.035, 8, 6), new MeshBasicMaterial({ color: P.ink, transparent: true, opacity: 0.45 }), 1200);
        this.trace.count = 0;
        s.add(this.trace, this.traceMarks);

        const bg = new BoxGeometry(1, 0.07, 0.07);
        bg.translate(0.5, 0, 0);
        this.dwellBg = new Mesh(bg, new MeshBasicMaterial({ color: P.ink, transparent: true, opacity: 0.35 }));
        this.dwellFill = new Mesh(bg.clone(), glowMat(P.gold, 1.4));
        s.add(this.dwellBg, this.dwellFill);

        for (const a of [this.arrowsMain.v, this.arrowsMain.f, this.arrowsHyp.v, this.arrowsHyp.f]) s.add(a.root);
    }

    enter (): void
    {
        this.key = '';
    }

    leave (): void
    {
        this.key = '';
    }

    resize (w: number, h: number): void
    {
        this.w = w;
        this.h = h;
        this.fitCamera();
    }

    private fitCamera (): void
    {
        const aspect = this.w / this.h;
        const compare = lab.currentKind === 'compare';
        const tall = aspect < 1.25;
        const vfov = tall ? 54 : aspect < 1.6 ? 40 : 34;
        this.camera.fov = vfov;
        this.camera.aspect = aspect;
        const half = Math.atan(Math.tan((vfov / 2) * Math.PI / 180) * aspect);
        const halfW = tall ? 6.6 : 7.0;
        const dist = halfW / Math.tan(half) + (compare ? 1.2 : 0);
        const elev = ((tall ? 24 : 19) + (compare ? 8 : 0)) * Math.PI / 180;
        const ty = compare ? 0.2 : tall ? 1.7 : 0.85;
        this.camera.position.set(6, ty + Math.sin(elev) * dist, Math.cos(elev) * dist);
        this.camera.lookAt(6, ty, 0);
        this.camera.updateProjectionMatrix();
    }

    private sled (variant: Variant, role: 'main' | 'hyp' | 'ghost'): SledRig
    {
        const k = `${variant}-${role}`;
        let r = this.sleds.get(k);
        if (!r)
        {
            r = createSled(variant, role === 'ghost');
            r.root.traverse(n => { (n as Mesh).castShadow = role !== 'ghost' && (n as Mesh).castShadow; });
            this.scene.add(r.root);
            this.sleds.set(k, r);
        }
        return r;
    }

    // ---------- раскладка для задания ----------

    private layoutKey (task: TaskDef): string
    {
        return [task.id, lab.currentKind, lab.hasReveal('midpoint'), lab.trace?.samples.length ?? 0, lab.ghost?.length ?? 0].join('|');
    }

    private layout (task: TaskDef): void
    {
        const compare = lab.currentKind === 'compare';
        const night = task.id === 'rescue';
        this.lanes = compare ? [LANE_Z, -LANE_Z] : [0];
        disposeTree(this.props);
        this.props.clear();
        this.labels.removePrefix('lab-');

        this.dome.visible = !night;
        this.spaceDome.visible = night;
        this.ground.visible = !night;
        this.hills.visible = !night;
        this.fieldLamps.visible = !night;
        this.spacePlanet.visible = night;
        (this.stars.children as Object3D[]).forEach(c => { ((c as Mesh).material as Material).opacity = night ? 0.95 : 0.6; });
        this.scene.fog = night ? null : new Fog('#22344A', 38, 120);

        const c = task.conditions;
        const L = c.track.max - c.track.min;
        this.lanes.forEach((z, li) =>
        {
            if (night)
            {
                const rail = place(new Mesh(new BoxGeometry(L + 0.6, 0.025, 0.025), glowMat(P.env, 0.9)), (c.track.min + c.track.max) / 2, 0, z);
                this.props.add(rail);
                for (let m = c.track.min; m <= c.track.max; m++)
                {
                    this.props.add(place(new Mesh(new SphereGeometry(m % 2 === 0 ? 0.05 : 0.03, 8, 6), glowMat(P.env, 1.2)), m, 0, z));
                }
            }
            else
            {
                const ice = new MeshStandardMaterial({ color: '#D6ECF1', roughness: 0.12, metalness: 0.05, emissive: new Color('#9FC9D4'), emissiveIntensity: 0.14 });
                this.props.add(place(mesh(new BoxGeometry(L + 0.8, 0.12, TRACK_W), ice, false, true), (c.track.min + c.track.max) / 2, -0.06, z));
                for (const side of [-1, 1])
                {
                    this.props.add(place(mesh(new BoxGeometry(L + 0.8, 0.05, 0.05), mat(P.ink), false, true), (c.track.min + c.track.max) / 2, 0.025, z + side * TRACK_W / 2));
                }
                for (let m = c.track.min; m <= c.track.max; m++)
                {
                    this.props.add(place(mesh(new BoxGeometry(0.04, m % 2 === 0 ? 0.16 : 0.1, 0.04), mat(P.ink)), m, 0.07, z + TRACK_W / 2 + 0.1));
                }
            }
            // старт
            const start = place(mesh(new ConeGeometry(0.08, 0.2, 10), mat(P.gold)), c.x0, 0.06, z + TRACK_W / 2 + 0.28);
            start.rotation.x = Math.PI / 2;
            this.props.add(start);
            if (li === this.lanes.length - 1 || !compare)
            {
                for (let m = c.track.min; m <= c.track.max; m += (this.w < 520 ? 2 : 1))
                {
                    this.labels.set(`lab-tick-${li}-${m}`, m === 0 ? '0 м' : String(m), new Vector3(m, -0.05, z + TRACK_W / 2 + 0.55), night ? 'tick night' : 'tick');
                }
            }

            const zone = c.powerOff;
            if (zone)
            {
                const zw = zone.max - zone.min;
                const t = this.stripes.clone();
                t.needsUpdate = true;
                t.repeat.set(zw * 1.5, 2);
                const box = place(new Mesh(new BoxGeometry(zw, 1.5, TRACK_W + 0.25), new MeshBasicMaterial({ map: t, color: '#A9B6C0', transparent: true, opacity: 0.42, depthWrite: false })), (zone.min + zone.max) / 2, 0.75, z);
                box.renderOrder = 3;
                this.props.add(box);
                this.props.add(place(new Mesh(new BoxGeometry(zw, 1.5, TRACK_W + 0.25), new MeshBasicMaterial({ color: '#5E6E7A', transparent: true, opacity: 0.12, depthWrite: false })), (zone.min + zone.max) / 2, 0.75, z));
                for (const x of [zone.min, zone.max]) for (const side of [-1, 1])
                {
                    const p = createPylon();
                    p.scale.setScalar(1.25);
                    place(p, x, 0, z + side * (TRACK_W / 2 + 0.3));
                    this.props.add(p);
                }
                if (li === 0) this.labels.set('lab-zone', `Нет питания · ${zone.min}–${zone.max} м`, new Vector3((zone.min + zone.max) / 2, -0.05, z + TRACK_W / 2 + 1.25), 'zone');
            }

            if (task.goal.kind === 'cross')
            {
                const gx = task.goal.x;
                for (const side of [-1, 1]) this.props.add(place(mesh(new CylinderGeometry(0.045, 0.045, 1.9, 10), mat(P.goldLight)), gx, 0.95, z + side * (TRACK_W / 2 + 0.12)));
                this.props.add(place(new Mesh(new BoxGeometry(0.08, 0.1, TRACK_W + 0.34), glowMat(P.gold, 1.3)), gx, 1.9, z));
                this.props.add(place(new Mesh(new BoxGeometry(0.06, 0.012, TRACK_W), glowMat(P.gold, 1.6)), gx, 0.006, z));
                const flag = place(new Mesh(new PlaneGeometry(0.5, 0.32), glowMat(P.gold, 0.6)), gx + 0.27, 1.72, z + TRACK_W / 2 + 0.12);
                this.props.add(flag);
                if (li === 0) this.labels.set('lab-finish', 'контрольная линия', new Vector3(gx, 2.25, z), 'gold');
            }
            else
            {
                const zone2 = task.goal.zone;
                const zw = zone2.max - zone2.min;
                const cx = (zone2.min + zone2.max) / 2;
                this.props.add(place(new Mesh(new BoxGeometry(zw, 0.016, TRACK_W), glowMat(P.gold, night ? 1.4 : 0.9)), cx, 0.008, z));
                const column = place(new Mesh(new BoxGeometry(zw, 2.6, TRACK_W), new MeshBasicMaterial({ color: P.gold, transparent: true, opacity: night ? 0.12 : 0.09, blending: AdditiveBlending, depthWrite: false })), cx, 1.3, z);
                column.renderOrder = 4;
                this.props.add(column);
                if (li === 0) this.labels.set('lab-target', `${String(zone2.min).replace('.', ',')}–${String(zone2.max).replace('.', ',')} м`, new Vector3(cx, -0.05, z + TRACK_W / 2 + 1.0), 'gold');
                if (night)
                {
                    const ring = place(mesh(new TorusGeometry(0.95, 0.08, 10, 40), mat(P.stone, { metalness: 0.4, roughness: 0.4 })), cx, 0.45, z);
                    ring.rotation.y = Math.PI / 2;
                    this.props.add(ring);
                    this.props.add(place(mesh(new CylinderGeometry(0.08, 0.08, 1.6, 8), mat(P.stone)), cx, 2.1, z - 0.1));
                    const module = place(mesh(new BoxGeometry(1.6, 0.8, 1.0), mat(P.snow, { metalness: 0.2, roughness: 0.5, flatShading: false })), cx, 3.1, z - 0.3);
                    this.props.add(module);
                    for (const side of [-1, 1])
                    {
                        this.props.add(place(mesh(new BoxGeometry(1.8, 0.05, 0.7), mat('#2F5D7A', { emissive: new Color('#3E7FA6'), emissiveIntensity: 0.4, metalness: 0.5, roughness: 0.3 })), cx + side * 1.8, 3.1, z - 0.3));
                    }
                    this.props.add(place(new Mesh(new SphereGeometry(0.08, 10, 8), glowMat(P.terra, 2.5)), cx, 3.6, z - 0.3));
                    if (li === 0) this.labels.set('lab-station', 'Станция · 7 м', new Vector3(cx, 3.85, z - 0.3), 'zone');
                }
                const zx = cx - zw;
                place(this.dwellBg, zx, 2.75, z);
                place(this.dwellFill, zx, 2.75, z);
                this.dwellBg.scale.set(zw * 2, 1, 1);
            }

            if (lab.hasReveal('midpoint') && task.goal.kind === 'stop')
            {
                const mid = (c.x0 + (task.goal.zone.min + task.goal.zone.max) / 2) / 2;
                for (let y = 0.1; y < 1.6; y += 0.22) this.props.add(place(new Mesh(new BoxGeometry(0.03, 0.12, 0.03), glowMat(P.env, 1.2)), mid, y, z + TRACK_W / 2 + 0.05));
                if (li === 0) this.labels.set('lab-mid', `середина пути · ${String(mid).replace('.', ',')} м`, new Vector3(mid, 1.8, z + TRACK_W / 2), 'env');
            }
            if (compare)
            {
                this.labels.set(`lab-lane-${li}`, li === 0 ? 'Физическая модель' : MISCONCEPTION_CAPTION, new Vector3(c.track.min - 0.2, 0.9, z), li === 0 ? 'env' : 'warn');
            }
        });

        const showLight = task.goal.kind === 'stop' && !night && !compare;
        this.lighthouse.root.visible = showLight;
        if (showLight && task.goal.kind === 'stop')
        {
            const cx = (task.goal.zone.min + task.goal.zone.max) / 2;
            this.lighthouse.root.position.set(cx + 1.6, 0, -2.2);
            this.lighthouse.setLit(false);
        }
        this.dwellBg.visible = false;
        this.dwellFill.visible = false;

        // след прошлой попытки
        const tr = lab.trace;
        disposeTree(this.traceMarks);
        this.traceMarks.clear();
        this.trace.count = 0;
        if (tr && lab.currentKind === 'manual')
        {
            const m4 = new Matrix4();
            let n = 0;
            for (let i = 0; i < tr.samples.length && n < 1200; i += 2)
            {
                m4.makeTranslation(tr.samples[i].x, 0.04, this.lanes[0] + TRACK_W / 2 - 0.12);
                this.trace.setMatrixAt(n++, m4);
            }
            this.trace.count = n;
            this.trace.instanceMatrix.needsUpdate = true;
            for (const ev of tr.inputLog)
            {
                const smp = tr.samples[Math.min(tr.samples.length - 1, Math.round(ev.tick / SAMPLE_EVERY))];
                if (!smp) continue;
                if (ev.dir === 0)
                {
                    const ring = place(new Mesh(new TorusGeometry(0.09, 0.025, 8, 20), glowMat(P.terra, 0.8)), smp.x, 0.1, this.lanes[0] + TRACK_W / 2 - 0.12);
                    ring.rotation.x = Math.PI / 2;
                    this.traceMarks.add(ring);
                }
                else
                {
                    const cone = place(new Mesh(new ConeGeometry(0.08, 0.2, 10), glowMat(P.terra, 0.8)), smp.x, 0.1, this.lanes[0] + TRACK_W / 2 - 0.12);
                    cone.rotation.z = -ev.dir * Math.PI / 2;
                    this.traceMarks.add(cone);
                }
            }
        }
        this.fitCamera();
    }

    // ---------- кадр ----------

    update (_dt: number, t: number): void
    {
        lab.frame(performance.now());
        const task = lab.currentTask;
        const r = lab.currentRunner;
        if (!task || !r)
        {
            for (const s of this.sleds.values()) s.root.visible = false;
            return;
        }
        const k = this.layoutKey(task);
        if (k !== this.key)
        {
            this.key = k;
            this.layout(task);
        }
        const snap = lab.getSnapshot();
        if (snap.attemptId !== this.lastAttempt)
        {
            this.lastAttempt = snap.attemptId;
            this.successAt = null;
            this.flying.visible = false;
            if (this.lighthouse.root.visible) this.lighthouse.setLit(false);
        }
        if (snap.result?.outcome === 'success' && this.successAt === null) this.successAt = t;

        const variant: Variant = task.id === 'rescue' ? 'capsule' : task.id === 'cargo' ? 'cargo' : 'sled';
        for (const s of this.sleds.values()) s.root.visible = false;
        this.main = this.sled(variant, 'main');
        const compare = lab.currentKind === 'compare';
        const z0 = this.lanes[0];
        const x = r.renderX();
        const v = r.renderV();
        this.poseSled(this.main, x, z0, r.state.force, t);

        // Повтор: призрак той же записи при прежней массе.
        if (lab.ghost && lab.currentKind === 'replay')
        {
            this.ghost = this.sled('sled', 'ghost');
            const gs = sampleAt(lab.ghost, r.time);
            this.ghost.root.visible = true;
            this.ghost.root.position.set(gs.x, 0, z0 - 0.02);
            this.labels.set('lab-ghost', '2 кг · прежний запуск', new Vector3(gs.x, 1.05, z0), 'muted');
        }
        else this.labels.remove('lab-ghost');

        const showV = lab.arrowsVisible || task.arrowsByDefault.velocity;
        const showF = lab.arrowsVisible || task.arrowsByDefault.force;
        this.poseArrows(this.arrowsMain, x, z0, v, r.state.force, showV, showF, this.main.top, 'main');

        if (compare && lab.hypothesisRunner)
        {
            const h = lab.hypothesisRunner;
            const a = r.alpha;
            const hx = h.prev.x + (h.state.x - h.prev.x) * a;
            this.hyp = this.sled('sled', 'hyp');
            this.poseSled(this.hyp, hx, this.lanes[1], h.state.force, t);
            this.poseArrows(this.arrowsHyp, hx, this.lanes[1], h.state.v, h.state.force, true, true, this.hyp.top, 'hyp');
        }
        else
        {
            this.arrowsHyp.v.root.visible = false;
            this.arrowsHyp.f.root.visible = false;
            this.labels.remove('lab-v-hyp');
            this.labels.remove('lab-f-hyp');
        }

        if (r.direction !== 0 && r.state.force === 0 && lab.currentPhase === 'running')
        {
            this.labels.set('lab-nopower', 'нет питания', new Vector3(x, 0.95, z0), 'warn');
        }
        else this.labels.remove('lab-nopower');

        // прогресс устойчивой остановки
        if (task.goal.kind === 'stop' && !compare && r.state.dwell > 0)
        {
            this.dwellBg.visible = true;
            this.dwellFill.visible = true;
            this.dwellFill.scale.set(this.dwellBg.scale.x * Math.min(1, r.state.dwell / task.goal.dwell), 1.3, 1.3);
        }
        else
        {
            this.dwellBg.visible = false;
            this.dwellFill.visible = false;
        }

        this.animateSuccess(task, t);
        this.lighthouse.update(t, 1 / 60);
    }

    private poseSled (s: SledRig, x: number, z: number, force: number, t: number): void
    {
        s.root.visible = true;
        s.root.position.set(x, 0, z);
        const flick = reducedMotion() ? 1 : 0.85 + Math.sin(t * 40) * 0.08 + Math.sin(t * 63) * 0.07;
        const k = Math.min(1, Math.abs(force) / 4);
        // Струя бьёт назад: при силе вправо горит левый двигатель.
        s.flameL.visible = force > 0;
        s.flameR.visible = force < 0;
        const fl = force > 0 ? s.flameL : s.flameR;
        fl.scale.set(1, (0.25 + 0.4 * k) * flick, 1);
        if (s.crystal.visible)
        {
            s.crystal.rotation.y = t * 1.6;
            s.crystal.position.y = 0.6 + Math.sin(t * 3) * 0.03;
        }
    }

    private poseArrows (a: { v: Arrow; f: Arrow }, x: number, z: number, v: number, f: number, showV: boolean, showF: boolean, top: number, id: string): void
    {
        a.v.root.visible = showV;
        a.f.root.visible = showF;
        const yv = top + 0.5;
        const yf = top + 1.12;
        if (showV)
        {
            const len = Math.max(-5, Math.min(5, v * 0.45));
            a.v.root.position.set(x, yv, z);
            setArrow(a.v, len);
            const tip = Math.abs(len) > 0.04 ? len + Math.sign(len) * 0.12 : 0.12;
            this.labels.set(`lab-v-${id}`, `v = ${v.toFixed(2).replace('.', ',')} м/с`, new Vector3(x + tip, yv, z), 'v', undefined, tip >= 0 ? 'right' : 'left');
        }
        else this.labels.remove(`lab-v-${id}`);
        if (showF)
        {
            const len = f * 0.3;
            a.f.root.position.set(x, yf, z);
            setArrow(a.f, len);
            const tip = Math.abs(len) > 0.04 ? len + Math.sign(len) * 0.12 : 0.12;
            this.labels.set(`lab-f-${id}`, `F = ${f > 0 ? '+' : ''}${f} Н`, new Vector3(x + tip, yf, z), 'f', undefined, tip >= 0 ? 'right' : 'left');
        }
        else this.labels.remove(`lab-f-${id}`);
    }

    /** После успешной остановки кристалл подключается к маяку — сюжетная анимация. */
    private animateSuccess (task: TaskDef, t: number): void
    {
        const s = this.main;
        if (!s) return;
        if (this.successAt === null || task.goal.kind !== 'stop' || !this.lighthouse.root.visible)
        {
            s.crystal.visible = true;
            this.flying.visible = false;
            return;
        }
        const p = reducedMotion() ? 1 : Math.min(1, (t - this.successAt) / 1.3);
        const from = s.crystal.getWorldPosition(new Vector3());
        const to = this.lighthouse.root.localToWorld(this.lighthouse.lamp.clone());
        const e = p * p * (3 - 2 * p);
        s.crystal.visible = false;
        this.flying.visible = p < 1;
        this.flying.position.lerpVectors(from, to, e);
        this.flying.position.y += Math.sin(e * Math.PI) * 1.2;
        this.flying.rotation.y = t * 4;
        if (p >= 1) this.lighthouse.setLit(true);
    }
}

function sampleAt (samples: Sample[], t: number): Sample
{
    const i = Math.max(0, Math.min(samples.length - 1, Math.floor(t / (SAMPLE_EVERY * DT))));
    return samples[i];
}
