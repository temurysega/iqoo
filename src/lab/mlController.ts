import { setState, showToast } from '../app/store';
import { sound } from '../game/sound';
import { ML_STORY_TASKS, ML_TASKS, MlTaskDef, MlTaskId } from '../learning/mlTasks';
import type { Hint } from '../learning/tasks';
import { fmt, lineFormula } from '../math/beam';
import { DIVERGE_LOSS, fmtLoss, GdRun, gdRun, ML_MODEL, mse, polyFit, polyMse, residuals } from '../ml/regression';
import { Experiment, LearningEvent, MlAttempt, Prediction, uid } from '../shared/model';
import { addEvents, makeEvent, putMlAttempt, saveExperimentWithBlock, updateProgress } from '../storage/repo';

// Обучающая башня: прогноз → настройка модели (k и b, шаг обучения или степень
// многочлена) → проверка → разбор → вывод. Каждая проверка — отдельная попытка.

export type MlPhase = 'idle' | 'prediction' | 'tuning' | 'training' | 'failed' | 'success' | 'saved';
/** Нейтральный итог проверки: что произошло с моделью. */
export type MlVerdict = 'ok' | 'too_high' | 'slow' | 'diverged' | 'underfit' | 'overfit';

export interface MlOutcome
{
    success: boolean;
    verdict: MlVerdict;
    loss: number;
    testLoss: number | null;
    forecast: number | null;
}

export interface MlSnapshot
{
    version: number;
    taskId: MlTaskId | null;
    phase: MlPhase;
    k: number;
    b: number;
    eta: number | null;
    degree: number;
    /** Текущий многочлен (переобучение): пересчитывается при смене степени. */
    coeffs: number[] | null;
    /** Последний запуск спуска: путь для анимации и кривой обучения. */
    run: GdRun | null;
    hintLevel: 0 | 1 | 2 | 3;
    reveals: string[];
    shots: number;
    last: MlOutcome | null;
    savedExperimentId: string | null;
    saving: boolean;
}

const CHECK_MS = 750;
const REVEAL_MS = 950;
const STEP_MS = 55;

function finite (v: number): number
{
    return Number.isFinite(v) ? Math.min(v, DIVERGE_LOSS) : DIVERGE_LOSS;
}

class MlLabController
{
    private listeners = new Set<() => void>();
    private snap: MlSnapshot = this.empty();
    private task: MlTaskDef | null = null;
    private phase: MlPhase = 'idle';
    private k = 0;
    private b = 0;
    private eta: number | null = null;
    private degree = 1;
    private coeffs: number[] | null = null;
    private run: GdRun | null = null;
    private hintLevel: 0 | 1 | 2 | 3 = 0;
    private reveals = new Set<string>();
    private shots = 0;
    private last: MlOutcome | null = null;
    private prediction: Prediction | null = null;
    private trainStart = 0;
    private trainMs = CHECK_MS;
    private successAttempt: MlAttempt | null = null;
    private savedExperimentId: string | null = null;
    private saving = false;

    subscribe = (l: () => void): (() => void) =>
    {
        this.listeners.add(l);
        return () => { this.listeners.delete(l); };
    };

    getSnapshot = (): MlSnapshot => this.snap;

    private empty (): MlSnapshot
    {
        return { version: 0, taskId: null, phase: 'idle', k: 0, b: 0, eta: null, degree: 1, coeffs: null, run: null, hintLevel: 0, reveals: [], shots: 0, last: null, savedExperimentId: null, saving: false };
    }

    private notify (): void
    {
        this.snap = {
            version: this.snap.version + 1,
            taskId: this.task?.id ?? null,
            phase: this.phase,
            k: this.k,
            b: this.b,
            eta: this.eta,
            degree: this.degree,
            coeffs: this.coeffs,
            run: this.run,
            hintLevel: this.hintLevel,
            reveals: [...this.reveals],
            shots: this.shots,
            last: this.last,
            savedExperimentId: this.savedExperimentId,
            saving: this.saving
        };
        for (const l of this.listeners) l();
    }

    get currentTask (): MlTaskDef | null
    {
        return this.task;
    }

    hasReveal (r: string): boolean
    {
        return this.reveals.has(r);
    }

    /** Доля анимации проверки или обучения: 0..1. */
    trainProgress (now: number): number
    {
        if (this.phase !== 'training') return this.phase === 'idle' || this.phase === 'prediction' || this.phase === 'tuning' ? 0 : 1;
        return Math.min(1, (now - this.trainStart) / this.trainMs);
    }

    open (taskId: MlTaskId): void
    {
        const t = ML_TASKS[taskId];
        this.task = t;
        this.hintLevel = 0;
        this.reveals.clear();
        this.shots = 0;
        this.prediction = null;
        this.reset(t);
        this.phase = 'prediction';
        this.notify();
    }

    private reset (t: MlTaskDef): void
    {
        this.k = t.start.k;
        this.b = t.start.b;
        this.eta = null;
        this.degree = t.degrees[0];
        this.coeffs = t.kind === 'overfit' ? polyFit(t.data, this.degree, t.scale) : null;
        this.run = null;
        this.last = null;
        this.successAttempt = null;
        this.savedExperimentId = null;
    }

    recordPrediction (optionId: string | null, text: string): void
    {
        const t = this.task;
        if (!t || this.phase !== 'prediction') return;
        const opt = t.prediction.options.find(o => o.id === optionId);
        this.prediction = { optionId, text: text.trim() || opt?.text || '', at: Date.now() };
        void addEvents([makeEvent({ type: 'prediction_recorded', taskId: t.id, attemptId: null, experimentId: null, topicIds: t.topicIds, data: { optionId } })]);
        this.phase = 'tuning';
        this.notify();
    }

    skipPrediction (): void
    {
        if (this.phase !== 'prediction') return;
        this.phase = 'tuning';
        this.notify();
    }

    canTune (): boolean
    {
        return this.phase === 'tuning' || this.phase === 'failed';
    }

    private touched (): void
    {
        if (this.phase === 'failed') this.phase = 'tuning';
        this.last = null;
        sound.tap();
        this.notify();
    }

    /** Ручной подбор прямой: k и b меняются шагом сетки. */
    nudge (which: 'k' | 'b', dir: 1 | -1): void
    {
        const t = this.task;
        if (!t || t.kind !== 'fit' || !this.canTune()) return;
        const step = which === 'k' ? t.kStep : t.bStep;
        const [min, max] = which === 'k' ? t.kRange : t.bRange;
        const v = Math.round(((which === 'k' ? this.k : this.b) + dir * step) * 1000) / 1000;
        if (v < min - 1e-9 || v > max + 1e-9) return;
        if (which === 'k') this.k = v;
        else this.b = v;
        this.touched();
    }

    chooseEta (eta: number): void
    {
        const t = this.task;
        if (!t || !t.etas.includes(eta) || !this.canTune()) return;
        this.eta = eta;
        this.run = null;
        this.touched();
    }

    setDegree (d: number): void
    {
        const t = this.task;
        if (!t || t.kind !== 'overfit' || !this.canTune()) return;
        const next = Math.min(t.degrees[1], Math.max(t.degrees[0], Math.round(d)));
        if (next === this.degree) return;
        this.degree = next;
        this.coeffs = polyFit(t.data, next, t.scale);
        this.touched();
    }

    /** «Проверить модель» или «Обучить»: запускает анимацию, итог — в конце. */
    start (): void
    {
        const t = this.task;
        if (!t || !this.canTune()) return;
        if (t.kind === 'descent' || t.kind === 'forecast')
        {
            if (this.eta === null) return;
            this.run = gdRun(t.data, this.eta, t.steps, t.start);
            const share = (this.run.path.length - 1) / Math.max(1, t.steps);
            this.trainMs = Math.max(900, Math.round(t.steps * STEP_MS * Math.max(share, 0.35)));
        }
        else this.trainMs = t.kind === 'overfit' ? REVEAL_MS : CHECK_MS;
        this.phase = 'training';
        this.trainStart = performance.now();
        this.last = null;
        this.notify();
    }

    /** Вызывается сценой каждый кадр: завершает анимацию. */
    frame (now: number): void
    {
        if (this.phase === 'training' && now - this.trainStart >= this.trainMs) this.resolve();
    }

    private evaluate (t: MlTaskDef): MlOutcome
    {
        if (t.kind === 'fit')
        {
            const loss = mse(this.k, this.b, t.data);
            const ok = loss <= t.maxLoss + 1e-9;
            return { success: ok, verdict: ok ? 'ok' : 'too_high', loss, testLoss: null, forecast: null };
        }
        if (t.kind === 'overfit')
        {
            const c = this.coeffs ?? polyFit(t.data, this.degree, t.scale);
            const loss = polyMse(c, t.data, t.scale);
            const testLoss = polyMse(c, t.test ?? [], t.scale);
            const ok = testLoss <= t.maxLoss + 1e-9;
            return { success: ok, verdict: ok ? 'ok' : loss > t.maxLoss ? 'underfit' : 'overfit', loss, testLoss, forecast: null };
        }
        const run = this.run!;
        const loss = finite(run.final.loss);
        const ok = !run.diverged && loss <= t.maxLoss + 1e-9;
        const forecast = t.forecastAt !== undefined && !run.diverged ? run.final.k * t.forecastAt + run.final.b : null;
        return { success: ok, verdict: ok ? 'ok' : run.diverged ? 'diverged' : 'slow', loss, testLoss: null, forecast };
    }

    private resolve (): void
    {
        const t = this.task!;
        const r = this.evaluate(t);
        this.shots++;
        this.last = r;
        const now = Date.now();
        const run = this.run;
        const line = t.kind === 'fit' ? { k: this.k, b: this.b } : run ? { k: run.final.k, b: run.final.b } : null;
        const attempt: MlAttempt = {
            id: uid(),
            taskId: t.id,
            modelVersion: ML_MODEL,
            prediction: this.prediction,
            params: t.kind === 'fit'
                ? { k: this.k, b: this.b }
                : t.kind === 'overfit'
                    ? { degree: this.degree }
                    : { eta: this.eta ?? undefined, steps: t.steps },
            k: line && Number.isFinite(line.k) ? line.k : null,
            b: line && Number.isFinite(line.b) ? line.b : null,
            coeffs: t.kind === 'overfit' ? this.coeffs : null,
            loss: finite(r.loss),
            testLoss: r.testLoss === null ? null : finite(r.testLoss),
            curve: run ? run.path.map(p => finite(p.loss)) : null,
            forecast: r.forecast,
            diverged: r.verdict === 'diverged',
            success: r.success,
            shot: this.shots,
            hintIds: t.hints.filter(h => h.level <= this.hintLevel).map(h => h.id),
            startedAt: now - this.trainMs,
            endedAt: now
        };
        void putMlAttempt(attempt);
        const events: LearningEvent[] = [makeEvent({ type: 'experiment_done', taskId: t.id, attemptId: attempt.id, experimentId: null, topicIds: t.topicIds, data: { outcome: r.success ? 'success' : r.verdict, shot: this.shots } })];
        if (r.success)
        {
            this.phase = 'success';
            this.successAttempt = attempt;
            sound.success();
            if (t.isTransfer) events.push(makeEvent({ type: 'transfer_solved', taskId: t.id, attemptId: attempt.id, experimentId: null, topicIds: t.topicIds, data: { withHint: attempt.hintIds.length > 0, shots: this.shots } }));
            void this.markStory(t.id);
        }
        else
        {
            this.phase = 'failed';
            sound.soft();
        }
        void addEvents(events);
        this.notify();
    }

    private async markStory (taskId: MlTaskId): Promise<void>
    {
        let litNow = false;
        await updateProgress(p =>
        {
            if (!p.storyFlags.delivered.includes(taskId)) p.storyFlags.delivered.push(taskId);
            if (taskId === 'ml-forecast') p.storyFlags.forecastDone = true;
            if (ML_STORY_TASKS.every(id => p.storyFlags.delivered.includes(id)) && !p.storyFlags.towerLit)
            {
                p.storyFlags.towerLit = true;
                litNow = true;
            }
            return p;
        });
        if (litNow)
        {
            setState({ celebrate: 'tower' });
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

    /** После успеха — ещё раз с начала (новая попытка). */
    retry (): void
    {
        const t = this.task;
        if (!t) return;
        this.reset(t);
        this.phase = 'tuning';
        this.notify();
    }

    /** Формула модели для подписи: прямая или многочлен степени d. */
    modelText (k: number, b: number): string
    {
        const t = this.task;
        if (!t) return '';
        return lineFormula(k, b, { x: t.names.x, y: t.names.x === 'x' ? 'ŷ' : `${t.names.y}̂` });
    }

    describe (): string
    {
        const t = this.task;
        const a = this.successAttempt;
        if (!t || !a) return '';
        const hints = a.hintIds.length ? `подсказок: ${a.hintIds.length}` : 'без подсказок';
        const tryNo = `с ${a.shot}-й попытки`;
        if (t.kind === 'fit') return `Модель ${this.modelText(a.k ?? 0, a.b ?? 0)}: ошибка MSE = ${fmtLoss(a.loss)} (цель — не больше ${fmt(t.maxLoss)}), ${tryNo}; ${hints}`;
        if (t.kind === 'overfit') return `Многочлен степени ${a.params.degree}: ошибка на обучении ${fmtLoss(a.loss)}, на новых точках ${fmtLoss(a.testLoss ?? 0)}; ${tryNo}, ${hints}`;
        const start = a.curve?.[0] ?? a.loss;
        const base = `Градиентный спуск, η = ${fmt(a.params.eta ?? 0)}, ${t.steps} шагов: ошибка ${fmtLoss(start)} → ${fmtLoss(a.loss)}; ${t.names.x === 'x' ? 'k' : 'k (скорость)'} = ${fmt(round2(a.k ?? 0))}, b = ${fmt(round2(a.b ?? 0))}`;
        if (t.kind === 'forecast' && a.forecast !== null) return `${base}; прогноз ${t.names.y}(${t.forecastAt}) = ${fmt(round2(a.forecast))} ${t.names.yUnit} (на деле ${fmt(t.actual ?? 0)} ${t.names.yUnit}); ${hints}`;
        return `${base}; ${tryNo}, ${hints}`;
    }

    /** Разбор неудачной проверки: что произошло, без оценок. */
    failText (): string
    {
        const t = this.task;
        const r = this.last;
        if (!t || !r || r.success) return '';
        if (r.verdict === 'too_high')
        {
            const res = residuals(this.k, this.b, t.data);
            let worst = 0;
            res.forEach((v, i) => { if (Math.abs(v) > Math.abs(res[worst])) worst = i; });
            const p = t.data[worst];
            return `Ошибка MSE = ${fmtLoss(r.loss)} — больше цели ${fmt(t.maxLoss)}. Самый большой квадрат — у точки (${fmt(p.x)}; ${fmt(p.y)}): прямая проходит ${res[worst] > 0 ? 'выше' : 'ниже'} неё на ${fmt(round2(Math.abs(res[worst])))}.`;
        }
        if (r.verdict === 'underfit') return `Степень ${this.degree}: ошибка велика и на обучении (${fmtLoss(r.loss)}), и на новых точках (${fmtLoss(r.testLoss ?? 0)}) — модель слишком простая для этих данных.`;
        if (r.verdict === 'overfit') return `Степень ${this.degree}: на обучении ошибка ${fmtLoss(r.loss)}, а на новых точках — ${fmtLoss(r.testLoss ?? 0)}. Модель запомнила шум обучающих точек.`;
        const run = this.run;
        const steps = run ? run.path.length - 1 : t.steps;
        if (r.verdict === 'diverged') return `Шаг η = ${fmt(this.eta ?? 0)} слишком большой: за ${steps} шаг${plural(steps)} ошибка ${r.loss >= DIVERGE_LOSS ? 'превысила миллион' : `выросла до ${fmtLoss(r.loss)}`} — модель перепрыгивает минимум и улетает из чаши.`;
        const fc = r.forecast !== null ? ` Прогноз ${t.names.y}(${t.forecastAt}) = ${fmt(round2(r.forecast))} ${t.names.yUnit} пока ненадёжен.` : '';
        return `За ${t.steps} шагов ошибка снизилась только до ${fmtLoss(r.loss)} (цель — ${fmt(t.maxLoss)}): шаг η = ${fmt(this.eta ?? 0)} слишком маленький, модель не успела доучиться.${fc}`;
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

    close (): void
    {
        if (this.phase === 'training') this.resolve();
    }
}

function round2 (v: number): number
{
    return Math.round(v * 100) / 100;
}

function plural (n: number): string
{
    const m10 = n % 10;
    const m100 = n % 100;
    if (m10 === 1 && m100 !== 11) return '';
    if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return 'а';
    return 'ов';
}

export const mlLab = new MlLabController();
