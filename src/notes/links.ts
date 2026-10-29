import { TOPIC_ORDER, TopicId, TOPICS } from '../learning/topics';
import type { Note } from '../shared/model';

// Ссылки [[Название]] в заметках — как в Obsidian: на тему конспекта или на свою заметку.
// Ссылка — обычный текст, поэтому заметка без потерь выгружается в Markdown.

export const LINK_RE = /\[\[([^[\]\n]{1,80})\]\]/g;

/** Сравнение названий без учёта регистра, лишних пробелов и «ё». */
export function normalizeTitle (title: string): string
{
    return title.trim().toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ');
}

/** Текст всех блоков заметки: ссылка не должна склеиваться между абзацами. */
export function plainText (json: unknown): string
{
    const parts: string[] = [];
    const walk = (n: unknown): void =>
    {
        if (!n || typeof n !== 'object') return;
        const node = n as { type?: string; text?: string; content?: unknown[] };
        if (node.type === 'text') { parts.push(node.text ?? ''); return; }
        (node.content ?? []).forEach(walk);
        if (node.type === 'paragraph' || node.type === 'heading') parts.push('\n');
    };
    walk(json);
    return parts.join('');
}

/** Нормализованные названия всех [[ссылок]] заметки, без повторов. */
export function extractLinks (json: unknown): string[]
{
    const out = new Set<string>();
    for (const m of plainText(json).matchAll(LINK_RE))
    {
        const t = normalizeTitle(m[1]);
        if (t) out.add(t);
    }
    return [...out];
}

export function isFreeNoteId (id: string): boolean
{
    return id.startsWith('free-');
}

export type LinkTarget = { kind: 'topic'; topicId: TopicId } | { kind: 'note'; noteId: string } | { kind: 'missing'; title: string };

/** Куда ведёт ссылка: сначала темы, потом свои заметки; иначе — новая заметка. */
export function resolveLink (title: string, notes: Note[]): LinkTarget
{
    const key = normalizeTitle(title);
    const topic = TOPIC_ORDER.find(id => normalizeTitle(TOPICS[id].title) === key);
    if (topic) return { kind: 'topic', topicId: topic };
    const note = notes.find(n => isFreeNoteId(n.id) && normalizeTitle(n.title) === key);
    if (note) return { kind: 'note', noteId: note.id };
    return { kind: 'missing', title: title.trim() };
}

/** Название цели ссылки, по которому её ищут другие заметки. */
export function targetTitle (t: { kind: 'topic'; topicId: TopicId } | { kind: 'note'; note: Note }): string
{
    return normalizeTitle(t.kind === 'topic' ? TOPICS[t.topicId].title : t.note.title);
}

/** Обратные ссылки: заметки, где встречается [[название]]. Заметка не ссылается сама на себя. */
export function backlinks (title: string, notes: Note[], selfId: string | null): Note[]
{
    const key = normalizeTitle(title);
    return notes.filter(n => n.id !== selfId && (n.links ?? []).includes(key));
}
