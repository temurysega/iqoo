import { mergeAttributes, Node } from '@tiptap/core';
import { Placeholder } from '@tiptap/extensions';
import { EditorContent, NodeViewWrapper, ReactNodeViewProps, ReactNodeViewRenderer, useEditor, useEditorState } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { useCallback, useEffect, useRef, useState } from 'react';
import { onBeforeModeChange } from '../app/store';
import { TopicId } from '../learning/topics';
import { emptyTopicNote, getNote, saveNoteJson, topicNoteId } from '../storage/repo';
import { ExperimentCard } from '../ui/ExperimentCard';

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

export function NoteEditor ({ topicId }: { topicId: TopicId })
{
    const noteId = topicNoteId(topicId);
    const [initial, setInitial] = useState<{ id: string; json: unknown } | null>(null);

    useEffect(() =>
    {
        let alive = true;
        void getNote(noteId).then(n =>
        {
            if (alive) setInitial({ id: noteId, json: n?.editorJson ?? emptyTopicNote(topicId).editorJson });
        });
        return () => { alive = false; };
    }, [noteId, topicId]);

    if (!initial || initial.id !== noteId) return <div className="editor"><div className="tiptap muted">Загрузка заметки…</div></div>;
    return <EditorInner key={noteId} noteId={noteId} topicId={topicId} initial={initial.json} />;
}

type SaveState = 'saved' | 'pending' | 'saving' | 'error';

function EditorInner ({ noteId, topicId, initial }: { noteId: string; topicId: TopicId; initial: unknown })
{
    const [status, setStatus] = useState<SaveState>('saved');
    const pending = useRef<unknown>(null);
    const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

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
            Placeholder.configure({ placeholder: 'Запиши своими словами: что ты заметил, какое правило, где можно ошибиться…' }),
            ExperimentCardNode
        ],
        content: initial as object,
        editorProps: { attributes: { 'aria-label': 'Мой конспект', class: 'tiptap' } },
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

    const label: Record<SaveState, string> = { saved: 'Сохранено', pending: 'Изменения…', saving: 'Сохраняю…', error: 'Не сохранено — повторю' };

    return (
        <div className="editor">
            <div className="toolbar" role="toolbar" aria-label="Форматирование">
                <button aria-pressed={active.h2} aria-label="Заголовок" onClick={() => editor?.chain().focus().toggleHeading({ level: 2 }).run()}>H</button>
                <button aria-pressed={active.bold} aria-label="Полужирный" onClick={() => editor?.chain().focus().toggleBold().run()}><b>Ж</b></button>
                <button aria-pressed={active.italic} aria-label="Курсив" onClick={() => editor?.chain().focus().toggleItalic().run()}><i>К</i></button>
                <button aria-pressed={active.bullet} aria-label="Маркированный список" onClick={() => editor?.chain().focus().toggleBulletList().run()}>•</button>
                <button aria-pressed={active.ordered} aria-label="Нумерованный список" onClick={() => editor?.chain().focus().toggleOrderedList().run()}>1.</button>
                <span className="save-state" role="status">{label[status]}</span>
            </div>
            <EditorContent editor={editor} />
        </div>
    );
}
