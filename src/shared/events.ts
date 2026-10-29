import { EventBus } from '../game/EventBus';
import { AnyTaskId, isAnyTaskId } from '../learning/catalog';
import { isTaskId, TaskId } from '../learning/tasks';
import { isTopicId, TopicId } from '../learning/topics';
import type { Direction, SimState } from '../simulation/types';
import type { AttemptResult, Mode, StoryFlags } from './model';

// Контракты событий между оболочкой, игрой и хранилищем (раздел 12).
// Это наши события, а не API шаблона. payload проверяется до изменения состояния.

export type PauseReason = 'user' | 'hidden' | 'blur' | 'modal' | 'mode' | 'technical' | 'recovered';

export interface AppEvents
{
    'attempt:start': { attemptId: string; taskId: TaskId; modelVersion: string; initialState: SimState };
    'input:change': { attemptId: string; tick: number; direction: Direction };
    'attempt:paused': { attemptId: string; reason: PauseReason };
    'attempt:finished': { attemptId: string; result: AttemptResult; summary: string };
    'note:open': { topicId: TopicId; experimentId: string | null };
    'mode:change': { mode: Mode; topicId: TopicId | null; experimentId: string | null };
    // Внутренние события игры.
    'scene:ready': { key: 'Map' | 'Lab' };
    'map:walk-to': { taskId: AnyTaskId };
    'map:arrived': { taskId: AnyTaskId };
    'map:progress': StoryFlags;
    /** Открыт или закрыт диалог станции: камера берёт крупный план. */
    'map:dialog': { taskId: AnyTaskId | null };
    'lab:layout': { taskId: TaskId };
}

type Validator<T> = (p: T) => boolean;
const isId = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length < 200;
const isDir = (v: unknown) => v === -1 || v === 0 || v === 1;

const validators: { [K in keyof AppEvents]?: Validator<AppEvents[K]> } = {
    'attempt:start': p => isId(p.attemptId) && isTaskId(p.taskId) && isId(p.modelVersion),
    'input:change': p => isId(p.attemptId) && Number.isInteger(p.tick) && p.tick >= 0 && isDir(p.direction),
    'attempt:paused': p => isId(p.attemptId),
    'attempt:finished': p => isId(p.attemptId) && !!p.result,
    'note:open': p => isTopicId(p.topicId) && (p.experimentId === null || isId(p.experimentId)),
    'mode:change': p => (p.mode === 'adventure' || p.mode === 'notes') && (p.topicId === null || isTopicId(p.topicId)),
    'map:walk-to': p => isAnyTaskId(p.taskId),
    'map:arrived': p => isAnyTaskId(p.taskId),
    'lab:layout': p => isTaskId(p.taskId)
};

export function emit<K extends keyof AppEvents> (name: K, payload: AppEvents[K]): void
{
    const check = validators[name] as Validator<AppEvents[K]> | undefined;
    if (check && !check(payload))
    {
        console.warn(`[events] отклонён некорректный payload для ${name}`);
        return;
    }
    EventBus.emit(name, payload);
}

/** Подписка возвращает функцию отписки: её вызывают при закрытии сцены или компонента. */
export function on<K extends keyof AppEvents> (name: K, handler: (payload: AppEvents[K]) => void): () => void
{
    EventBus.on(name, handler);
    return () => { EventBus.off(name, handler); };
}
