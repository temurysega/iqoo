import {
    AmbientLight,
    BoxGeometry,
    BufferGeometry,
    Color,
    DirectionalLight,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    HemisphereLight,
    IcosahedronGeometry,
    MathUtils,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    Object3D,
    PerspectiveCamera,
    Points,
    PointsMaterial,
    Raycaster,
    RingGeometry,
    Scene,
    TorusGeometry,
    Vector2,
    Vector3,
    WebGLRenderer
} from 'three';
import { getState } from '../app/store';
import { STORY_TASKS, TaskId } from '../learning/tasks';
import { emit, on } from '../shared/events';
import type { World } from './engine';
import { atmosphere, bakeStatic, glowTexture, mat, mesh, noise3, P, reducedMotion, rng } from './kit';
import type { LabelLayer } from './labels';
import {
    animateHero,
    createCapsuleBeacon,
    createDock,
    createHero,
    createIceTree,
    createLampPost,
    createLamplighter,
    createLighthouse,
    createMarker,
    createPylon,
    createRock,
    createShards,
    HeroMode,
    LampPost,
    Marker
} from './models';
import { createStarfield } from './sky';

// Крошечная ледяная планета. Станции стоят вдоль экваториальной дорожки:
// персонаж ходит по ней сам, без прыжков и проверки ловкости.

const R = 7;
const DEG = Math.PI / 180;
const START_THETA = -20;

interface Spot
{
    id: TaskId;
    theta: number;
    heroTheta: number;
    shape: 'ring' | 'cube' | 'gem';
    label: string;
}

const SPOTS: Spot[] = [
    { id: 'unpowered', theta: 0, heroTheta: -5, shape: 'ring', label: 'Тихий участок' },
    { id: 'cargo', theta: 25, heroTheta: 19, shape: 'cube', label: 'Причал' },
    { id: 'lighthouse', theta: 50, heroTheta: 37, shape: 'gem', label: 'Маяк' }
];

function dirAt (theta: number, lat = 0, out = new Vector3()): Vector3
{
    const t = theta * DEG;
    const l = lat * DEG;
    return out.set(Math.sin(t) * Math.cos(l), Math.sin(l), Math.cos(t) * Math.cos(l));
}

function eastAt (theta: number, out = new Vector3()): Vector3
{
    const t = theta * DEG;
    return out.set(Math.cos(t), 0, -Math.sin(t));
}

/** Высота рельефа; полоса дорожки (|широта| < 7°) остаётся ровной. */
function terrain (d: Vector3): number
{
    const lat = Math.asin(MathUtils.clamp(d.y, -1, 1)) / DEG;
    const band = MathUtils.smoothstep(Math.abs(lat), 7, 16);
    const n = noise3(d.x * 2.3 + 3.1, d.y * 2.3 + 1.7, d.z * 2.3);
    const n2 = noise3(d.x * 6.5, d.y * 6.5 + 5.2, d.z * 6.5);
    return ((n - 0.5) * 0.9 + (n2 - 0.5) * 0.18) * band;
}

/** Поставить объект на поверхность: «вверх» — нормаль планеты, лицом к forward. */
function standOn (obj: Object3D, d: Vector3, forward: Vector3, lift = 0): void
{
    obj.position.copy(d).multiplyScalar(R + terrain(d) + lift);
    obj.up.copy(d);
    obj.lookAt(obj.position.clone().add(forward));
}

type CamMode = 'intro' | 'follow' | 'dialog' | 'wide';

const segTmp = new Vector3();
/** Закрывает ли планета точку p от камеры: пересечение отрезка со сферой. */
function blockedByPlanet (cam: Vector3, p: Vector3): boolean
{
    const d = segTmp.copy(p).sub(cam);
    const len = d.length();
    d.divideScalar(len);
    const t = -cam.dot(d);
    if (t <= 0 || t >= len) return false;
    const cx = cam.x + d.x * t, cy = cam.y + d.y * t, cz = cam.z + d.z * t;
    return cx * cx + cy * cy + cz * cz < (R * 0.985) * (R * 0.985);
}

let introPlayed = false;
let litCinematicPlayed = false;

export class MapWorld implements World
{
    readonly scene = new Scene();
    readonly camera = new PerspectiveCamera(48, 1, 0.1, 400);

    private hero = createHero();
    private heroMode: HeroMode = 'idle';
    private heroTheta = START_THETA;
    private facing = new Vector3();
    private walk: { from: number; to: number; t: number; dur: number; target: TaskId } | null = null;
    private waveUntil = 0;
    private lamplighter = createLamplighter();
    private lighthouse = createLighthouse();
    private markers = new Map<TaskId, Marker>();
    private lamps: LampPost[] = [];
    private lampsLitAt: number[] = [];
    private capsule = createCapsuleBeacon();
    private dockCrystal: Object3D | null = null;
    private dockBase = new Vector3();
    private dockUp = new Vector3();
    /** Неподвижный декор, который склеивается в несколько мешей. */
    private still = new Group();
    private snow: Points;
    private flags = { delivered: [] as TaskId[], lighthouseLit: false, rescueDocked: false };
    private unsubs: (() => void)[] = [];
    private ray = new Raycaster();
    private camMode: CamMode = 'follow';
    private camModeUntil = 0;
    private camPos = new Vector3(0, -12, 20);
    private camLook = new Vector3(0, 0, R);
    private camUp = new Vector3(0, 0, 1);
    private dialogTheta: number | null = null;
    private time = 0;
    private tmp = new Vector3();
    private tmp2 = new Vector3();

    constructor (private labels: LabelLayer, _renderer: WebGLRenderer)
    {
        const s = this.scene;
        s.background = new Color(P.night);
        s.add(createStarfield());

        s.add(new HemisphereLight('#CFE4FF', '#283646', 1.1));
        s.add(new AmbientLight('#8FA8C0', 0.35));
        const sun = new DirectionalLight('#FFE6C4', 2.4);
        sun.position.set(-8, -9, 15);
        sun.castShadow = true;
        sun.shadow.mapSize.set(1536, 1536);
        const sc = sun.shadow.camera;
        sc.left = -10; sc.right = 10; sc.top = 10; sc.bottom = -10; sc.near = 1; sc.far = 50;
        sun.shadow.bias = -0.0008;
        sun.shadow.radius = 3;
        sun.shadow.normalBias = 0.03;
        s.add(sun);
        // Контровой свет из-за планеты подсвечивает горизонт.
        const rim = new DirectionalLight('#A8D4FF', 1.6);
        rim.position.set(3, 16, 2);
        s.add(rim);

        s.add(this.buildSkyPlanet());
        s.add(this.buildPlanet());
        s.add(atmosphere(R * 1.07, '#9FD8E8', 0.85));
        s.add(this.buildPath());
        this.buildStations();
        this.buildDecor();
        s.add(bakeStatic(this.still));
        this.still.clear();
        this.snow = this.buildSnow();
        s.add(this.snow);

        s.add(this.hero.root);
        this.capsule.root.visible = false;
        s.add(this.capsule.root);
    }

    /** Далёкая планета с кольцами и луна — глубина неба. */
    private buildSkyPlanet (): Group
    {
        const g = new Group();
        const planet = mesh(new IcosahedronGeometry(5.2, 4), mat('#7C8FB5', { emissive: new Color('#26324F'), emissiveIntensity: 0.6, roughness: 0.8 }), false, false);
        g.add(planet);
        const ring = new Mesh(new RingGeometry(7, 10.5, 72), new MeshBasicMaterial({ color: '#C9B48C', transparent: true, opacity: 0.32, side: DoubleSide, depthWrite: false }));
        ring.rotation.x = Math.PI / 2.4;
        ring.rotation.y = 0.35;
        g.add(ring);
        g.add(atmosphere(5.7, '#8FB2FF', 0.7));
        g.position.set(-16, 96, 20);
        const moon = mesh(new IcosahedronGeometry(2.2, 3), mat('#E8E2D0', { emissive: new Color('#8C8574'), emissiveIntensity: 0.5 }), false, false);
        moon.position.set(-26, 66, 30);
        const root = new Group();
        root.add(g, moon);
        return root;
    }

    private buildPlanet (): Mesh
    {
        const geo = new IcosahedronGeometry(R, 20);
        const pos = geo.attributes.position;
        const colors: number[] = [];
        const v = new Vector3();
        const c = new Color();
        const snow = new Color('#F4F8F7');
        const iceBlue = new Color('#C9DFE2');
        const frost = new Color('#E4ECE9');
        const path = new Color('#D8E1DC');
        for (let i = 0; i < pos.count; i++)
        {
            v.fromBufferAttribute(pos, i).normalize();
            const lat = Math.asin(MathUtils.clamp(v.y, -1, 1)) / DEG;
            const band = MathUtils.smoothstep(Math.abs(lat), 7, 16);
            const n2 = noise3(v.x * 6.5, v.y * 6.5 + 5.2, v.z * 6.5);
            const h = terrain(v);
            v.multiplyScalar(R + h);
            pos.setXYZ(i, v.x, v.y, v.z);
            if (h > 0.16) c.copy(snow);
            else if (n2 < 0.36) c.copy(iceBlue);
            else c.copy(frost);
            c.lerp(path, (1 - band) * 0.7);
            colors.push(c.r, c.g, c.b);
        }
        geo.setAttribute('color', new Float32BufferAttribute(colors, 3));
        geo.computeVertexNormals();
        return mesh(geo, new MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.92 }), false, true);
    }

    private buildPath (): Mesh
    {
        const geo = new TorusGeometry(R + 0.015, 0.05, 4, 240);
        geo.rotateX(Math.PI / 2);
        geo.scale(1, 5, 1);
        const m = mesh(geo, mat('#CDB89A', { roughness: 0.95 }), false, true);
        return m;
    }

    private buildStations (): void
    {
        const s = this.scene;
        for (const spot of SPOTS)
        {
            const marker = createMarker(spot.shape);
            const d = dirAt(spot.theta, 7);
            standOn(marker.root, d, new Vector3(0, -1, 0));
            s.add(marker.root);
            this.markers.set(spot.id, marker);
        }
        // Тихий участок: обесточенные пилоны по краям ледовой дорожки.
        for (const th of [-3.5, 3.5])
        {
            const p = createPylon();
            standOn(p, dirAt(th, -6.5), eastAt(th));
            this.still.add(p);
        }
        const strip = mesh(new BoxGeometry(0.5, 0.05, 1.9), mat('#BFE0E6', { roughness: 0.2, emissive: new Color('#9ED6E0'), emissiveIntensity: 0.15 }), false, true);
        standOn(strip, dirAt(0, -6.5), eastAt(0), 0.02);
        this.still.add(strip);
        // Причал с кристаллом.
        const dock = createDock();
        standOn(dock, dirAt(25, -7.5), new Vector3(0, 1, 0));
        dock.updateMatrixWorld(true);
        const crystal = dock.getObjectByName('dock-crystal') ?? null;
        if (crystal)
        {
            // Кристалл анимируется отдельно, остальной причал склеивается с декором.
            s.attach(crystal);
            this.dockBase.copy(crystal.position);
            this.dockUp.copy(dirAt(25, -7.5));
            this.dockCrystal = crystal;
        }
        this.still.add(dock);
        // Маяк и фонарщик.
        standOn(this.lighthouse.root, dirAt(53, 9), new Vector3(0, -1, 0));
        s.add(this.lighthouse.root);
        standOn(this.lamplighter.root, dirAt(41.5, -3.2), eastAt(41.5).negate().addScaledVector(new Vector3(0, -1, 0), 0.5).normalize());
        s.add(this.lamplighter.root);
        // Фонари вдоль дорожки зажигаются вместе с маяком.
        for (const th of [-12, 11, 33, 62, 85])
        {
            const lp = createLampPost();
            standOn(lp.root, dirAt(th, -4), new Vector3(0, 1, 0));
            s.add(lp.root);
            this.lamps.push(lp);
        }
    }

    private buildDecor (): void
    {
        const rand = rng(42);
        const keepOut = SPOTS.map(sp => dirAt(sp.theta, 0)).concat([dirAt(53, 9), dirAt(25, -7.5)]);
        const ok = (d: Vector3, band: number) =>
        {
            const lat = Math.asin(d.y) / DEG;
            if (Math.abs(lat) < band) return false;
            return keepOut.every(k => k.angleTo(d) > 0.16);
        };
        const put = (count: number, band: number, maker: () => Object3D) =>
        {
            let placed = 0;
            for (let tries = 0; placed < count && tries < count * 20; tries++)
            {
                const u = rand() * 2 - 1;
                const a = rand() * Math.PI * 2;
                const r = Math.sqrt(1 - u * u);
                const d = new Vector3(Math.cos(a) * r, u, Math.sin(a) * r);
                if (!ok(d, band)) continue;
                const obj = maker();
                const side = new Vector3(0, 1, 0).cross(d).normalize();
                if (side.lengthSq() < 0.01) side.set(1, 0, 0);
                standOn(obj, d, side.applyAxisAngle(d, rand() * Math.PI * 2), -0.04);
                this.still.add(obj);
                placed++;
            }
        };
        put(46, 9, () => createIceTree(0.7 + rand() * 0.7, rand() > 0.5 ? 1 : 0));
        put(30, 7, () => createRock(0.6 + rand() * 1.2));
        put(18, 8, () => createShards(0.8 + rand() * 0.8));
        // Плотнее в той части планеты, которую видит камера.
        const near = (count: number, latMin: number, latMax: number, maker: () => Object3D) =>
        {
            let placed = 0;
            for (let tries = 0; placed < count && tries < count * 30; tries++)
            {
                const th = -45 + rand() * 130;
                const lat = latMin + rand() * (latMax - latMin);
                const d = dirAt(th, lat);
                if (!keepOut.every(k => k.angleTo(d) > 0.14)) continue;
                const obj = maker();
                standOn(obj, d, eastAt(th).applyAxisAngle(d, rand() * Math.PI * 2), -0.03);
                this.still.add(obj);
                placed++;
            }
        };
        near(16, -34, -10, () => createIceTree(0.6 + rand() * 0.6, rand() > 0.5 ? 1 : 0));
        near(10, -30, -9, () => createShards(0.7 + rand() * 0.9));
        near(12, -28, -9, () => createRock(0.5 + rand() * 1.1));
        near(12, 10, 32, () => createIceTree(0.8 + rand() * 0.8, rand() > 0.5 ? 1 : 0));
    }

    private buildSnow (): Points
    {
        const count = 320;
        const pos = new Float32Array(count * 3);
        const rand = rng(9);
        for (let i = 0; i < count; i++)
        {
            pos[i * 3] = (rand() - 0.5) * 22;
            pos[i * 3 + 1] = (rand() - 0.5) * 22;
            pos[i * 3 + 2] = (rand() - 0.5) * 22;
        }
        const geo = new BufferGeometry();
        geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
        const m = new PointsMaterial({ size: 0.07, map: glowTexture(), transparent: true, opacity: 0.85, depthWrite: false, color: '#FFFFFF' });
        return new Points(geo, m);
    }

    // ---------- жизненный цикл ----------

    enter (): void
    {
        this.applyFlags(getState().progress.storyFlags, false);
        this.unsubs.push(on('map:walk-to', ({ taskId }) => this.walkTo(taskId)));
        this.unsubs.push(on('map:progress', p => this.applyFlags(p, true)));
        this.unsubs.push(on('map:dialog', ({ taskId }) =>
        {
            if (taskId && taskId !== 'rescue')
            {
                const spot = SPOTS.find(sp => sp.id === taskId)!;
                this.dialogTheta = (this.heroTheta + spot.theta) / 2;
                this.camMode = 'dialog';
            }
            else if (taskId === 'rescue')
            {
                this.camMode = 'wide';
                this.camModeUntil = this.time + 2.5;
            }
            else
            {
                this.dialogTheta = null;
                if (this.camMode === 'dialog') this.camMode = 'follow';
            }
        }));
        if (!introPlayed && !reducedMotion())
        {
            introPlayed = true;
            this.camMode = 'intro';
            this.camModeUntil = this.time + 2.6;
            this.camPos.copy(dirAt(10, -35)).multiplyScalar(34);
            this.camLook.set(0, 0, 0);
        }
        else
        {
            this.snapCamera();
        }
        emit('scene:ready', { key: 'Map' });
    }

    leave (): void
    {
        for (const u of this.unsubs) u();
        this.unsubs = [];
        this.walk = null;
        this.dialogTheta = null;
        this.camMode = 'follow';
    }

    resize (w: number, h: number): void
    {
        this.camera.aspect = w / h;
        this.camera.fov = w < h ? 56 : 46;
        this.camera.updateProjectionMatrix();
    }

    private applyFlags (f: { delivered: TaskId[]; lighthouseLit: boolean; rescueDocked: boolean }, live: boolean): void
    {
        const wasLit = this.flags.lighthouseLit;
        this.flags = { delivered: [...f.delivered], lighthouseLit: f.lighthouseLit, rescueDocked: f.rescueDocked };
        const next = STORY_TASKS.find(t => !this.flags.delivered.includes(t));
        for (const [id, m] of this.markers) m.setState(this.flags.delivered.includes(id) ? 'done' : id === next ? 'next' : 'todo');
        this.lighthouse.setLit(f.lighthouseLit);
        if (this.dockCrystal) this.dockCrystal.visible = !this.flags.delivered.includes('cargo');
        this.capsule.root.visible = f.lighthouseLit && !f.rescueDocked;
        const cinematic = f.lighthouseLit && (!litCinematicPlayed || (live && !wasLit));
        if (cinematic && !reducedMotion())
        {
            litCinematicPlayed = true;
            // Фонари загораются по очереди, камера отъезжает, чтобы увидеть свет.
            this.lampsLitAt = this.lamps.map((_, i) => this.time + 0.8 + i * 0.35);
            for (const l of this.lamps) l.setLit(false);
            this.camMode = 'wide';
            this.camModeUntil = this.time + 4.2;
        }
        else
        {
            litCinematicPlayed = litCinematicPlayed || f.lighthouseLit;
            this.lampsLitAt = [];
            for (const l of this.lamps) l.setLit(f.lighthouseLit);
        }
        this.updateLabels();
    }

    // ---------- ходьба ----------

    walkTo (taskId: TaskId): void
    {
        if (taskId === 'rescue')
        {
            emit('map:arrived', { taskId });
            return;
        }
        const spot = SPOTS.find(s => s.id === taskId);
        if (!spot) return;
        const to = spot.heroTheta;
        const dist = Math.abs(to - this.heroTheta);
        if (this.camMode === 'intro') this.camMode = 'follow';
        if (dist < 0.4 || reducedMotion())
        {
            this.heroTheta = to;
            this.arrive(taskId);
            return;
        }
        this.walk = { from: this.heroTheta, to, t: 0, dur: Math.max(0.7, dist / 15), target: taskId };
    }

    private arrive (taskId: TaskId): void
    {
        this.walk = null;
        this.waveUntil = this.time + 1.4;
        emit('map:arrived', { taskId });
    }

    tap (ndc: Vector2): void
    {
        this.ray.setFromCamera(ndc, this.camera);
        const targets: Object3D[] = [...[...this.markers.values()].map(m => m.hit)];
        if (this.capsule.root.visible) targets.push(this.capsule.hit);
        const hit = this.ray.intersectObjects(targets, false)[0];
        if (!hit) return;
        if (hit.object === this.capsule.hit)
        {
            emit('map:arrived', { taskId: 'rescue' });
            return;
        }
        for (const [id, m] of this.markers) if (m.hit === hit.object) this.walkTo(id);
    }

    // ---------- кадр ----------

    update (dt: number, t: number): void
    {
        this.time = t;
        if (this.walk)
        {
            const w = this.walk;
            w.t += dt;
            const k = Math.min(1, w.t / w.dur);
            const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
            this.heroTheta = w.from + (w.to - w.from) * e;
            this.heroMode = 'walk';
            eastAt(this.heroTheta, this.facing).multiplyScalar(Math.sign(w.to - w.from));
            if (k >= 1) this.arrive(w.target);
        }
        else
        {
            this.heroMode = t < this.waveUntil ? 'wave' : 'idle';
            // В покое персонаж поворачивается к зрителю вполоборота.
            const toward = this.tmp.set(0, -1, 0).addScaledVector(eastAt(this.heroTheta), 0.75).normalize();
            this.facing.lerp(toward, 1 - Math.exp(-dt * 4)).normalize();
        }
        const d = dirAt(this.heroTheta);
        const f = this.tmp2.copy(this.facing).addScaledVector(d, -this.facing.dot(d));
        if (f.lengthSq() < 1e-4) f.copy(eastAt(this.heroTheta));
        standOn(this.hero.root, d, f.normalize());
        animateHero(this.hero, t, this.heroMode);

        this.lamplighter.update(t);
        this.lighthouse.update(t, dt);
        for (const m of this.markers.values()) m.update(t);
        if (this.dockCrystal)
        {
            this.dockCrystal.rotateOnAxis(this.tmp.set(0, 1, 0), dt * 1.3);
            this.dockCrystal.position.copy(this.dockBase).addScaledVector(this.dockUp, Math.sin(t * 2) * 0.05);
        }
        if (this.capsule.root.visible)
        {
            const cd = dirAt(47, 20);
            this.capsule.root.position.copy(cd).multiplyScalar(R + 5.2 + Math.sin(t * 1.2) * 0.25);
            this.capsule.root.up.copy(cd);
            this.capsule.root.lookAt(this.capsule.root.position.clone().add(eastAt(47)));
            this.capsule.update(t);
        }
        this.lampsLitAt.forEach((at, i) => { if (at > 0 && t >= at) { this.lamps[i].setLit(true); this.lampsLitAt[i] = 0; } });

        this.updateSnow(dt);
        this.updateCamera(dt);
        this.updateLabels();
    }

    private updateSnow (dt: number): void
    {
        const pos = this.snow.geometry.attributes.position as Float32BufferAttribute;
        const center = this.camLook;
        const down = this.tmp.copy(this.camUp).multiplyScalar(-0.35 * dt);
        for (let i = 0; i < pos.count; i++)
        {
            let x = pos.getX(i) + down.x + Math.sin(this.time + i) * 0.002;
            let y = pos.getY(i) + down.y;
            let z = pos.getZ(i) + down.z;
            if (Math.abs(x) > 11) x = -Math.sign(x) * 10.9;
            if (Math.abs(y) > 11) y = -Math.sign(y) * 10.9;
            if (Math.abs(z) > 11) z = -Math.sign(z) * 10.9;
            pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
        this.snow.position.copy(center);
    }

    private cameraTarget (pos: Vector3, look: Vector3, up: Vector3): void
    {
        const portrait = this.camera.aspect < 1;
        let theta = this.dialogTheta ?? this.heroTheta;
        let dist = portrait ? 10.2 : 8.6;
        let height = portrait ? 4.4 : 2.9;
        let lookUp = portrait ? 0.9 : 1.2;
        if (this.camMode === 'dialog')
        {
            dist *= 0.62;
            height *= 0.7;
            lookUp = 1.1;
        }
        if (this.camMode === 'wide')
        {
            theta = this.flags.lighthouseLit ? 40 : this.heroTheta;
            dist = portrait ? 22 : 17;
            height = portrait ? 9 : 7;
            lookUp = 2.5;
        }
        const d = dirAt(theta);
        const base = this.tmp.copy(d).multiplyScalar(R);
        pos.copy(base).addScaledVector(new Vector3(0, -1, 0), dist).addScaledVector(d, height);
        look.copy(base).addScaledVector(d, lookUp);
        up.copy(d);
    }

    private snapCamera (): void
    {
        this.cameraTarget(this.camPos, this.camLook, this.camUp);
        this.applyCamera();
    }

    private updateCamera (dt: number): void
    {
        if ((this.camMode === 'wide' || this.camMode === 'intro') && this.time > this.camModeUntil)
        {
            this.camMode = this.dialogTheta !== null ? 'dialog' : 'follow';
        }
        const pos = new Vector3();
        const look = new Vector3();
        const up = new Vector3();
        this.cameraTarget(pos, look, up);
        const lambda = this.camMode === 'intro' ? 1.4 : this.camMode === 'wide' ? 1.6 : 3.2;
        const a = reducedMotion() ? 1 : 1 - Math.exp(-dt * lambda);
        this.camPos.lerp(pos, a);
        this.camLook.lerp(look, a);
        this.camUp.lerp(up, a).normalize();
        this.applyCamera();
    }

    private applyCamera (): void
    {
        this.camera.position.copy(this.camPos);
        this.camera.up.copy(this.camUp);
        this.camera.lookAt(this.camLook);
    }

    private updateLabels (): void
    {
        const cam = this.camera.position;
        for (const spot of SPOTS)
        {
            const d = dirAt(spot.theta, 7);
            const p = d.clone().multiplyScalar(R + 1.75);
            const done = this.flags.delivered.includes(spot.id);
            this.labels.set(`st-${spot.id}`, spot.label, p, `station ${done ? 'done' : ''}`, () => blockedByPlanet(cam, p));
        }
        if (this.capsule.root.visible)
        {
            const p = this.capsule.root.position.clone().addScaledVector(dirAt(47, 20), 1.2);
            this.labels.set('st-rescue', 'Сигнал SOS', p, 'station warn');
        }
        else this.labels.remove('st-rescue');
    }
}
