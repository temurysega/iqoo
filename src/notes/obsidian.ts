import { strToU8, zipSync } from 'fflate';
import { taskMeta } from '../learning/catalog';
import { SUBJECT_ORDER, SUBJECTS } from '../learning/subjects';
import { RELATION_LABEL, RELATIONS, SOURCES, TopicId, TOPICS, topicsOf } from '../learning/topics';
import type { Experiment, Note } from '../shared/model';
import { noteToText } from './exportKonspekt';
import { isFreeNoteId } from './links';

// Выгрузка для Obsidian: папка заметок Markdown, связанных через [[Название]].
// Темы называются так же, как в приложении, поэтому ссылки из своих заметок сразу работают.

const ROOT = 'Живой конспект';

/** Имя файла без запрещённых символов; Obsidian ищет ссылку [[…]] по имени файла. */
export function fileName (title: string): string
{
    const clean = title.replace(/[\\/:*?"<>|#^[\]]/g, ' ').replace(/\s+/g, ' ').trim();
    return (clean || 'Без названия').slice(0, 80);
}

function topicFile (id: TopicId, note: Note | undefined, experiments: Experiment[]): string
{
    const t = TOPICS[id];
    const out: string[] = [`# ${t.title}`, '', `#${SUBJECTS[t.subject].title.replace(/\s+/g, '_').toLowerCase()}`, ''];
    if (t.formula) out.push(`**Формула:** ${t.formula}`, '');
    out.push(...t.theory.flatMap(p => [p, '']));
    if (t.advanced.length) out.push('## Для старшеклассника и студента', '', ...t.advanced.map(p => `- ${p}`), '');
    const rel = RELATIONS.filter(r => r.source === id || r.target === id);
    if (rel.length)
    {
        out.push('## Связи', '');
        for (const r of rel)
        {
            const other = r.source === id ? r.target : r.source;
            out.push(`- ${RELATION_LABEL[r.kind]} [[${fileName(TOPICS[other].title)}]] — ${r.note}`);
        }
        out.push('');
    }
    const text = note ? noteToText(note.editorJson, 0).trim() : '';
    if (text) out.push('## Мой конспект', '', text, '');
    const mine = experiments.filter(e => e.topicIds.includes(id) && e.learnerConclusion);
    if (mine.length)
    {
        out.push('## Мои выводы из опытов', '');
        for (const e of mine) out.push(`- ${taskMeta(e.taskId).title}: ${e.learnerConclusion}`);
        out.push('');
    }
    out.push(`_Источники: ${t.sourceIds.map(s => SOURCES[s].title).join(' ')}_`, '');
    return out.join('\n');
}

function freeFile (note: Note): string
{
    return [`# ${note.title}`, '', noteToText(note.editorJson, 0).trim(), ''].join('\n');
}

/** Все файлы хранилища: путь → текст. Отдельно от упаковки, чтобы проверять тестами. */
export function vaultFiles (notes: Note[], experiments: Experiment[], date = new Date()): Record<string, string>
{
    const files: Record<string, string> = {};
    const day = date.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    files[`${ROOT}/Начало.md`] = [
        '# Живой конспект',
        '',
        `Выгрузка от ${day}. Открой папку «${ROOT}» в Obsidian как хранилище (Open folder as vault).`,
        '',
        ...SUBJECT_ORDER.flatMap(s => [`## ${SUBJECTS[s].title}`, '', ...topicsOf(s).map(id => `- [[${fileName(TOPICS[id].title)}]]`), '']),
        '## Мои заметки',
        '',
        ...notes.filter(n => isFreeNoteId(n.id)).map(n => `- [[${fileName(n.title)}]]`),
        ''
    ].join('\n');
    const byId = new Map(notes.map(n => [n.id, n]));
    for (const s of SUBJECT_ORDER)
    {
        for (const id of topicsOf(s)) files[`${ROOT}/${SUBJECTS[s].title}/${fileName(TOPICS[id].title)}.md`] = topicFile(id, byId.get(`note-${id}`), experiments);
    }
    const used = new Set<string>();
    for (const n of notes.filter(x => isFreeNoteId(x.id)))
    {
        let name = fileName(n.title);
        for (let k = 2; used.has(name.toLowerCase()); k++) name = `${fileName(n.title)} ${k}`;
        used.add(name.toLowerCase());
        files[`${ROOT}/Мои заметки/${name}.md`] = freeFile(n);
    }
    return files;
}

export function buildVaultZip (notes: Note[], experiments: Experiment[]): Uint8Array
{
    const files = vaultFiles(notes, experiments);
    return zipSync(Object.fromEntries(Object.entries(files).map(([p, text]) => [p, strToU8(text)])), { level: 6 });
}
