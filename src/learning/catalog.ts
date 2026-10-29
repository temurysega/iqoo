import { MATH_STORY_TASKS, MATH_TASKS, MathTaskDef, MathTaskId } from './mathTasks';
import { PlanetId, SubjectId } from './subjects';
import { STORY_TASKS, TASKS, TaskDef, TaskId } from './tasks';

// Общий каталог заданий всех предметов: для дневника, конспекта и статусов.

export type AnyTaskId = TaskId | MathTaskId;
export type AnyTask = TaskDef | MathTaskDef;

export const ALL_TASKS: Record<AnyTaskId, AnyTask> = { ...TASKS, ...MATH_TASKS };

export function taskMeta (id: AnyTaskId): AnyTask
{
    return ALL_TASKS[id];
}

export function isAnyTaskId (v: unknown): v is AnyTaskId
{
    return typeof v === 'string' && v in ALL_TASKS;
}

export function isMathTaskId (v: unknown): v is MathTaskId
{
    return typeof v === 'string' && v in MATH_TASKS;
}

export function subjectOfTask (id: AnyTaskId): SubjectId
{
    return ALL_TASKS[id].subject;
}

/** Сюжетные станции и задача переноса для каждой планеты. */
export const PLANET_TASKS: Record<PlanetId, { story: AnyTaskId[]; transfer: AnyTaskId }> = {
    ice: { story: STORY_TASKS, transfer: 'rescue' },
    light: { story: MATH_STORY_TASKS, transfer: 'beam-speed' }
};

export function nextAnyTask (id: AnyTaskId): AnyTaskId | null
{
    const planet: PlanetId = subjectOfTask(id) === 'physics' ? 'ice' : 'light';
    const list = [...PLANET_TASKS[planet].story, PLANET_TASKS[planet].transfer];
    const i = list.indexOf(id);
    return i >= 0 && i < list.length - 1 ? list[i + 1] : null;
}
