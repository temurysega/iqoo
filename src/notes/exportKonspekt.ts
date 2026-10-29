import { taskMeta } from '../learning/catalog';
import { SUBJECTS, SubjectId } from '../learning/subjects';
import { RELATION_LABEL, RELATIONS, SOURCES, TopicId, TOPICS, topicsOf } from '../learning/topics';
import { experimentsForTopic, getNote, topicNoteId } from '../storage/repo';

// «Забрать конспект»: темы с теорией, формулами, блоком для студента,
// своими заметками и выводами из опытов — в один текстовый файл Markdown.

/**
 * Текст заметки из JSON редактора Tiptap (без карточек опытов — они идут отдельно).
 * headingShift — на сколько уровней опустить заголовки внутри большого конспекта.
 */
export function noteToText (json: unknown, headingShift = 2): string
{
    const lines: string[] = [];
    const inline = (n: unknown): string =>
    {
        if (!n || typeof n !== 'object') return '';
        const node = n as { type?: string; text?: string; content?: unknown[] };
        if (node.type === 'text') return node.text ?? '';
        if (node.type === 'hardBreak') return '\n';
        return (node.content ?? []).map(inline).join('');
    };
    const block = (n: unknown, prefix = ''): void =>
    {
        if (!n || typeof n !== 'object') return;
        const node = n as { type?: string; attrs?: { level?: number }; content?: unknown[] };
        switch (node.type)
        {
            case 'doc':
                (node.content ?? []).forEach(c => block(c));
                return;
            case 'heading':
                lines.push(`${'#'.repeat(Math.min(6, (node.attrs?.level ?? 2) + headingShift))} ${inline(node)}`);
                return;
            case 'paragraph':
            {
                const t = inline(node).trim();
                if (t) lines.push(prefix + t);
                return;
            }
            case 'bulletList':
                (node.content ?? []).forEach(li => block(li, '- '));
                return;
            case 'orderedList':
                (node.content ?? []).forEach((li, i) => block(li, `${i + 1}. `));
                return;
            case 'listItem':
                (node.content ?? []).forEach((c, i) => block(c, i === 0 ? prefix : '   '));
                return;
            case 'blockquote':
                (node.content ?? []).forEach(c => block(c, '> '));
                return;
            default:
                (node.content ?? []).forEach(c => block(c, prefix));
        }
    };
    block(json);
    return lines.join('\n');
}

async function topicSection (id: TopicId, includeAdvanced: boolean): Promise<string>
{
    const t = TOPICS[id];
    const out: string[] = [`## ${t.title}`];
    if (t.formula) out.push(`**Формула:** ${t.formula}`);
    out.push('', ...t.theory.map(p => `${p}\n`));
    if (includeAdvanced && t.advanced.length) out.push('**Для старшеклассника и студента:**', '', ...t.advanced.map(p => `- ${p}`), '');
    const rel = RELATIONS.filter(r => r.source === id || r.target === id).map(r =>
    {
        const other = r.source === id ? r.target : r.source;
        return `${RELATION_LABEL[r.kind]} «${TOPICS[other].title}» — ${r.note}`;
    });
    if (rel.length) out.push(`**Связи:** ${rel.join('; ')}.`, '');
    const note = await getNote(topicNoteId(id));
    const text = note ? noteToText(note.editorJson).trim() : '';
    if (text) out.push('**Мои заметки:**', '', text, '');
    const exps = await experimentsForTopic(id);
    const withConclusion = exps.filter(e => e.learnerConclusion);
    if (withConclusion.length)
    {
        out.push('**Мои выводы из опытов:**', '');
        for (const e of withConclusion) out.push(`- ${taskMeta(e.taskId).title}: ${e.learnerConclusion}`);
        out.push('');
    }
    out.push(`_Источники: ${t.sourceIds.map(s => SOURCES[s].title).join(' ')}_`, '');
    return out.join('\n');
}

export async function buildKonspekt (subject: SubjectId, topicIds?: TopicId[], includeAdvanced = true): Promise<string>
{
    const s = SUBJECTS[subject];
    const ids = topicIds ?? topicsOf(subject);
    const date = new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    const parts = [`# Конспект: ${s.title} — ${s.tagline}`, `_Живой конспект · ${date}_`, ''];
    for (const id of ids) parts.push(await topicSection(id, includeAdvanced));
    return parts.join('\n');
}

export function konspektFileName (subject: SubjectId, topicId?: TopicId): string
{
    const base = topicId ? `konspekt-${topicId}` : `konspekt-${subject}`;
    return `${base}-${new Date().toISOString().slice(0, 10)}.md`;
}
