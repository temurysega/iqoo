import type { Experiment, LearningEvent } from '../shared/model';
import { AnyTaskId, isAnyTaskId } from './catalog';

// Повторение через 1, 3 и 7 дней. Расписание не хранится отдельно, а выводится
// из опытов и событий review_done — как и учебные статусы.

export const REVIEW_DAYS = [1, 3, 7];
const DAY = 24 * 60 * 60 * 1000;

export type ReviewResult = 'ok' | 'partial' | 'forgot';

export interface ReviewItem
{
    taskId: AnyTaskId;
    /** Опыт, с выводом которого сравниваем: последний с выводом, иначе последний. */
    experiment: Experiment;
    /** Сколько повторений подряд удалось (0 — впереди повторение через 1 день). */
    stage: number;
    /** Когда пора повторять; null — все три повторения пройдены. */
    dueAt: number | null;
    history: { at: number; result: ReviewResult }[];
}

export function startOfDay (ts: number): number
{
    const d = new Date(ts);
    d.setHours(0, 0, 0, 0);
    return d.getTime();
}

function isResult (v: unknown): v is ReviewResult
{
    return v === 'ok' || v === 'partial' || v === 'forgot';
}

/**
 * Одна карточка повторения на задание. «Помню» переводит на следующую ступень,
 * «частично» оставляет ступень, «не помню» возвращает к повторению через день.
 */
export function buildReviews (experiments: Experiment[], events: LearningEvent[]): ReviewItem[]
{
    const byTask = new Map<AnyTaskId, Experiment[]>();
    for (const e of experiments)
    {
        if (e.misconceptionModelId || !isAnyTaskId(e.taskId)) continue;
        const list = byTask.get(e.taskId) ?? [];
        list.push(e);
        byTask.set(e.taskId, list);
    }
    const reviews = events.filter(e => e.type === 'review_done' && isResult(e.data.result)).sort((a, b) => a.at - b.at);
    const out: ReviewItem[] = [];
    for (const [taskId, list] of byTask)
    {
        const sorted = [...list].sort((a, b) => a.createdAt - b.createdAt);
        const withText = sorted.filter(e => e.learnerConclusion);
        const experiment = withText[withText.length - 1] ?? sorted[sorted.length - 1];
        let stage = 0;
        let base = sorted[0].createdAt;
        const history: ReviewItem['history'] = [];
        for (const r of reviews)
        {
            if (r.taskId !== taskId || r.at < sorted[0].createdAt) continue;
            const result = r.data.result as ReviewResult;
            history.push({ at: r.at, result });
            if (result === 'ok') stage = Math.min(REVIEW_DAYS.length, stage + 1);
            else if (result === 'forgot') stage = 0;
            base = r.at;
        }
        const dueAt = stage >= REVIEW_DAYS.length ? null : base + REVIEW_DAYS[stage] * DAY;
        out.push({ taskId, experiment, stage, dueAt, history });
    }
    return out.sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));
}

/** Повторение «на сегодня»: срок наступил в этот календарный день или раньше. */
export function isDue (item: ReviewItem, now: number): boolean
{
    return item.dueAt !== null && startOfDay(item.dueAt) <= startOfDay(now);
}

/** Дни будущих повторений: для напоминаний на Android. */
export function reviewPlan (items: ReviewItem[], now: number): { day: number; taskIds: AnyTaskId[] }[]
{
    const days = new Map<number, AnyTaskId[]>();
    for (const it of items)
    {
        if (it.dueAt === null) continue;
        const day = Math.max(startOfDay(it.dueAt), startOfDay(now));
        const list = days.get(day) ?? [];
        list.push(it.taskId);
        days.set(day, list);
    }
    return [...days.entries()].sort((a, b) => a[0] - b[0]).map(([day, taskIds]) => ({ day, taskIds }));
}

/** «через 2 дня», «завтра», «сегодня». */
export function dueLabel (dueAt: number, now: number): string
{
    const days = Math.round((startOfDay(dueAt) - startOfDay(now)) / DAY);
    if (days <= 0) return 'сегодня';
    if (days === 1) return 'завтра';
    const m10 = days % 10;
    const m100 = days % 100;
    const word = m10 === 1 && m100 !== 11 ? 'день' : m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14) ? 'дня' : 'дней';
    return `через ${days} ${word}`;
}
