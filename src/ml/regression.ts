import type { Pt } from '../learning/mathTasks';

// Машинное обучение без «чёрного ящика»: модель-прямая, ошибка MSE,
// градиентный спуск и многочлены для опыта о переобучении. Чистые функции без отрисовки.

export const ML_MODEL = 'ml-regression@1';

/** Ошибку выше этого порога считаем «взлетевшей»: дальше считать спуск бессмысленно. */
export const DIVERGE_LOSS = 1e6;

/** Отклонения предсказания от ответа: ŷ − y для каждой точки. */
export function residuals (k: number, b: number, pts: Pt[]): number[]
{
    return pts.map(p => k * p.x + b - p.y);
}

/** Среднеквадратичная ошибка прямой ŷ = kx + b. */
export function mse (k: number, b: number, pts: Pt[]): number
{
    if (pts.length === 0) return 0;
    let s = 0;
    for (const p of pts)
    {
        const r = k * p.x + b - p.y;
        s += r * r;
    }
    return s / pts.length;
}

/** Метод наименьших квадратов: лучшая прямая в замкнутом виде. */
export function fitLine (pts: Pt[]): { k: number; b: number }
{
    const n = pts.length;
    if (n === 0) return { k: 0, b: 0 };
    const mx = pts.reduce((s, p) => s + p.x, 0) / n;
    const my = pts.reduce((s, p) => s + p.y, 0) / n;
    let sxy = 0;
    let sxx = 0;
    for (const p of pts)
    {
        sxy += (p.x - mx) * (p.y - my);
        sxx += (p.x - mx) * (p.x - mx);
    }
    const k = sxx > 0 ? sxy / sxx : 0;
    return { k, b: my - k * mx };
}

/** Градиент MSE по k и b: куда ошибка растёт быстрее всего. */
export function gradient (k: number, b: number, pts: Pt[]): { dk: number; db: number }
{
    let dk = 0;
    let db = 0;
    for (const p of pts)
    {
        const r = k * p.x + b - p.y;
        dk += r * p.x;
        db += r;
    }
    const n = Math.max(1, pts.length);
    return { dk: (2 * dk) / n, db: (2 * db) / n };
}

export interface GdPoint
{
    k: number;
    b: number;
    loss: number;
}

export interface GdRun
{
    /** Состояние до первого шага и после каждого шага. */
    path: GdPoint[];
    /** Ошибка выросла: шаг обучения слишком большой. */
    diverged: boolean;
    final: GdPoint;
}

/** Градиентный спуск: k ← k − η·∂MSE/∂k, b ← b − η·∂MSE/∂b. */
export function gdRun (pts: Pt[], eta: number, steps: number, start = { k: 0, b: 0 }): GdRun
{
    let k = start.k;
    let b = start.b;
    const path: GdPoint[] = [{ k, b, loss: mse(k, b, pts) }];
    let diverged = false;
    for (let i = 0; i < steps; i++)
    {
        const g = gradient(k, b, pts);
        k -= eta * g.dk;
        b -= eta * g.db;
        const loss = mse(k, b, pts);
        if (!Number.isFinite(loss) || loss > DIVERGE_LOSS)
        {
            path.push({ k, b, loss: Number.isFinite(loss) ? loss : DIVERGE_LOSS });
            diverged = true;
            break;
        }
        path.push({ k, b, loss });
    }
    const final = path[path.length - 1];
    if (final.loss > path[0].loss) diverged = true;
    return { path, diverged, final };
}

// ---------- многочлены ----------

/**
 * Многочлен степени degree по методу наименьших квадратов. x делится на scale,
 * чтобы система оставалась устойчивой и для степени 7. Коэффициенты — при u⁰…uᵈ, u = x / scale.
 */
export function polyFit (pts: Pt[], degree: number, scale = 1): number[]
{
    const m = degree + 1;
    const ata = Array.from({ length: m }, () => new Array<number>(m).fill(0));
    const aty = new Array<number>(m).fill(0);
    for (const p of pts)
    {
        const u = p.x / scale;
        const pw = [1];
        for (let j = 1; j < 2 * m - 1; j++) pw.push(pw[j - 1] * u);
        for (let i = 0; i < m; i++)
        {
            aty[i] += pw[i] * p.y;
            for (let j = 0; j < m; j++) ata[i][j] += pw[i + j];
        }
    }
    return solve(ata, aty);
}

/** Метод Гаусса с выбором главного элемента. */
function solve (a: number[][], y: number[]): number[]
{
    const n = y.length;
    const A = a.map((row, i) => [...row, y[i]]);
    for (let c = 0; c < n; c++)
    {
        let piv = c;
        for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
        [A[c], A[piv]] = [A[piv], A[c]];
        const d = A[c][c];
        if (Math.abs(d) < 1e-14) continue;
        for (let r = 0; r < n; r++)
        {
            if (r === c) continue;
            const f = A[r][c] / d;
            if (f === 0) continue;
            for (let j = c; j <= n; j++) A[r][j] -= f * A[c][j];
        }
    }
    return A.map((row, i) => (Math.abs(row[i]) < 1e-14 ? 0 : row[n] / row[i]));
}

export function polyEval (c: number[], x: number, scale = 1): number
{
    const u = x / scale;
    let s = 0;
    for (let i = c.length - 1; i >= 0; i--) s = s * u + c[i];
    return s;
}

export function polyMse (c: number[], pts: Pt[], scale = 1): number
{
    if (pts.length === 0) return 0;
    let s = 0;
    for (const p of pts)
    {
        const r = polyEval(c, p.x, scale) - p.y;
        s += r * r;
    }
    return s / pts.length;
}

// ---------- подписи ----------

/** Ошибка по-русски: до трёх знаков после запятой, огромные значения — словами. */
export function fmtLoss (v: number): string
{
    if (!Number.isFinite(v) || v >= DIVERGE_LOSS) return 'больше миллиона';
    if (v >= 1000) return Math.round(v).toLocaleString('ru-RU');
    if (v < 0.0005) return '0';
    const digits = v >= 100 ? 1 : v >= 10 ? 2 : 3;
    const r = Number(v.toFixed(digits));
    return String(r).replace('.', ',');
}
