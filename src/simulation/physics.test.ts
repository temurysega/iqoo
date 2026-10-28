import { describe, expect, it } from 'vitest';
import { TASKS } from '../learning/tasks';
import { initialState, step, timeToReach } from './physics';
import { programToSchedule, simulate, SimRunner } from './runner';
import { Conditions, DT, Goal, MISCONCEPTION_MODEL_ID, MODEL_VERSION } from './types';

// Контрольные проверки раздела 13: допуск 0,001 м и 0,001 м/с.
const TOL = 3; // toBeCloseTo(_, 3) → |Δ| < 0.0005

const open = (mass: number, force: number, x0: number, v0: number): Conditions => ({
    mass, force, x0, v0, track: { min: -1000, max: 1000 }, resistance: 0
});
const noGoal: Goal = { kind: 'cross', x: 999, afterPowerOff: false };

function seconds (s: number): number
{
    return Math.round(s / DT);
}

describe('физическое ядро: контрольные случаи', () =>
{
    it('F = 0, v = 2 м/с, t = 5 с → скорость 2 м/с, перемещение 10 м', () =>
    {
        const r = simulate({ conditions: open(2, 4, 0, 2), goal: noGoal, model: MODEL_VERSION, ticks: seconds(5) });
        expect(r.state.v).toBeCloseTo(2, TOL);
        expect(r.state.x - 0).toBeCloseTo(10, TOL);
    });

    it('m = 2 кг, F = 4 Н, 2 с → a = 2 м/с², x = 5 м, v = 4 м/с; затем −4 Н 2 с → x = 9 м, v = 0', () =>
    {
        const schedule = [{ tick: 0, dir: 1 as const }, { tick: seconds(2), dir: -1 as const }, { tick: seconds(4), dir: 0 as const }];
        const r = new SimRunner({ conditions: open(2, 4, 1, 0), goal: noGoal, model: MODEL_VERSION, schedule });
        for (let i = 0; i < seconds(2); i++) r.stepOnce();
        expect(r.state.x).toBeCloseTo(5, TOL);
        expect(r.state.v).toBeCloseTo(4, TOL);
        for (let i = 0; i < seconds(2); i++) r.stepOnce();
        expect(r.state.x).toBeCloseTo(9, TOL);
        expect(r.state.v).toBeCloseTo(0, TOL);
        // Без тяги положение сохраняется.
        for (let i = 0; i < seconds(3); i++) r.stepOnce();
        expect(r.state.x).toBeCloseTo(9, TOL);
    });

    it('та же последовательность при m = 4 кг → x = 5 м, v = 0', () =>
    {
        const schedule = [{ tick: 0, dir: 1 as const }, { tick: seconds(2), dir: -1 as const }, { tick: seconds(4), dir: 0 as const }];
        const r = simulate({ conditions: open(4, 4, 1, 0), goal: noGoal, model: MODEL_VERSION, schedule, ticks: seconds(6) });
        expect(r.state.x).toBeCloseTo(5, TOL);
        expect(r.state.v).toBeCloseTo(0, TOL);
    });

    it('корни уравнения движения находятся устойчиво', () =>
    {
        expect(timeToReach(1, 0, 2, 3)).toBeCloseTo(Math.SQRT2, 9);
        expect(timeToReach(3, 2 * Math.SQRT2, 0, 8)).toBeCloseTo(5 / (2 * Math.SQRT2), 9);
        expect(timeToReach(5, 0, 0, 8)).toBeNull();
        // Тормозим и не доезжаем до границы.
        expect(timeToReach(0, 1, -1, 1)).toBeNull();
    });
});

describe('задание 1: участок без питания', () =>
{
    const t = TASKS.unpowered;

    it('при непрерывной тяге линия 8 м пересекается примерно через 3,182 с', () =>
    {
        const r = simulate({ conditions: t.conditions, goal: t.goal, model: MODEL_VERSION, schedule: t.reference, ticks: seconds(10), stopOnOutcome: true });
        expect(r.state.outcome).toBe('success');
        expect(r.time).toBeGreaterThan(3.182 - DT);
        expect(r.time).toBeLessThan(3.182 + DT);
        // Внутри участка тяга не действовала даже на долю шага; после 8 м питание
        // снова есть, поэтому к концу шага скорость может вырасти не больше чем на a·DT.
        expect(r.state.v).toBeGreaterThanOrEqual(2 * Math.SQRT2 - 1e-9);
        expect(r.state.v).toBeLessThan(2 * Math.SQRT2 + 2 * DT);
    });

    it('скорость на участке без питания постоянна, фактическая сила записывается отдельно от запрошенной', () =>
    {
        const r = new SimRunner({ conditions: t.conditions, goal: t.goal, model: MODEL_VERSION, schedule: t.reference });
        let vAtEntry: number | null = null;
        while (r.state.outcome === null && r.state.tick < seconds(10))
        {
            r.stepOnce();
            if (r.state.x > 3.2 && r.state.x < 7.8)
            {
                if (vAtEntry === null) vAtEntry = r.state.v;
                expect(r.state.v).toBeCloseTo(vAtEntry, 9);
                expect(r.state.force).toBe(0);
                expect(r.state.requested).toBe(1);
            }
        }
        expect(vAtEntry).toBeCloseTo(2.828, 3);
    });

    it('гипотеза «без силы движение сразу прекращается» останавливает платформу у 3 м', () =>
    {
        const r = simulate({ conditions: t.conditions, goal: t.goal, model: MISCONCEPTION_MODEL_ID, schedule: t.reference, ticks: seconds(10) });
        expect(r.state.outcome).toBeNull();
        expect(r.state.x).toBeCloseTo(3, 6);
        expect(r.state.v).toBe(0);
    });
});

describe('задания 2 и 3: остановка у маяка', () =>
{
    const t2 = TASKS.lighthouse;
    const t3 = TASKS.cargo;

    it('эталон QA: +4 Н 2 с, −4 Н 2 с, 1 с покоя → успех в t = 5 с у x = 9 м', () =>
    {
        const r = simulate({ conditions: t2.conditions, goal: t2.goal, model: MODEL_VERSION, schedule: t2.reference, ticks: seconds(10), stopOnOutcome: true });
        expect(r.state.outcome).toBe('success');
        expect(r.state.x).toBeCloseTo(9, TOL);
        expect(Math.abs(r.state.v)).toBeLessThan(0.001);
        expect(r.time).toBeCloseTo(5, 1);
    });

    it('прежняя запись при m = 4 кг заканчивается около x = 5 м: недолёт из модели, а не заданный проигрыш', () =>
    {
        const r = simulate({ conditions: t3.conditions, goal: t3.goal, model: MODEL_VERSION, schedule: t2.reference, ticks: seconds(8) });
        expect(r.state.outcome).toBeNull();
        expect(r.state.x).toBeCloseTo(5, TOL);
        expect(r.state.v).toBeCloseTo(0, TOL);
    });

    it('симметричный манёвр ≈2,828 с + 2,828 с доводит тяжёлую платформу до маяка', () =>
    {
        const r = simulate({ conditions: t3.conditions, goal: t3.goal, model: MODEL_VERSION, schedule: t3.reference, ticks: seconds(12), stopOnOutcome: true });
        expect(r.state.outcome).toBe('success');
        expect(r.state.x).toBeGreaterThan(8.7);
        expect(r.state.x).toBeLessThan(9.3);
    });

    it('зона маяка не тормозит: при непрерывной тяге платформа уходит за участок', () =>
    {
        const r = simulate({ conditions: t2.conditions, goal: t2.goal, model: MODEL_VERSION, schedule: [{ tick: 0, dir: 1 }], ticks: seconds(10), stopOnOutcome: true });
        expect(r.state.outcome).toBe('out_of_bounds');
        expect(r.state.x).toBeGreaterThanOrEqual(12);
        expect(r.state.x).toBeLessThan(12 + r.state.v * DT + 1e-9);
    });

    it('счётчик устойчивой остановки сбрасывается при выходе из зоны', () =>
    {
        // Тормозим не до нуля: платформа медленно проезжает зону со скоростью > 0,1 м/с.
        const schedule = [{ tick: 0, dir: 1 as const }, { tick: seconds(2), dir: -1 as const }, { tick: seconds(1.9) + seconds(2), dir: 0 as const }];
        const r = simulate({ conditions: t2.conditions, goal: t2.goal, model: MODEL_VERSION, schedule, ticks: seconds(9) });
        expect(r.state.outcome).not.toBe('success');
        expect(r.state.dwell).toBe(0);
    });
});

describe('задача переноса', () =>
{
    it('контрольный манёвр по √6 ≈ 2,449 с разгона и торможения останавливает аппарат у 7 м', () =>
    {
        const t = TASKS.rescue;
        const r = simulate({ conditions: t.conditions, goal: t.goal, model: MODEL_VERSION, schedule: t.reference, ticks: seconds(12), stopOnOutcome: true });
        expect(r.state.outcome).toBe('success');
        expect(Math.abs(r.state.x - 7)).toBeLessThan(0.3);
    });
});

describe('накопитель времени и повтор', () =>
{
    const t = TASKS.lighthouse;

    it('одинаковый результат при рендере 30, 60 и 120 кадров/с', () =>
    {
        const finals = [30, 60, 120].map(fps =>
        {
            const r = new SimRunner({ conditions: t.conditions, goal: t.goal, model: MODEL_VERSION, schedule: t.reference });
            while (r.state.tick < seconds(6)) r.advance(1 / fps);
            while (r.state.tick > seconds(6)) break;
            return r;
        });
        const at = (r: SimRunner, tick: number) => r.samples.find(s => Math.round(s.t / DT) === tick)!;
        const tick = seconds(5);
        for (const r of finals.slice(1))
        {
            expect(at(r, tick).x).toBe(at(finals[0], tick).x);
            expect(at(r, tick).v).toBe(at(finals[0], tick).v);
        }
    });

    it('техническая пауза при задержке кадра больше 250 мс; время не проглатывается', () =>
    {
        const r = new SimRunner({ conditions: t.conditions, goal: t.goal, model: MODEL_VERSION });
        expect(r.advance(0.3)).toBe('technical_pause');
        expect(r.state.tick).toBe(0);
        expect(r.advance(1 / 60)).toBe('ok');
        expect(r.state.tick).toBe(2);
    });

    it('записанное управление воспроизводит ту же траекторию', () =>
    {
        const manual = new SimRunner({ conditions: t.conditions, goal: t.goal, model: MODEL_VERSION });
        for (let i = 0; i < seconds(6); i++)
        {
            if (i === 0) manual.setDirection(1);
            if (i === 250) manual.setDirection(-1);
            if (i === 490) manual.setDirection(0);
            manual.stepOnce();
        }
        const replay = simulate({ conditions: t.conditions, goal: t.goal, model: MODEL_VERSION, schedule: manual.inputLog, ticks: seconds(6) });
        expect(replay.state.x).toBe(manual.state.x);
        expect(replay.state.v).toBe(manual.state.v);
        expect(replay.inputLog).toEqual(manual.inputLog);
    });

    it('программа импульсов переводится в расписание по шагам', () =>
    {
        expect(programToSchedule([{ dir: 1, seconds: 2 }, { dir: -1, seconds: 2 }])).toEqual([
            { tick: 0, dir: 1 }, { tick: 240, dir: -1 }, { tick: 480, dir: 0 }
        ]);
    });

    it('шаг — чистая функция: исходное состояние не меняется', () =>
    {
        const s0 = initialState(t.conditions);
        const copy = { ...s0 };
        step(s0, 1, t.conditions, t.goal, MODEL_VERSION);
        expect(s0).toEqual(copy);
    });
});
