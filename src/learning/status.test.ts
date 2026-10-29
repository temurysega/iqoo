import { describe, expect, it } from 'vitest';
import type { Attempt, Experiment, LearningEvent, MlAttempt } from '../shared/model';
import { checkImport, EXPORT_FORMAT } from '../storage/transfer';
import { SCHEMA_VERSION } from '../storage/db';
import { deriveStatuses, recentMistakes, statusChips } from './status';
import { TASKS } from './tasks';

const ev = (type: LearningEvent['type'], topicIds: LearningEvent['topicIds'], data: Record<string, unknown> = {}): LearningEvent => ({
    id: Math.random().toString(36).slice(2), type, at: Date.now(), taskId: null, attemptId: null, experimentId: null, topicIds, data
});

describe('учебные статусы выводятся из событий', () =>
{
    it('прохождение сюжета само по себе не даёт отметок темы', () =>
    {
        const s = deriveStatuses([ev('story', ['inertia'])], []);
        expect(s.inertia.experiments).toBe(0);
        expect(statusChips(s.inertia).map(c => c.tone)).not.toContain('done');
    });

    it('подсказка в новой задаче видна в статусе; решение без подсказки её перекрывает', () =>
    {
        let s = deriveStatuses([ev('transfer_solved', ['force'], { withHint: true })], []);
        expect(s.force.transfer).toBe('with_hint');
        s = deriveStatuses([ev('transfer_solved', ['force'], { withHint: true }), ev('transfer_solved', ['force'], { withHint: false })], []);
        expect(s.force.transfer).toBe('no_hint');
    });

    it('пропуск объяснения не превращается в проверку', () =>
    {
        const s = deriveStatuses([ev('experiment_done', ['mass']), ev('conclusion_skipped', ['mass'])], []);
        expect(s.mass.conclusions).toBe(0);
        expect(statusChips(s.mass).find(c => c.key === 'concl')?.label).toBe('Вывод отложен');
    });

    it('«мне непонятно» в режиме СБОЙ ставит «нужна повторная проверка»', () =>
    {
        const exp = { topicIds: ['inertia'], stillUnclear: true } as unknown as Experiment;
        expect(deriveStatuses([], [exp]).inertia.needsRecheck).toBe(true);
    });
});

describe('фильтр последних ошибок', () =>
{
    const base = (patch: Partial<Attempt>): Attempt => ({
        id: 'a1', taskId: 'unpowered', modelVersion: 'newton-1d@1', kind: 'manual', conditions: TASKS.unpowered.conditions,
        goal: TASKS.unpowered.goal, prediction: null, inputLog: [], checkpoint: null, result: null, hintIds: [], arrowsShown: false,
        status: 'finished', recovered: false, replayOfAttemptId: null, sourceExperimentId: null, samples: [], compare: null,
        startedAt: 1, endedAt: 2, ...patch
    });

    it('несовпавший прогноз попадает в список, «не знаю» — нет', () =>
    {
        const wrong = base({ prediction: { optionId: 'stops', text: '', at: 1 }, result: { outcome: 'success', tick: 1, t: 1, x: 8, v: 2 } });
        const unsure = base({ id: 'a2', prediction: { optionId: 'unsure', text: '', at: 1 }, result: { outcome: 'success', tick: 1, t: 1, x: 8, v: 2 } });
        const items = recentMistakes([wrong, unsure]);
        expect(items).toHaveLength(1);
        expect(items[0].title).toBe('Прогноз не совпал с наблюдением');
    });

    it('выход за участок записывается нейтрально', () =>
    {
        const items = recentMistakes([base({ result: { outcome: 'out_of_bounds', tick: 1, t: 1, x: 12, v: 5 } })]);
        expect(items[0].title).toBe('Платформа вышла за участок');
    });

    it('Обучающая башня: взлёт ошибки и переобучение называются по сути', () =>
    {
        const ml = (patch: Partial<MlAttempt>): MlAttempt => ({
            id: 'm1', taskId: 'ml-descent', modelVersion: 'ml-regression@1', prediction: null, params: { eta: 0.2, steps: 30 },
            k: 1, b: 1, coeffs: null, loss: 1e6, testLoss: null, curve: null, forecast: null, diverged: true, success: false,
            shot: 1, hintIds: [], startedAt: 1, endedAt: 2, ...patch
        });
        const items = recentMistakes([], 20, [], [
            ml({}),
            ml({ id: 'm2', taskId: 'ml-overfit', params: { degree: 7 }, k: null, b: null, loss: 0, testLoss: 10.3, diverged: false, endedAt: 3 }),
            ml({ id: 'm3', taskId: 'ml-fit', params: { k: 1.5, b: 0 }, loss: 1.225, diverged: false, success: true, endedAt: 4 })
        ]);
        expect(items.map(i => i.title)).toEqual(['Модель переобучилась', 'Ошибка взлетела при обучении']);
        expect(items[0].detail).toContain('степень 7');
    });
});

describe('импорт проверяет файл до изменения базы', () =>
{
    const valid = {
        format: EXPORT_FORMAT, schemaVersion: SCHEMA_VERSION, exportedAt: '2026-10-28T00:00:00Z',
        notes: [{ id: 'n', topicIds: ['inertia'], revision: 1, editorJson: { type: 'doc' } }],
        attempts: [], experiments: [], events: [], progress: {}, settings: {}
    };

    it('принимает корректный экспорт', () =>
    {
        const r = checkImport(JSON.stringify(valid));
        expect(r.ok).toBe(true);
    });

    it('отклоняет не-JSON, чужой формат и повреждённые записи', () =>
    {
        expect(checkImport('{oops').ok).toBe(false);
        expect(checkImport(JSON.stringify({ ...valid, format: 'other' })).ok).toBe(false);
        const broken = checkImport(JSON.stringify({ ...valid, notes: [{ id: 'n' }] }));
        expect(broken.ok).toBe(false);
        const dup = checkImport(JSON.stringify({ ...valid, notes: [valid.notes[0], valid.notes[0]] }));
        expect(dup.ok).toBe(false);
    });

    it('файл более новой схемы получает объяснение и не применяется частично', () =>
    {
        const r = checkImport(JSON.stringify({ ...valid, schemaVersion: SCHEMA_VERSION + 1 }));
        expect(r.ok).toBe(false);
        if (!r.ok)
        {
            expect(r.reason).toBe('newer_schema');
            expect(r.message).toContain('не заменены');
        }
    });

    it('файл старой схемы 1 (без попыток обсерватории) принимается после обновления', () =>
    {
        const r = checkImport(JSON.stringify({ ...valid, schemaVersion: 1 }));
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.data.mathAttempts).toBeUndefined();
    });

    it('файл схемы 2 (без попыток Обучающей башни) принимается; повреждённая попытка башни — нет', () =>
    {
        const r = checkImport(JSON.stringify({ ...valid, schemaVersion: 2, mathAttempts: [] }));
        expect(r.ok).toBe(true);
        if (r.ok) expect(r.data.mlAttempts).toBeUndefined();
        const bad = checkImport(JSON.stringify({ ...valid, mlAttempts: [{ id: 'x', taskId: 'ml-fit', params: {}, loss: 'много', success: true }] }));
        expect(bad.ok).toBe(false);
    });

    it('слишком большой файл отклоняется по размеру', () =>
    {
        const r = checkImport('x'.repeat(10 * 1024 * 1024 + 1));
        expect(r.ok).toBe(false);
    });
});
