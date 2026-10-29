import {
    AdditiveBlending,
    BoxGeometry,
    BufferGeometry,
    Color,
    CylinderGeometry,
    DirectionalLight,
    DoubleSide,
    Float32BufferAttribute,
    Group,
    HemisphereLight,
    IcosahedronGeometry,
    LineBasicMaterial,
    LineSegments,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    OctahedronGeometry,
    PerspectiveCamera,
    PlaneGeometry,
    Scene,
    SphereGeometry,
    Sprite,
    TorusGeometry,
    Vector3,
    WebGLRenderer
} from 'three';
import { mlLab, MlSnapshot } from '../lab/mlController';
import type { Pt } from '../learning/mathTasks';
import type { MlTaskDef } from '../learning/mlTasks';
import { clipLine, fmt } from '../math/beam';
import { fitLine, fmtLoss, mse, polyEval } from '../ml/regression';
import type { World } from './engine';
import { atmosphere, glowSprite, mat, mesh, P, reducedMotion } from './kit';
import type { LabelLayer } from './labels';
import { createStarfield } from './sky';

// Лаборатория Обучающей башни: доска с данными и моделью, квадраты ошибок,
// многочлены и «чаша ошибки» MSE(k, b) с шариком градиентного спуска.
// Сцена только рисует состояние mlLab; все расчёты — в src/ml/regression.ts.

const TEAL = '#6FE3CF';
const AMBER = '#FFB067';
const SQUARE = '#F08A5D';
const CURVE_SAMPLES = 140;
const BOWL_N = 34;

const unitBox = new BoxGeometry(1, 1, 1);
const unitRod = new CylinderGeometry(1, 1, 1, 6);
const Y = new Vector3(0, 1, 0);

/** Отрезок в плоскости доски постоянной толщины. */
function setBar (m: Mesh, a: Vector3, b: Vector3, thick: number): void
{
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.scale.set(Math.max(1e-4, a.distanceTo(b)), thick, thick);
    m.rotation.set(0, 0, Math.atan2(b.y - a.y, b.x - a.x));
}

/** Отрезок в пространстве (для следа шарика на чаше). */
function setRod (m: Mesh, a: Vector3, b: Vector3, r: number): void
{
    const d = b.clone().sub(a);
    const len = d.length();
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.scale.set(r, Math.max(1e-4, len), r);
    if (len > 1e-6) m.quaternion.setFromUnitVectors(Y, d.divideScalar(len));
}

function niceStep (range: number, maxTicks: number): number
{
    for (const s of [0.5, 1, 2, 5, 10]) if (range / s <= maxTicks) return s;
    return 20;
}

interface Dot
{
    root: Group;
    mat: MeshStandardMaterial;
    glow: Sprite;
    p: Pt;
    test: boolean;
}

interface BowlInfo
{
    k: [number, number];
    b: [number, number];
    S: number;
    H: number;
    lossMax: number;
}

export class MLLabWorld implements World
{
    readonly scene = new Scene();
    readonly camera = new PerspectiveCamera(42, 1, 0.1, 500);

    private board = new Group();
    private dots: Dot[] = [];
    private curve: Mesh[] = [];
    private curveGlow: Mesh[] = [];
    private squares: { plane: Mesh; edge: Mesh }[] = [];
    private guide: Mesh[] = [];
    private bowl = new Group();
    private bowlInfo: BowlInfo | null = null;
    private ball: Mesh;
    private ballMat = new MeshStandardMaterial({ color: '#FFE3A0', emissive: new Color(P.gold), emissiveIntensity: 1.2, roughness: 0.3 });
    private ballGlow: Sprite;
    private trail: Mesh[] = [];
    private minMark: Mesh;
    private forecastDot: Mesh;
    private actualRing: Mesh;
    private task: MlTaskDef | null = null;
    private key = '';
    private dynKey = '';
    private w = 1;
    private h = 1;
    private flashAt = 0;
    /** Сжатие доски по y: высокий график (замеры платформы) помещается на экран. */
    private ys = 1;

    private curveMat = new MeshBasicMaterial({ color: '#FFF1C9' });
    private curveGlowMat = new MeshBasicMaterial({ color: '#FFD98A', transparent: true, opacity: 0.25, blending: AdditiveBlending, depthWrite: false });
    private squareMat = new MeshBasicMaterial({ color: SQUARE, transparent: true, opacity: 0.2, side: DoubleSide, depthWrite: false });
    private edgeMat = new MeshBasicMaterial({ color: SQUARE, transparent: true, opacity: 0.85 });
    private guideMat = new MeshBasicMaterial({ color: '#BFF7EA', transparent: true, opacity: 0.7, depthWrite: false });
    private trailMat = new MeshBasicMaterial({ color: P.gold, transparent: true, opacity: 0.9 });

    constructor (private labels: LabelLayer, _renderer: WebGLRenderer)
    {
        const s = this.scene;
        s.background = new Color('#071416');
        s.add(createStarfield(200, 37));
        s.add(new HemisphereLight('#FFE9C9', '#1F2A2B', 1.15));
        const sun = new DirectionalLight('#FFE6C4', 1.7);
        sun.position.set(-6, 9, 10);
        s.add(sun);
        const planet = mesh(new IcosahedronGeometry(30, 5), mat('#B07A4C', { emissive: new Color('#4A2E1A'), emissiveIntensity: 0.5, roughness: 0.9 }), false, false);
        planet.position.set(-26, -44, -70);
        s.add(planet, atmosphere(31.5, '#8EE6D6', 0.9).translateX(-26).translateY(-44).translateZ(-70));
        s.add(this.board, this.bowl);

        for (let i = 0; i < CURVE_SAMPLES; i++)
        {
            const c = new Mesh(unitBox, this.curveMat);
            const g = new Mesh(unitBox, this.curveGlowMat);
            c.visible = g.visible = false;
            this.curve.push(c);
            this.curveGlow.push(g);
            s.add(c, g);
        }
        for (let i = 0; i < 12; i++)
        {
            const plane = new Mesh(new PlaneGeometry(1, 1), this.squareMat);
            const edge = new Mesh(unitBox, this.edgeMat);
            plane.visible = edge.visible = false;
            this.squares.push({ plane, edge });
            s.add(plane, edge);
        }
        for (let i = 0; i < 60; i++)
        {
            const m = new Mesh(unitBox, this.guideMat);
            m.visible = false;
            this.guide.push(m);
            s.add(m);
        }
        this.ball = new Mesh(new SphereGeometry(0.17, 18, 14), this.ballMat);
        this.ballGlow = glowSprite(P.gold, 0.9, 0.85);
        this.minMark = new Mesh(new TorusGeometry(0.22, 0.03, 6, 24), new MeshBasicMaterial({ color: TEAL }));
        this.bowl.add(this.ball, this.ballGlow, this.minMark);
        for (let i = 0; i < 101; i++)
        {
            const m = new Mesh(unitRod, this.trailMat);
            m.visible = false;
            this.trail.push(m);
            this.bowl.add(m);
        }
        this.forecastDot = new Mesh(new OctahedronGeometry(0.26, 0), new MeshStandardMaterial({ color: '#FFE3A0', emissive: new Color(P.gold), emissiveIntensity: 1.4 }));
        this.actualRing = new Mesh(new TorusGeometry(0.34, 0.05, 8, 28), new MeshBasicMaterial({ color: '#FFFFFF' }));
        this.forecastDot.visible = this.actualRing.visible = false;
        s.add(this.forecastDot, this.actualRing);
    }

    enter (): void
    {
        this.key = '';
        this.dynKey = '';
    }

    leave (): void
    {
        this.key = '';
    }

    resize (w: number, h: number): void
    {
        this.w = w;
        this.h = h;
        this.key = '';
    }

    // ---------- раскладка ----------

    /** Точка графика в координатах сцены. */
    private at (x: number, y: number, z = 0): Vector3
    {
        return new Vector3(x, y * this.ys, z);
    }

    private portrait (): boolean
    {
        return this.w < this.h * 1.05;
    }

    /**
     * Где стоит чаша: на широком экране — справа от доски, на узком — в пустом
     * нижнем правом углу доски (там нет точек ни в одном опыте со спуском).
     */
    private bowlOrigin (t: MlTaskDef): Vector3
    {
        const v = t.view;
        const S = this.bowlSize(t);
        if (this.portrait())
        {
            const W = v.xMax - v.xMin;
            const H = (v.yMax - v.yMin) * this.ys;
            return new Vector3(v.xMin + W * 0.72, v.yMin * this.ys + H * 0.2, 1.0);
        }
        return new Vector3(v.xMax + 1.6 + S * 0.55, ((v.yMin + v.yMax) / 2) * this.ys - S * 0.12, -0.5);
    }

    private bowlSize (t: MlTaskDef): number
    {
        const v = t.view;
        if (this.portrait()) return Math.max(3.2, (v.xMax - v.xMin) * 0.4);
        return Math.min(7.5, Math.max(5, (v.yMax - v.yMin) * this.ys * 0.5));
    }

    private fit (): void
    {
        const t = this.task;
        if (!t) return;
        const v = t.view;
        let x0 = v.xMin - 0.9, x1 = v.xMax + 0.9, y0 = v.yMin * this.ys - 0.9, y1 = v.yMax * this.ys + 1.1;
        if (this.bowlInfo && !this.portrait())
        {
            const o = this.bowlOrigin(t);
            const S = this.bowlInfo.S;
            x0 = Math.min(x0, o.x - S * 0.62);
            x1 = Math.max(x1, o.x + S * 0.62);
            y0 = Math.min(y0, o.y - S * 0.42);
            y1 = Math.max(y1, o.y + S * 0.62);
        }
        const aspect = this.w / this.h;
        this.camera.aspect = aspect;
        // Узкий угол обзора: доска почти без перспективных искажений.
        this.camera.fov = aspect < 1 ? 40 : 30;
        const half = (this.camera.fov / 2) * Math.PI / 180;
        const W = x1 - x0;
        const H = y1 - y0;
        const dist = Math.max(H / 2 / Math.tan(half), W / 2 / (Math.tan(half) * aspect)) * 1.03;
        const cx = (x0 + x1) / 2;
        const cy = (y0 + y1) / 2 - (aspect < 1 ? 0.3 : 0.1);
        this.camera.position.set(cx + dist * 0.03, cy - dist * 0.05, dist);
        this.camera.lookAt(cx, cy, 0);
        this.camera.updateProjectionMatrix();
    }

    private layout (t: MlTaskDef): void
    {
        this.task = t;
        this.board.traverse(n => { const m = n as Mesh; if (m.geometry && m.geometry !== unitBox) m.geometry.dispose(); });
        this.board.clear();
        this.dots = [];
        this.labels.removePrefix('ll-');
        const v = t.view;
        // Квадраты ошибок должны оставаться квадратами: для прямой масштаб 1.
        this.ys = t.kind === 'fit' || t.kind === 'descent' ? 1 : Math.min(1, (1.25 * (v.xMax - v.xMin)) / (v.yMax - v.yMin));
        const ys = this.ys;
        const cx = (v.xMin + v.xMax) / 2;
        const cy = ((v.yMin + v.yMax) / 2) * ys;
        const W = v.xMax - v.xMin;
        const H = v.yMax - v.yMin;

        const glass = new Mesh(new PlaneGeometry(W + 1.4, H * ys + 1.4), new MeshStandardMaterial({ color: '#0F2326', transparent: true, opacity: 0.84, roughness: 0.3, metalness: 0.2 }));
        glass.position.set(cx, cy, -0.06);
        this.board.add(glass);
        const frameMat = mat('#B8743F', { metalness: 0.6, roughness: 0.3 });
        const x0 = v.xMin - 0.7, x1 = v.xMax + 0.7, y0 = v.yMin * ys - 0.7, y1 = v.yMax * ys + 0.7;
        for (const [a, b] of [[[x0, y0], [x1, y0]], [[x1, y0], [x1, y1]], [[x1, y1], [x0, y1]], [[x0, y1], [x0, y0]]] as const)
        {
            const m = new Mesh(unitBox, frameMat);
            setBar(m, new Vector3(a[0], a[1], -0.04), new Vector3(b[0], b[1], -0.04), 0.1);
            this.board.add(m);
        }
        const small = this.w < 520 || this.h < 520;
        const sx = niceStep(W, small ? 6 : 10);
        const sy = niceStep(H, small ? 6 : 10);
        const gridMat = new MeshBasicMaterial({ color: '#2F6A66', transparent: true, opacity: 0.6 });
        const gx = W <= 12 ? 1 : sx;
        const gy = H <= 12 ? 1 : sy;
        for (let x = Math.ceil(v.xMin / gx) * gx; x <= v.xMax + 1e-9; x += gx)
        {
            const m = new Mesh(unitBox, gridMat);
            setBar(m, this.at(x, v.yMin, -0.02), this.at(x, v.yMax, -0.02), 0.016);
            this.board.add(m);
        }
        for (let y = Math.ceil(v.yMin / gy) * gy; y <= v.yMax + 1e-9; y += gy)
        {
            const m = new Mesh(unitBox, gridMat);
            setBar(m, this.at(v.xMin, y, -0.02), this.at(v.xMax, y, -0.02), 0.016);
            this.board.add(m);
        }
        const axisMat = new MeshBasicMaterial({ color: '#E8FBF6' });
        const ax = v.yMin <= 0 && v.yMax >= 0 ? 0 : v.yMin;
        const ay = v.xMin <= 0 && v.xMax >= 0 ? 0 : v.xMin;
        const axX = new Mesh(unitBox, axisMat);
        setBar(axX, this.at(v.xMin, ax), this.at(v.xMax + 0.35, ax), 0.04);
        const axY = new Mesh(unitBox, axisMat);
        setBar(axY, this.at(ay, v.yMin), new Vector3(ay, v.yMax * ys + 0.35, 0), 0.04);
        this.board.add(axX, axY);
        const xName = t.names.xUnit ? `${t.names.x}, ${t.names.xUnit}` : t.names.x;
        const yName = t.names.yUnit ? `${t.names.y}, ${t.names.yUnit}` : t.names.y;
        this.labels.set('ll-ax-x', xName, new Vector3(v.xMax + 0.55, ax * ys - 0.2, 0), 'axis');
        this.labels.set('ll-ax-y', yName, new Vector3(ay + 0.5, v.yMax * ys + 0.8, 0), 'axis');
        for (let x = Math.ceil(v.xMin / sx) * sx; x <= v.xMax + 1e-9; x += sx)
        {
            if (Math.abs(x - ay) < 1e-9) continue;
            this.labels.set(`ll-tx-${x}`, fmt(x), new Vector3(x, ax * ys - 0.12, 0), 'tick night');
        }
        for (let y = Math.ceil(v.yMin / sy) * sy; y <= v.yMax + 1e-9; y += sy)
        {
            if (Math.abs(y - ax) < 1e-9) continue;
            this.labels.set(`ll-ty-${y}`, fmt(y), new Vector3(ay - 0.32, y * ys + 0.2, 0), 'tick night');
        }

        // Точки данных: обучающие — бирюзовые кубики, проверочные — оранжевые.
        const addDot = (p: Pt, test: boolean) =>
        {
            const root = new Group();
            const m = new MeshStandardMaterial({ color: test ? '#FFD3A6' : '#C9F7EE', emissive: new Color(test ? AMBER : TEAL), emissiveIntensity: 0.7, roughness: 0.3, flatShading: true });
            const core = new Mesh(test ? new OctahedronGeometry(0.19, 0) : new BoxGeometry(0.24, 0.24, 0.24), m);
            core.rotation.set(0.5, 0.6, 0);
            const glow = glowSprite(test ? AMBER : TEAL, 0.9, 0.6);
            root.add(core, glow);
            root.position.copy(this.at(p.x, p.y, 0.12));
            this.board.add(root);
            this.dots.push({ root, mat: m, glow, p, test });
        };
        for (const p of t.data) addDot(p, false);
        for (const p of t.test ?? []) addDot(p, true);
        if (t.forecastAt !== undefined)
        {
            this.labels.set('ll-fc-axis', `${t.names.x} = ${fmt(t.forecastAt)} ${t.names.xUnit}`, new Vector3(t.forecastAt, v.yMin * ys + 0.35, 0.1), 'muted');
        }
        this.buildBowl(t);
        this.fit();
    }

    // ---------- чаша ошибки ----------

    private bowlPoint (k: number, b: number, loss: number, out = new Vector3()): Vector3
    {
        const bi = this.bowlInfo!;
        const u = (k - bi.k[0]) / (bi.k[1] - bi.k[0]) - 0.5;
        const w = (b - bi.b[0]) / (bi.b[1] - bi.b[0]) - 0.5;
        const inside = Math.abs(u) <= 0.5 && Math.abs(w) <= 0.5;
        const cu = Math.max(-0.5, Math.min(0.5, u));
        const cw = Math.max(-0.5, Math.min(0.5, w));
        // Степень 0,5 сохраняет форму чаши и делает видимым дно, где идёт спуск.
        let h = bi.H * Math.sqrt(Math.max(0, loss) / bi.lossMax);
        // Вне окна чаши шарик «улетает» над краем.
        if (!inside || h > bi.H) h = bi.H + 0.25 * bi.H * Math.log10(2 + Math.max(Math.abs(u), Math.abs(w)) * 8 + Math.log10(1 + Math.max(0, loss) / bi.lossMax));
        return out.set(cu * bi.S, h, -cw * bi.S);
    }

    private buildBowl (t: MlTaskDef): void
    {
        const old = this.bowl.getObjectByName('bowl-surface');
        if (old) { this.bowl.remove(old); (old as Mesh).geometry.dispose(); }
        const oldWire = this.bowl.getObjectByName('bowl-wire');
        if (oldWire) { this.bowl.remove(oldWire); (oldWire as LineSegments).geometry.dispose(); }
        this.labels.removePrefix('lb-');
        if (!t.bowl)
        {
            this.bowlInfo = null;
            this.bowl.visible = false;
            return;
        }
        this.bowl.visible = true;
        const S = this.bowlSize(t);
        let maxLoss = 0;
        const n = BOWL_N;
        const ks = (i: number) => t.bowl!.k[0] + ((t.bowl!.k[1] - t.bowl!.k[0]) * i) / n;
        const bs = (j: number) => t.bowl!.b[0] + ((t.bowl!.b[1] - t.bowl!.b[0]) * j) / n;
        for (const i of [0, n]) for (const j of [0, n]) maxLoss = Math.max(maxLoss, mse(ks(i), bs(j), t.data));
        this.bowlInfo = { k: t.bowl.k, b: t.bowl.b, S, H: S * 0.5, lossMax: maxLoss };
        const pos: number[] = [];
        const col: number[] = [];
        const idx: number[] = [];
        const low = new Color(TEAL);
        const mid = new Color('#E9C27A');
        const high = new Color('#B5562F');
        const c = new Color();
        const p = new Vector3();
        for (let j = 0; j <= n; j++)
        {
            for (let i = 0; i <= n; i++)
            {
                const loss = mse(ks(i), bs(j), t.data);
                this.bowlPoint(ks(i), bs(j), loss, p);
                pos.push(p.x, p.y, p.z);
                const f = p.y / this.bowlInfo.H;
                if (f < 0.5) c.copy(low).lerp(mid, f * 2);
                else c.copy(mid).lerp(high, (f - 0.5) * 2);
                col.push(c.r, c.g, c.b);
            }
        }
        for (let j = 0; j < n; j++)
        {
            for (let i = 0; i < n; i++)
            {
                const a = j * (n + 1) + i;
                idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2);
            }
        }
        const geo = new BufferGeometry();
        geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new Float32BufferAttribute(col, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        const surface = new Mesh(geo, new MeshStandardMaterial({ vertexColors: true, side: DoubleSide, roughness: 0.55, metalness: 0.1, transparent: true, opacity: 0.93 }));
        surface.name = 'bowl-surface';
        this.bowl.add(surface);
        // Сетка поверх чаши — линии уровня через каждые несколько клеток.
        const wire: number[] = [];
        const step = 4;
        for (let j = 0; j <= n; j += step)
        {
            for (let i = 0; i < n; i++)
            {
                const a = (j * (n + 1) + i) * 3;
                const b = a + 3;
                wire.push(pos[a], pos[a + 1] + 0.01, pos[a + 2], pos[b], pos[b + 1] + 0.01, pos[b + 2]);
            }
        }
        for (let i = 0; i <= n; i += step)
        {
            for (let j = 0; j < n; j++)
            {
                const a = (j * (n + 1) + i) * 3;
                const b = ((j + 1) * (n + 1) + i) * 3;
                wire.push(pos[a], pos[a + 1] + 0.01, pos[a + 2], pos[b], pos[b + 1] + 0.01, pos[b + 2]);
            }
        }
        const wgeo = new BufferGeometry();
        wgeo.setAttribute('position', new Float32BufferAttribute(wire, 3));
        const lines = new LineSegments(wgeo, new LineBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.22 }));
        lines.name = 'bowl-wire';
        this.bowl.add(lines);

        const best = fitLine(t.data);
        this.bowlPoint(best.k, best.b, mse(best.k, best.b, t.data), this.minMark.position);
        this.minMark.position.y += 0.03;
        this.minMark.rotation.x = Math.PI / 2;
        const o = this.bowlOrigin(t);
        this.bowl.position.copy(o);
        const portrait = this.portrait();
        this.bowl.rotation.set(0.72, portrait ? -0.12 : -0.42, 0);
        this.bowl.updateMatrixWorld(true);
        const world = (x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(this.bowl.matrixWorld);
        const top = this.bowlInfo.H;
        this.labels.set('lb-title', 'чаша ошибки MSE(k, b)', world(0, top * 1.15, -S * 0.55), 'teal');
        // На узком экране подписи осей чаши не помещаются — остаются название и минимум.
        if (!portrait)
        {
            this.labels.set('lb-k', 'k →', world(S * 0.32, top, S * 0.56), 'axis');
            this.labels.set('lb-b', 'b ↑', world(-S * 0.58, top, -S * 0.25), 'axis');
        }
        this.labels.set('lb-min', 'минимум', world(this.minMark.position.x + 0.25, this.minMark.position.y, this.minMark.position.z), 'teal small', undefined, 'right');
    }

    // ---------- кадр ----------

    update (_dt: number, t: number): void
    {
        const now = performance.now();
        mlLab.frame(now);
        const task = mlLab.currentTask;
        if (!task) return;
        const s = mlLab.getSnapshot();
        const key = `${task.id}|${this.w}x${this.h}`;
        if (key !== this.key)
        {
            this.key = key;
            this.dynKey = '';
            this.layout(task);
        }
        const prog = mlLab.trainProgress(now);
        const done = s.phase === 'success' || s.phase === 'saved' || s.phase === 'failed';
        if (s.phase === 'success' && this.flashAt === 0) this.flashAt = t;
        if (s.phase !== 'success' && s.phase !== 'saved') this.flashAt = 0;

        // Текущая модель: ручная прямая, шаг спуска или многочлен.
        let line: { k: number; b: number } | null = null;
        let step = -1;
        if (task.kind === 'fit') line = { k: s.k, b: s.b };
        else if (task.kind === 'descent' || task.kind === 'forecast')
        {
            const run = s.run;
            if (run && (s.phase === 'training' || done))
            {
                const e = reducedMotion() ? 1 : prog;
                step = Math.min(run.path.length - 1, Math.floor(e * (run.path.length - 1)));
                const pt = run.path[step];
                line = { k: pt.k, b: pt.b };
            }
            else line = { k: task.start.k, b: task.start.b };
        }

        const testShown = task.kind === 'overfit' && (s.phase === 'training' || done);
        const dynKey = `${s.version}|${step}|${testShown ? Math.floor(prog * 10) : -1}`;
        if (dynKey !== this.dynKey)
        {
            this.dynKey = dynKey;
            if (line) this.drawLine(task, line.k, line.b, s);
            else this.drawPoly(task, s.coeffs ?? []);
            this.drawSquares(task, s, line);
            this.drawGuide(task, s);
            this.drawBowlState(task, s, step, line);
            this.drawForecast(task, s, line);
        }

        // Точки: обучающие пульсируют, после успеха вспыхивают золотом.
        const flash = this.flashAt > 0 ? Math.max(0, 1 - (t - this.flashAt) / 1.2) : 0;
        const ok = s.phase === 'success' || s.phase === 'saved';
        this.dots.forEach((d, i) =>
        {
            if (d.test)
            {
                const order = i - task.data.length;
                const appear = testShown ? Math.min(1, Math.max(0, prog * 1.6 - order * 0.08)) : 0;
                d.root.visible = appear > 0;
                d.root.scale.setScalar(appear < 1 ? 0.3 + appear * 0.7 : 1);
            }
            d.mat.emissiveIntensity = (ok ? 1.3 : 0.55) + Math.sin(t * 2 + i) * 0.15;
            d.glow.scale.setScalar((ok ? 1.25 : 0.9) + flash * 1.4);
            d.root.rotation.y = t * 0.6 + i;
        });
        this.ballMat.emissiveIntensity = 1 + Math.sin(t * 5) * 0.25;
        this.minMark.rotation.z = t * 0.8;
        this.actualRing.rotation.z = t * 0.9;
        this.forecastDot.rotation.y = t * 1.6;
    }

    private hideFrom<T extends { visible: boolean }> (list: T[], from: number): void
    {
        for (let i = from; i < list.length; i++) list[i].visible = false;
    }

    private drawLine (task: MlTaskDef, k: number, b: number, s: MlSnapshot): void
    {
        const v = task.view;
        const seg = clipLine(k, b, v);
        const failed = s.phase === 'failed';
        this.curveMat.color.set(failed ? '#F6C7B0' : '#FFF1C9');
        if (seg)
        {
            const a = this.at(seg[0].x, seg[0].y, 0.06);
            const c = this.at(seg[1].x, seg[1].y, 0.06);
            setBar(this.curve[0], a, c, 0.07);
            setBar(this.curveGlow[0], a, c, 0.26);
            this.curve[0].visible = this.curveGlow[0].visible = true;
            this.hideFrom(this.curve, 1);
            this.hideFrom(this.curveGlow, 1);
        }
        else
        {
            this.hideFrom(this.curve, 0);
            this.hideFrom(this.curveGlow, 0);
        }
        const mid = task.view.xMin + (task.view.xMax - task.view.xMin) * 0.18;
        const yMid = k * mid + b;
        const name = task.names.x === 'x' ? 'ŷ' : `${task.names.y}̂`;
        if (yMid > v.yMin && yMid < v.yMax) this.labels.set('ll-model', `${name} = ${fmt(Math.round(k * 100) / 100)}${task.names.x} ${b < 0 ? '−' : '+'} ${fmt(Math.abs(Math.round(b * 100) / 100))}`, new Vector3(mid, yMid * this.ys + 0.45, 0.1), 'gold');
        else this.labels.remove('ll-model');
    }

    private drawPoly (task: MlTaskDef, c: number[]): void
    {
        const v = task.view;
        let used = 0;
        const n = CURVE_SAMPLES;
        let prev: Vector3 | null = null;
        for (let i = 0; i <= n && used < this.curve.length; i++)
        {
            const x = v.xMin + ((v.xMax - v.xMin) * i) / n;
            const y = polyEval(c, x, task.scale);
            const p = this.at(x, y, 0.06);
            const inside = y >= v.yMin - 0.05 && y <= v.yMax + 0.05;
            if (prev && inside)
            {
                setBar(this.curve[used], prev, p, 0.07);
                setBar(this.curveGlow[used], prev, p, 0.24);
                this.curve[used].visible = this.curveGlow[used].visible = true;
                used++;
            }
            prev = inside ? p : null;
        }
        this.hideFrom(this.curve, used);
        this.hideFrom(this.curveGlow, used);
        this.labels.remove('ll-model');
    }

    /** Квадраты ошибок у каждой точки: площадь — квадрат отклонения. */
    private drawSquares (task: MlTaskDef, s: MlSnapshot, line: { k: number; b: number } | null): void
    {
        let used = 0;
        const v = task.view;
        if (task.kind === 'fit' && line)
        {
            const cx = (v.xMin + v.xMax) / 2;
            for (const p of task.data)
            {
                const yh = line.k * p.x + line.b;
                const r = yh - p.y;
                if (Math.abs(r) < 0.02) continue;
                const side = Math.abs(r);
                const dir = p.x <= cx ? 1 : -1;
                let xa = p.x;
                let xb = p.x + dir * side;
                let ya = Math.min(p.y, yh);
                let yb = Math.max(p.y, yh);
                // Квадрат обрезается краем доски.
                xa = Math.max(v.xMin, Math.min(v.xMax, xa));
                xb = Math.max(v.xMin, Math.min(v.xMax, xb));
                ya = Math.max(v.yMin, Math.min(v.yMax, ya));
                yb = Math.max(v.yMin, Math.min(v.yMax, yb));
                if (Math.abs(xb - xa) < 0.01 || Math.abs(yb - ya) < 0.01) continue;
                const sq = this.squares[used++];
                sq.plane.position.copy(this.at((xa + xb) / 2, (ya + yb) / 2, 0.02));
                sq.plane.scale.set(Math.abs(xb - xa), Math.abs(yb - ya) * this.ys, 1);
                setBar(sq.edge, this.at(p.x, Math.max(v.yMin, Math.min(v.yMax, p.y)), 0.04), this.at(p.x, Math.max(v.yMin, Math.min(v.yMax, yh)), 0.04), 0.045);
                sq.plane.visible = sq.edge.visible = true;
                if (used >= this.squares.length) break;
            }
            this.squareMat.opacity = s.phase === 'failed' ? 0.32 : 0.2;
            this.labels.set('ll-mse', `MSE = ${fmtLoss(mse(line.k, line.b, task.data))}`, new Vector3(v.xMin + 1.2, v.yMax * this.ys - 0.4, 0.1), s.phase === 'failed' ? 'warn' : 'teal');
        }
        else if (task.kind === 'overfit')
        {
            // После проверки — отрезки от проверочных точек до кривой.
            const shown = s.phase === 'failed' || s.phase === 'success' || s.phase === 'saved';
            if (shown && s.coeffs)
            {
                for (const p of task.test ?? [])
                {
                    const yh = polyEval(s.coeffs, p.x, task.scale);
                    const sq = this.squares[used++];
                    setBar(sq.edge, this.at(p.x, p.y, 0.04), this.at(p.x, Math.max(v.yMin, Math.min(v.yMax, yh)), 0.04), 0.045);
                    sq.edge.visible = true;
                    sq.plane.visible = false;
                    if (used >= this.squares.length) break;
                }
            }
            this.labels.remove('ll-mse');
        }
        else this.labels.remove('ll-mse');
        for (let i = used; i < this.squares.length; i++) this.squares[i].plane.visible = this.squares[i].edge.visible = false;
    }

    /** Пунктир: лучшая прямая (подсказка) или вертикаль момента прогноза. */
    private drawGuide (task: MlTaskDef, s: MlSnapshot): void
    {
        let used = 0;
        const v = task.view;
        const dash = (a: Vector3, b: Vector3) =>
        {
            const len = a.distanceTo(b);
            const n = Math.max(1, Math.floor(len / 0.32));
            for (let i = 0; i < n && used < this.guide.length; i += 2)
            {
                const p0 = a.clone().lerp(b, i / n);
                const p1 = a.clone().lerp(b, Math.min(1, (i + 1) / n));
                setBar(this.guide[used], p0, p1, 0.05);
                this.guide[used].visible = true;
                used++;
            }
        };
        if (task.kind === 'fit' && s.reveals.includes('best'))
        {
            const best = fitLine(task.data);
            const seg = clipLine(best.k, best.b, v);
            if (seg) dash(this.at(seg[0].x, seg[0].y, 0.03), this.at(seg[1].x, seg[1].y, 0.03));
        }
        if (task.forecastAt !== undefined) dash(this.at(task.forecastAt, v.yMin, 0.03), this.at(task.forecastAt, v.yMax, 0.03));
        this.hideFrom(this.guide, used);
    }

    private drawBowlState (task: MlTaskDef, s: MlSnapshot, step: number, line: { k: number; b: number } | null): void
    {
        if (!this.bowlInfo || !line) return;
        const run = s.run;
        const p = new Vector3();
        const loss = mse(line.k, line.b, task.data);
        this.bowlPoint(line.k, line.b, loss, p);
        this.ball.position.copy(p).add(new Vector3(0, 0.17, 0));
        this.ballGlow.position.copy(this.ball.position);
        let used = 0;
        if (run && step > 0)
        {
            const a = new Vector3();
            const b = new Vector3();
            for (let i = 1; i <= step && used < this.trail.length; i++)
            {
                this.bowlPoint(run.path[i - 1].k, run.path[i - 1].b, run.path[i - 1].loss, a).y += 0.06;
                this.bowlPoint(run.path[i].k, run.path[i].b, run.path[i].loss, b).y += 0.06;
                setRod(this.trail[used], a, b, 0.035);
                this.trail[used].visible = true;
                used++;
            }
        }
        this.hideFrom(this.trail, used);
        const diverged = !!run && run.diverged && step >= run.path.length - 1 && s.phase !== 'training';
        this.bowl.updateMatrixWorld(true);
        const world = this.ball.position.clone().add(new Vector3(0, 0.35, 0)).applyMatrix4(this.bowl.matrixWorld);
        this.labels.set('lb-ball', diverged ? 'ошибка взлетела!' : `MSE ${fmtLoss(loss)}`, world, diverged ? 'warn' : 'gold');
    }

    private drawForecast (task: MlTaskDef, s: MlSnapshot, line: { k: number; b: number } | null): void
    {
        const at = task.forecastAt;
        if (at === undefined || !line)
        {
            this.forecastDot.visible = this.actualRing.visible = false;
            this.labels.remove('ll-fc');
            this.labels.remove('ll-actual');
            return;
        }
        const v = task.view;
        const trained = !!s.run && (s.phase === 'training' || s.phase === 'failed' || s.phase === 'success' || s.phase === 'saved');
        const y = line.k * at + line.b;
        const inView = y >= v.yMin && y <= v.yMax;
        this.forecastDot.visible = trained && inView;
        this.forecastDot.position.copy(this.at(at, y, 0.15));
        if (trained && inView) this.labels.set('ll-fc', `прогноз ${task.names.y}(${fmt(at)}) = ${fmt(Math.round(y * 100) / 100)} ${task.names.yUnit}`, new Vector3(at - 0.3, y * this.ys + 0.5, 0.2), 'gold', undefined, 'left');
        else this.labels.remove('ll-fc');
        const ok = s.phase === 'success' || s.phase === 'saved';
        this.actualRing.visible = ok && task.actual !== undefined;
        if (ok && task.actual !== undefined)
        {
            this.actualRing.position.copy(this.at(at, task.actual, 0.12));
            this.labels.set('ll-actual', `на деле: ${fmt(task.actual)} ${task.names.yUnit}`, new Vector3(at + 0.35, task.actual * this.ys - 0.2, 0.2), 'muted', undefined, 'right');
        }
        else this.labels.remove('ll-actual');
    }
}

