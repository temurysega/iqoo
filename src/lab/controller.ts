import { setState, showToast } from '../app/store';
import { sound } from '../game/sound';
import { Hint, STORY_TASKS, TASKS, TaskDef, TaskId } from '../learning/tasks';
import { TopicId } from '../learning/topics';
import { emit, PauseReason } from '../shared/events';
import {
    Attempt,
    AttemptKind,
    AttemptOutcome,
    AttemptResult,
    Experiment,
    LearningEvent,
    uid
} from '../shared/model';
import { programToSchedule, simulate, SimRunner } from '../simulation/runner';
import {
    Direction,
    DT,
    InputEvent,
    MISCONCEPTION_MODEL_ID,
    MODEL_VERSION,
    Sample,
    SimState
} from '../simulation/types';
import {
    addEvents,
    attemptsForTask,
    findRecoverable,
    makeEvent,
    putAttempt,
    saveExperimentWithBlock,
    updateProgress
} from '../storage/repo';

// Жизненный цикл попытки: готова → прогноз → выполняется → пауза или завершена →
// объяснение → сохранена. Физику считает только SimRunner; сцена её лишь рисует.

export type LabPhase = 'idle' | 'prediction' | 'ready' | 'running' | 'paused' | 'finished' | 'saved';
export type Reveal = NonNullable<Hint['reveal']>;

export interface ProgramStep
{
    id: string;
    dir: Direction;
    seconds: number;
}

export interface Trace
{
    samples: Sample[];
    inputLog: InputEvent[];
}

export interface LabSnapshot
{
    version: number;
    taskId: TaskId | null;
    kind: AttemptKind;
    phase: LabPhase;
    pauseReason: PauseReason | null;
    attemptId: string | null;
    t: number;
    x: number;
    v: number;
    force: number;
    requested: Direction;
    dwell: number;
    /** Тяга запрошена, но питания нет. */
    powerCut: boolean;
    hintLevel: 0 | 1 | 2 | 3;
    reveals: Reveal[];
    arrows: boolean;
    result: AttemptResult | null;
    failures: number;
    recovered: boolean;
    replay: { label: string; authorExample: boolean; sourceX: number | null } | null;
    compare: { hypothesis: string; x: number; v: number } | null;
    savedExperimentId: string | null;
    saving: boolean;
    held: { left: boolean; right: boolean };
}

/** Через сколько физического времени сохраняется контрольная точка. */
const CHECKPOINT_TICKS = Math.round(2 / DT);
const UI_THROTTLE_MS = 80;
const COAST_SECONDS = 3;
const MAX_STORED_SAMPLES = 1500;

function thin (samples: Sample[]): Sample[]
{
    if (samples.length <= MAX_STORED_SAMPLES) return samples.slice();
    const k = Math.ceil(samples.length / MAX_STORED_SAMPLES);
    return samples.filter((_, i) => i % k === 0 || i === samples.length - 1);
}

function fmt (n: number, d = 1): string
{
    return n.toFixed(d).replace('.', ',');
}

export function describeResult (task: TaskDef, kind: AttemptKind, r: AttemptResult, hintCount: number): string
{
    const parts: string[] = [];
    if (r.outcome === 'success') parts.push(task.goal.kind === 'cross' ? `Линия ${fmt(task.goal.x, 0)} м пересечена за ${fmt(r.t, 2)} с` : `Устойчивая остановка у x = ${fmt(r.x, 2)} м за ${fmt(r.t, 1)} с`);
    if (r.outcome === 'out_of_bounds') parts.push(`Выход за участок на x = ${fmt(r.x)} м через ${fmt(r.t)} с`);
    if (r.outcome === 'replay_end') parts.push(`Запись закончилась: x = ${fmt(r.x, 2)} м, v = ${fmt(r.v, 2)} м/с`);
    if (r.outcome === 'aborted') parts.push(`Попытка прервана на x = ${fmt(r.x)} м`);
    parts.push(`m = ${task.conditions.mass} кг, F = ±${task.conditions.force} Н, без сопротивления`);
    if (kind === 'program') parts.push('программа импульсов');
    if (kind === 'replay') parts.push('повтор записи');
    parts.push(hintCount > 0 ? `подсказок: ${hintCount}` : 'без подсказок');
    return parts.join('; ');
}

class LabController
{
    private listeners = new Set<() => void>();
    private snap: LabSnapshot = this.emptySnapshot();

    private task: TaskDef | null = null;
    private kind: AttemptKind = 'manual';
    private phase: LabPhase = 'idle';
    private pauseReason: PauseReason | null = null;
    private runner: SimRunner | null = null;
    private hypRunner: SimRunner | null = null;
    private attempt: Attempt | null = null;
    private lastTime = 0;
    private lastNotify = 0;
    private lastCheckpointTick = 0;
    private coastUntil = 0;
    private hintLevel: 0 | 1 | 2 | 3 = 0;
    private reveals = new Set<Reveal>();
    private arrowsOn = false;
    private failures = 0;
    private predictionAsked = false;
    private savedExperimentId: string | null = null;
    private saving = false;
    private held = { left: new Set<string>(), right: new Set<string>() };
    private stopTick: number | null = null;
    private replayInfo: LabSnapshot['replay'] = null;
    private hypothesis = '';

    /** След прошлой неудачной попытки: траектория и моменты смены тяги. */
    trace: Trace | null = null;
    /** Призрак для сравнения: исходная запись при прежней массе. */
    ghost: Sample[] | null = null;

    // ---------- подписка для React ----------

    subscribe = (l: () => void): (() => void) =>
    {
        this.listeners.add(l);
        return () => { this.listeners.delete(l); };
    };

    getSnapshot = (): LabSnapshot => this.snap;

    private notify (force = true): void
    {
        const now = performance.now();
        if (!force && now - this.lastNotify < UI_THROTTLE_MS) return;
        this.lastNotify = now;
        this.snap = this.buildSnapshot();
        for (const l of this.listeners) l();
    }

    private emptySnapshot (): LabSnapshot
    {
        return {
            version: 0, taskId: null, kind: 'manual', phase: 'idle', pauseReason: null, attemptId: null,
            t: 0, x: 0, v: 0, force: 0, requested: 0, dwell: 0, powerCut: false, hintLevel: 0, reveals: [],
            arrows: false, result: null, failures: 0, recovered: false, replay: null, compare: null,
            savedExperimentId: null, saving: false, held: { left: false, right: false }
        };
    }

    private buildSnapshot (): LabSnapshot
    {
        const r = this.runner;
        const s = r?.state;
        return {
            version: this.snap.version + 1,
            taskId: this.task?.id ?? null,
            kind: this.kind,
            phase: this.phase,
            pauseReason: this.pauseReason,
            attemptId: this.attempt?.id ?? null,
            t: r ? r.time : 0,
            x: s?.x ?? 0,
            v: s?.v ?? 0,
            force: s?.force ?? 0,
            requested: r?.direction ?? 0,
            dwell: s?.dwell ?? 0,
            powerCut: !!s && r!.direction !== 0 && s.force === 0 && this.phase === 'running',
            hintLevel: this.hintLevel,
            reveals: [...this.reveals],
            arrows: this.arrowsOn,
            result: this.attempt?.result ?? null,
            failures: this.failures,
            recovered: this.attempt?.recovered ?? false,
            replay: this.replayInfo,
            compare: this.hypRunner ? { hypothesis: this.hypothesis, x: this.hypRunner.state.x, v: this.hypRunner.state.v } : null,
            savedExperimentId: this.savedExperimentId,
            saving: this.saving,
            held: { left: this.held.left.size > 0, right: this.held.right.size > 0 }
        };
    }

    // ---------- доступ для сцены ----------

    get currentTask (): TaskDef | null
    {
        return this.task;
    }

    get currentRunner (): SimRunner | null
    {
        return this.runner;
    }

    get hypothesisRunner (): SimRunner | null
    {
        return this.hypRunner;
    }

    get currentKind (): AttemptKind
    {
        return this.kind;
    }

    get currentPhase (): LabPhase
    {
        return this.phase;
    }

    get arrowsVisible (): boolean
    {
        return this.arrowsOn;
    }

    hasReveal (r: Reveal): boolean
    {
        return this.reveals.has(r);
    }

    // ---------- открытие задания ----------

    async openTask (taskId: TaskId, opts: { sourceExperimentId?: string | null } = {}): Promise<void>
    {
        this.suspend('mode');
        // Возврат к той же попытке в этой сессии: продолжаем с точного состояния в памяти.
        if (!opts.sourceExperimentId && this.task?.id === taskId && this.kind === 'manual' && this.attempt && this.attempt.endedAt === null &&
            (this.phase === 'paused' || this.phase === 'ready' || this.phase === 'prediction'))
        {
            emit('lab:layout', { taskId });
            this.notify();
            return;
        }
        const task = TASKS[taskId];
        this.task = task;
        this.hintLevel = 0;
        this.reveals.clear();
        this.failures = 0;
        this.trace = null;
        this.ghost = null;
        this.predictionAsked = false;
        this.hypRunner = null;
        this.replayInfo = null;

        const recoverable = await findRecoverable(taskId);
        if (recoverable && recoverable.kind === 'manual' && recoverable.checkpoint)
        {
            this.kind = 'manual';
            this.runner = new SimRunner({
                conditions: recoverable.conditions,
                goal: recoverable.goal,
                model: MODEL_VERSION,
                restore: { state: recoverable.checkpoint.state, inputLog: recoverable.inputLog }
            });
            this.attempt = { ...recoverable, recovered: true, status: 'paused' };
            this.arrowsOn = recoverable.arrowsShown;
            this.phase = 'paused';
            this.pauseReason = 'recovered';
            this.predictionAsked = true;
            this.savedExperimentId = null;
            this.lastCheckpointTick = this.runner.state.tick;
            void putAttempt(this.attempt);
            emit('lab:layout', { taskId });
            this.notify();
            return;
        }
        if (recoverable)
        {
            // Повторы и программы короткие: незавершённые просто закрываем как прерванные.
            void putAttempt({ ...recoverable, status: 'aborted', endedAt: Date.now(), result: recoverable.result ?? { outcome: 'aborted', tick: recoverable.checkpoint?.state.tick ?? 0, t: 0, x: recoverable.checkpoint?.state.x ?? recoverable.conditions.x0, v: 0 } });
        }

        this.newManualAttempt(opts.sourceExperimentId ?? null);
        this.phase = 'prediction';
        emit('lab:layout', { taskId });
        this.notify();
    }

    private newAttemptRecord (kind: AttemptKind, extra: Partial<Attempt> = {}): Attempt
    {
        const task = this.task!;
        return {
            id: uid(),
            taskId: task.id,
            modelVersion: MODEL_VERSION,
            kind,
            conditions: task.conditions,
            goal: task.goal,
            prediction: null,
            inputLog: [],
            checkpoint: null,
            result: null,
            hintIds: this.task ? this.visibleHintIds() : [],
            arrowsShown: this.arrowsOn,
            status: 'ready',
            recovered: false,
            replayOfAttemptId: null,
            sourceExperimentId: null,
            samples: [],
            compare: null,
            startedAt: Date.now(),
            endedAt: null,
            ...extra
        };
    }

    private visibleHintIds (): string[]
    {
        const task = this.task!;
        const ids = task.hints.filter(h => h.level <= this.hintLevel).map(h => h.id);
        if (task.isTransfer && this.arrowsOn && !task.arrowsByDefault.velocity) ids.push(`${task.id}-arrows`);
        return ids;
    }

    private newManualAttempt (sourceExperimentId: string | null): void
    {
        const task = this.task!;
        this.kind = 'manual';
        this.hypRunner = null;
        this.replayInfo = null;
        this.stopTick = null;
        this.runner = new SimRunner({ conditions: task.conditions, goal: task.goal, model: MODEL_VERSION });
        if (!this.predictionAsked) this.arrowsOn = this.reveals.has('arrows') || this.reveals.has('reverse');
        this.attempt = this.newAttemptRecord('manual', { sourceExperimentId });
        this.savedExperimentId = null;
        this.pauseReason = null;
        this.lastCheckpointTick = 0;
        this.coastUntil = 0;
        this.clearInput();
    }

    // ---------- прогноз ----------

    recordPrediction (optionId: string | null, text: string): void
    {
        if (!this.attempt || !this.task || this.phase !== 'prediction') return;
        const opt = this.task.prediction.options.find(o => o.id === optionId);
        this.attempt.prediction = { optionId, text: text.trim() || opt?.text || '', at: Date.now() };
        void addEvents([makeEvent({
            type: 'prediction_recorded', taskId: this.task.id, attemptId: this.attempt.id, experimentId: null,
            topicIds: this.task.topicIds, data: { optionId }
        })]);
        this.predictionAsked = true;
        this.phase = 'ready';
        void putAttempt(this.attempt);
        this.notify();
    }

    skipPrediction (): void
    {
        if (this.phase !== 'prediction') return;
        this.predictionAsked = true;
        this.phase = 'ready';
        this.notify();
    }

    // ---------- ввод ----------

    /** Удерживаемые кнопки и клавиши. Оба направления сразу дают нулевую тягу. */
    press (dir: -1 | 1, source: string): void
    {
        (dir < 0 ? this.held.left : this.held.right).add(source);
        this.applyHeld();
    }

    release (dir: -1 | 1, source: string): void
    {
        (dir < 0 ? this.held.left : this.held.right).delete(source);
        this.applyHeld();
    }

    releaseSource (source: string): void
    {
        this.held.left.delete(source);
        this.held.right.delete(source);
        this.applyHeld();
    }

    /** Уход указателя, pointercancel, потеря фокуса и открытие заметки очищают ввод. */
    clearInput (): void
    {
        const had = this.held.left.size + this.held.right.size > 0;
        this.held.left.clear();
        this.held.right.clear();
        if (this.runner && !this.runner.isScheduled) this.runner.setDirection(0);
        if (had) this.notify();
    }

    private heldDirection (): Direction
    {
        return ((this.held.right.size > 0 ? 1 : 0) - (this.held.left.size > 0 ? 1 : 0)) as Direction;
    }

    private applyHeld (): void
    {
        const r = this.runner;
        if (!r || r.isScheduled || this.kind !== 'manual')
        {
            this.notify();
            return;
        }
        const dir = this.heldDirection();
        if (this.phase === 'ready' && dir !== 0) this.start();
        if (this.phase !== 'running')
        {
            this.notify();
            return;
        }
        // Сначала досчитываем физику до момента нажатия, затем меняем тягу на границе шага.
        this.advanceTo(performance.now());
        if (this.phase !== 'running') return;
        if (dir !== r.direction)
        {
            r.setDirection(dir);
            emit('input:change', { attemptId: this.attempt!.id, tick: r.state.tick, direction: dir });
        }
        this.notify();
    }

    // ---------- запуск, пауза, сброс ----------

    private start (): void
    {
        if (!this.runner || !this.attempt || !this.task) return;
        this.phase = 'running';
        this.pauseReason = null;
        this.lastTime = performance.now();
        this.runner.clearAccumulator();
        this.attempt.status = 'running';
        this.attempt.startedAt = Date.now();
        this.attempt.arrowsShown = this.attempt.arrowsShown || this.arrowsOn;
        void putAttempt(this.attempt);
        emit('attempt:start', { attemptId: this.attempt.id, taskId: this.task.id, modelVersion: MODEL_VERSION, initialState: this.runner.state });
        this.notify();
    }

    /** Кнопка «Запустить» для записей: повтора, программы, сравнения. */
    runScheduled (): void
    {
        if (this.phase !== 'ready' || !this.runner?.isScheduled) return;
        this.start();
    }

    pause (reason: PauseReason): void
    {
        if (this.phase !== 'running') return;
        this.advanceTo(performance.now());
        if (this.phase !== 'running') return;
        this.phase = 'paused';
        this.pauseReason = reason;
        this.clearInput();
        if (this.attempt)
        {
            this.attempt.status = 'paused';
            this.saveCheckpoint();
            emit('attempt:paused', { attemptId: this.attempt.id, reason });
        }
        this.notify();
    }

    resume (): void
    {
        if (this.phase !== 'paused') return;
        this.phase = 'running';
        this.pauseReason = null;
        this.lastTime = performance.now();
        this.runner?.clearAccumulator();
        if (this.attempt) this.attempt.status = 'running';
        this.notify();
    }

    togglePause (): void
    {
        if (this.phase === 'running') this.pause('user');
        else if (this.phase === 'paused') this.resume();
    }

    /** Переход в другой режим или на карту: пауза и немедленная запись. */
    suspend (reason: PauseReason): void
    {
        this.clearInput();
        if (this.phase === 'running') this.pause(reason);
        else if (this.attempt && this.phase === 'paused') this.saveCheckpoint();
    }

    /** Сброс закрывает текущую попытку как прерванную и создаёт новую. */
    reset (): void
    {
        if (!this.task) return;
        const r = this.runner;
        const a = this.attempt;
        const moved = !!r && r.state.tick > 0;
        if (a && r && moved && (this.phase === 'running' || this.phase === 'paused'))
        {
            this.closeAttempt('aborted');
            this.failures++;
            this.trace = { samples: r.samples.slice(), inputLog: r.inputLog.slice() };
        }
        else if (a && r && this.phase === 'finished' && a.result?.outcome === 'out_of_bounds')
        {
            this.trace = { samples: r.samples.slice(), inputLog: r.inputLog.slice() };
        }
        this.newManualAttempt(null);
        this.phase = 'ready';
        this.notify();
    }

    // ---------- подсказки и стрелки ----------

    nextHint (): Hint | null
    {
        if (!this.task || this.hintLevel >= 3) return null;
        this.hintLevel = (this.hintLevel + 1) as 1 | 2 | 3;
        const hint = this.task.hints[this.hintLevel - 1];
        if (hint.reveal) this.reveals.add(hint.reveal);
        if (hint.reveal === 'arrows' || hint.reveal === 'reverse') this.arrowsOn = true;
        if (this.attempt && !this.attempt.hintIds.includes(hint.id))
        {
            this.attempt.hintIds.push(hint.id);
            this.attempt.arrowsShown = this.attempt.arrowsShown || this.arrowsOn;
        }
        void addEvents([makeEvent({ type: 'hint_used', taskId: this.task.id, attemptId: this.attempt?.id ?? null, experimentId: null, topicIds: [], data: { hintId: hint.id, level: hint.level } })]);
        sound.tap();
        this.notify();
        return hint;
    }

    currentHints (): Hint[]
    {
        return this.task ? this.task.hints.filter(h => h.level <= this.hintLevel) : [];
    }

    toggleArrows (): void
    {
        this.arrowsOn = !this.arrowsOn;
        if (this.attempt && this.arrowsOn)
        {
            this.attempt.arrowsShown = true;
            // В задаче переноса включённые стрелки записываются как подсказка.
            if (this.task?.isTransfer)
            {
                const id = `${this.task.id}-arrows`;
                if (!this.attempt.hintIds.includes(id)) this.attempt.hintIds.push(id);
            }
        }
        this.notify();
    }

    // ---------- повтор манёвра (задание 3) ----------

    async startReplay (): Promise<void>
    {
        if (!this.task) return;
        this.suspend('user');
        const source = (await attemptsForTask('lighthouse')).find(a => a.result?.outcome === 'success' && (a.kind === 'manual' || a.kind === 'program'));
        const lighthouse = TASKS.lighthouse;
        const schedule = source ? source.inputLog : lighthouse.reference;
        const sourceRun = simulate({ conditions: lighthouse.conditions, goal: lighthouse.goal, model: MODEL_VERSION, schedule, ticks: source?.result?.tick ?? Math.round(5 / DT) });
        this.ghost = sourceRun.samples;
        this.kind = 'replay';
        this.hypRunner = null;
        this.runner = new SimRunner({ conditions: this.task.conditions, goal: this.task.goal, model: MODEL_VERSION, schedule });
        this.stopTick = Math.max(sourceRun.state.tick, this.runner.scheduleEndTick + Math.round(1 / DT));
        this.attempt = this.newAttemptRecord('replay', { replayOfAttemptId: source?.id ?? null });
        this.replayInfo = { label: source ? 'Твой манёвр из задания «Остановка у маяка»' : 'Пример автора: +4 Н 2 с, затем −4 Н 2 с', authorExample: !source, sourceX: sourceRun.state.x };
        this.phase = 'ready';
        this.pauseReason = null;
        this.savedExperimentId = null;
        this.coastUntil = 0;
        this.notify();
    }

    /** После сравнения — к ручному управлению с той же массой. */
    toManual (): void
    {
        if (!this.task) return;
        this.newManualAttempt(null);
        this.phase = 'ready';
        this.notify();
    }

    // ---------- программа импульсов ----------

    startProgram (steps: ProgramStep[]): void
    {
        if (!this.task || steps.length === 0) return;
        this.suspend('user');
        const schedule = programToSchedule(steps.map(s => ({ dir: s.dir, seconds: s.seconds })));
        this.kind = 'program';
        this.hypRunner = null;
        this.replayInfo = null;
        this.runner = new SimRunner({ conditions: this.task.conditions, goal: this.task.goal, model: MODEL_VERSION, schedule });
        this.stopTick = this.runner.scheduleEndTick + Math.round(3 / DT);
        const prediction = this.attempt?.prediction ?? null;
        this.attempt = this.newAttemptRecord('program', { prediction });
        this.savedExperimentId = null;
        this.phase = 'ready';
        this.start();
    }

    // ---------- режим СБОЙ ----------

    async startCompare (hypothesis: string): Promise<void>
    {
        this.suspend('user');
        this.task = TASKS.unpowered;
        const source = (await attemptsForTask('unpowered')).find(a => a.kind === 'manual' && a.inputLog.length > 0 && a.result);
        const schedule = source ? source.inputLog : TASKS.unpowered.reference;
        const task = this.task;
        this.kind = 'compare';
        this.hypothesis = hypothesis;
        this.ghost = null;
        this.trace = null;
        this.hintLevel = 0;
        this.reveals.clear();
        this.arrowsOn = true;
        // Одна запись управления — два независимых экземпляра модели.
        this.runner = new SimRunner({ conditions: task.conditions, goal: task.goal, model: MODEL_VERSION, schedule });
        this.hypRunner = new SimRunner({ conditions: task.conditions, goal: task.goal, model: MISCONCEPTION_MODEL_ID, schedule });
        this.stopTick = Math.max(Math.round(6 / DT), (source?.result?.tick ?? 0) + Math.round(1.5 / DT));
        this.attempt = this.newAttemptRecord('compare', { replayOfAttemptId: source?.id ?? null, hintIds: [] });
        this.replayInfo = { label: source ? 'Твоя запись из задания «Участок без питания»' : 'Пример: тяга вправо всё время', authorExample: !source, sourceX: null };
        this.phase = 'ready';
        this.pauseReason = null;
        this.savedExperimentId = null;
        this.coastUntil = 0;
        emit('lab:layout', { taskId: task.id });
        this.notify();
    }

    // ---------- время ----------

    /** Вызывается сценой каждый кадр. */
    frame (now: number): void
    {
        if (this.phase === 'running')
        {
            this.advanceTo(now);
            this.notify(false);
            return;
        }
        // После завершения сюжета платформа продолжает скользить для наглядности;
        // эти шаги не записываются в попытку.
        if (this.phase !== 'paused' && this.coastUntil > 0 && this.runner)
        {
            const dt = Math.min(0.1, (now - this.lastTime) / 1000);
            this.lastTime = now;
            const r = this.runner;
            if (performance.now() < this.coastUntil && r.state.x < r.conditions.track.max && r.state.x > r.conditions.track.min)
            {
                r.advance(dt);
            }
            else
            {
                this.coastUntil = 0;
            }
        }
    }

    private advanceTo (now: number): void
    {
        const r = this.runner;
        if (!r || this.phase !== 'running') return;
        const seconds = (now - this.lastTime) / 1000;
        this.lastTime = now;
        const track = r.conditions.track;
        const atLimit = (tick: number) => this.stopTick !== null && tick >= this.stopTick;
        // В сравнении СБОЙ корректная модель едет до конца участка, даже пересекнув линию.
        const stopWhen = this.kind === 'compare'
            ? (st: SimState) => st.x >= track.max || st.x <= track.min || atLimit(st.tick)
            : (st: SimState) => st.outcome !== null || atLimit(st.tick);
        const result = r.advance(seconds, stopWhen);
        if (this.hypRunner)
        {
            // Те же шаги и та же запись — синхронно с корректной моделью.
            while (this.hypRunner.state.tick < r.state.tick) this.hypRunner.stepOnce();
        }
        if (result === 'technical_pause')
        {
            this.pause('technical');
            return;
        }
        const s = r.state;
        if (s.outcome !== null && this.kind !== 'compare')
        {
            this.finish(s.outcome);
            return;
        }
        if (this.stopTick !== null && s.tick >= this.stopTick)
        {
            this.finish(this.kind === 'compare' ? 'replay_end' : (s.outcome ?? 'replay_end'));
            return;
        }
        if (this.kind === 'compare' && (s.x >= track.max || s.x <= track.min))
        {
            this.finish('replay_end');
            return;
        }
        if (s.tick - this.lastCheckpointTick >= CHECKPOINT_TICKS) this.saveCheckpoint();
    }

    private saveCheckpoint (): void
    {
        const r = this.runner;
        const a = this.attempt;
        if (!r || !a || a.endedAt !== null) return;
        this.lastCheckpointTick = r.state.tick;
        a.checkpoint = { state: { ...r.state }, savedAt: Date.now() };
        a.inputLog = r.inputLog.slice();
        a.samples = thin(r.samples);
        void putAttempt({ ...a });
    }

    private closeAttempt (outcome: AttemptOutcome): AttemptResult | null
    {
        const r = this.runner;
        const a = this.attempt;
        if (!r || !a) return null;
        const s = r.state;
        const result: AttemptResult = { outcome, tick: s.tick, t: s.tick * DT, x: s.x, v: s.v };
        a.result = result;
        a.status = outcome === 'aborted' ? 'aborted' : 'finished';
        a.endedAt = Date.now();
        a.inputLog = r.inputLog.slice();
        a.samples = thin(r.samples);
        a.checkpoint = { state: { ...s }, savedAt: Date.now() };
        a.arrowsShown = a.arrowsShown || this.arrowsOn;
        if (this.hypRunner)
        {
            const h = this.hypRunner.state;
            a.compare = { modelId: MISCONCEPTION_MODEL_ID, x: h.x, v: h.v, samples: thin(this.hypRunner.samples) };
        }
        void putAttempt({ ...a });
        emit('attempt:finished', { attemptId: a.id, result, summary: describeResult(this.task!, this.kind, result, a.hintIds.length) });
        return result;
    }

    private finish (outcome: AttemptOutcome): void
    {
        const task = this.task!;
        this.clearInput();
        const result = this.closeAttempt(outcome);
        this.phase = 'finished';
        this.pauseReason = null;
        if (!result || !this.attempt) return;

        const a = this.attempt;
        const events: LearningEvent[] = [];
        if (this.kind !== 'compare')
        {
            events.push(makeEvent({ type: 'experiment_done', taskId: task.id, attemptId: a.id, experimentId: null, topicIds: task.topicIds, data: { outcome, kind: this.kind, hints: a.hintIds.length } }));
        }
        if (outcome === 'success')
        {
            sound.success();
            this.coastUntil = performance.now() + COAST_SECONDS * 1000;
            this.lastTime = performance.now();
            if (task.isTransfer && this.kind !== 'replay')
            {
                events.push(makeEvent({ type: 'transfer_solved', taskId: task.id, attemptId: a.id, experimentId: null, topicIds: task.topicIds, data: { withHint: a.hintIds.length > 0, kind: this.kind } }));
            }
            if (this.kind === 'manual' || this.kind === 'program') void this.markStory(task.id);
        }
        else if (outcome === 'out_of_bounds')
        {
            this.failures++;
            sound.soft();
        }
        void addEvents(events);
        this.notify();
    }

    private async markStory (taskId: TaskId): Promise<void>
    {
        // Сюжетный успех хранится отдельно от учебных статусов.
        let litNow = false;
        await updateProgress(p =>
        {
            if (!p.storyFlags.delivered.includes(taskId)) p.storyFlags.delivered.push(taskId);
            if (taskId === 'rescue') p.storyFlags.rescueDocked = true;
            const allStory = STORY_TASKS.every(t => p.storyFlags.delivered.includes(t));
            if (allStory && !p.storyFlags.lighthouseLit)
            {
                p.storyFlags.lighthouseLit = true;
                litNow = true;
            }
            return p;
        });
        if (litNow)
        {
            setState({ celebrate: 'lighthouse' });
            sound.light();
        }
    }

    // ---------- объяснение ----------

    /** Вывод ученика сохраняется вместе с карточкой опыта одной транзакцией. */
    async saveConclusion (text: string | null, opts: { stillUnclear?: boolean } = {}): Promise<Experiment | null>
    {
        const task = this.task;
        const a = this.attempt;
        if (!task || !a || !a.result || this.saving) return null;
        this.saving = true;
        this.notify();
        try
        {
            const prompt = task.diaryPrompt.replace(/…$/, '');
            const conclusion = text && text.trim() ? (this.kind === 'compare' ? text.trim() : `${prompt} ${text.trim()}`) : null;
            const isCompare = this.kind === 'compare';
            const topicIds: TopicId[] = isCompare ? ['inertia', 'force'] : task.topicIds;
            const events: LearningEvent[] = [];
            if (isCompare)
            {
                events.push(makeEvent({ type: 'misconception_checked', taskId: task.id, attemptId: a.id, experimentId: null, topicIds, data: { stillUnclear: !!opts.stillUnclear } }));
            }
            else
            {
                events.push(makeEvent({ type: conclusion ? 'conclusion_added' : 'conclusion_skipped', taskId: task.id, attemptId: a.id, experimentId: null, topicIds, data: {} }));
            }
            const hyp = this.hypRunner?.state;
            const observed = isCompare
                ? `Корректная модель: x = ${fmt(a.result.x, 2)} м, v = ${fmt(a.result.v, 2)} м/с. Модель гипотезы: x = ${fmt(hyp?.x ?? 0, 2)} м, v = ${fmt(hyp?.v ?? 0, 2)} м/с. Та же запись управления.`
                : describeResult(task, this.kind, a.result, a.hintIds.length);
            const exp = await saveExperimentWithBlock({
                attemptId: a.id,
                taskId: task.id,
                topicIds,
                observedSummary: observed,
                learnerConclusion: conclusion,
                misconceptionModelId: isCompare ? MISCONCEPTION_MODEL_ID : null,
                hypothesis: isCompare ? this.hypothesis : null,
                stillUnclear: !!opts.stillUnclear
            }, isCompare ? 'inertia' : task.primaryTopicId, events);
            this.savedExperimentId = exp.id;
            this.phase = 'saved';
            showToast(conclusion ? 'Вывод сохранён в дневнике и конспекте' : 'Опыт сохранён. К объяснению можно вернуться в конспекте');
            return exp;
        }
        catch (err)
        {
            console.error(err);
            showToast('Не удалось сохранить запись. Попробуй ещё раз.');
            return null;
        }
        finally
        {
            this.saving = false;
            this.notify();
        }
    }

    /** Закрыть лабораторию: попытка ставится на паузу и сохраняется. */
    close (): void
    {
        this.suspend('mode');
        this.coastUntil = 0;
        this.phase = this.phase === 'running' ? 'paused' : this.phase;
        this.notify();
    }
}

export const lab = new LabController();
