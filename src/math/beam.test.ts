import { describe, expect, it } from 'vitest';
import { MATH_TASK_ORDER, MATH_TASKS } from '../learning/mathTasks';
import { clipLine, describeMiss, evaluateShot, fmt, lineFormula, lineThrough, snap } from './beam';

describe('луч обсерватории: прямая y = kx + b', () =>
{
    it('у каждого задания ответ проходит через все звёзды, а старт — нет', () =>
    {
        for (const id of MATH_TASK_ORDER)
        {
            const t = MATH_TASKS[id];
            expect(evaluateShot(t.answer.k, t.answer.b, t.targets).all).toBe(true);
            expect(evaluateShot(t.start.k, t.start.b, t.targets).all).toBe(false);
        }
    });

    it('ответы лежат на сетке шагов и в допустимых пределах — их можно выставить кнопками', () =>
    {
        for (const id of MATH_TASK_ORDER)
        {
            const t = MATH_TASKS[id];
            expect(snap(t.answer.k, t.kStep, ...t.kRange)).toBe(t.answer.k);
            expect(snap(t.answer.b, t.bStep, ...t.bRange)).toBe(t.answer.b);
            expect(snap(t.start.k, t.kStep, ...t.kRange)).toBe(t.start.k);
        }
    });

    it('прямая через две точки совпадает с ответом', () =>
    {
        expect(lineThrough({ x: 0, y: 1 }, { x: 2, y: 5 })).toEqual({ k: 2, b: 1 });
        expect(lineThrough({ x: -2, y: 4 }, { x: 2, y: -2 })).toEqual({ k: -1.5, b: 1 });
        expect(lineThrough({ x: 0, y: -2 }, { x: 3, y: 4 })).toEqual({ k: 2, b: -2 });
    });

    it('промах описывается со знаком: луч выше или ниже звезды', () =>
    {
        const r = evaluateShot(2, 0, [{ x: 0, y: 1 }, { x: 2, y: 5 }]);
        expect(r.hits).toEqual([false, false]);
        expect(r.misses.map(m => m.dy)).toEqual([-1, -1]);
        expect(describeMiss(-1, { x: 0, y: 1 })).toContain('ниже');
        expect(describeMiss(2, { x: 2, y: 5 })).toContain('выше');
    });

    it('параллельный старому луч имеет тот же k', () =>
    {
        const t = MATH_TASKS['beam-shift'];
        expect(t.answer.k).toBe(t.ghost!.k);
        expect(t.answer.b).not.toBe(t.ghost!.b);
    });

    it('в задаче переноса угловой коэффициент равен скорости платформы', () =>
    {
        const t = MATH_TASKS['beam-speed'];
        const [a, , c] = t.targets;
        expect((c.y - a.y) / (c.x - a.x)).toBe(2);
        expect(t.answer.k).toBe(2);
    });

    it('формула записывается со знаками по-русски', () =>
    {
        expect(lineFormula(2, 1)).toBe('y = 2x + 1');
        expect(lineFormula(-1.5, 1)).toBe('y = −1,5x + 1');
        expect(lineFormula(2, -2)).toBe('y = 2x − 2');
        expect(lineFormula(1, 0)).toBe('y = x');
        expect(lineFormula(-1, 0)).toBe('y = −x');
        expect(lineFormula(0, 3)).toBe('y = 3');
        expect(lineFormula(0, 0)).toBe('y = 0');
        expect(lineFormula(2, 1, { x: 't', y: 'x' })).toBe('x = 2t + 1');
        expect(fmt(-0.5)).toBe('−0,5');
    });

    it('отрезок луча обрезается границами экрана', () =>
    {
        const v = { xMin: -4, xMax: 4, yMin: -4, yMax: 8 };
        const seg = clipLine(2, 1, v)!;
        expect(seg[0].y).toBeCloseTo(-4);
        expect(seg[1].y).toBeCloseTo(8);
        expect(clipLine(0, 20, v)).toBeNull();
        const flat = clipLine(0, 2, v)!;
        expect(flat[0]).toEqual({ x: -4, y: 2 });
        expect(flat[1]).toEqual({ x: 4, y: 2 });
    });
});
