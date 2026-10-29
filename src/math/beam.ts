import type { Pt } from '../learning/mathTasks';

// Модель луча обсерватории: прямая y = kx + b. Чистые функции без отрисовки.

export const BEAM_MODEL = 'beam-line@1';
const EPS = 1e-9;

export function yAt (k: number, b: number, x: number): number
{
    return k * x + b;
}

export interface ShotResult
{
    hits: boolean[];
    /** Для каждой непопавшей звезды: насколько луч выше (+) или ниже (−) неё. */
    misses: { index: number; dy: number }[];
    all: boolean;
}

/** Луч попадает в звезду, если проходит через неё точно (k и b меняются шагами 0,5). */
export function evaluateShot (k: number, b: number, targets: Pt[], tol = 1e-6): ShotResult
{
    const hits: boolean[] = [];
    const misses: { index: number; dy: number }[] = [];
    targets.forEach((p, index) =>
    {
        const dy = yAt(k, b, p.x) - p.y;
        const hit = Math.abs(dy) <= tol + EPS;
        hits.push(hit);
        if (!hit) misses.push({ index, dy });
    });
    return { hits, misses, all: misses.length === 0 };
}

/** Прямая через две точки с разными x. */
export function lineThrough (a: Pt, c: Pt): { k: number; b: number }
{
    const k = (c.y - a.y) / (c.x - a.x);
    return { k, b: a.y - k * a.x };
}

export function snap (v: number, step: number, min: number, max: number): number
{
    const s = Math.round(v / step) * step;
    return Math.min(max, Math.max(min, Math.round(s * 1000) / 1000));
}

/** Число по-русски: запятая и настоящий минус. */
export function fmt (n: number): string
{
    const r = Math.round(n * 1000) / 1000;
    const s = String(Math.abs(r)).replace('.', ',');
    return r < 0 ? `−${s}` : s;
}

/** Формула прямой с правильными знаками: y = −1,5x + 1, y = 2x − 2, y = x, y = 3. */
export function lineFormula (k: number, b: number, names = { x: 'x', y: 'y' }): string
{
    let kx = '';
    if (Math.abs(k) > EPS)
    {
        const mag = Math.abs(k);
        const coef = Math.abs(mag - 1) < EPS ? '' : fmt(mag);
        kx = `${k < 0 ? '−' : ''}${coef}${names.x}`;
    }
    let tail = '';
    if (Math.abs(b) > EPS)
    {
        if (kx) tail = ` ${b < 0 ? '−' : '+'} ${fmt(Math.abs(b))}`;
        else tail = fmt(b);
    }
    const right = kx + tail || '0';
    return `${names.y} = ${right}`;
}

/** Отрезок прямой внутри прямоугольника экрана; null, если прямая его не пересекает. */
export function clipLine (k: number, b: number, v: { xMin: number; xMax: number; yMin: number; yMax: number }): [Pt, Pt] | null
{
    let x0 = v.xMin;
    let x1 = v.xMax;
    if (Math.abs(k) > EPS)
    {
        const xa = (v.yMin - b) / k;
        const xb = (v.yMax - b) / k;
        x0 = Math.max(x0, Math.min(xa, xb));
        x1 = Math.min(x1, Math.max(xa, xb));
    }
    else if (b < v.yMin - EPS || b > v.yMax + EPS) return null;
    if (x1 < x0 - EPS) return null;
    return [{ x: x0, y: yAt(k, b, x0) }, { x: x1, y: yAt(k, b, x1) }];
}

/** Нейтральное описание промаха: где прошёл луч относительно звезды. */
export function describeMiss (dy: number, p: Pt, names = { x: 'x', y: 'y' }): string
{
    const where = dy > 0 ? 'выше' : 'ниже';
    return `при ${names.x} = ${fmt(p.x)} луч прошёл на ${fmt(Math.abs(dy))} ${where} звезды (${fmt(p.x)}; ${fmt(p.y)})`;
}
