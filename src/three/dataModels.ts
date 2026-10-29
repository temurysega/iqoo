import {
    AdditiveBlending,
    BoxGeometry,
    CapsuleGeometry,
    Color,
    CylinderGeometry,
    DodecahedronGeometry,
    DoubleSide,
    Group,
    IcosahedronGeometry,
    Mesh,
    MeshBasicMaterial,
    MeshStandardMaterial,
    PointLight,
    SphereGeometry,
    Sprite,
    TorusGeometry,
    Vector3
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { beamMesh, glowMat, glowSprite, mat, mesh, P, place } from './kit';
import type { Lamplighter, Observatory } from './models';

// Планета Данных: робот Бит, Обучающая башня и декор — тоже из примитивов кодом.

const COPPER = '#B8743F';
const TEAL = '#6FE3CF';

/** Отрезок-цилиндр между двумя точками. */
function rod (from: Vector3, to: Vector3, r: number, material: MeshStandardMaterial | MeshBasicMaterial): Mesh
{
    const m = new Mesh(new CylinderGeometry(r, r, from.distanceTo(to), 5), material);
    m.position.copy(from).add(to).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new Vector3(0, 1, 0), to.clone().sub(from).normalize());
    return m;
}

/** Робот Бит — смотритель Обучающей башни: экран-лицо, антенна, парит над землёй. */
export function createRobot (): Lamplighter
{
    const root = new Group();
    // Покачивание — у внутренней группы: поворот на поверхности планеты задаёт root.
    const body = new Group();
    root.add(body);
    const shell = mat('#E8DCC8', { metalness: 0.25, roughness: 0.45 });
    const copper = mat(COPPER, { metalness: 0.55, roughness: 0.35 });
    const dark = mat('#1E2A2C');
    body.add(place(mesh(new CylinderGeometry(0.26, 0.34, 0.16, 16), copper), 0, 0.28, 0));
    const pad = place(mesh(new CylinderGeometry(0.22, 0.22, 0.03, 16), glowMat(TEAL, 1.4), false), 0, 0.19, 0);
    body.add(pad);
    const padGlow = place(glowSprite(TEAL, 0.9, 0.55), 0, 0.12, 0);
    body.add(padGlow);
    body.add(place(mesh(new RoundedBoxGeometry(0.56, 0.62, 0.42, 3, 0.1), shell), 0, 0.7, 0));
    // Индикаторы на груди — три «нейрона».
    const chest: MeshStandardMaterial[] = [];
    [-0.13, 0, 0.13].forEach((x, i) =>
    {
        const m = new MeshStandardMaterial({ color: i === 1 ? P.gold : TEAL, emissive: new Color(i === 1 ? P.gold : TEAL), emissiveIntensity: 0.9 });
        chest.push(m);
        body.add(place(mesh(new SphereGeometry(0.035, 8, 6), m, false), x, 0.74, 0.215));
    });
    for (const x of [-0.36, 0.36])
    {
        const arm = place(mesh(new CapsuleGeometry(0.06, 0.26, 4, 8), copper), x, 0.66, 0.02);
        arm.rotation.z = x < 0 ? 0.35 : -0.35;
        body.add(arm);
    }
    body.add(place(mesh(new CylinderGeometry(0.07, 0.09, 0.08, 10), dark), 0, 1.05, 0));
    const head = place(new Group(), 0, 1.28, 0);
    body.add(head);
    head.add(mesh(new RoundedBoxGeometry(0.5, 0.38, 0.38, 3, 0.09), shell));
    head.add(place(mesh(new RoundedBoxGeometry(0.4, 0.26, 0.04, 2, 0.04), dark), 0, 0, 0.18));
    const eyeMat = glowMat('#7FF0DC', 1.8);
    const eyes: Mesh[] = [];
    for (const x of [-0.09, 0.09])
    {
        const e = place(mesh(new SphereGeometry(0.045, 10, 8), eyeMat, false), x, 0.02, 0.205);
        e.scale.set(1, 1.25, 0.4);
        eyes.push(e);
        head.add(e);
    }
    head.add(place(mesh(new BoxGeometry(0.12, 0.02, 0.01), eyeMat, false), 0, -0.07, 0.205));
    for (const x of [-0.27, 0.27])
    {
        const ear = place(mesh(new CylinderGeometry(0.05, 0.05, 0.06, 10), copper), x, 0, 0);
        ear.rotation.z = Math.PI / 2;
        head.add(ear);
    }
    head.add(place(mesh(new CylinderGeometry(0.012, 0.012, 0.26, 6), dark), 0.08, 0.31, 0));
    head.add(place(mesh(new SphereGeometry(0.04, 10, 8), glowMat(P.gold, 2.2), false), 0.08, 0.46, 0));
    const tipGlow = place(glowSprite(P.gold, 0.45, 0.8), 0.08, 0.46, 0);
    head.add(tipGlow);
    body.add(place(new PointLight('#7FF0DC', 1.2, 3.5, 1.6), 0, 1.3, 0.4));
    return {
        root,
        update (t: number)
        {
            body.position.y = 0.06 + Math.sin(t * 2.1) * 0.04;
            body.rotation.z = Math.sin(t * 0.9) * 0.02;
            head.rotation.y = Math.sin(t * 0.6) * 0.25;
            head.rotation.z = Math.sin(t * 0.45 + 1) * 0.06;
            // Моргание раз в несколько секунд.
            const blink = (t % 3.7) < 0.12 ? 0.15 : 1;
            for (const e of eyes) e.scale.y = 1.25 * blink;
            tipGlow.material.opacity = 0.4 + (0.5 + Math.sin(t * 4) * 0.5) * 0.5;
            chest.forEach((m, i) => { m.emissiveIntensity = 0.5 + Math.max(0, Math.sin(t * 3 - i * 1.2)) * 1.6; });
            padGlow.material.opacity = 0.4 + Math.sin(t * 2.1) * 0.12;
            pad.scale.setScalar(1 + Math.sin(t * 2.1) * 0.04);
        }
    };
}

/**
 * Обучающая башня: медная колонна и три слоя «нейронов» на кольцах.
 * Когда модели обучены, нейроны горят, а по связям бегут сигналы.
 */
export function createTower (): Observatory
{
    const root = new Group();
    const copper = mat(COPPER, { metalness: 0.55, roughness: 0.35 });
    const shell = mat('#EADFCB', { roughness: 0.6 });
    root.add(place(mesh(new CylinderGeometry(1.1, 1.25, 0.32, 8), mat('#8A5A35'), true, true), 0, 0.16, 0));
    root.add(place(mesh(new CylinderGeometry(0.42, 0.62, 3.4, 8), shell, true, true), 0, 2.0, 0));
    for (const y of [0.9, 1.9, 2.9]) root.add(place(mesh(new CylinderGeometry(0.66 - y * 0.06, 0.66 - y * 0.06, 0.1, 8), copper), 0, y, 0));
    root.add(place(mesh(new RoundedBoxGeometry(0.36, 0.56, 0.12, 2, 0.04), mat('#5B3B24')), 0, 0.6, 0.6));
    const layers: { ring: Group; nodes: MeshStandardMaterial[]; y: number; r: number }[] = [];
    const nodeGeo = new SphereGeometry(0.1, 12, 10);
    for (const [y, r, n] of [[1.4, 1.05, 6], [2.4, 0.9, 5], [3.4, 0.7, 4]] as const)
    {
        const ring = place(new Group(), 0, y, 0);
        const torus = mesh(new TorusGeometry(r, 0.025, 6, 40), copper, false);
        torus.rotation.x = Math.PI / 2;
        ring.add(torus);
        const nodes: MeshStandardMaterial[] = [];
        for (let i = 0; i < n; i++)
        {
            const a = (i / n) * Math.PI * 2;
            const m = new MeshStandardMaterial({ color: '#3A4B4C', emissive: new Color(TEAL), emissiveIntensity: 0.08, roughness: 0.3 });
            nodes.push(m);
            ring.add(place(new Mesh(nodeGeo, m), Math.cos(a) * r, 0, Math.sin(a) * r));
        }
        root.add(ring);
        layers.push({ ring, nodes, y, r });
    }
    // Связи между слоями — тонкие светящиеся нити.
    const wireMat = new MeshBasicMaterial({ color: TEAL, transparent: true, opacity: 0.12, blending: AdditiveBlending, depthWrite: false });
    for (let l = 0; l < layers.length - 1; l++)
    {
        const a = layers[l];
        const b = layers[l + 1];
        for (let i = 0; i < a.nodes.length; i++)
        {
            for (let j = 0; j < b.nodes.length; j += 2)
            {
                const aa = (i / a.nodes.length) * Math.PI * 2;
                const bb = (j / b.nodes.length) * Math.PI * 2;
                root.add(rod(new Vector3(Math.cos(aa) * a.r, a.y, Math.sin(aa) * a.r), new Vector3(Math.cos(bb) * b.r, b.y, Math.sin(bb) * b.r), 0.008, wireMat));
            }
        }
    }
    const coreMat = new MeshStandardMaterial({ color: '#F6E7C8', emissive: new Color(P.gold), emissiveIntensity: 0.1, roughness: 0.25, flatShading: true });
    const core = place(new Mesh(new IcosahedronGeometry(0.36, 0), coreMat), 0, 4.15, 0);
    root.add(core);
    const halo = place(glowSprite(P.gold, 2.8, 0.85), 0, 4.15, 0);
    halo.visible = false;
    root.add(halo);
    const beam = place(new Group(), 0, 4.15, 0);
    const b = beamMesh('#9FF5E4', 0.22);
    b.scale.set(0.7, 24, 0.7);
    beam.add(b);
    beam.visible = false;
    root.add(beam);
    // Сигналы: искры бегут вверх по колонне.
    const sparks: Sprite[] = [];
    for (let i = 0; i < 6; i++)
    {
        const s = glowSprite('#9FF5E4', 0.32, 0.9);
        s.visible = false;
        sparks.push(s);
        root.add(s);
    }
    const light = place(new PointLight('#BFF7EA', 0, 14, 1.5), 0, 3.6, 0.4);
    root.add(light);
    let lit = false;
    return {
        root,
        lamp: new Vector3(0, 4.15, 0),
        setLit (v: boolean)
        {
            lit = v;
            beam.visible = v;
            halo.visible = v;
            coreMat.emissiveIntensity = v ? 1.6 : 0.1;
            wireMat.opacity = v ? 0.55 : 0.12;
            light.intensity = v ? 9 : 0;
            for (const s of sparks) s.visible = v;
            for (const l of layers) for (const m of l.nodes) m.emissiveIntensity = v ? 1.2 : 0.08;
        },
        update (t: number)
        {
            layers.forEach((l, i) => { l.ring.rotation.y = t * (0.18 + i * 0.07) * (i % 2 ? -1 : 1); });
            core.rotation.y = t * 0.6;
            core.rotation.x = Math.sin(t * 0.4) * 0.3;
            if (!lit) return;
            halo.material.opacity = 0.7 + Math.sin(t * 2.2) * 0.15;
            layers.forEach((l, li) => l.nodes.forEach((m, i) => { m.emissiveIntensity = 0.8 + Math.max(0, Math.sin(t * 3 - li * 1.1 + i)) * 1.4; }));
            sparks.forEach((s, i) =>
            {
                const k = (t * 0.45 + i / sparks.length) % 1;
                const a = i * 2.1 + t * 0.8;
                const r = 0.5 - k * 0.25;
                s.position.set(Math.cos(a) * r, 0.6 + k * 3.5, Math.sin(a) * r);
                s.material.opacity = Math.sin(k * Math.PI) * 0.95;
            });
        }
    };
}

/** «Нейронное дерево»: медный ствол, ветви-связи и светящиеся узлы. */
export function createNeuralTree (s: number, tint = 0): Group
{
    const g = new Group();
    const trunk = mat('#9A6238', { roughness: 0.6 });
    const c = tint ? '#F2B36A' : '#7FE0CF';
    const node = mat(c, { emissive: new Color(c), emissiveIntensity: 0.35, roughness: 0.35 });
    g.add(place(mesh(new CylinderGeometry(0.05, 0.08, 0.8, 6), trunk), 0, 0.4, 0));
    const from = new Vector3(0, 0.7, 0);
    for (const [x, y, z] of [[0.28, 1.0, 0.05], [-0.26, 0.92, -0.06], [0.04, 1.2, 0.02], [0.18, 0.72, -0.18], [-0.16, 0.7, 0.18]] as const)
    {
        const to = new Vector3(x, y, z);
        const br = rod(from, to, 0.022, trunk);
        br.castShadow = true;
        g.add(br);
        g.add(place(mesh(new IcosahedronGeometry(0.09, 0), node), x, y, z));
    }
    g.scale.setScalar(s);
    return g;
}

/** Кубы данных: стопка блоков. */
export function createDataCubes (s: number): Group
{
    const g = new Group();
    const a = mat('#E9C890', { roughness: 0.5 });
    const b = mat('#5FB3A8', { emissive: new Color('#3E8F86'), emissiveIntensity: 0.25, roughness: 0.4 });
    g.add(place(mesh(new BoxGeometry(0.34, 0.34, 0.34), a, true, true), 0, 0.17, 0));
    g.add(place(mesh(new BoxGeometry(0.26, 0.26, 0.26), b), 0.08, 0.47, -0.04));
    g.add(place(mesh(new BoxGeometry(0.2, 0.2, 0.2), a), 0.3, 0.1, 0.12));
    g.scale.setScalar(s);
    return g;
}

export function createCopperRock (s: number): Mesh
{
    const m = mesh(new DodecahedronGeometry(0.26, 0), mat('#A0683F', { roughness: 0.85 }), true, true);
    m.scale.set(s, s * 0.65, s * 0.9);
    return m;
}

/** Поле точек: столбики разной высоты и прямая модели над ними. */
export function createDataField (): Group
{
    const g = new Group();
    const col = mat('#E9C890', { roughness: 0.5 });
    const cap = glowMat(TEAL, 0.9);
    [0.35, 0.6, 0.5, 0.85, 0.75, 1.05, 0.95, 1.25].forEach((h, i) =>
    {
        const x = -0.95 + i * 0.27;
        g.add(place(mesh(new BoxGeometry(0.12, h, 0.12), col, true, true), x, h / 2, 0));
        g.add(place(mesh(new SphereGeometry(0.06, 8, 6), cap, false), x, h + 0.08, 0));
    });
    const line = place(new Mesh(new BoxGeometry(2.3, 0.035, 0.035), glowMat(P.gold, 1.1)), 0, 0.72, 0.12);
    line.rotation.z = 0.33;
    g.add(line);
    return g;
}

/** Чаша ошибки: медная чаша на ножке, шарик на склоне. */
export function createBowl (): Group
{
    const g = new Group();
    const bowl = mesh(new SphereGeometry(0.85, 22, 10, 0, Math.PI * 2, Math.PI * 0.55, Math.PI * 0.45), mat(COPPER, { metalness: 0.5, roughness: 0.35, side: DoubleSide }), true, true);
    bowl.position.y = 0.95;
    g.add(bowl);
    const rim = place(mesh(new TorusGeometry(0.84, 0.035, 6, 32), mat('#E9C890')), 0, 0.82, 0);
    rim.rotation.x = Math.PI / 2;
    g.add(rim);
    g.add(place(mesh(new CylinderGeometry(0.12, 0.3, 0.22, 10), mat('#8A5A35')), 0, 0.11, 0));
    g.add(place(mesh(new SphereGeometry(0.12, 14, 10), glowMat(P.gold, 1.2)), 0.36, 0.42, 0.12));
    return g;
}
