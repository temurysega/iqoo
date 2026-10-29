import { useMemo, useState } from 'react';
import { notesBack, notesPush, showToast } from '../app/store';
import { SUBJECTS } from '../learning/subjects';
import { TopicId, TOPICS } from '../learning/topics';
import { saveBinaryFile } from '../platform/native';
import type { Note } from '../shared/model';
import { createFreeNote, deleteFreeNote, listExperiments, listNotes, renameNote } from '../storage/repo';
import { formatDate, useDb } from '../ui/hooks';
import { Crumbs } from './common';
import { NoteEditor, openWikiLink } from './Editor';
import { backlinks, isFreeNoteId, LINK_RE, normalizeTitle, plainText, resolveLink } from './links';
import { buildVaultZip } from './obsidian';

// Свои заметки по любому уроку: ссылки [[…]] на темы и другие заметки,
// обратные ссылки и выгрузка всего конспекта папкой для Obsidian.

/** Ссылки заметки в том написании, в каком их набрал ученик. */
function outgoingTitles (note: Note): string[]
{
    const seen = new Map<string, string>();
    for (const m of plainText(note.editorJson).matchAll(LINK_RE))
    {
        const key = normalizeTitle(m[1]);
        if (key && !seen.has(key)) seen.set(key, m[1].trim());
    }
    return [...seen.values()];
}

/** Откуда пришла обратная ссылка: конспект темы или своя заметка. */
function openNote (n: Note): void
{
    if (isFreeNoteId(n.id)) notesPush({ name: 'note', noteId: n.id });
    else if (n.topicIds[0]) notesPush({ name: 'topic', topicId: n.topicIds[0] });
}

export function noteLabel (n: Note): string
{
    if (isFreeNoteId(n.id)) return n.title;
    const t = TOPICS[n.topicIds[0] as TopicId];
    return t ? `Конспект темы «${t.title}»` : n.title;
}

export function Backlinks ({ title, selfId, notes }: { title: string; selfId: string | null; notes: Note[] })
{
    const list = backlinks(title, notes, selfId);
    if (list.length === 0) return <p className="small muted">Пока ни одна заметка не ссылается на «{title}». Напиши в любой заметке [[{title}]].</p>;
    return (
        <div className="relations">
            {list.map(n => (
                <div className="relation" key={n.id}>
                    <span className="kind">ссылается сюда</span>
                    <button className="btn small soft" onClick={() => openNote(n)}>{noteLabel(n)}</button>
                    <span className="small muted">{formatDate(n.updatedAt)}</span>
                </div>
            ))}
        </div>
    );
}

export function FreeNotePage ({ noteId }: { noteId: string })
{
    const notes = useDb(listNotes, [], ['notes']);
    const note = notes?.find(n => n.id === noteId);
    const [title, setTitle] = useState<string | null>(null);

    if (!notes) return <><Crumbs title="Моя заметка" /><p className="muted">Загрузка…</p></>;
    if (!note) return <><Crumbs title="Моя заметка" /><div className="empty">Заметка удалена или не найдена.</div></>;

    const commitTitle = () =>
    {
        const next = title?.trim();
        setTitle(null);
        if (next && next !== note.title) void renameNote(note.id, next);
    };
    const remove = async () =>
    {
        if (!window.confirm(`Удалить заметку «${note.title}»? Это нельзя отменить.`)) return;
        await deleteFreeNote(note.id);
        showToast('Заметка удалена');
        notesBack();
    };
    const outgoing = outgoingTitles(note);

    return (
        <>
            <Crumbs title="Моя заметка" />
            <input className="note-title" aria-label="Название заметки" maxLength={80} value={title ?? note.title}
                onChange={e => setTitle(e.target.value)} onBlur={commitTitle} onKeyDown={e => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
            <p className="tiny muted">Изменена {formatDate(note.updatedAt)}. Из другой заметки сюда ведёт ссылка [[{note.title}]]; после переименования старые ссылки поправь вручную.</p>
            <NoteEditor noteId={note.id} topicId={null} />

            <section className="card stack">
                <h3>Ссылки из заметки</h3>
                {outgoing.length === 0
                    ? <p className="small muted">Пока нет. Напиши [[Инерция]] или выбери тему в списке «[[ ссылка» на панели редактора.</p>
                    : (
                        <div className="relations">
                            {outgoing.map(t =>
                            {
                                const target = resolveLink(t, notes);
                                const label = target.kind === 'topic'
                                    ? `${SUBJECTS[TOPICS[target.topicId].subject].icon} ${TOPICS[target.topicId].title}`
                                    : target.kind === 'note' ? `✎ ${t}` : `+ создать «${t}»`;
                                return (
                                    <div className="relation" key={t}>
                                        <span className="kind">{target.kind === 'topic' ? 'тема' : target.kind === 'note' ? 'заметка' : 'нет такой'}</span>
                                        <button className={`btn small soft ${target.kind === 'topic' ? 'cross' : ''}`} onClick={() => void openWikiLink(t)}>{label}</button>
                                    </div>
                                );
                            })}
                        </div>
                    )}
            </section>

            <section className="card stack">
                <h3>Ссылаются сюда</h3>
                <Backlinks title={note.title} selfId={note.id} notes={notes} />
            </section>

            <div className="row"><button className="btn ghost" onClick={() => void remove()}>Удалить заметку</button></div>
        </>
    );
}

/** Раздел «Мои заметки» на главной конспекта. */
export function MyNotes ()
{
    const notes = useDb(listNotes, [], ['notes']);
    const mine = useMemo(() => (notes ?? []).filter(n => isFreeNoteId(n.id)).sort((a, b) => b.updatedAt - a.updatedAt), [notes]);
    const create = async () =>
    {
        const when = new Date().toLocaleString('ru-RU', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
        const n = await createFreeNote(`Заметка ${when}`);
        notesPush({ name: 'note', noteId: n.id });
    };
    return (
        <section className="card stack my-notes">
            <div className="row between">
                <h2>Мои заметки</h2>
                <button className="btn primary small" onClick={() => void create()}>+ Новая заметка</button>
            </div>
            {mine.length === 0
                ? <p className="small muted">Конспект любого урока, задача, вопрос к учителю. Свяжи заметку с темой ссылкой [[Инерция]] — она появится на карте понятий, а на странице темы будет видно, откуда на неё ссылаются.</p>
                : (
                    <ul className="quick-list">
                        {mine.slice(0, 8).map(n => (
                            <li key={n.id}>
                                <button className="quick-item" onClick={() => notesPush({ name: 'note', noteId: n.id })}>
                                    <b>{n.title}</b>
                                    <span className="small muted">{formatDate(n.updatedAt)} · ссылок: {(n.links ?? []).length}</span>
                                </button>
                            </li>
                        ))}
                    </ul>
                )}
            {mine.length > 8 && <p className="tiny muted">Показаны последние 8 из {mine.length}. Все заметки — на карте понятий и в выгрузке.</p>}
            <ObsidianExport />
        </section>
    );
}

function ObsidianExport ()
{
    const [busy, setBusy] = useState(false);
    const run = async () =>
    {
        setBusy(true);
        try
        {
            const [notes, experiments] = await Promise.all([listNotes(), listExperiments()]);
            const zip = buildVaultZip(notes, experiments);
            const how = await saveBinaryFile(`zhivoy-konspekt-obsidian-${new Date().toISOString().slice(0, 10)}.zip`, zip, 'application/zip', 'Конспект для Obsidian', 'Папка заметок Markdown со ссылками [[…]]');
            showToast(how === 'shared' ? 'Архив готов — выбери, куда сохранить' : 'Архив для Obsidian скачан');
        }
        catch (err)
        {
            console.error(err);
            showToast('Не удалось собрать архив');
        }
        finally
        {
            setBusy(false);
        }
    };
    return (
        <div className="row">
            <button className="link-more" disabled={busy} onClick={() => void run()}>Выгрузить для Obsidian (.zip)</button>
            <span className="tiny muted">18 тем, твои заметки и выводы — файлы Markdown со ссылками [[…]].</span>
        </div>
    );
}
