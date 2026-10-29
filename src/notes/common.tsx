import { launchTask } from '../app/launch';
import { notesBack, switchMode } from '../app/store';
import { AnyTaskId, PLANET_TASKS } from '../learning/catalog';
import { SUBJECTS, SubjectId } from '../learning/subjects';
import type { TopicId } from '../learning/topics';

// Общие части страниц конспекта.

export const LAB_NAME: Record<SubjectId, string> = { physics: 'Лаборатория', math: 'Обсерватория', ml: 'Обучающая башня' };

export function startLab (taskId: AnyTaskId, topicId: TopicId | null): void
{
    switchMode('adventure', { topicId });
    launchTask(taskId);
}

export function transferOf (subject: SubjectId): AnyTaskId
{
    return PLANET_TASKS[SUBJECTS[subject].planet].transfer;
}

export function Crumbs ({ title }: { title: string })
{
    return (
        <div className="crumbs">
            <button className="btn soft small" onClick={() => notesBack()} aria-label="Назад">← Назад</button>
            <span className="muted small">{title}</span>
        </div>
    );
}
