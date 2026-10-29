import { fmt } from '../math/beam';
import { fmtLoss } from '../ml/regression';
import type { Attempt, Experiment, LearningEvent, MathAttempt, MlAttempt } from '../shared/model';
import type { AnyTaskId } from './catalog';
import { MATH_TASKS } from './mathTasks';
import { ML_TASKS } from './mlTasks';
import { TASKS } from './tasks';
import { TOPIC_ORDER, TopicId } from './topics';

// Учебные статусы выводятся из сохранённых наблюдаемых событий.
// Прохождение сюжета не даёт статуса «освоено»; единого процента знаний нет.

export interface TopicStatus
{
    predictions: number;
    experiments: number;
    conclusions: number;
    skipped: number;
    /** Новая задача решена без подсказки / с подсказкой / ещё не решалась. */
    transfer: 'none' | 'with_hint' | 'no_hint';
    needsRecheck: boolean;
    /** Сколько раз вывод вспомнили при повторении («помню»). */
    reviews: number;
    lastAt: number | null;
}

function empty (): TopicStatus
{
    return { predictions: 0, experiments: 0, conclusions: 0, skipped: 0, transfer: 'none', needsRecheck: false, reviews: 0, lastAt: null };
}

export function deriveStatuses (events: LearningEvent[], experiments: Experiment[]): Record<TopicId, TopicStatus>
{
    const out = Object.fromEntries(TOPIC_ORDER.map(t => [t, empty()])) as Record<TopicId, TopicStatus>;
    for (const e of events)
    {
        for (const t of e.topicIds)
        {
            const s = out[t];
            if (!s) continue;
            s.lastAt = Math.max(s.lastAt ?? 0, e.at);
            if (e.type === 'prediction_recorded') s.predictions++;
            if (e.type === 'experiment_done') s.experiments++;
            if (e.type === 'conclusion_added') s.conclusions++;
            if (e.type === 'conclusion_skipped') s.skipped++;
            if (e.type === 'review_done' && e.data.result === 'ok') s.reviews++;
            if (e.type === 'transfer_solved')
            {
                const withHint = e.data.withHint === true;
                if (!withHint) s.transfer = 'no_hint';
                else if (s.transfer === 'none') s.transfer = 'with_hint';
            }
        }
    }
    for (const x of experiments)
    {
        if (x.stillUnclear) for (const t of x.topicIds) if (out[t]) out[t].needsRecheck = true;
    }
    return out;
}

export interface StatusChip
{
    key: string;
    label: string;
    tone: 'done' | 'hint' | 'todo' | 'warn';
}

export function statusChips (s: TopicStatus): StatusChip[]
{
    const chips: StatusChip[] = [];
    chips.push(s.predictions > 0
        ? { key: 'pred', label: 'Прогноз записан', tone: 'done' }
        : { key: 'pred', label: 'Прогноза нет', tone: 'todo' });
    chips.push(s.experiments > 0
        ? { key: 'exp', label: `Опытов: ${s.experiments}`, tone: 'done' }
        : { key: 'exp', label: 'Опыт не проведён', tone: 'todo' });
    if (s.conclusions > 0) chips.push({ key: 'concl', label: 'Вывод добавлен', tone: 'done' });
    else if (s.skipped > 0) chips.push({ key: 'concl', label: 'Вывод отложен', tone: 'todo' });
    else chips.push({ key: 'concl', label: 'Вывода нет', tone: 'todo' });
    if (s.transfer === 'no_hint') chips.push({ key: 'tr', label: 'Новая задача: без подсказки', tone: 'done' });
    else if (s.transfer === 'with_hint') chips.push({ key: 'tr', label: 'Новая задача: с подсказкой', tone: 'hint' });
    if (s.reviews > 0) chips.push({ key: 'rev', label: `Повторено: ${s.reviews} из 3`, tone: 'done' });
    if (s.needsRecheck) chips.push({ key: 'recheck', label: 'Нужна повторная проверка', tone: 'warn' });
    return chips;
}

// ---------- фильтр «Последние ошибки» ----------

export interface MistakeItem
{
    id: string;
    attemptId: string;
    taskId: AnyTaskId;
    at: number;
    title: string;
    detail: string;
}

function maxX (a: Attempt): number
{
    return a.samples.reduce((m, s) => Math.max(m, s.x), a.conditions.x0);
}

const ML_FAIL: Record<string, string> = {
    too_high: 'Ошибка модели выше цели',
    slow: 'Модель не успела доучиться',
    diverged: 'Ошибка взлетела при обучении',
    underfit: 'Модель слишком простая',
    overfit: 'Модель переобучилась'
};

function mlFailKind (a: MlAttempt): string
{
    const task = ML_TASKS[a.taskId];
    if (a.diverged) return 'diverged';
    if (task.kind === 'fit') return 'too_high';
    if (task.kind === 'overfit') return a.loss > task.maxLoss ? 'underfit' : 'overfit';
    return 'slow';
}

export function recentMistakes (attempts: Attempt[], limit = 20, mathAttempts: MathAttempt[] = [], mlAttempts: MlAttempt[] = []): MistakeItem[]
{
    const items: MistakeItem[] = [];
    // Обучающая башня: прогноз не совпал или модель не прошла проверку.
    const mlPredicted = new Set<string>();
    for (const a of mlAttempts)
    {
        const task = ML_TASKS[a.taskId];
        if (!task) continue;
        const pred = a.prediction;
        const predKey = `${a.taskId}-${pred?.at ?? 0}`;
        if (pred?.optionId && pred.optionId !== 'unsure' && pred.optionId !== task.prediction.matchingId && !mlPredicted.has(predKey))
        {
            mlPredicted.add(predKey);
            const opt = task.prediction.options.find(o => o.id === pred.optionId);
            items.push({ id: `${a.id}-pred`, attemptId: a.id, taskId: a.taskId, at: a.endedAt, title: 'Прогноз не совпал с наблюдением', detail: `${task.title}: «${opt?.text ?? pred.text}»` });
        }
        if (!a.success)
        {
            const kind = mlFailKind(a);
            const what = a.params.degree !== undefined
                ? `степень ${a.params.degree}, ошибка на новых точках ${fmtLoss(a.testLoss ?? 0)}`
                : a.params.eta !== undefined
                    ? `η = ${fmt(a.params.eta)}, ошибка ${fmtLoss(a.loss)}`
                    : `k = ${fmt(a.params.k ?? 0)}, b = ${fmt(a.params.b ?? 0)}, MSE = ${fmtLoss(a.loss)}`;
            items.push({ id: `${a.id}-fail`, attemptId: a.id, taskId: a.taskId, at: a.endedAt, title: ML_FAIL[kind], detail: `${task.title}: ${what}` });
        }
    }
    // Обсерватория: прогноз не совпал или луч прошёл мимо звёзд.
    const predicted = new Set<string>();
    for (const a of mathAttempts)
    {
        const task = MATH_TASKS[a.taskId];
        if (!task) continue;
        const pred = a.prediction;
        const predKey = `${a.taskId}-${pred?.at ?? 0}`;
        if (pred?.optionId && pred.optionId !== 'unsure' && pred.optionId !== task.prediction.matchingId && !predicted.has(predKey))
        {
            predicted.add(predKey);
            const opt = task.prediction.options.find(o => o.id === pred.optionId);
            items.push({ id: `${a.id}-pred`, attemptId: a.id, taskId: a.taskId, at: a.endedAt, title: 'Прогноз не совпал с наблюдением', detail: `${task.title}: «${opt?.text ?? pred.text}»` });
        }
        if (!a.success)
        {
            const missed = a.targets.filter((_, i) => !a.hits[i]).map(p => `(${fmt(p.x)}; ${fmt(p.y)})`).join(', ');
            items.push({ id: `${a.id}-miss`, attemptId: a.id, taskId: a.taskId, at: a.endedAt, title: 'Луч прошёл мимо звёзд', detail: `${task.title}: k = ${fmt(a.k)}, b = ${fmt(a.b)}; мимо ${missed}` });
        }
    }
    for (const a of attempts)
    {
        const task = TASKS[a.taskId];
        if (!task || a.kind === 'compare') continue;
        const at = a.endedAt ?? a.startedAt;
        if (a.prediction?.optionId && a.prediction.optionId !== 'unsure' && a.prediction.optionId !== task.prediction.matchingId && a.result)
        {
            const opt = task.prediction.options.find(o => o.id === a.prediction!.optionId);
            items.push({
                id: `${a.id}-pred`,
                attemptId: a.id,
                taskId: a.taskId,
                at,
                title: 'Прогноз не совпал с наблюдением',
                detail: `${task.title}: «${opt?.text ?? a.prediction.text}»`
            });
        }
        if (a.result?.outcome === 'out_of_bounds')
        {
            items.push({ id: `${a.id}-oob`, attemptId: a.id, taskId: a.taskId, at, title: 'Платформа вышла за участок', detail: `${task.title}: попытка остановлена на x = ${a.result.x.toFixed(1)} м` });
        }
        else if (a.result?.outcome === 'aborted' && a.samples.length > 2 && a.goal.kind === 'stop')
        {
            const mx = maxX(a);
            const detail = mx > a.goal.zone.max
                ? `проехала зону цели (дальше всего — ${mx.toFixed(1)} м)`
                : `попытка прервана на x = ${a.result.x.toFixed(1)} м`;
            items.push({ id: `${a.id}-abort`, attemptId: a.id, taskId: a.taskId, at, title: 'Остановка не получилась', detail: `${task.title}: ${detail}` });
        }
        else if (a.result?.outcome === 'replay_end')
        {
            items.push({ id: `${a.id}-replay`, attemptId: a.id, taskId: a.taskId, at, title: 'Прежний манёвр с новой массой', detail: `${task.title}: остановка на x = ${a.result.x.toFixed(1)} м` });
        }
    }
    return items.sort((a, b) => b.at - a.at).slice(0, limit);
}
