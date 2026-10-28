import { useMemo, useRef, useState } from 'react';
import { NotesRoute, notesBack, notesPush, openLab, showToast, switchMode, updateSettings, useApp } from '../app/store';
import { lab } from '../lab/controller';
import { deriveStatuses, recentMistakes, statusChips } from '../learning/status';
import { TASKS, TaskId } from '../learning/tasks';
import { RELATION_LABEL, RELATIONS, SOURCES, TOPIC_ORDER, TopicId, TOPICS } from '../learning/topics';
import { saveJsonFile } from '../platform/native';
import { experimentForAttempt, experimentsForTopic, listAttempts, listEvents, listExperiments, topicNoteId } from '../storage/repo';
import { backupCurrent, checkImport, exportAll, getBackup, importAll } from '../storage/transfer';
import { ExperimentCard } from '../ui/ExperimentCard';
import { formatDate, useDb } from '../ui/hooks';
import { NoteEditor } from './Editor';
import { addPersonalLink, KnowledgeMap, removePersonalLink } from './KnowledgeMap';

// Конспект — полноценный способ работать с тем же материалом без сюжета.

function startLab (taskId: TaskId, topicId: TopicId | null)
{
    switchMode('adventure', { topicId });
    openLab(taskId);
    void lab.openTask(taskId);
}

function Crumbs ({ title }: { title: string })
{
    return (
        <div className="crumbs">
            <button className="btn soft small" onClick={() => notesBack()} aria-label="Назад">← Назад</button>
            <span className="muted small">{title}</span>
        </div>
    );
}

export function NotesMode ()
{
    const stack = useApp(s => s.notesStack);
    const route = stack[stack.length - 1];
    const scroller = useRef<HTMLDivElement | null>(null);
    return (
        <div className="notes" ref={scroller}>
            <div className="notes-inner" key={routeKey(route)}>
                {route.name === 'home' && <Home />}
                {route.name === 'topic' && <TopicPage topicId={route.topicId} />}
                {route.name === 'experiment' && <><Crumbs title="Карточка опыта" /><ExperimentCard experimentId={route.experimentId} variant="full" context="notes" /></>}
                {route.name === 'graph' && <><Crumbs title="Карта понятий" /><h1>Карта понятий</h1><KnowledgeMap /></>}
                {route.name === 'diary' && <DiaryPage />}
                {route.name === 'mistakes' && <MistakesPage />}
                {route.name === 'data' && <DataPage />}
            </div>
        </div>
    );
}

function routeKey (r: NotesRoute): string
{
    if (r.name === 'topic') return `topic-${r.topicId}`;
    if (r.name === 'experiment') return `exp-${r.experimentId}`;
    return r.name;
}

function useStatuses ()
{
    const events = useDb(listEvents, [], ['events']);
    const experiments = useDb(listExperiments, [], ['experiments']);
    return { statuses: useMemo(() => deriveStatuses(events ?? [], experiments ?? []), [events, experiments]), experiments };
}

function Home ()
{
    const { statuses, experiments } = useStatuses();
    const last = experiments?.[0];
    const flags = useApp(s => s.progress.storyFlags);
    return (
        <>
            <div className="stack" style={{ gap: 4 }}>
                <h1>Конспект</h1>
                <p className="muted">Темы, карта понятий, твои записи и карточки опытов. Всё, что ты делаешь в приключении, появляется здесь.</p>
            </div>

            {last && (
                <section className="stack">
                    <h2>Последний опыт</h2>
                    <ExperimentCard experimentId={last.id} variant="compact" context="notes" />
                </section>
            )}

            <section className="stack">
                <h2>Темы</h2>
                <div className="topic-grid">
                    {TOPIC_ORDER.map(id =>
                    {
                        const t = TOPICS[id];
                        return (
                            <button key={id} className="topic-tile" onClick={() => notesPush({ name: 'topic', topicId: id })}>
                                <h3>{t.title} {t.formula && <span className="formula">{t.formula}</span>}</h3>
                                <span className="small muted">{t.opens}</span>
                                <span className="chips">{statusChips(statuses[id]).map(c => <span key={c.key} className={`chip ${c.tone}`}>{c.label}</span>)}</span>
                            </button>
                        );
                    })}
                </div>
            </section>

            <section className="home-actions" aria-label="Разделы">
                <button className="btn soft" onClick={() => notesPush({ name: 'graph' })}>Карта понятий</button>
                <button className="btn soft" onClick={() => notesPush({ name: 'diary' })}>Все опыты</button>
                <button className="btn soft" onClick={() => notesPush({ name: 'mistakes' })}>Последние ошибки</button>
                <button className="btn soft" onClick={() => startLab('rescue', 'force')}>Проверить себя: новая задача{flags.rescueDocked ? ' ✓' : ''}</button>
                <button className="btn soft" onClick={() => notesPush({ name: 'data' })}>Данные и настройки</button>
            </section>
        </>
    );
}

function TopicPage ({ topicId }: { topicId: TopicId })
{
    const t = TOPICS[topicId];
    const { statuses } = useStatuses();
    const links = useApp(s => s.progress.personalLinks);
    const exps = useDb(() => experimentsForTopic(topicId), [topicId], ['experiments']);
    const others = (exps ?? []).filter(e => e.noteId !== topicNoteId(topicId));
    const [linkTarget, setLinkTarget] = useState<TopicId | ''>('');
    const [linkLabel, setLinkLabel] = useState('');
    const rel = RELATIONS.filter(r => r.source === topicId || r.target === topicId);
    const mine = links.filter(l => l.source === topicId || l.target === topicId);
    const task = TASKS[t.labTaskId];

    return (
        <>
            <Crumbs title="Тема" />
            <div className="stack" style={{ gap: 8 }}>
                <h1 className="row">{t.title} {t.formula && <span className="formula">{t.formula}</span>}</h1>
                <div className="chips">{statusChips(statuses[topicId]).map(c => <span key={c.key} className={`chip ${c.tone}`}>{c.label}</span>)}</div>
            </div>

            <section className="card theory">
                {t.theory.map((p, i) => <p key={i}>{p}</p>)}
                <div className="sources">{t.sourceIds.map(id => <span key={id}>Источник: {SOURCES[id].title}</span>)}</div>
            </section>

            <section className="card stack">
                <h3>Посмотреть в опыте</h3>
                <p className="small muted">{t.opens}</p>
                <div className="row">
                    <button className="btn primary" onClick={() => startLab(task.id, topicId)}>Лаборатория: {task.title}</button>
                    {topicId !== 'idealization' && <button className="btn soft" onClick={() => startLab('rescue', topicId)}>Проверить себя</button>}
                </div>
            </section>

            <section className="stack">
                <h2>Мой конспект</h2>
                <p className="small muted">Сюда автоматически попадают карточки опытов этой темы. Карточку можно удалить из текста — в истории опытов она останется.</p>
                <NoteEditor topicId={topicId} />
            </section>

            {others.length > 0 && (
                <section className="stack">
                    <h2>Опыты по теме из других заданий</h2>
                    {others.map(e => <ExperimentCard key={e.id} experimentId={e.id} variant="compact" context="notes" />)}
                </section>
            )}

            <section className="card stack">
                <h3>Связи</h3>
                <div className="relations">
                    {rel.map(r =>
                    {
                        const other = r.source === topicId ? r.target : r.source;
                        return (
                            <div className="relation" key={r.id}>
                                <span className="kind">{r.source === topicId ? RELATION_LABEL[r.kind] : `${RELATION_LABEL[r.kind]} (обратно)`}</span>
                                <button className="btn small soft" onClick={() => notesPush({ name: 'topic', topicId: other })}>{TOPICS[other].title}</button>
                                <span className="small muted">{r.note}</span>
                            </div>
                        );
                    })}
                    {mine.map(l =>
                    {
                        const other = l.source === topicId ? l.target : l.source;
                        return (
                            <div className="relation" key={l.id}>
                                <span className="chip hint">моя связь</span>
                                <button className="btn small soft" onClick={() => notesPush({ name: 'topic', topicId: other })}>{TOPICS[other].title}</button>
                                <span className="small">{l.label}</span>
                                <button className="btn small ghost" onClick={() => void removePersonalLink(l.id)} aria-label="Удалить связь">✕</button>
                            </div>
                        );
                    })}
                </div>
                <div className="row">
                    <select aria-label="Связать с темой" style={{ flex: '1 1 160px' }} value={linkTarget} onChange={e => setLinkTarget(e.target.value as TopicId | '')}>
                        <option value="">Добавить личную связь с темой…</option>
                        {TOPIC_ORDER.filter(id => id !== topicId).map(id => <option key={id} value={id}>{TOPICS[id].title}</option>)}
                    </select>
                    <input type="text" style={{ flex: '2 1 200px' }} placeholder="Почему они связаны (необязательно)" value={linkLabel} maxLength={60} onChange={e => setLinkLabel(e.target.value)} />
                    <button className="btn soft" disabled={!linkTarget} onClick={() => { if (linkTarget) void addPersonalLink(topicId, linkTarget, linkLabel); setLinkTarget(''); setLinkLabel(''); }}>Связать</button>
                </div>
            </section>
        </>
    );
}

function DiaryPage ()
{
    const list = useDb(listExperiments, [], ['experiments']);
    return (
        <>
            <Crumbs title="Все опыты" />
            <h1>Все опыты</h1>
            <p className="muted small">Та же история, что и в дневнике исследователя. Повторный просмотр не создаёт новую попытку.</p>
            {list && list.length === 0 && <div className="empty">Опытов пока нет. Начни с лаборатории «Участок без питания».</div>}
            {list?.map(e => <ExperimentCard key={e.id} experimentId={e.id} variant="compact" context="notes" />)}
        </>
    );
}

function MistakesPage ()
{
    const attempts = useDb(listAttempts, [], ['attempts']);
    const items = useMemo(() => recentMistakes(attempts ?? []), [attempts]);
    const open = async (attemptId: string, taskId: TaskId) =>
    {
        const exp = await experimentForAttempt(attemptId);
        if (exp) notesPush({ name: 'experiment', experimentId: exp.id });
        else startLab(taskId, TASKS[taskId].primaryTopicId);
    };
    return (
        <>
            <Crumbs title="Последние ошибки" />
            <h1>Последние ошибки</h1>
            <p className="muted small">Где прогноз разошёлся с наблюдением и какие попытки не получились. Это не оценка — это места, к которым полезно вернуться.</p>
            {attempts && items.length === 0 && <div className="empty">Ошибок пока нет — или ещё не было попыток.</div>}
            {items.map(m => (
                <div className="card row between" key={m.id}>
                    <div>
                        <b>{m.title}</b>
                        <div className="small">{m.detail}</div>
                        <div className="tiny muted">{formatDate(m.at)}</div>
                    </div>
                    <button className="btn soft small" onClick={() => void open(m.attemptId, m.taskId)}>Разобрать</button>
                </div>
            ))}
        </>
    );
}

function DataPage ()
{
    const settings = useApp(s => s.settings);
    const [busy, setBusy] = useState(false);
    const [report, setReport] = useState<string | null>(null);
    const fileRef = useRef<HTMLInputElement | null>(null);
    const backup = useDb(getBackup, [], ['kv']);

    const doExport = async () =>
    {
        setBusy(true);
        try
        {
            const data = await exportAll();
            const name = `zhivoy-konspekt-${new Date().toISOString().slice(0, 10)}.json`;
            const how = await saveJsonFile(name, JSON.stringify(data, null, 2));
            showToast(how === 'shared' ? 'Файл экспорта готов — выбери, куда сохранить' : 'Файл экспорта скачан');
        }
        catch (err)
        {
            console.error(err);
            showToast('Экспорт не удался');
        }
        finally
        {
            setBusy(false);
        }
    };

    const doImport = async (file: File) =>
    {
        setReport(null);
        const text = await file.text();
        const check = checkImport(text);
        if (!check.ok)
        {
            setReport(check.message);
            return;
        }
        const c = check.counts;
        if (!window.confirm(`Заменить текущие данные содержимым файла?\nЗаметок: ${c.notes}, попыток: ${c.attempts}, опытов: ${c.experiments}.\nПеред заменой будет создана резервная копия.`)) return;
        setBusy(true);
        try
        {
            await backupCurrent();
            await importAll(check.data);
            setReport(`Импорт завершён: заметок ${c.notes}, попыток ${c.attempts}, опытов ${c.experiments}. Резервная копия прежних данных сохранена.`);
        }
        catch (err)
        {
            console.error(err);
            setReport('Импорт не удался. Данные не изменены.');
        }
        finally
        {
            setBusy(false);
        }
    };

    const restore = async () =>
    {
        if (!backup) return;
        const check = checkImport(backup.json);
        if (!check.ok || !window.confirm('Вернуть данные из резервной копии? Текущие данные будут заменены.')) return;
        await importAll(check.data);
        setReport('Данные восстановлены из резервной копии.');
    };

    return (
        <>
            <Crumbs title="Данные и настройки" />
            <h1>Данные и настройки</h1>

            <section className="card stack">
                <h3>Экспорт и импорт</h3>
                <p className="small muted">Записи хранятся только на устройстве. Экспорт содержит версию схемы, заметки, карточки и условия опытов — сохрани файл, чтобы не потерять записи при удалении приложения.</p>
                <div className="row">
                    <button className="btn primary" disabled={busy} onClick={() => void doExport()}>Экспортировать</button>
                    <button className="btn soft" disabled={busy} onClick={() => fileRef.current?.click()}>Импортировать файл</button>
                    <input ref={fileRef} type="file" accept="application/json,.json" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void doImport(f); }} />
                    {backup && <button className="btn ghost" disabled={busy} onClick={() => void restore()}>Вернуть копию от {formatDate(backup.createdAt)}</button>}
                </div>
                {report && <p className="hint-box" role="status">{report}</p>}
            </section>

            <section className="card stack">
                <h3>Настройки</h3>
                <label className="check"><input type="checkbox" checked={settings.soundEnabled} onChange={e => void updateSettings({ soundEnabled: e.target.checked })} />Негромкие звуки</label>
                <label className="check"><input type="checkbox" checked={settings.reducedMotion} onChange={e => void updateSettings({ reducedMotion: e.target.checked })} />Без декоративного движения</label>
                <label className="check"><input type="checkbox" checked={settings.inputMode === 'program'} onChange={e => void updateSettings({ inputMode: e.target.checked ? 'program' : 'hold' })} />Управление программой импульсов вместо удержания кнопок</label>
                <p className="tiny muted">Результат в режиме программы помечается отдельно.</p>
            </section>

            <section className="card stack small">
                <h3>О приложении</h3>
                <p>«Живой конспект» — учебное приключение и связанные заметки по механике: инерция, сила, масса. Модель {`newton-1d@1`}: одна ось, шаг 1/120 с, без сопротивления.</p>
                <p className="muted">Аккаунт, имя и возраст не нужны. Текст заметок не попадает в технические логи. Сторонние лицензии — в docs/SOURCES.md.</p>
            </section>
        </>
    );
}
