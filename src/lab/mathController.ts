import { setState, showToast } from '../app/store';
import { sound } from '../game/sound';
import { MATH_STORY_TASKS, MATH_TASKS, MathTaskDef, MathTaskId } from '../learning/mathTasks';
import type { Hint } from '../learning/tasks';
import { BEAM_MODEL, evaluateShot, fmt, lineFormula, ShotResult, snap } from '../math/beam';
import { Experiment, LearningEvent, MathAttempt, Prediction, uid } from '../shared/model';
import { addEvents, makeEvent, putMathAttempt, saveExperimentWithBlock, updateProgress } from '../storage/repo';

// Обсерватория: прогноз → наведение луча (k и b) → выстрел → попадание или
// разбор промаха → объяснение. Каждый выстрел — отдельная попытка.

export type MathPhase = 'idle' | 'prediction' | 'aiming' | 'firing' | 'missed' | 'success' | 'saved';

export interface MathSnapshot
{
    version: number;
    taskId: MathTaskId | null;
    phase: MathPhase;
    k: number;
    b: number;
    hintLevel: 0 | 1 | 2 | 3;
    reveals: string[];
    shots: number;
    last: ShotResult | null;
    lastShot: { k: number; b: number } | null;
    savedExperimentId: string | null;
    saving: boolean;
}

const FIRE_MS = 950;

class MathLabController
{
    private listeners = new Set<() => void>();
    private snap: MathSnapshot = this.empty();
    private task: MathTaskDef | null = null;
    private phase: MathPhase = 'idle';
    private k = 0;
    private b = 0;
    private hintLevel: 0 | 1 | 2 | 3 = 0;
    private reveals = new Set<string>();
    private shots = 0;
    private last: ShotResult | null = null;
    private lastShot: { k: number; b: number } | null = null;
    private prediction: Prediction | null = null;
    private fireStart = 0;
    private successAttempt: MathAttempt | null = null;
    private savedExperimentId: string | null = null;
    private saving = false;

    subscribe = (l: () => void): (() => void) =>
    {
        this.listeners.add(l);
        return () => { this.listeners.delete(l); };
    };

    getSnapshot = (): MathSnapshot => this.snap;

    private empty (): MathSnapshot
    {
        return { version: 0, taskId: null, phase: 'idle', k: 0, b: 0, hintLevel: 0, reveals: [], shots: 0, last: null, lastShot: null, savedExperimentId: null, saving: false };
    }

    private notify (): void
    {
        this.snap = {
            version: this.snap.version + 1,
            taskId: this.task?.id ?? null,
            phase: this.phase,
            k: this.k,
            b: this.b,
            hintLevel: this.hintLevel,
            reveals: [...this.reveals],
            shots: this.shots,
            last: this.last,
            lastShot: this.lastShot,
            savedExperimentId: this.savedExperimentId,
            saving: this.saving
        };
        for (const l of this.listeners) l();
    }

    get currentTask (): MathTaskDef | null
    {
        return this.task;
    }

    get currentPhase (): MathPhase
    {
        return this.phase;
    }

    /** Доля анимации выстрела: 0..1. */
    fireProgress (now: number): number
    {
        if (this.phase !== 'firing') return this.phase === 'missed' || this.phase === 'success' || this.phase === 'saved' ? 1 : 0;
        return Math.min(1, (now - this.fireStart) / FIRE_MS);
    }

    hasReveal (r: string): boolean
    {
        return this.reveals.has(r);
    }

    open (taskId: MathTaskId): void
    {
        const t = MATH_TASKS[taskId];
        this.task = t;
        this.k = t.start.k;
        this.b = t.start.b;
        this.hintLevel = 0;
        this.reveals.clear();
        this.shots = 0;
        this.last = null;
        this.lastShot = null;
        this.prediction = null;
        this.successAttempt = null;
        this.savedExperimentId = null;
        this.phase = 'prediction';
        this.notify();
    }

    recordPrediction (optionId: string | null, text: string): void
    {
        const t = this.task;
        if (!t || this.phase !== 'prediction') return;
        const opt = t.prediction.options.find(o => o.id === optionId);
        this.prediction = { optionId, text: text.trim() || opt?.text || '', at: Date.now() };
        void addEvents([makeEvent({ type: 'prediction_recorded', taskId: t.id, attemptId: null, experimentId: null, topicIds: t.topicIds, data: { optionId } })]);
        this.phase = 'aiming';
        this.notify();
    }

    skipPrediction (): void
    {
        if (this.phase !== 'prediction') return;
        this.phase = 'aiming';
        this.notify();
    }

    private canAim (): boolean
    {
        return this.phase === 'aiming' || this.phase === 'missed';
    }

    nudge (which: 'k' | 'b', dir: 1 | -1): void
    {
        const t = this.task;
        if (!t || !this.canAim()) return;
        if (which === 'k') this.k = snap(this.k + dir * t.kStep, t.kStep, ...t.kRange);
        else this.b = snap(this.b + dir * t.bStep, t.bStep, ...t.bRange);
        if (this.phase === 'missed') this.phase = 'aiming';
        sound.tap();
        this.notify();
    }

    set (which: 'k' | 'b', value: number): void
    {
        const t = this.task;
        if (!t || !this.canAim() || !Number.isFinite(value)) return;
        if (which === 'k') this.k = snap(value, t.kStep, ...t.kRange);
        else this.b = snap(value, t.bStep, ...t.bRange);
        if (this.phase === 'missed') this.phase = 'aiming';
        this.notify();
    }

    fire (): void
    {
        if (!this.task || !this.canAim()) return;
        this.phase = 'firing';
        this.fireStart = performance.now();
        this.lastShot = { k: this.k, b: this.b };
        this.notify();
    }

    /** Вызывается сценой каждый кадр: завершает анимацию выстрела. */
    frame (now: number): void
    {
        if (this.phase === 'firing' && now - this.fireStart >= FIRE_MS) this.resolve();
    }

    private resolve (): void
    {
        const t = this.task!;
        const r = evaluateShot(this.k, this.b, t.targets);
        this.shots++;
        this.last = r;
        const now = Date.now();
        const attempt: MathAttempt = {
            id: uid(),
            taskId: t.id,
            modelVersion: BEAM_MODEL,
            prediction: this.prediction,
            k: this.k,
            b: this.b,
            targets: t.targets,
            hits: r.hits,
            success: r.all,
            shot: this.shots,
            hintIds: t.hints.filter(h => h.level <= this.hintLevel).map(h => h.id),
            startedAt: this.fireStart ? now - FIRE_MS : now,
            endedAt: now
        };
        void putMathAttempt(attempt);
        const events: LearningEvent[] = [makeEvent({ type: 'experiment_done', taskId: t.id, attemptId: attempt.id, experimentId: null, topicIds: t.topicIds, data: { outcome: r.all ? 'success' : 'miss', shot: this.shots } })];
        if (r.all)
        {
            this.phase = 'success';
            this.successAttempt = attempt;
            sound.success();
            if (t.isTransfer) events.push(makeEvent({ type: 'transfer_solved', taskId: t.id, attemptId: attempt.id, experimentId: null, topicIds: t.topicIds, data: { withHint: attempt.hintIds.length > 0, shots: this.shots } }));
            void this.markStory(t.id);
        }
        else
        {
            this.phase = 'missed';
            sound.soft();
        }
        void addEvents(events);
        this.notify();
    }

    private async markStory (taskId: MathTaskId): Promise<void>
    {
        let litNow = false;
        await updateProgress(p =>
        {
            if (!p.storyFlags.delivered.includes(taskId)) p.storyFlags.delivered.push(taskId);
            if (taskId === 'beam-speed') p.storyFlags.bridgeDone = true;
            if (MATH_STORY_TASKS.every(id => p.storyFlags.delivered.includes(id)) && !p.storyFlags.observatoryLit)
            {
                p.storyFlags.observatoryLit = true;
                litNow = true;
            }
            return p;
        });
        if (litNow)
        {
            setState({ celebrate: 'observatory' });
            sound.light();
        }
    }

    nextHint (): Hint | null
    {
        const t = this.task;
        if (!t || this.hintLevel >= 3) return null;
        this.hintLevel = (this.hintLevel + 1) as 1 | 2 | 3;
        const h = t.hints[this.hintLevel - 1];
        if (h.reveal) this.reveals.add(h.reveal);
        void addEvents([makeEvent({ type: 'hint_used', taskId: t.id, attemptId: null, experimentId: null, topicIds: [], data: { hintId: h.id, level: h.level } })]);
        sound.tap();
        this.notify();
        return h;
    }

    currentHints (): Hint[]
    {
        return this.task ? this.task.hints.filter(h => h.level <= this.hintLevel) : [];
    }

    /** После успеха — ещё раз с теми же звёздами (новая попытка). */
    retry (): void
    {
        const t = this.task;
        if (!t) return;
        this.k = t.start.k;
        this.b = t.start.b;
        this.last = null;
        this.lastShot = null;
        this.successAttempt = null;
        this.savedExperimentId = null;
        this.phase = 'aiming';
        this.notify();
    }

    describe (): string
    {
        const t = this.task;
        const a = this.successAttempt;
        if (!t || !a) return '';
        const names = { x: t.names.x, y: t.names.y };
        return `Луч ${lineFormula(a.k, a.b, names)} прошёл через все звёзды с ${a.shot}-й попытки; ${a.hintIds.length ? `подсказок: ${a.hintIds.length}` : 'без подсказок'}`;
    }

    async saveConclusion (text: string | null): Promise<Experiment | null>
    {
        const t = this.task;
        const a = this.successAttempt;
        if (!t || !a || this.saving) return null;
        this.saving = true;
        this.notify();
        try
        {
            const prompt = t.diaryPrompt.replace(/…$/, '');
            const conclusion = text && text.trim() ? `${prompt} ${text.trim()}` : null;
            const events = [makeEvent({ type: conclusion ? 'conclusion_added' : 'conclusion_skipped', taskId: t.id, attemptId: a.id, experimentId: null, topicIds: t.topicIds, data: {} })];
            const exp = await saveExperimentWithBlock({
                attemptId: a.id,
                taskId: t.id,
                topicIds: t.topicIds,
                observedSummary: this.describe(),
                learnerConclusion: conclusion,
                misconceptionModelId: null,
                hypothesis: null,
                stillUnclear: false
            }, t.primaryTopicId, events);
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

    missText (): string[]
    {
        const t = this.task;
        if (!t || !this.last) return [];
        const names = { x: t.names.x, y: t.names.y };
        return this.last.misses.map(m =>
        {
            const p = t.targets[m.index];
            const where = m.dy > 0 ? 'выше' : 'ниже';
            return `при ${names.x} = ${fmt(p.x)} луч прошёл на ${fmt(Math.abs(m.dy))} ${where} звезды (${fmt(p.x)}; ${fmt(p.y)})`;
        });
    }

    close (): void
    {
        if (this.phase === 'firing') this.resolve();
    }
}

export const mathLab = new MathLabController();
