import { Extension, mergeAttributes, Node } from '@tiptap/core';
import { Placeholder } from '@tiptap/extensions';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PmNode } from '@tiptap/pm/model';
import { EditorContent, NodeViewWrapper, ReactNodeViewProps, ReactNodeViewRenderer, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useCallback, useEffect, useRef, useState } from 'react';
import { notesPush, onBeforeModeChange, showToast } from '../app/store';
import { SUBJECT_ORDER, SUBJECTS } from '../learning/subjects';
import { TopicId, TOPICS, topicsOf } from '../learning/topics';
import { createFreeNote, emptyTopicNote, getNote, listNotes, saveNoteJson } from '../storage/repo';
import { ExperimentCard } from '../ui/ExperimentCard';
import { useDb } from '../ui/hooks';
import { isFreeNoteId, LINK_RE, resolveLink } from './links';

// Заметка хранится как JSON редактора; опыт живёт в отдельной сущности,
// а в тексте остаётся блок-ссылка с устойчивым blockId.

function ExperimentNodeView ({ node, selected }: ReactNodeViewProps)
{
    const experimentId = node.attrs.experimentId as string | null;
    return (
        <NodeViewWrapper className={`node-card ${selected ? 'selected' : ''}`} data-block-id={node.attrs.blockId as string}>
            {experimentId
                ? <ExperimentCard experimentId={experimentId} variant="inline" context="notes" />
                : <div className="card small">Опыт не найден: привязка утрачена.</div>}
        </NodeViewWrapper>
    );
}

export const ExperimentCardNode = Node.create({
    name: 'experimentCard',
    group: 'block',
    atom: true,
    selectable: true,
    draggable: false,
    addAttributes ()
    {
        return {
            blockId: {
                default: null,
                parseHTML: el => el.getAttribute('data-block-id'),
                renderHTML: a => ({ 'data-block-id': a.blockId as string })
            },
            experimentId: {
                default: null,
                parseHTML: el => el.getAttribute('data-experiment-id'),
                renderHTML: a => ({ 'data-experiment-id': a.experimentId as string })
            }
        };
    },
    parseHTML ()
    {
        return [{ tag: 'div[data-experiment-card]' }];
    },
    renderHTML ({ HTMLAttributes })
    {
        return ['div', mergeAttributes(HTMLAttributes, { 'data-experiment-card': '' })];
    },
    addNodeView ()
    {
        return ReactNodeViewRenderer(ExperimentNodeView);
    }
});

/** Переход по ссылке [[…]]: тема, своя заметка или новая заметка с таким названием. */
export async function openWikiLink (title: string): Promise<void>
{
    const target = resolveLink(title, await listNotes());
    if (target.kind === 'topic') notesPush({ name: 'topic', topicId: target.topicId });
    else if (target.kind === 'note') notesPush({ name: 'note', noteId: target.noteId });
    else
    {
        const note = await createFreeNote(target.title);
        showToast(`Создана заметка «${note.title}»`);
        notesPush({ name: 'note', noteId: note.id });
    }
}

const wikiKey = new PluginKey<DecorationSet>('wikiLinks');

function linkDecorations (doc: PmNode): DecorationSet
{
    const decos: Decoration[] = [];
    doc.descendants((node, pos) =>
    {
        if (!node.isText || !node.text) return;
        for (const m of node.text.matchAll(LINK_RE))
        {
            const from = pos + (m.index ?? 0);
            decos.push(Decoration.inline(from, from + m[0].length, { class: 'wikilink', title: `Открыть «${m[1].trim()}»` }, { title: m[1] }));
        }
    });
    return DecorationSet.create(doc, decos);
}

/** Подсветка [[ссылок]] и переход по нажатию. Текст документа не меняется. */
const WikiLinks = Extension.create({
    name: 'wikiLinks',
    addProseMirrorPlugins ()
    {
        return [new Plugin<DecorationSet>({
            key: wikiKey,
            state: {
                init: (_, state) => linkDecorations(state.doc),
                apply: (tr, old) => (tr.docChanged ? linkDecorations(tr.doc) : old)
            },
            props: {
                decorations: state => wikiKey.getState(state),
                handleClick: (view, pos) =>
                {
                    const set = wikiKey.getState(view.state);
                    // Нажатие на края ссылки оставляет курсор: так её можно дописать.
                    const hit = set?.find(pos, pos).find(d => d.from < pos && pos < d.to);
                    if (!hit) return false;
                    void openWikiLink((hit.spec as { title: string }).title);
                    return true;
                }
            }
        })];
    }
});

/**
 * Редактор заметки: конспект темы (topicId) или своя заметка (topicId = null).
 * Сохранение — через 500 мс после ввода и сразу при смене режима или уходе в фон.
 */
export function NoteEditor ({ noteId, topicId }: { noteId: string; topicId: TopicId | null })
{
    const [initial, setInitial] = useState<{ id: string; json: unknown } | null>(null);

    useEffect(() =>
    {
        let alive = true;
        void getNote(noteId).then(n =>
        {
            const empty = topicId ? emptyTopicNote(topicId).editorJson : { type: 'doc', content: [{ type: 'paragraph' }] };
            if (alive) setInitial({ id: noteId, json: n?.editorJson ?? empty });
        });
        return () => { alive = false; };
    }, [noteId, topicId]);

    if (!initial || initial.id !== noteId) return <div className="editor"><div className="tiptap muted">Загрузка заметки…</div></div>;
    return <EditorInner key={noteId} noteId={noteId} topicId={topicId} initial={initial.json} />;
}

type SaveState = 'saved' | 'pending' | 'saving' | 'error';

function EditorInner ({ noteId, topicId, initial }: { noteId: string; topicId: TopicId | null; initial: unknown })
{
    const [status, setStatus] = useState<SaveState>('saved');
    const pending = useRef<unknown>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
    const notes = useDb(listNotes, [], ['notes']);

    const flush = useCallback(async () =>
    {
        if (timer.current) clearTimeout(timer.current);
        timer.current = null;
        if (pending.current === null) return;
        const json = pending.current;
        pending.current = null;
        setStatus('saving');
        try
        {
            await saveNoteJson(noteId, topicId, json);
            // Состояние «сохранено» показывается только после успешного commit.
            setStatus(pending.current === null ? 'saved' : 'pending');
        }
        catch (err)
        {
            console.error(err);
            pending.current = pending.current ?? json;
            setStatus('error');
            timer.current = setTimeout(() => void flush(), 2000);
        }
    }, [noteId, topicId]);

    const editor = useEditor({
        extensions: [
            StarterKit.configure({ heading: { levels: [2, 3] }, link: false, code: false, codeBlock: false }),
            Placeholder.configure({ placeholder: topicId
                ? 'Запиши своими словами: что ты заметил, какое правило, где можно ошибиться… Ссылка на тему или заметку — [[Название]].'
                : 'Конспект урока, задача, вопрос к учителю… Свяжи с темой: [[Инерция]] или со своей заметкой: [[Название]].' }),
            ExperimentCardNode,
            WikiLinks
        ],
        content: initial as object,
        editorProps: { attributes: { 'aria-label': topicId ? 'Мой конспект' : 'Моя заметка', class: 'tiptap' } },
        onUpdate: ({ editor: ed }) =>
        {
            pending.current = ed.getJSON();
            setStatus('pending');
            if (timer.current) clearTimeout(timer.current);
            // Сохранение с задержкой 500 мс после ввода.
            timer.current = setTimeout(() => void flush(), 500);
        }
    });

    const active = useEditorState({
        editor,
        selector: ({ editor: ed }) => ed
            ? {
                h2: ed.isActive('heading', { level: 2 }),
                bold: ed.isActive('bold'),
                italic: ed.isActive('italic'),
                bullet: ed.isActive('bulletList'),
                ordered: ed.isActive('orderedList')
            }
            : { h2: false, bold: false, italic: false, bullet: false, ordered: false }
    });

    useEffect(() =>
    {
        const onHide = () => { if (document.hidden) void flush(); };
        const onPageHide = () => void flush();
        document.addEventListener('visibilitychange', onHide);
        window.addEventListener('pagehide', onPageHide);
        // Переход между режимами выполняет немедленную запись.
        const off = onBeforeModeChange(() => void flush());
        return () =>
        {
            document.removeEventListener('visibilitychange', onHide);
            window.removeEventListener('pagehide', onPageHide);
            off();
            void flush();
        };
    }, [flush]);

    // [[ на телефонной клавиатуре набирать неудобно: ссылку можно вставить из списка.
    const insertLink = (title: string) =>
    {
        if (!title) return;
        editor?.chain().focus().insertContent(`[[${title}]] `).run();
    };

    const label: Record<SaveState, string> = { saved: 'Сохранено', pending: 'Изменения…', saving: 'Сохраняю…', error: 'Не сохранено — повторю' };
    const myNotes = (notes ?? []).filter(n => isFreeNoteId(n.id) && n.id !== noteId).sort((a, b) => a.title.localeCompare(b.title, 'ru'));

    return (
        <div className="editor">
            <div className="toolbar" role="toolbar" aria-label="Форматирование">
                <button aria-pressed={active.h2} aria-label="Заголовок" onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>H</button>
                <button aria-pressed={active.bold} aria-label="Полужирный" onClick={() => editor?.chain().focus().toggleBold().run()}><b>Ж</b></button>
                <button aria-pressed={active.italic} aria-label="Курсив" onClick={() => editor?.chain().focus().toggleItalic().run()}><i>К</i></button>
                <button aria-pressed={active.bullet} aria-label="Маркированный список" onClick={() => editor?.chain().focus().toggleBulletList().run()}>•</button>
                <button aria-pressed={active.ordered} aria-label="Нумерованный список" onClick={() => editor?.chain().focus().toggleOrderedList().run()}>1.</button>
                <select className="link-insert" aria-label="Вставить ссылку [[…]]" value="" onChange={e => insertLink(e.target.value)}>
                    <option value="">[[ ссылка</option>
                    {SUBJECT_ORDER.map(sub => (
                        <optgroup key={sub} label={SUBJECTS[sub].title}>
                            {topicsOf(sub).map(id => <option key={id} value={TOPICS[id].title}>{TOPICS[id].title}</option>)}
                        </optgroup>
                    ))}
                    {myNotes.length > 0 && (
                        <optgroup label="Мои заметки">
                            {myNotes.map(n => <option key={n.id} value={n.title}>{n.title}</option>)}
                        </optgroup>
                    )}
                </select>
                <span className="save-state" role="status">{label[status]}</span>
            </div>
            <EditorContent editor={editor} />
        </div>
    );
}
