import { MATH_STORY_TASKS, MATH_TASKS, MathTaskDef, MathTaskId } from './mathTasks';
import { ML_STORY_TASKS, ML_TASKS, MlTaskDef, MlTaskId } from './mlTasks';
import { PlanetId, SUBJECTS, SubjectId } from './subjects';
import { STORY_TASKS, TASKS, TaskDef, TaskId } from './tasks';

// Общий каталог заданий всех предметов: для дневника, конспекта и статусов.

export type AnyTaskId = TaskId | MathTaskId | MlTaskId;
export type AnyTask = TaskDef | MathTaskDef | MlTaskDef;

export const ALL_TASKS: Record<AnyTaskId, AnyTask> = { ...TASKS, ...MATH_TASKS, ...ML_TASKS };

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

export function isMlTaskId (v: unknown): v is MlTaskId
{
    return typeof v === 'string' && v in ML_TASKS;
}

export function subjectOfTask (id: AnyTaskId): SubjectId
{
    return ALL_TASKS[id].subject;
}

/** Сюжетные станции и задача переноса для каждой планеты. */
export const PLANET_TASKS: Record<PlanetId, { story: AnyTaskId[]; transfer: AnyTaskId }> = {
    ice: { story: STORY_TASKS, transfer: 'rescue' },
    light: { story: MATH_STORY_TASKS, transfer: 'beam-speed' },
    data: { story: ML_STORY_TASKS, transfer: 'ml-forecast' }
};

export function nextAnyTask (id: AnyTaskId): AnyTaskId | null
{
    const planet = SUBJECTS[subjectOfTask(id)].planet;
    const list = [...PLANET_TASKS[planet].story, PLANET_TASKS[planet].transfer];
    const i = list.indexOf(id);
    return i >= 0 && i < list.length - 1 ? list[i + 1] : null;
}
