import {
    AdditiveBlending,
    BufferGeometry,
    Group,
    CanvasTexture,
    Color,
    ConeGeometry,
    DoubleSide,
    Material,
    Mesh,
    MeshStandardMaterial,
    MeshStandardMaterialParameters,
    Object3D,
    RepeatWrapping,
    ShaderMaterial,
    SphereGeometry,
    Sprite,
    SpriteMaterial,
    SRGBColorSpace,
    Texture
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// Палитра раздела 4 и общие «кирпичики» для процедурной 3D-графики.
export const P = {
    ink: '#243443',
    inkSoft: '#34495C',
    env: '#72998B',
    envDark: '#58806F',
    gold: '#D5AE64',
    goldLight: '#EBD3A0',
    terra: '#C0704E',
    ice: '#DCE8E2',
    iceDeep: '#B9D0C6',
    snow: '#F2F5F3',
    skin: '#EFD8C3',
    stone: '#8C9BA6',
    wood: '#C9A77A',
    night: '#0D1520',
    white: '#FFFFFF'
};

const matCache = new Map<string, MeshStandardMaterial>();

/** Матовый материал с плоской заливкой граней — единый низкополигональный стиль. */
export function mat (color: string, extra: MeshStandardMaterialParameters = {}): MeshStandardMaterial
{
    const key = color + JSON.stringify(extra);
    let m = matCache.get(key);
    if (!m)
    {
        m = new MeshStandardMaterial({ color, roughness: 0.78, metalness: 0, flatShading: true, ...extra });
        matCache.set(key, m);
    }
    return m;
}

export function glowMat (color: string, intensity = 1.2): MeshStandardMaterial
{
    return mat(color, { emissive: new Color(color), emissiveIntensity: intensity, roughness: 0.4 });
}

export function mesh (geo: BufferGeometry, material: Material, cast = true, receive = false): Mesh
{
    const m = new Mesh(geo, material);
    m.castShadow = cast;
    m.receiveShadow = receive;
    return m;
}

export function place<T extends Object3D> (o: T, x: number, y: number, z: number): T
{
    o.position.set(x, y, z);
    return o;
}

let glowTex: Texture | null = null;
/** Мягкое свечение: дешёвая замена постобработке на телефонах. */
export function glowTexture (): Texture
{
    if (glowTex) return glowTex;
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.25, 'rgba(255,255,255,0.55)');
    grd.addColorStop(0.6, 'rgba(255,255,255,0.12)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    glowTex = new CanvasTexture(c);
    glowTex.colorSpace = SRGBColorSpace;
    return glowTex;
}

export function glowSprite (color: string, size: number, opacity = 0.9): Sprite
{
    const s = new Sprite(new SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: AdditiveBlending, depthWrite: false, fog: false }));
    s.scale.set(size, size, 1);
    return s;
}

/** Диагональные полосы для участка без питания. */
export function stripeTexture (): Texture
{
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, 64, 64);
    g.strokeStyle = 'rgba(36,52,67,0.85)';
    g.lineWidth = 10;
    for (let i = -64; i < 128; i += 32)
    {
        g.beginPath();
        g.moveTo(i, 64);
        g.lineTo(i + 64, 0);
        g.stroke();
    }
    const t = new CanvasTexture(c);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.colorSpace = SRGBColorSpace;
    return t;
}

/** Световой луч: конус с затуханием от вершины. */
export function beamMesh (color: string, opacity: number): Mesh
{
    const geo = new ConeGeometry(1, 1, 32, 1, true);
    geo.translate(0, -0.5, 0);
    const m = new ShaderMaterial({
        uniforms: { color: { value: new Color(color) }, opacity: { value: opacity } },
        vertexShader: 'varying float vT; void main(){ vT = -position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 color; uniform float opacity; varying float vT; void main(){ float a = opacity * pow(1.0 - clamp(vT, 0.0, 1.0), 1.7); gl_FragColor = vec4(color, a); }',
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide
    });
    const mesh = new Mesh(geo, m);
    mesh.renderOrder = 5;
    return mesh;
}

/** Светящийся ореол атмосферы по краю планеты. */
export function atmosphere (radius: number, color: string, strength = 0.9): Mesh
{
    const m = new ShaderMaterial({
        uniforms: { color: { value: new Color(color) }, strength: { value: strength } },
        vertexShader: 'varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'uniform vec3 color; uniform float strength; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - max(dot(vN, vV), 0.0), 3.0); gl_FragColor = vec4(color, f * strength); }',
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending
    });
    const mesh = new Mesh(new SphereGeometry(radius, 64, 48), m);
    mesh.renderOrder = 2;
    return mesh;
}

/** Простой детерминированный шум для рельефа и расстановки декора. */
export function hash (x: number, y: number, z: number): number
{
    const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
    return s - Math.floor(s);
}

export function noise3 (x: number, y: number, z: number): number
{
    const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
    const xf = x - xi, yf = y - yi, zf = z - zi;
    const s = (t: number) => t * t * (3 - 2 * t);
    const u = s(xf), v = s(yf), w = s(zf);
    const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
    const c = (dx: number, dy: number, dz: number) => hash(xi + dx, yi + dy, zi + dz);
    return lerp(
        lerp(lerp(c(0, 0, 0), c(1, 0, 0), u), lerp(c(0, 1, 0), c(1, 1, 0), u), v),
        lerp(lerp(c(0, 0, 1), c(1, 0, 1), u), lerp(c(0, 1, 1), c(1, 1, 1), u), v),
        w
    );
}

export function rng (seed: number): () => number
{
    let s = seed >>> 0;
    return () =>
    {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
    };
}

export function reducedMotion (): boolean
{
    return document.documentElement.classList.contains('reduced-motion');
}

/**
 * Склейка неподвижного декора: все меши одного материала объединяются в один.
 * Картинка та же, а вызовов отрисовки в разы меньше — важно для телефонов.
 */
export function bakeStatic (group: Object3D): Group
{
    group.updateMatrixWorld(true);
    const byMat = new Map<Material, { geos: BufferGeometry[]; receive: boolean }>();
    group.traverse(o =>
    {
        const m = o as Mesh;
        if (!m.isMesh || Array.isArray(m.material)) return;
        const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
        for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
        g.applyMatrix4(m.matrixWorld);
        const entry = byMat.get(m.material) ?? { geos: [], receive: false };
        entry.geos.push(g);
        entry.receive = entry.receive || m.receiveShadow;
        byMat.set(m.material, entry);
    });
    const out = new Group();
    for (const [material, { geos, receive }] of byMat)
    {
        const merged = mergeGeometries(geos, false);
        for (const g of geos) g.dispose();
        if (!merged) continue;
        out.add(mesh(merged, material, true, receive));
    }
    return out;
}
