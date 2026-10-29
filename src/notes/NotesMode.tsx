import { useMemo, useRef, useState } from 'react';
import { NotesRoute, notesPush, setState, showToast, updateSettings, useApp } from '../app/store';
import { AnyTaskId, taskMeta } from '../learning/catalog';
import { deriveStatuses, recentMistakes, statusChips } from '../learning/status';
import { SUBJECT_ORDER, SUBJECTS, SubjectId } from '../learning/subjects';
import { RELATION_LABEL, RELATIONS, SOURCES, TOPIC_ORDER, TopicId, TOPICS, topicsOf } from '../learning/topics';
import { copyText, saveJsonFile, saveTextFile } from '../platform/native';
import type { Audience } from '../shared/model';
import { experimentForAttempt, listAttempts, listEvents, listExperiments, listMathAttempts, listMlAttempts, listNotes, lowEndDevice, topicNoteId } from '../storage/repo';
import { backupCurrent, checkImport, exportAll, getBackup, importAll } from '../storage/transfer';
import { ExperimentCard } from '../ui/ExperimentCard';
import { formatDate, useDb } from '../ui/hooks';
import { NoteEditor } from './Editor';
import { buildKonspekt, konspektFileName } from './exportKonspekt';
import { Crumbs, LAB_NAME, startLab, transferOf } from './common';
import { addPersonalLink, KnowledgeMap, removePersonalLink } from './KnowledgeMap';
import { ExamPage } from './ExamPage';
import { InstallCard } from './InstallCard';
import { Backlinks, FreeNotePage, MyNotes } from './FreeNotePage';
import { ReviewBanner, ReviewPage } from './ReviewPage';

// Конспект — полноценный способ работать с тем же материалом без сюжета.

function firstSentence (text: string): string
{
    const first = text.split('. ')[0];
    return /[.!?]$/.test(first) ? first : `${first}.`;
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
                {route.name === 'review' && <ReviewPage />}
                {route.name === 'exam' && <ExamPage subject={route.subject} />}
                {route.name === 'note' && <FreeNotePage noteId={route.noteId} />}
            </div>
        </div>
    );
}

function routeKey (r: NotesRoute): string
{
    if (r.name === 'topic') return `topic-${r.topicId}`;
    if (r.name === 'experiment') return `exp-${r.experimentId}`;
    if (r.name === 'exam') return `exam-${r.subject}`;
    if (r.name === 'note') return `note-${r.noteId}`;
    return r.name;
}

function useStatuses ()
{
    const events = useDb(listEvents, [], ['events']);
    const experiments = useDb(listExperiments, [], ['experiments']);
    return { statuses: useMemo(() => deriveStatuses(events ?? [], experiments ?? []), [events, experiments]), experiments };
}

function SubjectTabs ()
{
    const subject = useApp(s => s.subject);
    return (
        <div className="subject-tabs" role="tablist" aria-label="Предмет">
            {SUBJECT_ORDER.map(id => (
                <button key={id} role="tab" aria-selected={subject === id} className={`subject-tab ${id}`} onClick={() => setState({ subject: id })}>
                    <span aria-hidden="true">{SUBJECTS[id].icon}</span> {SUBJECTS[id].title}
                    <small>{SUBJECTS[id].tagline}</small>
                </button>
            ))}
        </div>
    );
}

/** «Забрать конспект»: файл Markdown (на Android — «Поделиться») или копия в буфер. */
function TakeKonspekt ({ subject, topicId, label }: { subject: SubjectId; topicId?: TopicId; label: string })
{
    const audience = useApp(s => s.settings.audience);
    const [busy, setBusy] = useState(false);
    const make = () => buildKonspekt(subject, topicId ? [topicId] : undefined, audience !== 'school' || !!topicId);
    const save = async () =>
    {
        setBusy(true);
        try
        {
            const text = await make();
            const how = await saveTextFile(konspektFileName(subject, topicId), text, 'text/markdown', 'Конспект', `Конспект: ${topicId ? TOPICS[topicId].title : SUBJECTS[subject].title}`);
            showToast(how === 'shared' ? 'Конспект готов — выбери, куда сохранить' : 'Конспект скачан (.md)');
        }
        catch (err)
        {
            console.error(err);
            showToast('Не удалось сохранить конспект');
        }
        finally
        {
            setBusy(false);
        }
    };
    const copy = async () =>
    {
        const ok = await copyText(await make());
        showToast(ok ? 'Конспект скопирован в буфер обмена' : 'Не удалось скопировать');
    };
    return (
        <div className="row">
            <button className="btn primary" disabled={busy} onClick={() => void save()}>{label}</button>
            <button className="btn soft" disabled={busy} onClick={() => void copy()}>Скопировать текст</button>
        </div>
    );
}

function Home ()
{
    const { statuses, experiments } = useStatuses();
    const last = experiments?.[0];
    const subject = useApp(s => s.subject);
    const audience = useApp(s => s.settings.audience);
    const flags = useApp(s => s.progress.storyFlags);
    const student = audience === 'student';
    const transfer = transferOf(subject);
    const transferDone = subject === 'physics' ? flags.rescueDocked : subject === 'math' ? flags.bridgeDone : flags.forecastDone;
    const ids = topicsOf(subject);

    return (
        <>
            <div className="stack" style={{ gap: 4 }}>
                <h1>{student ? 'Быстрый конспект' : 'Конспект'}</h1>
                <p className="muted">{student
                    ? 'Главное по темам за минуту: формулы, определения и строгий блок для старшеклассника и студента. Конспект можно забрать файлом.'
                    : 'Темы, карта понятий, твои записи и карточки опытов. Всё, что ты делаешь в приключении, появляется здесь.'}</p>
            </div>

            <ReviewBanner />

            <SubjectTabs />

            {student && (
                <section className={`card quick stack ${subject}`}>
                    <div className="row between">
                        <h2>{SUBJECTS[subject].title}: главное</h2>
                        <span className="chip">{SUBJECTS[subject].tagline}</span>
                    </div>
                    <ul className="quick-list">
                        {ids.map(id =>
                        {
                            const t = TOPICS[id];
                            return (
                                <li key={id}>
                                    <button className="quick-item" onClick={() => notesPush({ name: 'topic', topicId: id })}>
                                        <b>{t.title}</b>{t.formula && <span className="formula">{t.formula}</span>}
                                        <span className="small muted">{firstSentence(t.theory[0])}</span>
                                    </button>
                                </li>
                            );
                        })}
                    </ul>
                    <TakeKonspekt subject={subject} label={`Забрать конспект: ${SUBJECTS[subject].title} (.md)`} />
                </section>
            )}

            <MyNotes />

            {last && (
                <section className="stack">
                    <h2>Последний опыт</h2>
                    <ExperimentCard experimentId={last.id} variant="compact" context="notes" />
                </section>
            )}

            <section className="stack">
                <h2>Темы: {SUBJECTS[subject].title.toLowerCase()}</h2>
                <div className="topic-grid">
                    {ids.map(id =>
                    {
                        const t = TOPICS[id];
                        return (
                            <button key={id} className={`topic-tile ${t.subject}`} onClick={() => notesPush({ name: 'topic', topicId: id })}>
                                <h3>{t.title} {t.formula && <span className="formula">{t.formula}</span>}</h3>
                                <span className="small muted">{t.opens}</span>
                                <span className="chips">{statusChips(statuses[id]).map(c => <span key={c.key} className={`chip ${c.tone}`}>{c.label}</span>)}</span>
                            </button>
                        );
                    })}
                </div>
                {!student && <TakeKonspekt subject={subject} label="Забрать конспект (.md)" />}
            </section>

            <InstallCard compact />

            <section className="home-actions" aria-label="Разделы">
                <button className="btn soft" onClick={() => notesPush({ name: 'graph' })}>Карта понятий</button>
                <button className="btn soft" onClick={() => notesPush({ name: 'diary' })}>Все опыты</button>
                <button className="btn soft" onClick={() => notesPush({ name: 'mistakes' })}>Последние ошибки</button>
                <button className="btn soft" onClick={() => notesPush({ name: 'review' })}>Повторение</button>
                <button className="btn soft" onClick={() => notesPush({ name: 'exam', subject })}>Подготовка к контрольной</button>
                <button className="btn soft" onClick={() => startLab(transfer, taskMeta(transfer).primaryTopicId)}>Проверить себя: {taskMeta(transfer).title}{transferDone ? ' ✓' : ''}</button>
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
    const audience = useApp(s => s.settings.audience);
    const [linkTarget, setLinkTarget] = useState<TopicId | ''>('');
    const notes = useDb(listNotes, [], ['notes']);
    const [linkLabel, setLinkLabel] = useState('');
    const rel = RELATIONS.filter(r => r.source === topicId || r.target === topicId);
    const mine = links.filter(l => l.source === topicId || l.target === topicId);
    const task = taskMeta(t.labTaskId as AnyTaskId);
    const transfer = transferOf(t.subject);

    return (
        <>
            <Crumbs title={`Тема · ${SUBJECTS[t.subject].title}`} />
            <div className="stack" style={{ gap: 8 }}>
                <h1 className="row">{t.title} {t.formula && <span className="formula">{t.formula}</span>}</h1>
                <div className="chips">
                    <span className={`chip subject-chip ${t.subject}`}>{SUBJECTS[t.subject].icon} {SUBJECTS[t.subject].title}</span>
                    {statusChips(statuses[topicId]).map(c => <span key={c.key} className={`chip ${c.tone}`}>{c.label}</span>)}
                </div>
            </div>

            <section className="card theory">
                {t.theory.map((p, i) => <p key={i}>{p}</p>)}
                <div className="sources">{t.sourceIds.map(id => <span key={id}>Источник: {SOURCES[id].title}</span>)}</div>
            </section>

            <details className="card advanced" open={audience === 'student'}>
                <summary>Для старшеклассника и студента</summary>
                <ul>{t.advanced.map((p, i) => <li key={i}>{p}</li>)}</ul>
            </details>

            <section className="card stack">
                <h3>Посмотреть в опыте</h3>
                <p className="small muted">{t.opens}</p>
                <div className="row">
                    <button className="btn primary" onClick={() => startLab(task.id, topicId)}>{LAB_NAME[t.subject]}: {task.title}</button>
                    {topicId !== 'idealization' && topicId !== 'coords' && <button className="btn soft" onClick={() => startLab(transfer, topicId)}>Проверить себя</button>}
                </div>
            </section>

            <section className="card stack">
                <h3>Забрать конспект темы</h3>
                <p className="small muted">Теория, формулы, блок для студента, твои заметки и выводы из опытов — одним файлом.</p>
                <TakeKonspekt subject={t.subject} topicId={topicId} label="Скачать .md" />
            </section>

            <section className="stack">
                <h2>Мой конспект</h2>
                <p className="small muted">Сюда автоматически попадают карточки опытов этой темы. Карточку можно удалить из текста — в истории опытов она останется.</p>
                <NoteEditor noteId={topicNoteId(topicId)} topicId={topicId} />
            </section>

            <section className="card stack">
                <h3>Связи</h3>
                <div className="relations">
                    {rel.map(r =>
                    {
                        const other = r.source === topicId ? r.target : r.source;
                        const cross = TOPICS[other].subject !== t.subject;
                        return (
                            <div className="relation" key={r.id}>
                                <span className="kind">{r.source === topicId ? RELATION_LABEL[r.kind] : `${RELATION_LABEL[r.kind]} (обратно)`}</span>
                                <button className={`btn small soft ${cross ? 'cross' : ''}`} onClick={() => notesPush({ name: 'topic', topicId: other })}>{cross ? `${SUBJECTS[TOPICS[other].subject].icon} ` : ''}{TOPICS[other].title}</button>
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
                        {TOPIC_ORDER.filter(id => id !== topicId).map(id => <option key={id} value={id}>{SUBJECTS[TOPICS[id].subject].icon} {TOPICS[id].title}</option>)}
                    </select>
                    <input type="text" style={{ flex: '2 1 200px' }} placeholder="Почему они связаны (необязательно)" value={linkLabel} maxLength={60} onChange={e => setLinkLabel(e.target.value)} />
                    <button className="btn soft" disabled={!linkTarget} onClick={() => { if (linkTarget) void addPersonalLink(topicId, linkTarget, linkLabel); setLinkTarget(''); setLinkLabel(''); }}>Связать</button>
                </div>
                <h4>Ссылаются из заметок</h4>
                {notes ? <Backlinks title={t.title} selfId={topicNoteId(topicId)} notes={notes} /> : null}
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
            {list && list.length === 0 && <div className="empty">Опытов пока нет. Начни с лаборатории «Участок без питания», со «Звёздной арки» на Планете Света или с «Поля точек» на Планете Данных.</div>}
            {list?.map(e => <ExperimentCard key={e.id} experimentId={e.id} variant="compact" context="notes" />)}
        </>
    );
}

function MistakesPage ()
{
    const attempts = useDb(listAttempts, [], ['attempts']);
    const mathAttempts = useDb(listMathAttempts, [], ['mathAttempts']);
    const mlAttempts = useDb(listMlAttempts, [], ['mlAttempts']);
    const items = useMemo(() => recentMistakes(attempts ?? [], 30, mathAttempts ?? [], mlAttempts ?? []), [attempts, mathAttempts, mlAttempts]);
    const open = async (attemptId: string, taskId: AnyTaskId) =>
    {
        const exp = await experimentForAttempt(attemptId);
        if (exp) notesPush({ name: 'experiment', experimentId: exp.id });
        else startLab(taskId, taskMeta(taskId).primaryTopicId);
    };
    return (
        <>
            <Crumbs title="Последние ошибки" />
            <h1>Последние ошибки</h1>
            <p className="muted small">Где прогноз разошёлся с наблюдением и какие попытки не получились. Это не оценка — это места, к которым полезно вернуться.</p>
            {attempts && mathAttempts && mlAttempts && items.length === 0 && <div className="empty">Ошибок пока нет — или ещё не было попыток.</div>}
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

    const setAudience = (a: Audience) => void updateSettings({ audience: a });

    return (
        <>
            <Crumbs title="Данные и настройки" />
            <h1>Данные и настройки</h1>

            <section className="card stack">
                <h3>Кто занимается</h3>
                <div className="options">
                    <button className="option" aria-pressed={settings.audience !== 'student'} onClick={() => setAudience('school')}>
                        <span className="dot" aria-hidden="true" />Школьник: сначала приключение и опыты
                    </button>
                    <button className="option" aria-pressed={settings.audience === 'student'} onClick={() => setAudience('student')}>
                        <span className="dot" aria-hidden="true" />Старшеклассник или студент: быстрый конспект и строгие формулировки
                    </button>
                </div>
                <p className="tiny muted">Выбор ничего не запрещает: оба режима доступны всегда.</p>
            </section>

            <section className="card stack">
                <h3>Экспорт и импорт</h3>
                <p className="small muted">Записи хранятся только на устройстве. Экспорт содержит версию схемы, заметки, карточки и условия опытов обоих предметов — сохрани файл, чтобы не потерять записи при удалении приложения.</p>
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
                <label className="check"><input type="checkbox" checked={settings.graphics === 'simple'} onChange={e => void updateSettings({ graphics: e.target.checked ? 'simple' : 'full' })} />Простая графика для слабых телефонов: без теней, меньше декора</label>
                <p className="tiny muted">{lowEndDevice() ? 'На этом устройстве простая графика включается сама — её можно выключить.' : 'Включи, если 3D-сцена тормозит или телефон греется. Опыты и расчёты не меняются.'}</p>
            </section>

            <InstallCard />

            <section className="card stack small">
                <h3>О приложении</h3>
                <p><b>Версия {__APP_VERSION__}.</b> «Живой конспект» — учебное приключение и связанные заметки. Физика на Ледяной планете (инерция, сила, масса; модель newton-1d@1, шаг 1/120 с, без сопротивления), математика на Планете Света (линейная функция; модель beam-line@1) и машинное обучение на Планете Данных (регрессия, MSE, градиентный спуск; модель ml-regression@1).</p>
                <p className="muted">Аккаунт, имя и возраст не нужны. Текст заметок не попадает в технические логи. Сторонние лицензии — в docs/SOURCES.md.</p>
            </section>
        </>
    );
}
