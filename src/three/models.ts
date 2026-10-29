import {
    AdditiveBlending,
    BoxGeometry,
    CapsuleGeometry,
    Color,
    ConeGeometry,
    CylinderGeometry,
    DodecahedronGeometry,
    Group,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    OctahedronGeometry,
    PointLight,
    SphereGeometry,
    Sprite,
    TorusGeometry,
    Vector3
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { beamMesh, glowMat, glowSprite, mat, mesh, P, place } from './kit';

// Все модели собраны из примитивов кодом: оригинальный путешественник,
// фонарщик, маяк, кристалл, платформа. Сторонних 3D-файлов нет.

// ---------- путешественник ----------

export interface HeroRig
{
    root: Group;
    body: Group;
    legL: Group;
    legR: Group;
    armL: Group;
    armR: Group;
    head: Group;
}

export function createHero (): HeroRig
{
    const root = new Group();
    const body = new Group();
    root.add(body);
    const coat = mat(P.env);
    const coatDark = mat(P.envDark);
    const skin = mat(P.skin, { flatShading: false, roughness: 0.65 });
    const ink = mat(P.ink);
    const gold = mat(P.gold);
    const goldLight = mat(P.goldLight);

    const leg = (x: number) =>
    {
        const g = place(new Group(), x, 0.42, 0);
        g.add(place(mesh(new CapsuleGeometry(0.075, 0.26, 4, 8), ink), 0, -0.2, 0));
        const boot = place(mesh(new SphereGeometry(0.095, 10, 8), mat(P.inkSoft)), 0, -0.38, 0.035);
        boot.scale.set(1, 0.7, 1.35);
        g.add(boot);
        body.add(g);
        return g;
    };
    const legL = leg(-0.1);
    const legR = leg(0.1);

    body.add(place(mesh(new CylinderGeometry(0.17, 0.3, 0.56, 10), coat), 0, 0.7, 0));
    body.add(place(mesh(new CylinderGeometry(0.305, 0.312, 0.06, 10), coatDark), 0, 0.44, 0));
    for (const y of [0.6, 0.72, 0.84])
    {
        const r = 0.3 - ((y - 0.42) / 0.56) * 0.13;
        body.add(place(mesh(new SphereGeometry(0.024, 6, 6), gold, false), 0, y, r + 0.005));
    }
    // рюкзак
    body.add(place(mesh(new RoundedBoxGeometry(0.3, 0.34, 0.16, 2, 0.05), coatDark), 0, 0.76, -0.24));
    body.add(place(mesh(new BoxGeometry(0.22, 0.07, 0.03), gold, false), 0, 0.86, -0.33));
    const roll = place(mesh(new CylinderGeometry(0.05, 0.05, 0.32, 8), goldLight), 0, 0.96, -0.24);
    roll.rotation.z = Math.PI / 2;
    body.add(roll);

    const arm = (x: number) =>
    {
        const g = place(new Group(), x, 0.93, 0);
        g.add(place(mesh(new CapsuleGeometry(0.055, 0.26, 4, 8), coat), 0, -0.17, 0));
        g.add(place(mesh(new SphereGeometry(0.06, 8, 6), skin), 0, -0.35, 0));
        g.rotation.z = x < 0 ? -0.14 : 0.14;
        body.add(g);
        return g;
    };
    const armL = arm(-0.21);
    const armR = arm(0.21);

    const head = place(new Group(), 0, 1.17, 0);
    body.add(head);
    head.add(mesh(new SphereGeometry(0.2, 20, 16), skin));
    for (const x of [-0.068, 0.068])
    {
        head.add(place(mesh(new SphereGeometry(0.026, 8, 6), ink, false), x, 0.015, 0.183));
        const cheek = place(mesh(new SphereGeometry(0.035, 8, 6), mat('#E7A88E', { flatShading: false }), false), x * 1.75, -0.06, 0.15);
        cheek.scale.set(1, 0.6, 0.4);
        head.add(cheek);
    }
    // вязаная шапка с помпоном
    head.add(place(mesh(new SphereGeometry(0.214, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), gold), 0, 0.02, 0));
    const brim = place(mesh(new TorusGeometry(0.2, 0.045, 8, 22), goldLight), 0, 0.03, 0);
    brim.rotation.x = Math.PI / 2;
    head.add(brim);
    head.add(place(mesh(new SphereGeometry(0.075, 10, 8), goldLight), 0, 0.27, -0.02));

    return { root, body, legL, legR, armL, armR, head };
}

export type HeroMode = 'idle' | 'walk' | 'wave';

export function animateHero (r: HeroRig, t: number, mode: HeroMode): void
{
    if (mode === 'walk')
    {
        const s = Math.sin(t * 9);
        r.legL.rotation.x = s * 0.62;
        r.legR.rotation.x = -s * 0.62;
        r.armL.rotation.x = -s * 0.55;
        r.armR.rotation.x = s * 0.55;
        r.body.position.y = Math.abs(Math.cos(t * 9)) * 0.045;
        r.head.rotation.set(0, 0, s * 0.04);
        return;
    }
    r.legL.rotation.x = r.legL.rotation.x * 0.8;
    r.legR.rotation.x = r.legR.rotation.x * 0.8;
    r.body.position.y = Math.sin(t * 2) * 0.008;
    r.armL.rotation.x = Math.sin(t * 1.6) * 0.06;
    if (mode === 'wave')
    {
        r.armR.rotation.x = -2.5 + Math.sin(t * 9) * 0.25;
        r.head.rotation.set(-0.08, 0, 0.06);
    }
    else
    {
        r.armR.rotation.x = -Math.sin(t * 1.6) * 0.06;
        r.head.rotation.set(0, Math.sin(t * 0.6) * 0.3, 0);
    }
}

// ---------- фонарщик ----------

export interface Lamplighter
{
    root: Group;
    update (t: number): void;
}

export function createLamplighter (): Lamplighter
{
    const root = new Group();
    // Покачивание — у внутренней группы: поворот на поверхности планеты задаёт root.
    const body = new Group();
    root.add(body);
    const coat = mat('#2E4153');
    const skin = mat(P.skin, { flatShading: false, roughness: 0.65 });
    for (const x of [-0.08, 0.08]) body.add(place(mesh(new CapsuleGeometry(0.06, 0.12, 4, 8), mat(P.ink)), x, 0.12, 0));
    body.add(place(mesh(new CylinderGeometry(0.14, 0.34, 1.05, 10), coat), 0, 0.68, 0));
    const collar = place(mesh(new TorusGeometry(0.15, 0.04, 6, 16), mat(P.envDark)), 0, 1.2, 0);
    collar.rotation.x = Math.PI / 2;
    body.add(collar);
    body.add(place(mesh(new SphereGeometry(0.17, 18, 14), skin), 0, 1.36, 0));
    body.add(place(mesh(new SphereGeometry(0.035, 8, 6), skin), 0, 1.34, 0.17));
    const moustache = place(mesh(new SphereGeometry(0.06, 10, 6), mat('#B9C2C9')), 0, 1.29, 0.15);
    moustache.scale.set(1.6, 0.45, 0.6);
    body.add(moustache);
    for (const x of [-0.06, 0.06]) body.add(place(mesh(new SphereGeometry(0.02, 6, 6), mat(P.ink), false), x, 1.39, 0.155));
    body.add(place(mesh(new CylinderGeometry(0.26, 0.26, 0.025, 18), mat(P.envDark)), 0, 1.47, 0));
    body.add(place(mesh(new CylinderGeometry(0.15, 0.16, 0.14, 14), mat(P.env)), 0, 1.55, 0));
    // рука и шест с огоньком
    const arm = place(mesh(new CapsuleGeometry(0.05, 0.3, 4, 8), coat), 0.22, 1.02, 0.05);
    arm.rotation.z = -0.9;
    body.add(arm);
    body.add(place(mesh(new CylinderGeometry(0.022, 0.026, 2.2, 8), mat(P.wood)), 0.36, 1.1, 0.06));
    body.add(place(mesh(new CylinderGeometry(0.06, 0.08, 0.12, 8), mat(P.ink)), 0.36, 2.24, 0.06));
    const flame = place(mesh(new SphereGeometry(0.055, 10, 8), glowMat(P.gold, 2.4), false), 0.36, 2.34, 0.06);
    body.add(flame);
    const glow = place(glowSprite(P.gold, 0.9, 0.85), 0.36, 2.34, 0.06);
    body.add(glow);
    const light = place(new PointLight(P.gold, 2.2, 5, 1.6), 0.36, 2.36, 0.06);
    body.add(light);
    return {
        root,
        update (t: number)
        {
            const f = 0.85 + Math.sin(t * 11) * 0.08 + Math.sin(t * 17.3) * 0.06;
            flame.scale.setScalar(f);
            glow.scale.setScalar(0.9 * f);
            light.intensity = 2.2 * f;
            body.rotation.z = Math.sin(t * 0.9) * 0.015;
        }
    };
}

// ---------- маяк ----------

export interface Lighthouse
{
    root: Group;
    lamp: Vector3;
    setLit (lit: boolean): void;
    update (t: number, dt: number): void;
}

export function createLighthouse (): Lighthouse
{
    const root = new Group();
    root.add(place(mesh(new CylinderGeometry(1.0, 1.12, 0.35, 16), mat(P.stone), true, true), 0, 0.175, 0));
    const segs = 5;
    for (let i = 0; i < segs; i++)
    {
        const r0 = 0.84 - (i / segs) * 0.32;
        const r1 = 0.84 - ((i + 1) / segs) * 0.32;
        const m = mesh(new CylinderGeometry(r1, r0, 0.6, 18), mat(i % 2 === 0 ? P.ink : P.snow), true, true);
        m.position.y = 0.35 + 0.3 + i * 0.6;
        root.add(m);
    }
    root.add(place(mesh(new RoundedBoxGeometry(0.32, 0.52, 0.12, 2, 0.04), mat(P.wood)), 0, 0.62, 0.8));
    for (const [y, a] of [[1.55, 0.4], [2.75, -0.5]] as const)
    {
        const r = 0.84 - ((y - 0.35) / 3) * 0.32;
        const w = place(mesh(new BoxGeometry(0.14, 0.2, 0.05), glowMat(P.goldLight, 0.35), false), Math.sin(a) * r, y, Math.cos(a) * r);
        w.rotation.y = a;
        root.add(w);
    }
    root.add(place(mesh(new CylinderGeometry(0.8, 0.8, 0.08, 22), mat(P.ink)), 0, 3.39, 0));
    const rail = place(mesh(new TorusGeometry(0.76, 0.02, 6, 36), mat(P.ink)), 0, 3.62, 0);
    rail.rotation.x = Math.PI / 2;
    root.add(rail);
    for (let i = 0; i < 12; i++)
    {
        const a = (i / 12) * Math.PI * 2;
        root.add(place(mesh(new CylinderGeometry(0.015, 0.015, 0.22, 4), mat(P.ink), false), Math.sin(a) * 0.76, 3.51, Math.cos(a) * 0.76));
    }
    const glass = new MeshStandardMaterial({ color: '#DDE7EA', emissive: new Color(P.gold), emissiveIntensity: 0, roughness: 0.15, transparent: true, opacity: 0.55, depthWrite: false });
    root.add(place(new Mesh(new CylinderGeometry(0.42, 0.42, 0.56, 12, 1, true), glass), 0, 3.76, 0));
    const coreMat = new MeshStandardMaterial({ color: P.stone, emissive: new Color(P.gold), emissiveIntensity: 0, roughness: 0.4 });
    root.add(place(new Mesh(new SphereGeometry(0.2, 16, 12), coreMat), 0, 3.76, 0));
    for (let i = 0; i < 6; i++)
    {
        const a = (i / 6) * Math.PI * 2;
        root.add(place(mesh(new BoxGeometry(0.03, 0.56, 0.03), mat(P.ink), false), Math.sin(a) * 0.42, 3.76, Math.cos(a) * 0.42));
    }
    root.add(place(mesh(new ConeGeometry(0.6, 0.55, 12), mat(P.ink)), 0, 4.32, 0));
    root.add(place(mesh(new SphereGeometry(0.07, 10, 8), mat(P.gold)), 0, 4.64, 0));

    const beam = place(new Group(), 0, 3.76, 0);
    for (const dir of [1, -1])
    {
        const b = beamMesh('#FFE4A8', 0.22);
        b.rotation.z = (dir * Math.PI) / 2;
        b.scale.set(1.5, 16, 1.5);
        beam.add(b);
    }
    beam.visible = false;
    root.add(beam);
    const halo = place(glowSprite(P.gold, 3.2, 0.9), 0, 3.76, 0);
    halo.visible = false;
    root.add(halo);
    const light = place(new PointLight('#FFD58A', 0, 18, 1.4), 0, 3.76, 0);
    root.add(light);

    let lit = false;
    return {
        root,
        lamp: new Vector3(0, 3.76, 0),
        setLit (v: boolean)
        {
            lit = v;
            beam.visible = v;
            halo.visible = v;
            glass.emissiveIntensity = v ? 1.6 : 0;
            coreMat.emissiveIntensity = v ? 3 : 0;
            coreMat.color.set(v ? P.goldLight : P.stone);
            light.intensity = v ? 14 : 0;
        },
        update (t: number, dt: number)
        {
            if (!lit) return;
            beam.rotation.y += dt * 0.7;
            halo.material.opacity = 0.75 + Math.sin(t * 3) * 0.12;
        }
    };
}

// ---------- кристалл ----------

export function createCrystal (size = 1): Group
{
    const g = new Group();
    const m = mesh(new OctahedronGeometry(0.2 * size, 0), mat(P.gold, { emissive: new Color(P.gold), emissiveIntensity: 0.55, roughness: 0.3, metalness: 0.15 }));
    m.scale.y = 1.5;
    g.add(m);
    const glow = glowSprite(P.gold, 0.9 * size, 0.55);
    g.add(glow);
    return g;
}

// ---------- платформа для лаборатории ----------

export interface SledRig
{
    root: Group;
    flameL: Group;
    flameR: Group;
    crystal: Group;
    /** Высота верхней точки для стрелок. */
    top: number;
}

function flame (dir: 1 | -1): Group
{
    const g = new Group();
    const outer = new Mesh(new ConeGeometry(0.075, 1, 12, 1, true).translate(0, 0.5, 0), new MeshBasicMaterial({ color: '#FF9C4A', transparent: true, opacity: 0.85, blending: AdditiveBlending, depthWrite: false }));
    const inner = new Mesh(new ConeGeometry(0.04, 0.7, 10, 1, true).translate(0, 0.35, 0), new MeshBasicMaterial({ color: '#FFF1B8', transparent: true, opacity: 0.95, blending: AdditiveBlending, depthWrite: false }));
    g.add(outer, inner);
    const glow = glowSprite('#FFB060', 0.55, 0.8);
    g.add(glow);
    g.rotation.z = dir > 0 ? -Math.PI / 2 : Math.PI / 2;
    g.visible = false;
    return g;
}

export function createSled (variant: 'sled' | 'cargo' | 'capsule', ghost = false): SledRig
{
    const root = new Group();
    const ghostMat = ghost ? new MeshStandardMaterial({ color: P.ink, transparent: true, opacity: 0.28, depthWrite: false }) : null;
    const m = (color: string, extra = {}) => ghostMat ?? mat(color, extra);
    const add = (o: Mesh) =>
    {
        if (ghost) o.castShadow = false;
        root.add(o);
        return o;
    };
    let top = 0.62;
    if (variant === 'capsule')
    {
        const body = add(place(mesh(new CapsuleGeometry(0.27, 0.6, 6, 18), m(P.white, { flatShading: false, roughness: 0.35, metalness: 0.2 })), 0, 0.42, 0));
        body.rotation.z = Math.PI / 2;
        const ring = add(place(mesh(new TorusGeometry(0.275, 0.03, 8, 24), m(P.terra)), -0.12, 0.42, 0));
        ring.rotation.y = Math.PI / 2;
        add(place(mesh(new SphereGeometry(0.12, 14, 10), m(P.env, { flatShading: false, roughness: 0.2, metalness: 0.3 })), 0.2, 0.52, 0.2));
        for (const z of [-0.2, 0.2]) add(place(mesh(new BoxGeometry(0.22, 0.02, 0.16), m(P.ink)), -0.35, 0.3, z * 1.4));
        top = 0.78;
    }
    else
    {
        add(place(mesh(new RoundedBoxGeometry(0.9, 0.16, 0.56, 3, 0.05), m(P.ink, { flatShading: false, roughness: 0.45, metalness: 0.35 })), 0, 0.25, 0));
        add(place(mesh(new BoxGeometry(0.74, 0.03, 0.44), m(P.envDark)), 0, 0.345, 0));
        for (const z of [-0.22, 0.22])
        {
            add(place(mesh(new BoxGeometry(0.98, 0.035, 0.05), m(P.inkSoft)), 0, 0.04, z));
            for (const x of [-1, 1])
            {
                const tip = add(place(mesh(new BoxGeometry(0.12, 0.035, 0.05), m(P.inkSoft)), x * 0.53, 0.07, z));
                tip.rotation.z = x * 0.6;
                add(place(mesh(new CylinderGeometry(0.018, 0.018, 0.16, 6), m(P.stone)), x * 0.3, 0.12, z));
            }
        }
        if (variant === 'cargo')
        {
            add(place(mesh(new RoundedBoxGeometry(0.28, 0.28, 0.28, 2, 0.03), m(P.wood)), -0.18, 0.5, 0));
            add(place(mesh(new BoxGeometry(0.3, 0.04, 0.3), m(P.inkSoft)), -0.18, 0.5, 0));
        }
    }
    // двигатели с обеих сторон
    for (const x of [-1, 1])
    {
        const e = add(place(mesh(new CylinderGeometry(0.075, 0.09, 0.16, 12), m(P.stone, { metalness: 0.4, roughness: 0.4 })), x * (variant === 'capsule' ? 0.6 : 0.5), variant === 'capsule' ? 0.42 : 0.25, 0));
        e.rotation.z = Math.PI / 2;
        const n = add(place(mesh(new TorusGeometry(0.075, 0.018, 6, 16), m(P.gold)), x * (variant === 'capsule' ? 0.68 : 0.58), variant === 'capsule' ? 0.42 : 0.25, 0));
        n.rotation.y = Math.PI / 2;
    }
    const fy = variant === 'capsule' ? 0.42 : 0.25;
    const fx = variant === 'capsule' ? 0.69 : 0.59;
    const flameR = place(flame(1), fx, fy, 0);
    const flameL = place(flame(-1), -fx, fy, 0);
    if (!ghost) root.add(flameR, flameL);

    const crystal = createCrystal(0.9);
    crystal.position.set(variant === 'cargo' ? 0.14 : 0, 0.58, 0);
    if (variant !== 'capsule' && !ghost) root.add(crystal);
    return { root, flameL, flameR, crystal, top };
}

// ---------- карта: станции и декор ----------

export interface Marker
{
    root: Group;
    setState (s: 'todo' | 'next' | 'done'): void;
    update (t: number): void;
    hit: Mesh;
}

export function createMarker (shape: 'ring' | 'cube' | 'gem'): Marker
{
    const root = new Group();
    root.add(place(mesh(new CylinderGeometry(0.2, 0.3, 0.5, 8), mat(P.stone), true, true), 0, 0.25, 0));
    root.add(place(mesh(new CylinderGeometry(0.3, 0.3, 0.06, 10), mat(P.ink)), 0, 0.53, 0));
    const iconMat = new MeshStandardMaterial({ color: P.snow, emissive: new Color(P.env), emissiveIntensity: 0.25, roughness: 0.3, flatShading: true });
    const geo = shape === 'ring' ? new TorusGeometry(0.2, 0.065, 10, 24) : shape === 'cube' ? new BoxGeometry(0.3, 0.3, 0.3) : new OctahedronGeometry(0.24);
    const icon = place(mesh(geo, iconMat), 0, 1.05, 0);
    root.add(icon);
    const halo = place(glowSprite(P.env, 1.3, 0.7), 0, 1.05, 0);
    root.add(halo);
    const hit = place(new Mesh(new SphereGeometry(0.9, 8, 6), new MeshBasicMaterial({ visible: false })), 0, 0.7, 0);
    root.add(hit);
    let state: 'todo' | 'next' | 'done' = 'todo';
    return {
        root,
        hit,
        setState (s)
        {
            state = s;
            iconMat.color.set(s === 'done' ? P.gold : P.snow);
            iconMat.emissive.set(s === 'done' ? P.gold : P.env);
            iconMat.emissiveIntensity = s === 'done' ? 0.7 : s === 'next' ? 0.5 : 0.15;
            halo.material.color.set(s === 'done' ? P.gold : P.env);
            halo.visible = s !== 'todo';
        },
        update (t: number)
        {
            icon.rotation.y = t * 1.1;
            icon.position.y = 1.05 + Math.sin(t * 2.2) * 0.06;
            if (state === 'next') halo.scale.setScalar(1.1 + Math.sin(t * 4) * 0.35);
        }
    };
}

export function createIceTree (s: number, tint = 0): Group
{
    const g = new Group();
    g.add(place(mesh(new CylinderGeometry(0.05, 0.07, 0.3, 6), mat('#7A8B95')), 0, 0.15, 0));
    const colors = tint ? [P.iceDeep, P.ice, P.snow] : ['#A9C9C4', '#C8DED9', P.snow];
    [[0.42, 0.6, 0.5], [0.32, 0.52, 0.85], [0.2, 0.42, 1.15]].forEach(([r, h, y], i) =>
    {
        g.add(place(mesh(new ConeGeometry(r, h, 7), mat(colors[i])), 0, y, 0));
    });
    g.scale.setScalar(s);
    return g;
}

export function createRock (s: number): Mesh
{
    const m = mesh(new DodecahedronGeometry(0.26, 0), mat('#93A4AE'), true, true);
    m.scale.set(s, s * 0.7, s * 0.9);
    return m;
}

export function createShards (s: number): Group
{
    const g = new Group();
    const m = mat('#BFE3EA', { emissive: new Color('#9ED6E0'), emissiveIntensity: 0.25, roughness: 0.2 });
    [[0, 0, 0, 0.18, 0], [0.12, 0, 0.05, 0.12, 0.5], [-0.1, 0, 0.06, 0.13, -0.5]].forEach(([x, y, z, r, tilt]) =>
    {
        const c = place(mesh(new OctahedronGeometry(r, 0), m), x, y + r * 1.3, z);
        c.scale.y = 2.2;
        c.rotation.z = tilt;
        g.add(c);
    });
    g.scale.setScalar(s);
    return g;
}

export interface LampPost
{
    root: Group;
    setLit (lit: boolean): void;
}

export function createLampPost (): LampPost
{
    const root = new Group();
    root.add(place(mesh(new CylinderGeometry(0.035, 0.05, 0.9, 6), mat(P.ink)), 0, 0.45, 0));
    root.add(place(mesh(new BoxGeometry(0.16, 0.03, 0.03), mat(P.ink)), 0.06, 0.9, 0));
    const lampMat = new MeshStandardMaterial({ color: P.stone, emissive: new Color(P.gold), emissiveIntensity: 0 });
    root.add(place(new Mesh(new SphereGeometry(0.075, 10, 8), lampMat), 0.12, 0.84, 0));
    const glow = place(glowSprite(P.gold, 0.8, 0.8), 0.12, 0.84, 0);
    glow.visible = false;
    root.add(glow);
    return {
        root,
        setLit (lit: boolean)
        {
            lampMat.emissiveIntensity = lit ? 2.2 : 0;
            lampMat.color.set(lit ? P.goldLight : P.stone);
            glow.visible = lit;
        }
    };
}

export function createPylon (): Group
{
    const g = new Group();
    g.add(place(mesh(new BoxGeometry(0.14, 1.2, 0.14), mat(P.ink), true, true), 0, 0.6, 0));
    g.add(place(mesh(new BoxGeometry(0.3, 0.08, 0.3), mat(P.inkSoft)), 0, 1.24, 0));
    g.add(place(mesh(new SphereGeometry(0.07, 10, 8), mat('#5C6B76')), 0, 1.34, 0));
    return g;
}

export function createDock (): Group
{
    const g = new Group();
    g.add(place(mesh(new BoxGeometry(1.3, 0.12, 0.8), mat(P.wood), true, true), 0, 0.2, 0));
    for (const [x, z] of [[-0.55, -0.32], [0.55, -0.32], [-0.55, 0.32], [0.55, 0.32]]) g.add(place(mesh(new CylinderGeometry(0.05, 0.05, 0.3, 6), mat('#8A6E4B')), x, 0.08, z));
    const crate = place(mesh(new RoundedBoxGeometry(0.36, 0.36, 0.36, 2, 0.04), mat('#E2C894')), -0.3, 0.45, 0);
    crate.rotation.y = 0.3;
    g.add(crate);
    const crystal = createCrystal(1.1);
    crystal.position.set(0.25, 0.62, 0.05);
    crystal.name = 'dock-crystal';
    g.add(crystal);
    return g;
}

export function createCapsuleBeacon (): { root: Group; update (t: number): void; hit: Mesh }
{
    const sled = createSled('capsule');
    const root = new Group();
    const body = new Group();
    root.add(body);
    sled.root.position.y = -0.42;
    body.add(sled.root);
    const ring = new Mesh(new TorusGeometry(0.9, 0.025, 8, 48), new MeshBasicMaterial({ color: P.terra, transparent: true, opacity: 0.8, blending: AdditiveBlending, depthWrite: false }));
    root.add(ring);
    const beacon = place(glowSprite(P.terra, 0.8, 0.9), 0, 0.42, 0);
    root.add(beacon);
    const hit = new Mesh(new SphereGeometry(1.1, 8, 6), new MeshBasicMaterial({ visible: false }));
    root.add(hit);
    return {
        root,
        hit,
        update (t: number)
        {
            const p = (Math.sin(t * 3) + 1) / 2;
            ring.scale.setScalar(1 + p * 0.35);
            (ring.material as MeshBasicMaterial).opacity = 0.75 - p * 0.5;
            (beacon as Sprite).material.opacity = 0.5 + p * 0.5;
            body.rotation.z = Math.sin(t * 0.8) * 0.15;
        }
    };
}

// ---------- Планета Света ----------

/** Звездочёт: длинная мантия, остроконечная шляпа со звёздами, подзорная труба. */
export function createStargazer (): Lamplighter
{
    const root = new Group();
    const body = new Group();
    root.add(body);
    const robe = mat('#3B3478');
    const skin = mat(P.skin, { flatShading: false, roughness: 0.65 });
    body.add(place(mesh(new CylinderGeometry(0.16, 0.38, 1.1, 10), robe), 0, 0.6, 0));
    body.add(place(mesh(new CylinderGeometry(0.385, 0.39, 0.06, 10), mat(P.gold)), 0, 0.08, 0));
    body.add(place(mesh(new SphereGeometry(0.17, 18, 14), skin), 0, 1.3, 0));
    const beard = place(mesh(new ConeGeometry(0.13, 0.32, 10), mat('#E9E6F2')), 0, 1.12, 0.1);
    beard.rotation.x = Math.PI;
    body.add(beard);
    for (const x of [-0.06, 0.06]) body.add(place(mesh(new SphereGeometry(0.02, 6, 6), mat(P.ink), false), x, 1.34, 0.155));
    body.add(place(mesh(new CylinderGeometry(0.3, 0.3, 0.03, 20), robe), 0, 1.43, 0));
    const hat = place(mesh(new ConeGeometry(0.2, 0.6, 14), robe), 0, 1.74, -0.02);
    hat.rotation.x = -0.12;
    body.add(hat);
    for (const [y, a] of [[1.6, 0.4], [1.78, 2.4], [1.92, 4.3]] as const)
    {
        const r = 0.2 - (y - 1.44) * 0.32;
        body.add(place(mesh(new OctahedronGeometry(0.035, 0), glowMat(P.gold, 1.2), false), Math.sin(a) * r, y, Math.cos(a) * r - 0.02));
    }
    // подзорная труба в руке
    const arm = place(mesh(new CapsuleGeometry(0.05, 0.28, 4, 8), robe), 0.2, 1.0, 0.08);
    arm.rotation.z = -0.8;
    body.add(arm);
    const scope = place(mesh(new CylinderGeometry(0.035, 0.05, 0.5, 10), mat(P.gold, { metalness: 0.5, roughness: 0.35 })), 0.34, 1.24, 0.12);
    scope.rotation.z = -0.9;
    scope.rotation.x = 0.3;
    body.add(scope);
    const glow = place(glowSprite(P.goldLight, 0.5, 0.7), 0.55, 1.42, 0.16);
    body.add(glow);
    return {
        root,
        update (t: number)
        {
            body.rotation.z = Math.sin(t * 0.8) * 0.02;
            glow.material.opacity = 0.5 + Math.sin(t * 3) * 0.2;
        }
    };
}

export interface Observatory
{
    root: Group;
    lamp: Vector3;
    setLit (lit: boolean): void;
    update (t: number, dt: number): void;
}

/** Обсерватория: башня, купол со щелью и телескоп. Когда звёзды зажжены — луч в небо. */
export function createObservatory (): Observatory
{
    const root = new Group();
    root.add(place(mesh(new CylinderGeometry(1.05, 1.15, 0.3, 18), mat('#8C86B5'), true, true), 0, 0.15, 0));
    root.add(place(mesh(new CylinderGeometry(0.9, 0.95, 1.7, 18), mat('#EDEAF7'), true, true), 0, 1.15, 0));
    root.add(place(mesh(new CylinderGeometry(0.97, 0.97, 0.12, 22), mat('#3B3478')), 0, 2.04, 0));
    for (const a of [0.5, 2.6, 4.4])
    {
        const w = place(mesh(new BoxGeometry(0.16, 0.26, 0.05), glowMat(P.goldLight, 0.35), false), Math.sin(a) * 0.91, 1.3, Math.cos(a) * 0.91);
        w.rotation.y = a;
        root.add(w);
    }
    root.add(place(mesh(new RoundedBoxGeometry(0.34, 0.56, 0.12, 2, 0.04), mat(P.wood)), 0, 0.58, 0.9));
    const dome = place(mesh(new SphereGeometry(0.92, 24, 14, 0, Math.PI * 2, 0, Math.PI / 2), mat('#5E6FA8', { metalness: 0.45, roughness: 0.35, flatShading: false })), 0, 2.1, 0);
    root.add(dome);
    const slitMat = new MeshStandardMaterial({ color: '#1C1838', emissive: new Color(P.gold), emissiveIntensity: 0 });
    const slit = place(new Mesh(new BoxGeometry(0.26, 0.9, 0.06), slitMat), 0, 2.55, 0.55);
    slit.rotation.x = -0.75;
    root.add(slit);
    const tube = place(mesh(new CylinderGeometry(0.09, 0.13, 1.2, 12), mat(P.gold, { metalness: 0.6, roughness: 0.3 })), 0, 2.9, 0.42);
    tube.rotation.x = -0.75;
    root.add(tube);
    const beam = place(new Group(), 0, 3.25, 0.78);
    const b = beamMesh('#FFE9B5', 0.26);
    b.scale.set(0.9, 26, 0.9);
    b.rotation.x = Math.PI - 0.75;
    beam.add(b);
    beam.visible = false;
    root.add(beam);
    const halo = place(glowSprite(P.gold, 2.6, 0.85), 0, 3.25, 0.78);
    halo.visible = false;
    root.add(halo);
    const light = place(new PointLight('#FFE2A8', 0, 14, 1.5), 0, 3.0, 0.6);
    root.add(light);
    let lit = false;
    return {
        root,
        lamp: new Vector3(0, 3.25, 0.78),
        setLit (v: boolean)
        {
            lit = v;
            beam.visible = v;
            halo.visible = v;
            slitMat.emissiveIntensity = v ? 1.8 : 0;
            light.intensity = v ? 10 : 0;
        },
        update (t: number)
        {
            if (!lit) return;
            halo.material.opacity = 0.7 + Math.sin(t * 2.5) * 0.15;
            dome.rotation.y = Math.sin(t * 0.25) * 0.2;
        }
    };
}

/** Кристальный шпиль — «дерево» Планеты Света. */
export function createSpire (s: number, tint = 0): Group
{
    const g = new Group();
    const colors = tint ? ['#B7A8F0', '#D8CFFA'] : ['#9C8CE0', '#C9BEF5'];
    const m0 = mat(colors[0], { emissive: new Color(colors[0]), emissiveIntensity: 0.18, roughness: 0.3 });
    const m1 = mat(colors[1], { emissive: new Color(colors[1]), emissiveIntensity: 0.12, roughness: 0.3 });
    const main = place(mesh(new OctahedronGeometry(0.22, 0), m0), 0, 0.55, 0);
    main.scale.set(1, 3.2, 1);
    g.add(main);
    const side = place(mesh(new OctahedronGeometry(0.14, 0), m1), 0.16, 0.3, 0.05);
    side.scale.set(1, 2.4, 1);
    side.rotation.z = -0.35;
    g.add(side);
    const side2 = place(mesh(new OctahedronGeometry(0.11, 0), m1), -0.14, 0.24, -0.04);
    side2.scale.set(1, 2.2, 1);
    side2.rotation.z = 0.4;
    g.add(side2);
    g.scale.setScalar(s);
    return g;
}

export function createVioletRock (s: number): Mesh
{
    const m = mesh(new DodecahedronGeometry(0.26, 0), mat('#5D5692'), true, true);
    m.scale.set(s, s * 0.7, s * 0.9);
    return m;
}

/** Звёздная арка: два кристальных столба и звезда между ними. */
export function createArch (): Group
{
    const g = new Group();
    for (const x of [-0.75, 0.75])
    {
        const p = place(mesh(new CylinderGeometry(0.1, 0.16, 1.6, 6), mat('#C9BEF5', { emissive: new Color('#9C8CE0'), emissiveIntensity: 0.2 })), x, 0.8, 0);
        g.add(p);
        g.add(place(mesh(new OctahedronGeometry(0.14, 0), glowMat(P.goldLight, 0.6)), x, 1.72, 0));
    }
    const top = place(mesh(new TorusGeometry(0.75, 0.05, 6, 24, Math.PI), mat('#C9BEF5', { emissive: new Color('#9C8CE0'), emissiveIntensity: 0.25 })), 0, 1.6, 0);
    g.add(top);
    return g;
}

/** Два параллельных светящихся рельса — станция про параллельные прямые. */
export function createRails (): Group
{
    const g = new Group();
    for (const [y, c] of [[0.5, P.gold], [0.95, '#B7A8F0']] as const)
    {
        const rail = place(new Mesh(new BoxGeometry(1.7, 0.05, 0.05), glowMat(c, 0.9)), 0, y, 0);
        rail.rotation.z = 0.35;
        g.add(rail);
    }
    for (const x of [-0.85, 0.85]) g.add(place(mesh(new CylinderGeometry(0.04, 0.05, 1.3, 6), mat('#3B3478')), x, 0.65, -0.05));
    return g;
}
