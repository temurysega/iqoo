import { describe, expect, it } from 'vitest';
import type { Experiment, LearningEvent } from '../shared/model';
import { buildReviews, dueLabel, isDue, reviewPlan, startOfDay } from './review';

const DAY = 24 * 60 * 60 * 1000;
// 28 октября 2026, 15:00 по местному времени.
const T0 = new Date(2026, 9, 28, 15, 0, 0).getTime();

const exp = (id: string, taskId: string, at: number, conclusion: string | null = 'вывод'): Experiment => ({
    id, attemptId: `a-${id}`, taskId: taskId as Experiment['taskId'], topicIds: ['inertia'], noteId: 'n', blockId: 'b',
    observedSummary: '', learnerConclusion: conclusion, misconceptionModelId: null, hypothesis: null, stillUnclear: false,
    rubricScore: null, createdAt: at, updatedAt: at
});

const review = (taskId: string, at: number, result: string): LearningEvent => ({
    id: `r-${at}`, type: 'review_done', at, taskId: taskId as LearningEvent['taskId'], attemptId: null, experimentId: null, topicIds: [], data: { result }
});

describe('повторение через 1, 3 и 7 дней', () =>
{
    it('первое повторение — на следующий день после опыта', () =>
    {
        const [item] = buildReviews([exp('e1', 'unpowered', T0)], []);
        expect(item.stage).toBe(0);
        expect(startOfDay(item.dueAt!)).toBe(startOfDay(T0 + DAY));
        expect(isDue(item, T0)).toBe(false);
        expect(isDue(item, T0 + DAY - 3 * 60 * 60 * 1000)).toBe(true);
    });

    it('«помню» сдвигает на 3, затем на 7 дней; после трёх повторений тема закреплена', () =>
    {
        const e = [exp('e1', 'unpowered', T0)];
        let items = buildReviews(e, [review('unpowered', T0 + DAY, 'ok')]);
        expect(items[0].stage).toBe(1);
        expect(startOfDay(items[0].dueAt!)).toBe(startOfDay(T0 + 4 * DAY));
        items = buildReviews(e, [review('unpowered', T0 + DAY, 'ok'), review('unpowered', T0 + 4 * DAY, 'ok')]);
        expect(startOfDay(items[0].dueAt!)).toBe(startOfDay(T0 + 11 * DAY));
        items = buildReviews(e, [review('unpowered', T0 + DAY, 'ok'), review('unpowered', T0 + 4 * DAY, 'ok'), review('unpowered', T0 + 11 * DAY, 'ok')]);
        expect(items[0].dueAt).toBeNull();
        expect(items[0].history).toHaveLength(3);
    });

    it('«частично» повторяет ту же ступень, «не помню» возвращает к одному дню', () =>
    {
        const e = [exp('e1', 'ml-fit', T0)];
        let items = buildReviews(e, [review('ml-fit', T0 + DAY, 'ok'), review('ml-fit', T0 + 4 * DAY, 'partial')]);
        expect(items[0].stage).toBe(1);
        expect(startOfDay(items[0].dueAt!)).toBe(startOfDay(T0 + 7 * DAY));
        items = buildReviews(e, [review('ml-fit', T0 + DAY, 'ok'), review('ml-fit', T0 + 4 * DAY, 'forgot')]);
        expect(items[0].stage).toBe(0);
        expect(startOfDay(items[0].dueAt!)).toBe(startOfDay(T0 + 5 * DAY));
    });

    it('одна карточка на задание: сравнение с последним сохранённым выводом, СБОЙ не повторяется', () =>
    {
        const compare = { ...exp('c1', 'unpowered', T0), misconceptionModelId: 'no-inertia' };
        const items = buildReviews([exp('e1', 'beam-points', T0, 'первый'), exp('e2', 'beam-points', T0 + 1000, null), exp('e3', 'beam-points', T0 + 2000, 'второй'), compare], []);
        expect(items).toHaveLength(1);
        expect(items[0].experiment.id).toBe('e3');
    });

    it('план напоминаний собирает задания по дням, просроченные — на сегодня', () =>
    {
        const items = buildReviews([exp('e1', 'unpowered', T0 - 5 * DAY), exp('e2', 'ml-fit', T0), exp('e3', 'beam-points', T0 + 1000)], []);
        const plan = reviewPlan(items, T0);
        expect(plan[0]).toEqual({ day: startOfDay(T0), taskIds: ['unpowered'] });
        expect(plan[1].day).toBe(startOfDay(T0 + DAY));
        expect(plan[1].taskIds.sort()).toEqual(['beam-points', 'ml-fit']);
    });

    it('подписи сроков', () =>
    {
        expect(dueLabel(T0, T0)).toBe('сегодня');
        expect(dueLabel(T0 + DAY, T0)).toBe('завтра');
        expect(dueLabel(T0 + 3 * DAY, T0)).toBe('через 3 дня');
        expect(dueLabel(T0 + 7 * DAY, T0)).toBe('через 7 дней');
    });
});
