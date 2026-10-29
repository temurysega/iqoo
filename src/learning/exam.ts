import { AnyTaskId, PLANET_TASKS, subjectOfTask, taskMeta } from './catalog';
import type { MistakeItem } from './status';
import { SUBJECTS, SubjectId } from './subjects';
import type { TopicId } from './topics';

// «Подготовка к контрольной»: мини-проверка по предмету из вопросов опытов.
// Первыми идут задания, где были ошибки, затем остальные и задача переноса.

export interface ExamQuestion
{
    taskId: AnyTaskId;
    /** Условие опыта: без него вопрос прогноза непонятен. */
    context: string;
    question: string;
    options: { id: string; text: string }[];
    correctId: string;
    /** Критерий из рубрики — объяснение после ответа. */
    explanation: string;
    topicId: TopicId;
    reason: 'mistake' | 'transfer' | 'core';
}

function hash (s: string): number
{
    let h = 2166136261;
    for (let i = 0; i < s.length; i++)
    {
        h ^= s.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return h >>> 0;
}

/** Перемешивание с зерном: порядок вариантов меняется день ото дня, но не при перерисовке. */
function shuffle<T> (list: T[], seed: number): T[]
{
    const out = [...list];
    let x = seed || 1;
    for (let i = out.length - 1; i > 0; i--)
    {
        x ^= x << 13;
        x ^= x >>> 17;
        x ^= x << 5;
        const j = (x >>> 0) % (i + 1);
        [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
}

export function buildExam (subject: SubjectId, mistakes: MistakeItem[], day = new Date().toDateString()): ExamQuestion[]
{
    const { story, transfer } = PLANET_TASKS[SUBJECTS[subject].planet];
    const withMistakes = new Set(mistakes.filter(m => subjectOfTask(m.taskId) === subject).map(m => m.taskId));
    // Задача переноса — в конце, как итоговая проверка (если в ней не было ошибки).
    const ordered: AnyTaskId[] = [
        ...story.filter(t => withMistakes.has(t)),
        ...(withMistakes.has(transfer) ? [transfer] : []),
        ...story.filter(t => !withMistakes.has(t)),
        ...(!withMistakes.has(transfer) ? [transfer] : [])
    ];
    return ordered.map(taskId =>
    {
        const t = taskMeta(taskId);
        return {
            taskId,
            context: t.storyGoal,
            question: t.prediction.question,
            options: shuffle(t.prediction.options.filter(o => o.id !== 'unsure'), hash(`${taskId}|${day}`)),
            correctId: t.prediction.matchingId,
            explanation: t.rubric,
            topicId: t.primaryTopicId,
            reason: withMistakes.has(taskId) ? 'mistake' : taskId === transfer ? 'transfer' : 'core'
        };
    });
}
