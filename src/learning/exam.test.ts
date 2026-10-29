import { describe, expect, it } from 'vitest';
import { buildExam } from './exam';
import type { MistakeItem } from './status';

const mistake = (taskId: MistakeItem['taskId']): MistakeItem => ({ id: `m-${taskId}`, attemptId: 'a', taskId, at: 1, title: 'Прогноз не совпал с наблюдением', detail: '' });

describe('подготовка к контрольной', () =>
{
    it('по каждому предмету — четыре вопроса с правильным вариантом и без «не знаю»', () =>
    {
        for (const subject of ['physics', 'math', 'ml'] as const)
        {
            const exam = buildExam(subject, [], 'day');
            expect(exam).toHaveLength(4);
            for (const q of exam)
            {
                expect(q.options.some(o => o.id === q.correctId)).toBe(true);
                expect(q.options.some(o => o.id === 'unsure')).toBe(false);
                expect(q.context.length).toBeGreaterThan(10);
            }
        }
    });

    it('сначала задания с ошибками этого предмета, ошибки других предметов не мешают', () =>
    {
        const exam = buildExam('physics', [mistake('cargo'), mistake('ml-fit')], 'day');
        expect(exam[0].taskId).toBe('cargo');
        expect(exam[0].reason).toBe('mistake');
        expect(exam[3].taskId).toBe('rescue');
        expect(exam[3].reason).toBe('transfer');
        expect(exam.map(q => q.taskId)).not.toContain('ml-fit');
    });

    it('порядок вариантов стабилен в течение дня', () =>
    {
        const a = buildExam('math', [], 'Thu Oct 29 2026').map(q => q.options.map(o => o.id).join());
        const b = buildExam('math', [], 'Thu Oct 29 2026').map(q => q.options.map(o => o.id).join());
        expect(a).toEqual(b);
    });
});
