import { Math as PhaserMath, Scene } from 'phaser';

const Vec2 = PhaserMath.Vector2;

// Палитра раздела 4. Вся графика рисуется кодом: плоские формы, один стиль контура.
export const C = {
    bg: 0xF4F2EA,
    sky: 0xEAE6D9,
    ink: 0x243443,
    env: 0x72998B,
    envDark: 0x58806F,
    gold: 0xD5AE64,
    goldLight: 0xEBD3A0,
    terra: 0xC0704E,
    ice: 0xDCE8E2,
    iceDeep: 0xC6D9CF,
    muted: 0x8A9AA6,
    white: 0xFFFFFF,
    night: 0x1E2B38
};

export const CSS = {
    ink: '#243443',
    env: '#58806F',
    gold: '#A8822F',
    terra: '#B0603F',
    muted: '#5B6B78',
    light: '#F4F2EA'
};

/** Размер кадра персонажей в текстуре (128 × 128 по спецификации). */
export const FRAME = 128;

type G = Phaser.GameObjects.Graphics;

function texture (scene: Scene, key: string, w: number, h: number, draw: (g: G) => void): void
{
    if (scene.textures.exists(key)) return;
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    draw(g);
    g.generateTexture(key, w, h);
    g.destroy();
}

/** Путешественник: круглая голова, вязаная шапка, бирюзовое пальто, рюкзак. */
function drawHero (g: G, legPhase: number, bob: number, arm: number): void
{
    const cx = 64;
    const top = 22 + bob;
    // тень
    g.fillStyle(C.ink, 0.12);
    g.fillEllipse(cx, 120, 44, 8);
    // ноги
    const swing = Math.sin(legPhase) * 10;
    g.lineStyle(7, C.ink, 1);
    g.lineBetween(cx - 6, top + 66, cx - 6 + swing, 114);
    g.lineBetween(cx + 6, top + 66, cx + 6 - swing, 114);
    // рюкзак
    g.fillStyle(C.envDark, 1);
    g.fillRoundedRect(cx - 30, top + 30, 14, 30, 5);
    // пальто
    g.fillStyle(C.env, 1);
    g.fillPoints([
        new Vec2(cx - 13, top + 26),
        new Vec2(cx + 13, top + 26),
        new Vec2(cx + 22, top + 72),
        new Vec2(cx - 22, top + 72)
    ], true);
    g.lineStyle(3, C.ink, 1);
    g.strokePoints([
        new Vec2(cx - 13, top + 26),
        new Vec2(cx + 13, top + 26),
        new Vec2(cx + 22, top + 72),
        new Vec2(cx - 22, top + 72)
    ], true);
    // рука
    const ax = cx + 12 + Math.cos(-arm) * 18;
    const ay = top + 34 + Math.sin(-arm) * 18;
    g.lineStyle(6, C.ink, 1);
    g.lineBetween(cx + 8, top + 34, ax, ay);
    // голова
    g.fillStyle(C.ink, 1);
    g.fillCircle(cx, top + 12, 15);
    // шапка с помпоном
    g.fillStyle(C.gold, 1);
    g.fillRoundedRect(cx - 15, top - 6, 30, 12, 6);
    g.fillCircle(cx + 4, top - 10, 6);
    // глаз (смотрит вправо)
    g.fillStyle(C.white, 1);
    g.fillCircle(cx + 7, top + 13, 2.6);
}

/** Фонарщик: высокий силуэт, фуражка, шест с огоньком. */
function drawLamplighter (g: G, flicker: number): void
{
    const cx = 64;
    g.fillStyle(C.ink, 0.12);
    g.fillEllipse(cx, 122, 40, 8);
    // шест
    g.lineStyle(4, C.ink, 1);
    g.lineBetween(cx + 22, 120, cx + 22, 14);
    // огонёк
    g.fillStyle(C.gold, 0.35 + flicker * 0.2);
    g.fillCircle(cx + 22, 12, 11 + flicker * 2);
    g.fillStyle(C.gold, 1);
    g.fillCircle(cx + 22, 12, 5 + flicker);
    // ноги
    g.lineStyle(6, C.ink, 1);
    g.lineBetween(cx - 5, 92, cx - 6, 118);
    g.lineBetween(cx + 5, 92, cx + 6, 118);
    // длинное пальто
    g.fillStyle(C.ink, 1);
    g.fillPoints([
        new Vec2(cx - 10, 40),
        new Vec2(cx + 10, 40),
        new Vec2(cx + 16, 98),
        new Vec2(cx - 16, 98)
    ], true);
    // рука к шесту
    g.lineStyle(5, C.ink, 1);
    g.lineBetween(cx + 6, 50, cx + 22, 64);
    // голова и фуражка
    g.fillStyle(C.ink, 1);
    g.fillCircle(cx, 30, 11);
    g.fillStyle(C.env, 1);
    g.fillRoundedRect(cx - 13, 14, 26, 8, 3);
    g.fillRect(cx - 8, 8, 16, 8);
    g.fillStyle(C.white, 1);
    g.fillCircle(cx + 5, 31, 2.2);
}

function drawLighthouse (g: G, lit: boolean): void
{
    const cx = 64;
    // башня
    g.fillStyle(C.ink, 1);
    g.fillPoints([
        new Vec2(cx - 16, 70),
        new Vec2(cx + 16, 70),
        new Vec2(cx + 24, 158),
        new Vec2(cx - 24, 158)
    ], true);
    g.fillStyle(C.env, 1);
    g.fillRect(cx - 20, 104, 40, 8);
    g.fillRect(cx - 22, 132, 44, 8);
    // дверь
    g.fillStyle(C.bg, 0.9);
    g.fillRoundedRect(cx - 6, 140, 12, 18, { tl: 6, tr: 6, bl: 0, br: 0 });
    // фонарная комната
    g.fillStyle(C.ink, 1);
    g.fillRect(cx - 20, 64, 40, 8);
    g.fillStyle(lit ? C.gold : C.muted, 1);
    g.fillCircle(cx, 46, 14);
    g.lineStyle(3, C.ink, 1);
    g.strokeCircle(cx, 46, 14);
    if (lit)
    {
        g.fillStyle(C.white, 0.8);
        g.fillCircle(cx - 4, 42, 4);
    }
    // крыша
    g.fillStyle(C.ink, 1);
    g.fillTriangle(cx - 22, 34, cx + 22, 34, cx, 10);
}

function drawCrystal (g: G): void
{
    g.fillStyle(C.gold, 1);
    g.fillPoints([
        new Vec2(32, 4),
        new Vec2(56, 30),
        new Vec2(32, 60),
        new Vec2(8, 30)
    ], true);
    g.fillStyle(C.goldLight, 1);
    g.fillPoints([
        new Vec2(32, 4),
        new Vec2(44, 30),
        new Vec2(32, 60),
        new Vec2(22, 30)
    ], true);
    g.lineStyle(3, C.ink, 1);
    g.strokePoints([
        new Vec2(32, 4),
        new Vec2(56, 30),
        new Vec2(32, 60),
        new Vec2(8, 30)
    ], true);
}

function drawCapsule (g: G): void
{
    g.fillStyle(C.white, 1);
    g.fillRoundedRect(10, 18, 108, 52, 26);
    g.lineStyle(4, C.ink, 1);
    g.strokeRoundedRect(10, 18, 108, 52, 26);
    g.fillStyle(C.env, 1);
    g.fillCircle(84, 44, 13);
    g.lineStyle(3, C.ink, 1);
    g.strokeCircle(84, 44, 13);
    g.fillStyle(C.terra, 1);
    g.fillRect(28, 40, 30, 8);
}

/** Генерация всех текстур при старте: idle 4 кадра, walk 6, interact 4. */
export function makeTextures (scene: Scene): void
{
    for (let i = 0; i < 4; i++)
    {
        texture(scene, `hero-idle-${i}`, FRAME, FRAME, g => drawHero(g, 0, [0, 1, 2, 1][i], -1.3));
        texture(scene, `hero-interact-${i}`, FRAME, FRAME, g => drawHero(g, 0, 0, -1.3 + i * 0.75));
        texture(scene, `lamp-idle-${i}`, FRAME, FRAME, g => drawLamplighter(g, [0, 0.6, 1, 0.4][i]));
    }
    for (let i = 0; i < 6; i++)
    {
        texture(scene, `hero-walk-${i}`, FRAME, FRAME, g => drawHero(g, (i / 6) * Math.PI * 2, Math.abs(Math.sin((i / 6) * Math.PI * 2)) * 2, -1.1 + Math.sin((i / 6) * Math.PI * 2) * 0.3));
    }
    texture(scene, 'lighthouse-dark', 128, 160, g => drawLighthouse(g, false));
    texture(scene, 'lighthouse-lit', 128, 160, g => drawLighthouse(g, true));
    texture(scene, 'crystal', 64, 64, drawCrystal);
    texture(scene, 'capsule', 128, 88, drawCapsule);

    const anims = scene.anims;
    if (!anims.exists('hero-idle'))
    {
        anims.create({ key: 'hero-idle', frames: [0, 1, 2, 3].map(i => ({ key: `hero-idle-${i}` })), frameRate: 4, repeat: -1 });
        anims.create({ key: 'hero-walk', frames: [0, 1, 2, 3, 4, 5].map(i => ({ key: `hero-walk-${i}` })), frameRate: 10, repeat: -1 });
        anims.create({ key: 'hero-interact', frames: [0, 1, 2, 3].map(i => ({ key: `hero-interact-${i}` })), frameRate: 8, repeat: 0 });
        anims.create({ key: 'lamp-idle', frames: [0, 1, 2, 3, 2, 1].map(i => ({ key: `lamp-idle-${i}` })), frameRate: 5, repeat: -1 });
    }
}

/** Плотность пикселей: сцены считают размеры в физических пикселях устройства. */
export function dprOf (scene: Scene): number
{
    return (scene.registry.get('dpr') as number | undefined) ?? 1;
}

export function font (scene: Scene, cssPx: number, color = CSS.ink, weight = '500'): Phaser.Types.GameObjects.Text.TextStyle
{
    return {
        fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, "Noto Sans", sans-serif',
        fontSize: `${Math.round(cssPx * dprOf(scene))}px`,
        color,
        fontStyle: weight === '700' ? 'bold' : 'normal'
    };
}

export function reducedMotion (): boolean
{
    return document.documentElement.classList.contains('reduced-motion');
}
