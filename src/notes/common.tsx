import { launchTask } from '../app/launch';
import { notesBack, setState, switchMode, useApp } from '../app/store';
import { AnyTaskId, PLANET_TASKS } from '../learning/catalog';
import { SUBJECT_ORDER, SUBJECTS, SubjectId } from '../learning/subjects';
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

/** Выбор предмета: на главной конспекта и на карте понятий. */
export function SubjectTabs ()
{
    const subject = useApp(s => s.subject);
    return (
        <div className="subject-switch">
            <div className="subject-tabs" role="tablist" aria-label="Предмет">
                {SUBJECT_ORDER.map(id => (
                    <button key={id} role="tab" aria-selected={subject === id} className={`subject-tab ${id}`} onClick={() => setState({ subject: id })}>
                        {SUBJECTS[id].title}
                    </button>
                ))}
            </div>
            <p className="subject-caption">{SUBJECTS[subject].tagline}</p>
        </div>
    );
}

export function Crumbs ({ title }: { title: string })
{
    return (
        <div className="crumbs">
            <button className="back-link" onClick={() => notesBack()}>Назад</button>
            <span className="muted small">{title}</span>
        </div>
    );
}
