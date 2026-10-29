import { describe, expect, it } from 'vitest';
import { ML_TASKS } from '../learning/mlTasks';
import { fitLine, fmtLoss, gdRun, gradient, mse, polyFit, polyMse } from './regression';

const fit = ML_TASKS['ml-fit'];
const descent = ML_TASKS['ml-descent'];
const overfit = ML_TASKS['ml-overfit'];
const forecast = ML_TASKS['ml-forecast'];

describe('прямая и ошибка MSE', () =>
{
    it('метод наименьших квадратов даёт минимум ошибки (проверено в numpy)', () =>
    {
        const best = fitLine(fit.data);
        expect(best.k).toBeCloseTo(1.4524, 3);
        expect(best.b).toBeCloseTo(1.0238, 3);
        expect(mse(best.k, best.b, fit.data)).toBeCloseTo(0.2131, 3);
        const g = gradient(best.k, best.b, fit.data);
        expect(Math.abs(g.dk)).toBeLessThan(1e-9);
        expect(Math.abs(g.db)).toBeLessThan(1e-9);
    });

    it('на сетке шагов 0,5 цель MSE ≤ 0,3 достигается только при k = 1,5 и b = 1', () =>
    {
        const ok: string[] = [];
        for (let k = fit.kRange[0]; k <= fit.kRange[1]; k += fit.kStep)
        {
            for (let b = fit.bRange[0]; b <= fit.bRange[1]; b += fit.bStep)
            {
                if (mse(k, b, fit.data) <= fit.maxLoss) ok.push(`${k};${b}`);
            }
        }
        expect(ok).toEqual(['1.5;1']);
        expect(mse(1.5, 1, fit.data)).toBeCloseTo(0.225, 6);
        expect(mse(0, 0, fit.data)).toBeCloseTo(14.35, 6);
    });
});

describe('градиентный спуск', () =>
{
    it('долгий спуск приходит к решению метода наименьших квадратов', () =>
    {
        const best = fitLine(fit.data);
        const run = gdRun(fit.data, 0.05, 2000);
        expect(run.diverged).toBe(false);
        expect(run.final.k).toBeCloseTo(best.k, 6);
        expect(run.final.b).toBeCloseTo(best.b, 6);
    });

    it('опыт «Спуск по склону»: маленький шаг не успевает, средние успевают, большой расходится', () =>
    {
        const out = descent.etas.map(eta => gdRun(descent.data, eta, descent.steps));
        const [slow, mid, zig, big] = out;
        expect(slow.diverged).toBe(false);
        expect(slow.final.loss).toBeGreaterThan(descent.maxLoss);
        expect(mid.final.loss).toBeLessThanOrEqual(descent.maxLoss);
        expect(zig.final.loss).toBeLessThanOrEqual(descent.maxLoss);
        expect(big.diverged).toBe(true);
        // При η = 0,15 ошибка падает не монотонно по k: спуск идёт зигзагом.
        const ks = zig.path.slice(0, 6).map(p => p.k);
        expect(ks.some((k, i) => i > 1 && Math.sign(k - ks[i - 1]) !== Math.sign(ks[i - 1] - ks[i - 2]))).toBe(true);
    });

    it('перенос: шаг 0,15 расходится на замерах платформы, 0,002 не доучивается', () =>
    {
        const out = forecast.etas.map(eta => gdRun(forecast.data, eta, forecast.steps));
        const [tiny, mid, fast, big] = out;
        expect(tiny.diverged).toBe(false);
        expect(tiny.final.loss).toBeGreaterThan(forecast.maxLoss);
        for (const r of [mid, fast])
        {
            expect(r.final.loss).toBeLessThanOrEqual(forecast.maxLoss);
            expect(r.final.k).toBeCloseTo(2, 1);
            expect(Math.abs(r.final.k * 8 + r.final.b - 17)).toBeLessThan(0.1);
        }
        expect(big.diverged).toBe(true);
        expect(big.path.length).toBeLessThan(forecast.steps);
    });
});

describe('переобучение', () =>
{
    // Значения посчитаны numpy.polyfit на тех же точках (x / 3).
    const expected: [number, number, number][] = [
        [1, 2.3061, 2.3086],
        [2, 0.1477, 0.1122],
        [3, 0.0536, 0.4924],
        [4, 0.0531, 0.5372],
        [5, 0.0444, 0.9612],
        [6, 0.0357, 2.6057],
        [7, 0, 10.2741]
    ];

    it('ошибки на обучении и проверке совпадают с эталоном', () =>
    {
        for (const [d, tr, te] of expected)
        {
            const c = polyFit(overfit.data, d, overfit.scale);
            expect(polyMse(c, overfit.data, overfit.scale)).toBeCloseTo(tr, 3);
            expect(polyMse(c, overfit.test!, overfit.scale)).toBeCloseTo(te, 2);
        }
    });

    it('ошибка на обучении падает со степенью, а цель на проверке проходит только степень 2', () =>
    {
        const train = expected.map(([d]) => polyMse(polyFit(overfit.data, d, overfit.scale), overfit.data, overfit.scale));
        for (let i = 1; i < train.length; i++) expect(train[i]).toBeLessThanOrEqual(train[i - 1] + 1e-9);
        const pass = expected.filter(([d]) => polyMse(polyFit(overfit.data, d, overfit.scale), overfit.test!, overfit.scale) <= overfit.maxLoss).map(([d]) => d);
        expect(pass).toEqual([2]);
    });
});

describe('подписи ошибки', () =>
{
    it('числа по-русски, огромные — словами', () =>
    {
        expect(fmtLoss(0.2131)).toBe('0,213');
        expect(fmtLoss(14.35)).toBe('14,35');
        expect(fmtLoss(0)).toBe('0');
        expect(fmtLoss(2e6)).toBe('больше миллиона');
    });
});
