import {
    AdditiveBlending,
    BoxGeometry,
    Color,
    ConeGeometry,
    CylinderGeometry,
    DirectionalLight,
    Group,
    HemisphereLight,
    IcosahedronGeometry,
    Material,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    OctahedronGeometry,
    PerspectiveCamera,
    PlaneGeometry,
    Scene,
    Sprite,
    Vector3,
    WebGLRenderer
} from 'three';
import { mathLab } from '../lab/mathController';
import type { MathTaskDef, Pt } from '../learning/mathTasks';
import { clipLine, fmt, yAt } from '../math/beam';
import type { World } from './engine';
import { atmosphere, glowMat, glowSprite, mat, mesh, P, reducedMotion } from './kit';
import type { LabelLayer } from './labels';
import { createStarfield } from './sky';

// Обсерватория: светящаяся координатная доска. Луч — прямая y = kx + b;
// сцена только рисует состояние mathLab, проверка попадания — в src/math/beam.ts.

interface Star
{
    root: Group;
    core: Mesh;
    coreMat: MeshStandardMaterial;
    glow: Sprite;
    p: Pt;
}

/** Отрезок постоянной толщины (WebGL-линии всегда в 1 пиксель). */
function bar (a: Vector3, b: Vector3, thickness: number, material: Material): Mesh
{
    const len = a.distanceTo(b);
    const m = new Mesh(new BoxGeometry(1, thickness, thickness), material);
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.scale.x = Math.max(1e-4, len);
    m.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
    return m;
}

function setBar (m: Mesh, a: Vector3, b: Vector3): void
{
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.scale.x = Math.max(1e-4, a.distanceTo(b));
    m.rotation.z = Math.atan2(b.y - a.y, b.x - a.x);
}

function disposeTree (g: Group): void
{
    g.traverse(n =>
    {
        const m = n as Mesh;
        if (m.geometry) m.geometry.dispose();
    });
    g.clear();
}

export class MathLabWorld implements World
{
    readonly scene = new Scene();
    readonly camera = new PerspectiveCamera(42, 1, 0.1, 500);

    private board = new Group();
    private overlays = new Group();
    private stars: Star[] = [];
    private beam: Mesh;
    private beamGlow: Mesh;
    private beamTip: Sprite;
    private source: Sprite;
    private preview: Mesh;
    private ghost: Mesh;
    private key = '';
    private w = 1;
    private h = 1;
    private task: MathTaskDef | null = null;
    private overlayKey = '';
    private flashAt = 0;

    constructor (private labels: LabelLayer, _renderer: WebGLRenderer)
    {
        const s = this.scene;
        s.background = new Color('#0E0A1F');
        s.add(createStarfield(200, 23));
        s.add(new HemisphereLight('#E6DCFF', '#2A2347', 1.1));
        const sun = new DirectionalLight('#FFE6C4', 1.6);
        sun.position.set(-6, 8, 10);
        s.add(sun);
        const planet = mesh(new IcosahedronGeometry(30, 5), mat('#8E83C8', { emissive: new Color('#2D2556'), emissiveIntensity: 0.5, roughness: 0.9 }), false, false);
        planet.position.set(-26, -44, -70);
        s.add(planet, atmosphere(31.5, '#C9B8FF', 0.9).translateX(-26).translateY(-44).translateZ(-70));
        s.add(this.board, this.overlays);

        const beamMat = new MeshBasicMaterial({ color: '#FFF1C9' });
        this.beam = new Mesh(new CylinderGeometry(0.055, 0.055, 1, 10), beamMat);
        this.beam.geometry.rotateZ(Math.PI / 2);
        this.beamGlow = new Mesh(new CylinderGeometry(0.2, 0.2, 1, 14), new MeshBasicMaterial({ color: P.gold, transparent: true, opacity: 0.28, blending: AdditiveBlending, depthWrite: false }));
        this.beamGlow.geometry.rotateZ(Math.PI / 2);
        this.beamTip = glowSprite('#FFE3A0', 1.2, 0.95);
        this.source = glowSprite(P.gold, 1.6, 0.9);
        this.preview = new Mesh(new BoxGeometry(1, 0.03, 0.03), new MeshBasicMaterial({ color: '#E6DCFF', transparent: true, opacity: 0.55, depthWrite: false }));
        this.ghost = new Mesh(new BoxGeometry(1, 0.045, 0.045), new MeshBasicMaterial({ color: '#9FD8E8', transparent: true, opacity: 0.5, depthWrite: false }));
        for (const o of [this.beam, this.beamGlow, this.beamTip, this.source, this.preview, this.ghost]) s.add(o);
    }

    enter (): void
    {
        this.key = '';
        this.overlayKey = '';
    }

    leave (): void
    {
        this.key = '';
    }

    resize (w: number, h: number): void
    {
        this.w = w;
        this.h = h;
        this.fit();
    }

    private fit (): void
    {
        const t = this.task;
        if (!t) return;
        const v = t.view;
        const aspect = this.w / this.h;
        this.camera.aspect = aspect;
        this.camera.fov = aspect < 1 ? 48 : 40;
        const half = (this.camera.fov / 2) * Math.PI / 180;
        const W = v.xMax - v.xMin + 2.2;
        const H = v.yMax - v.yMin + 2.4;
        const dist = Math.max(H / 2 / Math.tan(half), W / 2 / (Math.tan(half) * aspect)) * 1.04;
        const cx = (v.xMin + v.xMax) / 2;
        const cy = (v.yMin + v.yMax) / 2 - (aspect < 1 ? 0.6 : 0.2);
        this.camera.position.set(cx + dist * 0.08, cy - dist * 0.1, dist);
        this.camera.lookAt(cx, cy, 0);
        this.camera.updateProjectionMatrix();
    }

    private layout (t: MathTaskDef): void
    {
        this.task = t;
        disposeTree(this.board);
        this.stars = [];
        this.labels.removePrefix('ml-');
        const v = t.view;
        const cx = (v.xMin + v.xMax) / 2;
        const cy = (v.yMin + v.yMax) / 2;
        const W = v.xMax - v.xMin;
        const H = v.yMax - v.yMin;

        // Стеклянная доска в золотой раме.
        const glass = new Mesh(new PlaneGeometry(W + 1.4, H + 1.4), new MeshStandardMaterial({ color: '#1C1838', transparent: true, opacity: 0.82, roughness: 0.3, metalness: 0.2 }));
        glass.position.set(cx, cy, -0.06);
        this.board.add(glass);
        const frameMat = mat(P.gold, { metalness: 0.6, roughness: 0.3 });
        const x0 = v.xMin - 0.7, x1 = v.xMax + 0.7, y0 = v.yMin - 0.7, y1 = v.yMax + 0.7;
        for (const [a, b] of [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]]] as const)
        {
            this.board.add(bar(new Vector3(a[0], a[1], -0.04), new Vector3(b[0], b[1], -0.04), 0.09, frameMat));
        }
        // Сетка и оси.
        const gridMat = new MeshBasicMaterial({ color: '#6E64B0', transparent: true, opacity: 0.55 });
        for (let x = Math.ceil(v.xMin); x <= v.xMax; x++) this.board.add(bar(new Vector3(x, v.yMin, -0.02), new Vector3(x, v.yMax, -0.02), 0.016, gridMat));
        for (let y = Math.ceil(v.yMin); y <= v.yMax; y++) this.board.add(bar(new Vector3(v.xMin, y, -0.02), new Vector3(v.xMax, y, -0.02), 0.016, gridMat));
        const axisMat = new MeshBasicMaterial({ color: '#F2EEFF' });
        const ax = v.yMin <= 0 && v.yMax >= 0 ? 0 : v.yMin;
        const ay = v.xMin <= 0 && v.xMax >= 0 ? 0 : v.xMin;
        this.board.add(bar(new Vector3(v.xMin, ax, 0), new Vector3(v.xMax + 0.35, ax, 0), 0.04, axisMat));
        this.board.add(bar(new Vector3(ay, v.yMin, 0), new Vector3(ay, v.yMax + 0.35, 0), 0.04, axisMat));
        const headX = new Mesh(new ConeGeometry(0.1, 0.3, 10), axisMat);
        headX.position.set(v.xMax + 0.45, ax, 0);
        headX.rotation.z = -Math.PI / 2;
        const headY = new Mesh(new ConeGeometry(0.1, 0.3, 10), axisMat);
        headY.position.set(ay, v.yMax + 0.45, 0);
        this.board.add(headX, headY);
        const xName = t.names.xUnit ? `${t.names.x}, ${t.names.xUnit}` : t.names.x;
        const yName = t.names.yUnit ? `${t.names.y}, ${t.names.yUnit}` : t.names.y;
        this.labels.set('ml-ax-x', xName, new Vector3(v.xMax + 0.55, ax - 0.2, 0), 'axis');
        this.labels.set('ml-ax-y', yName, new Vector3(ay + 0.45, v.yMax + 0.75, 0), 'axis');
        const stepX = W > 6 && this.w < 520 ? 2 : 1;
        const stepY = H > 8 && this.h < 560 ? 2 : 1;
        for (let x = Math.ceil(v.xMin); x <= v.xMax; x += stepX)
        {
            if (x === ay) continue;
            this.labels.set(`ml-tx-${x}`, fmt(x), new Vector3(x, ax - 0.12, 0), 'tick night');
        }
        for (let y = Math.ceil(v.yMin); y <= v.yMax; y += stepY)
        {
            if (y === ax) continue;
            this.labels.set(`ml-ty-${y}`, fmt(y), new Vector3(ay - 0.3, y + 0.18, 0), 'tick night');
        }
        this.labels.set('ml-origin', '0', new Vector3(ay - 0.25, ax - 0.12, 0), 'tick night');

        // Звёзды-цели.
        t.targets.forEach((p, i) =>
        {
            const root = new Group();
            const coreMat = new MeshStandardMaterial({ color: '#E9E4FF', emissive: new Color('#9C8CE0'), emissiveIntensity: 0.6, roughness: 0.3, flatShading: true });
            const core = new Mesh(new OctahedronGeometry(0.22, 0), coreMat);
            core.scale.y = 1.4;
            const glow = glowSprite('#C9B8FF', 1.1, 0.7);
            root.add(core, glow);
            root.position.set(p.x, p.y, 0.1);
            this.board.add(root);
            this.stars.push({ root, core, coreMat, glow, p });
            this.labels.set(`ml-star-${i}`, `(${fmt(p.x)}; ${fmt(p.y)})`, new Vector3(p.x, p.y + 0.42, 0.1), 'gold');
        });

        if (t.ghost)
        {
            const seg = clipLine(t.ghost.k, t.ghost.b, v);
            this.ghost.visible = !!seg;
            if (seg) setBar(this.ghost, new Vector3(seg[0].x, seg[0].y, 0.02), new Vector3(seg[1].x, seg[1].y, 0.02));
            const gx = Math.min(v.xMax - 0.6, 2.2);
            this.labels.set('ml-ghost', 'прежний луч', new Vector3(gx, yAt(t.ghost.k, t.ghost.b, gx) + 0.35, 0), 'env');
        }
        else this.ghost.visible = false;
        this.fit();
    }

    update (_dt: number, t: number): void
    {
        const now = performance.now();
        mathLab.frame(now);
        const task = mathLab.currentTask;
        if (!task) return;
        const s = mathLab.getSnapshot();
        const key = `${task.id}|${this.w}x${this.h}`;
        if (key !== this.key)
        {
            this.key = key;
            this.layout(task);
        }
        const v = task.view;

        // Прицельная линия — пока ученик подбирает k и b.
        const aiming = s.phase === 'aiming' || s.phase === 'missed' || s.phase === 'prediction';
        const seg = clipLine(s.k, s.b, v);
        this.preview.visible = aiming && !!seg;
        if (seg) setBar(this.preview, new Vector3(seg[0].x, seg[0].y, 0.03), new Vector3(seg[1].x, seg[1].y, 0.03));

        // Луч выстрела.
        const shot = s.lastShot;
        const p = mathLab.fireProgress(now);
        const shotSeg = shot ? clipLine(shot.k, shot.b, v) : null;
        const showBeam = !!shotSeg && (s.phase === 'firing' || s.phase === 'missed' || s.phase === 'success' || s.phase === 'saved');
        this.beam.visible = showBeam;
        this.beamGlow.visible = showBeam;
        this.beamTip.visible = showBeam && s.phase === 'firing';
        this.source.visible = showBeam;
        if (showBeam && shotSeg)
        {
            const a = new Vector3(shotSeg[0].x, shotSeg[0].y, 0.06);
            const full = new Vector3(shotSeg[1].x, shotSeg[1].y, 0.06);
            const e = reducedMotion() ? 1 : p * p * (3 - 2 * p);
            const tip = a.clone().lerp(full, e);
            setBar(this.beam, a, tip);
            setBar(this.beamGlow, a, tip);
            this.beamTip.position.copy(tip);
            this.source.position.copy(a);
            (this.beam.material as MeshBasicMaterial).color.set(s.phase === 'missed' ? '#F1C9B5' : '#FFF1C9');
            (this.beamGlow.material as MeshBasicMaterial).opacity = s.phase === 'missed' ? 0.14 : 0.28 + Math.sin(t * 6) * 0.04;
        }

        // Звёзды: зажигаются, когда луч проходит через них.
        const result = s.phase === 'firing' ? null : s.last;
        if (s.phase === 'success' && this.flashAt === 0) this.flashAt = t;
        if (s.phase !== 'success' && s.phase !== 'saved') this.flashAt = 0;
        this.stars.forEach((st, i) =>
        {
            const hit = !!result && (s.phase === 'missed' || s.phase === 'success' || s.phase === 'saved') && result.hits[i];
            st.coreMat.color.set(hit ? P.gold : '#E9E4FF');
            st.coreMat.emissive.set(hit ? P.gold : '#9C8CE0');
            st.coreMat.emissiveIntensity = hit ? 1.6 : 0.5 + Math.sin(t * 2 + i) * 0.15;
            st.glow.material.color.set(hit ? '#FFD98A' : '#C9B8FF');
            const flash = this.flashAt > 0 ? Math.max(0, 1 - (t - this.flashAt) / 1.2) : 0;
            st.glow.scale.setScalar((hit ? 1.7 : 1.1) + flash * 1.6);
            st.core.rotation.y = t * (hit ? 2.2 : 0.8);
        });

        this.updateOverlays(task, s.phase, result?.misses ?? [], shot);
    }

    /** Промахи и подсказка Δx/Δy: перестраиваются только при изменении. */
    private updateOverlays (task: MathTaskDef, phase: string, misses: { index: number; dy: number }[], shot: { k: number; b: number } | null): void
    {
        const deltas = mathLab.hasReveal('deltas');
        const key = `${task.id}|${phase}|${deltas}|${shot ? `${shot.k},${shot.b}` : ''}|${misses.map(m => m.index).join(',')}`;
        if (key === this.overlayKey) return;
        this.overlayKey = key;
        disposeTree(this.overlays);
        this.labels.removePrefix('mo-');

        if (phase === 'missed' && shot)
        {
            const mm = new MeshBasicMaterial({ color: P.terra, transparent: true, opacity: 0.9 });
            for (const m of misses)
            {
                const st = task.targets[m.index];
                const yb = yAt(shot.k, shot.b, st.x);
                const clampY = Math.max(task.view.yMin, Math.min(task.view.yMax, yb));
                // Пунктир от звезды до луча.
                const steps = Math.max(1, Math.floor(Math.abs(clampY - st.y) / 0.25));
                for (let i = 0; i < steps; i += 2)
                {
                    const ya = st.y + ((clampY - st.y) * i) / steps;
                    const yb2 = st.y + ((clampY - st.y) * Math.min(steps, i + 1)) / steps;
                    this.overlays.add(bar(new Vector3(st.x, ya, 0.05), new Vector3(st.x, yb2, 0.05), 0.04, mm));
                }
                this.labels.set(`mo-miss-${m.index}`, `${m.dy > 0 ? 'луч выше' : 'луч ниже'} на ${fmt(Math.abs(m.dy))}`, new Vector3(st.x + 0.15, (st.y + clampY) / 2, 0.1), 'warn');
            }
        }
        if (deltas && task.targets.length >= 2)
        {
            const a = task.targets[0];
            const b = task.targets[task.targets.length - 1];
            const dm = glowMat('#9FD8E8', 0.8);
            this.overlays.add(bar(new Vector3(a.x, a.y, 0.04), new Vector3(b.x, a.y, 0.04), 0.035, dm));
            this.overlays.add(bar(new Vector3(b.x, a.y, 0.04), new Vector3(b.x, b.y, 0.04), 0.035, dm));
            const n = task.names;
            this.labels.set('mo-dx', `Δ${n.x} = ${fmt(b.x - a.x)}`, new Vector3((a.x + b.x) / 2, a.y - 0.15, 0.1), 'env');
            this.labels.set('mo-dy', `Δ${n.y} = ${fmt(b.y - a.y)}`, new Vector3(b.x + 0.2, (a.y + b.y) / 2 + 0.2, 0.1), 'env');
        }
    }
}
