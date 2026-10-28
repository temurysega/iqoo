import { AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, Group, Points, PointsMaterial } from 'three';
import { glowSprite, glowTexture, rng } from './kit';

/** Звёздное небо: два слоя точек разного размера и мягкие туманности. */
export function createStarfield (radius = 140, seed = 7): Group
{
    const g = new Group();
    const rand = rng(seed);
    const layer = (count: number, size: number, opacity: number) =>
    {
        const pos: number[] = [];
        const col: number[] = [];
        const c = new Color();
        for (let i = 0; i < count; i++)
        {
            const u = rand() * 2 - 1;
            const a = rand() * Math.PI * 2;
            const r = Math.sqrt(1 - u * u);
            const d = radius * (0.85 + rand() * 0.15);
            pos.push(Math.cos(a) * r * d, u * d, Math.sin(a) * r * d);
            c.setHSL(0.55 + rand() * 0.12, 0.35, 0.75 + rand() * 0.25);
            col.push(c.r, c.g, c.b);
        }
        const geo = new BufferGeometry();
        geo.setAttribute('position', new Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new Float32BufferAttribute(col, 3));
        const m = new PointsMaterial({ size, map: glowTexture(), vertexColors: true, transparent: true, opacity, depthWrite: false, blending: AdditiveBlending, sizeAttenuation: false, fog: false });
        return new Points(geo, m);
    };
    g.add(layer(1600, 3, 0.75));
    g.add(layer(220, 6, 0.95));
    const nebula: [number, number, number, string, number, number][] = [
        [-0.6, 0.35, -0.7, '#3B5B8F', 110, 0.22],
        [0.7, 0.1, -0.65, '#5A3F7E', 95, 0.2],
        [0.1, -0.6, -0.8, '#2C6E6A', 120, 0.16],
        [-0.8, -0.2, 0.5, '#4A3A6E', 90, 0.14]
    ];
    for (const [x, y, z, color, size, op] of nebula)
    {
        const s = glowSprite(color, size, op);
        s.position.set(x * radius * 0.8, y * radius * 0.8, z * radius * 0.8);
        g.add(s);
    }
    return g;
}
