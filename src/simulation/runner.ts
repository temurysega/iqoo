import { initialState, step } from './physics';
import {
    Conditions,
    Direction,
    DT,
    Goal,
    InputEvent,
    ModelId,
    Sample,
    SimState
} from './types';

/** Если кадр задержался сильнее или нужно больше шагов, ставим техническую паузу. */
export const MAX_FRAME_SECONDS = 0.25;
export const MAX_STEPS_PER_FRAME = 30;
/** Частота записи точек для графиков: каждые 4 шага = 30 Гц. */
export const SAMPLE_EVERY = 4;
const MAX_SAMPLES = 40000;

export interface RunnerOptions
{
    conditions: Conditions;
    goal: Goal;
    model: ModelId;
    /** Заранее записанные команды (повтор манёвра или программа импульсов). */
    schedule?: InputEvent[];
    /** Восстановление с контрольной точки. */
    restore?: { state: SimState; inputLog: InputEvent[] };
}

export type AdvanceResult = 'ok' | 'technical_pause';

/**
 * Накопитель времени: переводит время кадра в целое число фиксированных шагов.
 * Состояние для отрисовки интерполируется между двумя последними шагами.
 */
export class SimRunner
{
    readonly conditions: Conditions;
    readonly goal: Goal;
    readonly model: ModelId;
    readonly schedule: InputEvent[] | null;

    state: SimState;
    prev: SimState;
    inputLog: InputEvent[] = [];
    samples: Sample[] = [];

    private requested: Direction = 0;
    private accumulator = 0;
    private scheduleIndex = 0;

    constructor (opts: RunnerOptions)
    {
        this.conditions = opts.conditions;
        this.goal = opts.goal;
        this.model = opts.model;
        this.schedule = opts.schedule ? [...opts.schedule].sort((a, b) => a.tick - b.tick) : null;

        if (opts.restore)
        {
            this.state = { ...opts.restore.state };
            this.inputLog = opts.restore.inputLog.map(e => ({ ...e }));
            // После восстановления ввод очищен: двигатели выключены.
            this.requested = 0;
            if (this.schedule)
            {
                while (this.scheduleIndex < this.schedule.length && this.schedule[this.scheduleIndex].tick < this.state.tick)
                {
                    this.requested = this.schedule[this.scheduleIndex].dir;
                    this.scheduleIndex++;
                }
            }
        }
        else
        {
            this.state = initialState(opts.conditions);
        }
        this.prev = { ...this.state };
        this.pushSample(this.state);
    }

    get time (): number
    {
        return this.state.tick * DT;
    }

    get direction (): Direction
    {
        return this.requested;
    }

    get isScheduled (): boolean
    {
        return this.schedule !== null;
    }

    /** Последний шаг с командой в расписании (для длительности повтора). */
    get scheduleEndTick (): number
    {
        if (!this.schedule || this.schedule.length === 0) return 0;
        return this.schedule[this.schedule.length - 1].tick;
    }

    /** Новое направление начинает действовать с ближайшего шага. */
    setDirection (dir: Direction): void
    {
        if (this.schedule) return;
        if (dir === this.requested) return;
        this.requested = dir;
        const tick = this.state.tick;
        const last = this.inputLog[this.inputLog.length - 1];
        if (last && last.tick === tick) last.dir = dir;
        else this.inputLog.push({ tick, dir });
    }

    /** Один фиксированный шаг вне зависимости от времени кадра. */
    stepOnce (): void
    {
        if (this.schedule)
        {
            while (this.scheduleIndex < this.schedule.length && this.schedule[this.scheduleIndex].tick <= this.state.tick)
            {
                const ev = this.schedule[this.scheduleIndex];
                this.requested = ev.dir;
                const last = this.inputLog[this.inputLog.length - 1];
                if (!last || last.dir !== ev.dir) this.inputLog.push({ tick: this.state.tick, dir: ev.dir });
                this.scheduleIndex++;
            }
        }
        this.prev = this.state;
        this.state = step(this.state, this.requested, this.conditions, this.goal, this.model);
        if (this.state.tick % SAMPLE_EVERY === 0) this.pushSample(this.state);
    }

    /**
     * Продвигает физику на время кадра. Время рендера не используется как шаг:
     * выполняется целое число шагов DT, остаток копится.
     */
    advance (seconds: number, stopWhen?: (s: SimState) => boolean): AdvanceResult
    {
        if (seconds > MAX_FRAME_SECONDS) return 'technical_pause';
        this.accumulator += Math.max(0, seconds);
        const steps = Math.floor(this.accumulator / DT + 1e-9);
        if (steps > MAX_STEPS_PER_FRAME)
        {
            this.accumulator = 0;
            return 'technical_pause';
        }
        for (let i = 0; i < steps; i++)
        {
            this.stepOnce();
            this.accumulator -= DT;
            if (stopWhen && stopWhen(this.state))
            {
                this.accumulator = 0;
                break;
            }
        }
        if (this.accumulator < 0) this.accumulator = 0;
        return 'ok';
    }

    /** Доля шага для интерполяции отрисовки, 0..1. */
    get alpha (): number
    {
        return Math.min(1, Math.max(0, this.accumulator / DT));
    }

    /** Сброс накопителя после паузы: никакого «догоняющего» расчёта. */
    clearAccumulator (): void
    {
        this.accumulator = 0;
    }

    renderX (): number
    {
        const a = this.alpha;
        return this.prev.x + (this.state.x - this.prev.x) * a;
    }

    renderV (): number
    {
        const a = this.alpha;
        return this.prev.v + (this.state.v - this.prev.v) * a;
    }

    private pushSample (s: SimState): void
    {
        if (this.samples.length >= MAX_SAMPLES) return;
        this.samples.push({ t: s.tick * DT, x: s.x, v: s.v, f: s.force });
    }
}

/** Прогон без рендера: используется в тестах, сравнениях и подсчёте итога повтора. */
export function simulate (opts: RunnerOptions & { ticks: number; stopOnOutcome?: boolean }): SimRunner
{
    const r = new SimRunner(opts);
    for (let i = 0; i < opts.ticks; i++)
    {
        r.stepOnce();
        if (opts.stopOnOutcome && r.state.outcome !== null) break;
    }
    return r;
}

/** Программа импульсов (режим для тех, кому трудно удерживать кнопки) → расписание по шагам. */
export function programToSchedule (program: { dir: Direction; seconds: number }[]): InputEvent[]
{
    const out: InputEvent[] = [];
    let tick = 0;
    for (const p of program)
    {
        out.push({ tick, dir: p.dir });
        tick += Math.max(0, Math.round(p.seconds / DT));
    }
    out.push({ tick, dir: 0 });
    return out;
}
