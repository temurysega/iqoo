import {
    Conditions,
    Direction,
    DT,
    Goal,
    MISCONCEPTION_MODEL_ID,
    ModelId,
    SimState
} from './types';

// Формулы точны на интервале постоянной силы:
//   a = F / m
//   x' = x + v*dt + a*dt^2/2
//   v' = v + a*dt
// Если внутри шага платформа пересекает границу (питание, край участка,
// контрольная линия, зона цели) или скорость пересекает порог остановки,
// шаг делится: сначала движение до границы, затем остаток с новой силой.

const SNAP = 1e-9;
const MIN_PART = 1e-12;
const MAX_PARTS = 12;

export function initialState (c: Conditions): SimState
{
    return {
        tick: 0,
        x: c.x0,
        v: c.v0,
        force: 0,
        requested: 0,
        dwell: 0,
        enteredPowerOff: false,
        outcome: null
    };
}

/** Знак ближайшего движения: по скорости, а в покое — по направлению тяги. */
function motionSign (v: number, dir: Direction): number
{
    if (v > 0) return 1;
    if (v < 0) return -1;
    return dir;
}

/** Находится ли платформа (с учётом направления движения на границе) на участке без питания. */
export function inPowerOff (c: Conditions, x: number, sign: number): boolean
{
    const z = c.powerOff;
    if (!z) return false;
    if (x > z.min && x < z.max) return true;
    if (x === z.min) return sign > 0;
    if (x === z.max) return sign < 0;
    return false;
}

/** Фактически приложенная сила: запрошенная тяга, если есть питание. */
export function appliedForce (c: Conditions, x: number, v: number, dir: Direction): number
{
    if (dir === 0) return 0;
    if (inPowerOff(c, x, motionSign(v, dir))) return 0;
    return dir * c.force;
}

/** Наименьшее t > 0, при котором x + v t + a t^2 / 2 = b; null, если такого нет. */
export function timeToReach (x: number, v: number, a: number, b: number): number | null
{
    const d = x - b;
    if (a === 0)
    {
        if (v === 0) return null;
        const t = -d / v;
        return t > MIN_PART ? t : null;
    }
    const A = 0.5 * a;
    const disc = v * v - 4 * A * d;
    if (disc < 0) return null;
    const sq = Math.sqrt(disc);
    // Устойчивая к потере точности форма корней квадратного уравнения.
    const q = -0.5 * (v + (v >= 0 ? sq : -sq));
    const roots = [q / A, q !== 0 ? d / q : q / A];
    let best: number | null = null;
    for (const t of roots)
    {
        if (Number.isFinite(t) && t > MIN_PART && (best === null || t < best)) best = t;
    }
    return best;
}

function boundariesOf (c: Conditions, goal: Goal): number[]
{
    const list = [c.track.min, c.track.max];
    if (c.powerOff) list.push(c.powerOff.min, c.powerOff.max);
    if (goal.kind === 'cross') list.push(goal.x);
    else list.push(goal.zone.min, goal.zone.max);
    return list;
}

function stopConditionHolds (goal: Goal, x: number, v: number): boolean
{
    if (goal.kind !== 'stop') return false;
    return x >= goal.zone.min && x <= goal.zone.max && Math.abs(v) <= goal.maxSpeed;
}

/**
 * Один фиксированный шаг DT. Чистая функция: не знает о рендере, вводе и времени кадра.
 * После выхода за участок или достижения цели состояние получает outcome; шаги после этого
 * продолжают считать движение (зона цели не является стеной или тормозом).
 */
export function step (s: SimState, dir: Direction, c: Conditions, goal: Goal, model: ModelId): SimState
{
    let x = s.x;
    let v = s.v;
    let dwell = s.dwell;
    let entered = s.enteredPowerOff;
    let outcome = s.outcome;
    let force = 0;
    let remaining = DT;
    const bounds = boundariesOf(c, goal);

    for (let part = 0; part < MAX_PARTS && remaining > MIN_PART; part++)
    {
        for (const b of bounds)
        {
            if (Math.abs(x - b) < SNAP) x = b;
        }

        const sign = motionSign(v, dir);
        if (inPowerOff(c, x, sign)) entered = true;

        force = appliedForce(c, x, v, dir);

        // Гипотеза ученика: без фактической силы скорость мгновенно обнуляется.
        if (model === MISCONCEPTION_MODEL_ID && force === 0) v = 0;

        const a = force / c.mass;

        let tau = remaining;
        let hit: number | null = null;
        for (const b of bounds)
        {
            const t = timeToReach(x, v, a, b);
            if (t !== null && t < tau)
            {
                tau = t;
                hit = b;
            }
        }
        if (goal.kind === 'stop' && a !== 0)
        {
            // Делим шаг в момент, когда |v| пересекает порог устойчивой остановки.
            for (const target of [goal.maxSpeed, -goal.maxSpeed])
            {
                const t = (target - v) / a;
                if (t > MIN_PART && t < tau)
                {
                    tau = t;
                    hit = null;
                }
            }
        }

        const xEnd = hit !== null ? hit : x + v * tau + 0.5 * a * tau * tau;
        const vEnd = v + a * tau;

        // Внутри части шага ни одна граница не пересекается, поэтому условие
        // остановки постоянно; проверяем его в середине интервала.
        if (goal.kind === 'stop')
        {
            const h = tau / 2;
            const xm = x + v * h + 0.5 * a * h * h;
            const vm = v + a * h;
            dwell = stopConditionHolds(goal, xm, vm) ? dwell + tau : 0;
        }

        if (goal.kind === 'cross' && outcome === null && hit === goal.x && v > 0)
        {
            if (!goal.afterPowerOff || entered) outcome = 'success';
        }

        x = xEnd;
        v = vEnd;
        remaining -= tau;

        if (outcome === null && (x < c.track.min || x > c.track.max ||
            (hit === c.track.min && v < 0) || (hit === c.track.max && v > 0)))
        {
            outcome = 'out_of_bounds';
        }
    }

    if (goal.kind === 'stop' && outcome === null && dwell >= goal.dwell - 1e-9)
    {
        outcome = 'success';
    }

    return {
        tick: s.tick + 1,
        x,
        v,
        force,
        requested: dir,
        dwell,
        enteredPowerOff: entered,
        outcome
    };
}
