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
import type { AnyTaskId } from '../learning/catalog';
import type { PlanetId } from '../learning/subjects';
import { emit, on } from '../shared/events';
import type { StoryFlags } from '../shared/model';
import type { Quality, World } from './engine';
import { createBowl, createCopperRock, createDataCubes, createDataField, createNeuralTree, createRobot, createTower } from './dataModels';
import { atmosphere, bakeStatic, glowTexture, mat, mesh, noise3, P, reducedMotion, rng } from './kit';
import type { LabelLayer } from './labels';
import {
    animateHero,
    createArch,
    createCapsuleBeacon,
    createDock,
    createHero,
    createIceTree,
    createLampPost,
    createLamplighter,
    createLighthouse,
    createMarker,
    createObservatory,
    createPylon,
    createRails,
    createRock,
    createShards,
    createSpire,
    createStargazer,
    createVioletRock,
    HeroMode,
    LampPost,
    Lamplighter,
    Lighthouse,
    Marker
} from './models';
import { createStarfield } from './sky';

// Крошечные планеты. Станции стоят вдоль экваториальной дорожки:
// персонаж ходит по ней сам, без прыжков и проверки ловкости.

const R = 7;
const DEG = Math.PI / 180;
const START_THETA = -20;

interface Spot
{
    id: AnyTaskId;
    theta: number;
    heroTheta: number;
    shape: 'ring' | 'cube' | 'gem';
    label: string;
}

export interface PlanetDef
{
    id: PlanetId;
    spots: Spot[];
    story: AnyTaskId[];
    transfer: AnyTaskId;
    transferLabel: string;
    ground: { high: string; patch: string; base: string; path: string };
    pathColor: string;
    background: string;
    atmosphere: string;
    hemi: [string, string];
    rim: string;
    particles: string;
    /** Соседняя планета в небе — вторая планета игры. */
    neighbour: { color: string; emissive: string; ring: string; glow: string };
    lit: (f: StoryFlags) => boolean;
    transferDone: (f: StoryFlags) => boolean;
}

export const ICE_PLANET: PlanetDef = {
    id: 'ice',
    spots: [
        { id: 'unpowered', theta: 0, heroTheta: -5, shape: 'ring', label: 'Тихий участок' },
        { id: 'cargo', theta: 25, heroTheta: 19, shape: 'cube', label: 'Причал' },
        { id: 'lighthouse', theta: 50, heroTheta: 37, shape: 'gem', label: 'Маяк' }
    ],
    story: ['unpowered', 'lighthouse', 'cargo'],
    transfer: 'rescue',
    transferLabel: 'Сигнал SOS',
    ground: { high: '#F4F8F7', patch: '#C9DFE2', base: '#E4ECE9', path: '#D8E1DC' },
    pathColor: '#CDB89A',
    background: P.night,
    atmosphere: '#9FD8E8',
    hemi: ['#CFE4FF', '#283646'],
    rim: '#A8D4FF',
    particles: '#FFFFFF',
    neighbour: { color: '#9A8CDB', emissive: '#3A2F6E', ring: '#E1C98F', glow: '#C9B8FF' },
    lit: f => f.lighthouseLit,
    transferDone: f => f.rescueDocked
};

export const LIGHT_PLANET: PlanetDef = {
    id: 'light',
    spots: [
        { id: 'beam-points', theta: 0, heroTheta: -5, shape: 'gem', label: 'Звёздная арка' },
        { id: 'beam-shift', theta: 25, heroTheta: 19, shape: 'cube', label: 'Параллельный мост' },
        { id: 'beam-slope', theta: 50, heroTheta: 37, shape: 'ring', label: 'Обсерватория' }
    ],
    story: ['beam-points', 'beam-shift', 'beam-slope'],
    transfer: 'beam-speed',
    transferLabel: 'Сигнал с Ледяной планеты',
    ground: { high: '#EFEAFB', patch: '#B9B0E6', base: '#D6CFF2', path: '#E2D6F0' },
    pathColor: '#E2C47E',
    background: '#0E0A1F',
    atmosphere: '#C9B8FF',
    hemi: ['#E6DCFF', '#2A2347'],
    rim: '#D0B8FF',
    particles: '#FFE3A0',
    neighbour: { color: '#CFE2E6', emissive: '#3E5D66', ring: '#9FD8E8', glow: '#9FD8E8' },
    lit: f => f.observatoryLit,
    transferDone: f => f.bridgeDone
};

export const DATA_PLANET: PlanetDef = {
    id: 'data',
    spots: [
        { id: 'ml-fit', theta: 0, heroTheta: -5, shape: 'cube', label: 'Поле точек' },
        { id: 'ml-descent', theta: 25, heroTheta: 19, shape: 'ring', label: 'Чаша ошибки' },
        { id: 'ml-overfit', theta: 50, heroTheta: 37, shape: 'gem', label: 'Обучающая башня' }
    ],
    story: ['ml-fit', 'ml-descent', 'ml-overfit'],
    transfer: 'ml-forecast',
    transferLabel: 'Сигнал с Ледяной планеты',
    ground: { high: '#F4E6CF', patch: '#D6A46A', base: '#E9CDA4', path: '#E6D7BF' },
    pathColor: '#4FA79B',
    background: '#071416',
    atmosphere: '#8EE6D6',
    hemi: ['#FFE9C9', '#2B2219'],
    rim: '#FFC98A',
    particles: '#7FF0DC',
    neighbour: { color: '#CFE2E6', emissive: '#3E5D66', ring: '#9FD8E8', glow: '#9FD8E8' },
    lit: f => f.towerLit,
    transferDone: f => f.forecastDone
};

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

const introPlayed = new Set<PlanetId>();
const litCinematicPlayed = new Set<PlanetId>();

export class MapWorld implements World
{
    readonly scene = new Scene();
    readonly camera = new PerspectiveCamera(48, 1, 0.1, 400);

    private hero = createHero();
    private heroMode: HeroMode = 'idle';
    private heroTheta = START_THETA;
    private facing = new Vector3();
    private walk: { from: number; to: number; t: number; dur: number; target: AnyTaskId } | null = null;
    private waveUntil = 0;
    private npc: Lamplighter;
    private landmark: Lighthouse;
    private markers = new Map<AnyTaskId, Marker>();
    private lamps: LampPost[] = [];
    private lampsLitAt: number[] = [];
    private beacon = createCapsuleBeacon();
    private dockCrystal: Object3D | null = null;
    private dockBase = new Vector3();
    private dockUp = new Vector3();
    /** Неподвижный декор, который склеивается в несколько мешей. */
    private still = new Group();
    private particles: Points;
    private flags: StoryFlags = { delivered: [], lighthouseLit: false, rescueDocked: false, observatoryLit: false, bridgeDone: false, towerLit: false, forecastDone: false };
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

    constructor (private labels: LabelLayer, _renderer: WebGLRenderer, private def: PlanetDef, private quality: Quality = 'full')
    {
        const s = this.scene;
        this.npc = def.id === 'ice' ? createLamplighter() : def.id === 'light' ? createStargazer() : createRobot();
        this.landmark = def.id === 'ice' ? createLighthouse() : def.id === 'light' ? createObservatory() : createTower();
        s.background = new Color(def.background);
        s.add(createStarfield(140, def.id === 'ice' ? 7 : def.id === 'light' ? 19 : 31));

        s.add(new HemisphereLight(def.hemi[0], def.hemi[1], 1.1));
        s.add(new AmbientLight('#8FA8C0', 0.35));
        const sun = new DirectionalLight('#FFE6C4', 2.4);
        sun.position.set(-8, -9, 15);
        sun.castShadow = quality === 'full';
        sun.shadow.mapSize.set(1536, 1536);
        const sc = sun.shadow.camera;
        sc.left = -10; sc.right = 10; sc.top = 10; sc.bottom = -10; sc.near = 1; sc.far = 50;
        sun.shadow.bias = -0.0008;
        sun.shadow.radius = 3;
        sun.shadow.normalBias = 0.03;
        s.add(sun);
        // Контровой свет из-за планеты подсвечивает горизонт.
        const rim = new DirectionalLight(def.rim, 1.6);
        rim.position.set(3, 16, 2);
        s.add(rim);

        s.add(this.buildSkyPlanet());
        s.add(this.buildPlanet());
        s.add(atmosphere(R * 1.07, def.atmosphere, 0.85));
        s.add(this.buildPath());
        this.buildStations();
        this.buildDecor();
        s.add(bakeStatic(this.still));
        this.still.clear();
        this.particles = this.buildParticles();
        s.add(this.particles);

        s.add(this.hero.root);
        this.beacon.root.visible = false;
        s.add(this.beacon.root);
    }

    /** В небе видна вторая планета игры — и луна для глубины. */
    private buildSkyPlanet (): Group
    {
        const nb = this.def.neighbour;
        const g = new Group();
        g.add(mesh(new IcosahedronGeometry(5.2, 4), mat(nb.color, { emissive: new Color(nb.emissive), emissiveIntensity: 0.6, roughness: 0.8 }), false, false));
        const ring = new Mesh(new RingGeometry(7, 10.5, 72), new MeshBasicMaterial({ color: nb.ring, transparent: true, opacity: 0.32, side: DoubleSide, depthWrite: false }));
        ring.rotation.x = Math.PI / 2.4;
        ring.rotation.y = 0.35;
        g.add(ring);
        g.add(atmosphere(5.7, nb.glow, 0.7));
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
        const high = new Color(this.def.ground.high);
        const patch = new Color(this.def.ground.patch);
        const base = new Color(this.def.ground.base);
        const path = new Color(this.def.ground.path);
        for (let i = 0; i < pos.count; i++)
        {
            v.fromBufferAttribute(pos, i).normalize();
            const lat = Math.asin(MathUtils.clamp(v.y, -1, 1)) / DEG;
            const band = MathUtils.smoothstep(Math.abs(lat), 7, 16);
            const n2 = noise3(v.x * 6.5, v.y * 6.5 + 5.2, v.z * 6.5);
            const h = terrain(v);
            v.multiplyScalar(R + h);
            pos.setXYZ(i, v.x, v.y, v.z);
            if (h > 0.16) c.copy(high);
            else if (n2 < 0.36) c.copy(patch);
            else c.copy(base);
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
        return mesh(geo, mat(this.def.pathColor, { roughness: 0.95 }), false, true);
    }

    private buildStations (): void
    {
        const s = this.scene;
        for (const spot of this.def.spots)
        {
            const marker = createMarker(spot.shape);
            standOn(marker.root, dirAt(spot.theta, 7), new Vector3(0, -1, 0));
            s.add(marker.root);
            this.markers.set(spot.id, marker);
        }
        if (this.def.id === 'ice')
        {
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
        }
        else if (this.def.id === 'light')
        {
            const arch = createArch();
            standOn(arch, dirAt(0, -6.5), eastAt(0));
            this.still.add(arch);
            const rails = createRails();
            standOn(rails, dirAt(25, -7.5), new Vector3(0, 1, 0));
            this.still.add(rails);
        }
        else
        {
            // Поле точек с прямой модели и чаша ошибки с шариком.
            const field = createDataField();
            standOn(field, dirAt(0, -6.8), eastAt(0));
            this.still.add(field);
            const bowl = createBowl();
            bowl.scale.setScalar(0.72);
            standOn(bowl, dirAt(25, -7.8), new Vector3(0, 1, 0));
            this.still.add(bowl);
        }
        // Достопримечательность и персонаж.
        standOn(this.landmark.root, dirAt(53, 9), new Vector3(0, -1, 0));
        s.add(this.landmark.root);
        standOn(this.npc.root, dirAt(41.5, -3.2), eastAt(41.5).negate().addScaledVector(new Vector3(0, -1, 0), 0.5).normalize());
        s.add(this.npc.root);
        // Фонари вдоль дорожки зажигаются вместе с маяком (обсерваторией).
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
        const id = this.def.id;
        const rand = rng(id === 'ice' ? 42 : id === 'light' ? 77 : 91);
        const tree = (): Object3D =>
        {
            const s = rand() > 0.5 ? 1 : 0;
            if (id === 'ice') return createIceTree(0.7 + rand() * 0.7, s);
            if (id === 'light') return createSpire(0.8 + rand() * 0.8, s);
            return createNeuralTree(0.8 + rand() * 0.7, s);
        };
        const rock = (): Object3D => (id === 'ice' ? createRock(0.6 + rand() * 1.2) : id === 'light' ? createVioletRock(0.6 + rand() * 1.2) : createCopperRock(0.6 + rand() * 1.2));
        const shards = (s: number): Object3D => (id === 'data' ? createDataCubes(s * 0.8) : createShards(s));
        const keepOut = this.def.spots.map(sp => dirAt(sp.theta, 0)).concat([dirAt(53, 9), dirAt(25, -7.5), dirAt(0, -6.5)]);
        const ok = (d: Vector3, band: number) =>
        {
            const lat = Math.asin(d.y) / DEG;
            if (Math.abs(lat) < band) return false;
            return keepOut.every(k => k.angleTo(d) > 0.16);
        };
        // В простой графике декора вдвое меньше.
        const share = this.quality === 'simple' ? 0.5 : 1;
        const put = (total: number, band: number, maker: () => Object3D) =>
        {
            const count = Math.round(total * share);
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
        put(46, 9, tree);
        put(30, 7, rock);
        put(18, 8, () => shards(0.8 + rand() * 0.8));
        // Плотнее в той части планеты, которую видит камера.
        const near = (total: number, latMin: number, latMax: number, maker: () => Object3D) =>
        {
            const count = Math.round(total * share);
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
        near(16, -34, -10, tree);
        near(10, -30, -9, () => shards(0.7 + rand() * 0.9));
        near(12, -28, -9, rock);
        near(12, 10, 32, tree);
    }

    /** Снег на Ледяной планете, золотые искры на Планете Света, бирюзовые биты на Планете Данных. */
    private buildParticles (): Points
    {
        const count = this.quality === 'simple' ? 120 : 320;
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
        const m = new PointsMaterial({ size: this.def.id === 'ice' ? 0.07 : 0.06, map: glowTexture(), transparent: true, opacity: 0.85, depthWrite: false, color: this.def.particles });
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
            const spot = taskId ? this.def.spots.find(sp => sp.id === taskId) : undefined;
            if (spot)
            {
                this.dialogTheta = (this.heroTheta + spot.theta) / 2;
                this.camMode = 'dialog';
            }
            else if (taskId && taskId === this.def.transfer)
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
        if (!introPlayed.has(this.def.id) && !reducedMotion())
        {
            introPlayed.add(this.def.id);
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

    private applyFlags (f: StoryFlags, live: boolean): void
    {
        const wasLit = this.def.lit(this.flags);
        this.flags = { ...f, delivered: [...f.delivered] };
        const lit = this.def.lit(f);
        const next = this.def.story.find(t => !this.flags.delivered.includes(t));
        for (const [id, m] of this.markers) m.setState(this.flags.delivered.includes(id) ? 'done' : id === next ? 'next' : 'todo');
        this.landmark.setLit(lit);
        if (this.dockCrystal) this.dockCrystal.visible = !this.flags.delivered.includes('cargo');
        this.beacon.root.visible = lit && !this.def.transferDone(f);
        const cinematic = lit && (!litCinematicPlayed.has(this.def.id) || (live && !wasLit));
        if (cinematic && !reducedMotion())
        {
            litCinematicPlayed.add(this.def.id);
            // Фонари загораются по очереди, камера отъезжает, чтобы увидеть свет.
            this.lampsLitAt = this.lamps.map((_, i) => this.time + 0.8 + i * 0.35);
            for (const l of this.lamps) l.setLit(false);
            this.camMode = 'wide';
            this.camModeUntil = this.time + 4.2;
        }
        else
        {
            if (lit) litCinematicPlayed.add(this.def.id);
            this.lampsLitAt = [];
            for (const l of this.lamps) l.setLit(lit);
        }
        this.updateLabels();
    }

    // ---------- ходьба ----------

    walkTo (taskId: AnyTaskId): void
    {
        if (taskId === this.def.transfer)
        {
            emit('map:arrived', { taskId });
            return;
        }
        const spot = this.def.spots.find(s => s.id === taskId);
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

    private arrive (taskId: AnyTaskId): void
    {
        this.walk = null;
        this.waveUntil = this.time + 1.4;
        emit('map:arrived', { taskId });
    }

    tap (ndc: Vector2): void
    {
        this.ray.setFromCamera(ndc, this.camera);
        const targets: Object3D[] = [...[...this.markers.values()].map(m => m.hit)];
        if (this.beacon.root.visible) targets.push(this.beacon.hit);
        const hit = this.ray.intersectObjects(targets, false)[0];
        if (!hit) return;
        if (hit.object === this.beacon.hit)
        {
            emit('map:arrived', { taskId: this.def.transfer });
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

        this.npc.update(t);
        this.landmark.update(t, dt);
        for (const m of this.markers.values()) m.update(t);
        if (this.dockCrystal)
        {
            this.dockCrystal.rotateOnAxis(this.tmp.set(0, 1, 0), dt * 1.3);
            this.dockCrystal.position.copy(this.dockBase).addScaledVector(this.dockUp, Math.sin(t * 2) * 0.05);
        }
        if (this.beacon.root.visible)
        {
            const cd = dirAt(47, 20);
            this.beacon.root.position.copy(cd).multiplyScalar(R + 5.2 + Math.sin(t * 1.2) * 0.25);
            this.beacon.root.up.copy(cd);
            this.beacon.root.lookAt(this.beacon.root.position.clone().add(eastAt(47)));
            this.beacon.update(t);
        }
        this.lampsLitAt.forEach((at, i) => { if (at > 0 && t >= at) { this.lamps[i].setLit(true); this.lampsLitAt[i] = 0; } });

        this.updateParticles(dt);
        this.updateCamera(dt);
        this.updateLabels();
    }

    private updateParticles (dt: number): void
    {
        const pos = this.particles.geometry.attributes.position as Float32BufferAttribute;
        const center = this.camLook;
        const speed = this.def.id === 'ice' ? -0.35 : this.def.id === 'light' ? 0.12 : 0.22;
        const drift = this.tmp.copy(this.camUp).multiplyScalar(speed * dt);
        for (let i = 0; i < pos.count; i++)
        {
            let x = pos.getX(i) + drift.x + Math.sin(this.time + i) * 0.002;
            let y = pos.getY(i) + drift.y;
            let z = pos.getZ(i) + drift.z;
            if (Math.abs(x) > 11) x = -Math.sign(x) * 10.9;
            if (Math.abs(y) > 11) y = -Math.sign(y) * 10.9;
            if (Math.abs(z) > 11) z = -Math.sign(z) * 10.9;
            pos.setXYZ(i, x, y, z);
        }
        pos.needsUpdate = true;
        this.particles.position.copy(center);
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
            theta = this.def.lit(this.flags) ? 40 : this.heroTheta;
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
        for (const spot of this.def.spots)
        {
            const d = dirAt(spot.theta, 7);
            const p = d.clone().multiplyScalar(R + 1.75);
            const done = this.flags.delivered.includes(spot.id);
            this.labels.set(`st-${spot.id}`, spot.label, p, `station ${done ? 'done' : ''}`, () => blockedByPlanet(cam, p));
        }
        if (this.beacon.root.visible)
        {
            const p = this.beacon.root.position.clone().addScaledVector(dirAt(47, 20), 1.2);
            this.labels.set('st-transfer', this.def.transferLabel, p, 'station warn');
        }
        else this.labels.remove('st-transfer');
    }
}
