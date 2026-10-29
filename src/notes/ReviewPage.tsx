import { useState } from 'react';
import { notesPush, showToast, updateSettings, useApp } from '../app/store';
import { AnyTaskId, taskMeta } from '../learning/catalog';
import { dueLabel, isDue, REVIEW_DAYS, ReviewItem, ReviewResult } from '../learning/review';
import { SUBJECTS } from '../learning/subjects';
import { askReminderPermission, remindersSupported } from '../platform/reminders';
import { addEvents, makeEvent } from '../storage/repo';
import { formatDate } from '../ui/hooks';
import { useReviews } from '../ui/useReviews';
import { Crumbs, startLab, transferOf } from './common';

// Повторение через 1, 3 и 7 дней: сначала вспомнить вывод самому,
// потом сравнить с прошлой записью и критерием. Оценку ставит сам ученик.

const DAY = 24 * 60 * 60 * 1000;

/** Плашка на главной конспекта. */
export function ReviewBanner ()
{
    const items = useReviews();
    if (!items || items.length === 0) return null;
    const now = Date.now();
    const due = items.filter(i => isDue(i, now));
    const next = items.find(i => i.dueAt !== null && !isDue(i, now));
    if (due.length === 0)
    {
        return next?.dueAt
            ? <p className="small muted review-next">Следующее повторение — {dueLabel(next.dueAt, now)}: «{taskMeta(next.taskId).title}».</p>
            : null;
    }
    return (
        <section className="card review-banner row between">
            <div>
                <h2>Повторить сегодня: {due.length}</h2>
                <p className="small muted">{due.slice(0, 3).map(i => `«${taskMeta(i.taskId).title}»`).join(', ')}{due.length > 3 ? ' и другие' : ''}. Это пара минут.</p>
            </div>
            <button className="btn gold" onClick={() => notesPush({ name: 'review' })}>Повторить</button>
        </section>
    );
}

export function ReviewPage ()
{
    const items = useReviews();
    const [now] = useState(() => Date.now());
    const [open, setOpen] = useState<AnyTaskId | null>(null);
    const current = open && items ? items.find(i => i.taskId === open) ?? null : null;
    const due = items?.filter(i => isDue(i, now)) ?? [];
    const later = items?.filter(i => i.dueAt !== null && !isDue(i, now)) ?? [];
    const done = items?.filter(i => i.dueAt === null) ?? [];

    return (
        <>
            <Crumbs title="Повторение" />
            <div className="stack" style={{ gap: 4 }}>
                <h1>Повторить сегодня</h1>
                <p className="muted">Через 1, 3 и 7 дней после опыта вспомни вывод своими словами и сравни с прошлой записью. Так понимание держится дольше, чем после одного прочтения.</p>
            </div>
            {current ? <ReviewCard item={current} onDone={() => setOpen(null)} /> : (
                <>
                    <section className="stack">
                        {items && due.length === 0 && (
                            <div className="empty">{items.length === 0
                                ? 'Повторять пока нечего: проведи опыт и сохрани вывод — первое повторение будет завтра.'
                                : 'На сегодня всё повторено. Следующие повторения — ниже.'}</div>
                        )}
                        {due.map(i => <ReviewRow key={i.taskId} item={i} now={now} onOpen={() => setOpen(i.taskId)} />)}
                    </section>
                    {later.length > 0 && (
                        <section className="stack">
                            <h2>Скоро</h2>
                            {later.map(i => <ReviewRow key={i.taskId} item={i} now={now} />)}
                        </section>
                    )}
                    {done.length > 0 && (
                        <section className="stack">
                            <h2>Закреплено</h2>
                            <p className="small muted">Повторено через 1, 3 и 7 дней. Можно проверить себя на новой задаче.</p>
                            <div className="chips">{done.map(i => <span key={i.taskId} className="chip done">{SUBJECTS[taskMeta(i.taskId).subject].icon} {taskMeta(i.taskId).title}</span>)}</div>
                        </section>
                    )}
                    <RemindersCard />
                </>
            )}
        </>
    );
}

function ReviewRow ({ item, now, onOpen }: { item: ReviewItem; now: number; onOpen?: () => void })
{
    const task = taskMeta(item.taskId);
    const subject = SUBJECTS[task.subject];
    return (
        <div className={`card review-row ${task.subject}`}>
            <div>
                <b>{task.title}</b>
                <div className="small muted">{subject.icon} {subject.title} · повторение {item.stage + 1} из {REVIEW_DAYS.length}{item.dueAt && !onOpen ? ` · ${dueLabel(item.dueAt, now)}` : ''}</div>
            </div>
            {onOpen && <button className="btn primary" onClick={onOpen}>Повторить</button>}
        </div>
    );
}

function ReviewCard ({ item, onDone }: { item: ReviewItem; onDone: () => void })
{
    const task = taskMeta(item.taskId);
    const subject = SUBJECTS[task.subject];
    const [text, setText] = useState('');
    const [revealed, setRevealed] = useState(false);
    const [saving, setSaving] = useState(false);

    const save = async (result: ReviewResult) =>
    {
        setSaving(true);
        try
        {
            await addEvents([makeEvent({
                type: 'review_done',
                taskId: item.taskId,
                attemptId: item.experiment.attemptId,
                experimentId: item.experiment.id,
                topicIds: task.topicIds,
                data: { result, stage: item.stage, text: text.trim().slice(0, 2000) }
            })]);
            const stage = result === 'ok' ? item.stage + 1 : result === 'forgot' ? 0 : item.stage;
            const at = Date.now();
            showToast(stage >= REVIEW_DAYS.length
                ? 'Тема закреплена: три повторения позади'
                : `Следующее повторение — ${dueLabel(at + REVIEW_DAYS[stage] * DAY, at)}`);
            onDone();
        }
        catch (err)
        {
            console.error(err);
            showToast('Не удалось сохранить повторение');
            setSaving(false);
        }
    };

    return (
        <section className={`card stack review-card ${task.subject}`} aria-label={`Повторение: ${task.title}`}>
            <div className="row between">
                <h2>{task.title}</h2>
                <span className={`chip subject-chip ${task.subject}`}>{subject.icon} {subject.title}</span>
            </div>
            <p className="small muted">Повторение {item.stage + 1} из {REVIEW_DAYS.length} · опыт от {formatDate(item.experiment.createdAt)}</p>
            <p className="diary-prompt">Вспомни и закончи фразу — не подглядывая</p>
            <label htmlFor="review-text">{task.diaryPrompt}</label>
            <textarea id="review-text" value={text} onChange={e => setText(e.target.value)} readOnly={revealed} maxLength={2000} placeholder="…" />
            {!revealed ? (
                <div className="row end">
                    <button className="btn ghost" onClick={() => setRevealed(true)}>Не помню — показать</button>
                    <button className="btn primary" disabled={!text.trim()} onClick={() => setRevealed(true)}>Сравнить с прошлым выводом</button>
                </div>
            ) : (
                <div className="stack">
                    <div>
                        <h4>Твой вывод после опыта</h4>
                        {item.experiment.learnerConclusion
                            ? <blockquote>{item.experiment.learnerConclusion}</blockquote>
                            : <p className="small muted">Тогда объяснение было отложено — сравни с критерием.</p>}
                    </div>
                    <div className="criterion"><b>Критерий:</b> {task.rubric}</div>
                    <p className="small"><b>Насколько совпало по смыслу?</b> Оценку ставишь ты сам — приложение не проверяет текст автоматически.</p>
                    <div className="row">
                        <button className="btn primary" disabled={saving} onClick={() => void save('ok')}>Помню — смысл тот же</button>
                        <button className="btn soft" disabled={saving} onClick={() => void save('partial')}>Частично</button>
                        <button className="btn ghost" disabled={saving} onClick={() => void save('forgot')}>Не помню</button>
                    </div>
                    <div className="row">
                        <button className="btn soft small" onClick={() => startLab(transferOf(task.subject), task.primaryTopicId)}>Проверить себя на задаче</button>
                        <button className="btn soft small" onClick={() => notesPush({ name: 'topic', topicId: task.primaryTopicId })}>Открыть тему</button>
                    </div>
                </div>
            )}
            <div><button className="btn ghost small" onClick={onDone}>← К списку повторений</button></div>
        </section>
    );
}

function RemindersCard ()
{
    const settings = useApp(s => s.settings);
    const supported = remindersSupported();
    const toggle = async (on: boolean) =>
    {
        if (on && !(await askReminderPermission()))
        {
            showToast('Разреши уведомления для «Живого конспекта» в настройках Android');
            return;
        }
        await updateSettings({ reminders: on });
        showToast(on ? `Напомню о повторении в ${settings.reminderHour}:00` : 'Напоминания выключены');
    };
    return (
        <section className="card stack">
            <h3>Напоминания</h3>
            {supported ? (
                <>
                    <label className="check"><input type="checkbox" checked={settings.reminders} onChange={e => void toggle(e.target.checked)} />Напоминать о повторении уведомлением</label>
                    <label className="small row">Время напоминания:
                        <select style={{ width: 'auto' }} value={settings.reminderHour} onChange={e => void updateSettings({ reminderHour: Number(e.target.value) })}>
                            {[8, 15, 16, 17, 18, 19, 20, 21].map(h => <option key={h} value={h}>{h}:00</option>)}
                        </select>
                    </label>
                    <p className="tiny muted">Уведомление приходит только в дни, когда есть что повторить. Работает без интернета.</p>
                </>
            ) : (
                <p className="small muted">Уведомления о повторении приходят в Android-приложении. В браузере повторения видны здесь, на главной конспекта и в верхней панели.</p>
            )}
        </section>
    );
}
