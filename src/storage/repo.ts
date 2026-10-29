import type { MathTaskId } from '../learning/mathTasks';
import type { MlTaskId } from '../learning/mlTasks';
import type { TaskId } from '../learning/tasks';
import { TOPICS, TopicId } from '../learning/topics';
import {
    Attempt,
    Experiment,
    LearningEvent,
    MathAttempt,
    MlAttempt,
    Note,
    Progress,
    Settings,
    uid
} from '../shared/model';
import { extractLinks } from '../notes/links';
import { DataStore, db, SCHEMA_VERSION } from './db';

/** Глубокая копия JSON-данных (structuredClone есть только с Chrome 98, а WebView бывает старше). */
function clone<T> (v: T): T
{
    return JSON.parse(JSON.stringify(v)) as T;
}

// Операции хранилища. Интерфейс показывает записанное состояние только
// после успешного commit транзакции: подписчики получают уведомление после tx.done.

type Listener = (stores: DataStore[]) => void;
const listeners = new Set<Listener>();

export function subscribe (listener: Listener): () => void
{
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function notifyChanged (...stores: DataStore[]): void
{
    for (const l of listeners) l(stores);
}

function prefersReducedMotion (): boolean
{
    try
    {
        return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    catch
    {
        return false;
    }
}

/** Слабое устройство: мало ядер или памяти — тогда по умолчанию включается простая графика. */
export function lowEndDevice (): boolean
{
    try
    {
        const nav = navigator as Navigator & { deviceMemory?: number };
        return (nav.hardwareConcurrency ?? 8) <= 4 || (nav.deviceMemory ?? 8) <= 3;
    }
    catch
    {
        return false;
    }
}

export function defaultSettings (): Settings
{
    return {
        id: 'settings',
        mode: null,
        audience: null,
        soundEnabled: true,
        reducedMotion: prefersReducedMotion(),
        inputMode: 'hold',
        graphics: lowEndDevice() ? 'simple' : 'full',
        reminders: false,
        reminderHour: 17,
        schemaVersion: SCHEMA_VERSION
    };
}

export function defaultProgress (): Progress
{
    return {
        id: 'progress',
        storyFlags: { delivered: [], lighthouseLit: false, rescueDocked: false, observatoryLit: false, bridgeDone: false, towerLit: false, forecastDone: false },
        topicEvidenceIds: {},
        personalLinks: []
    };
}

export async function getSettings (): Promise<Settings>
{
    const v = await (await db()).get('kv', 'settings');
    return { ...defaultSettings(), ...(v as Settings | undefined) };
}

export async function saveSettings (patch: Partial<Omit<Settings, 'id'>>): Promise<Settings>
{
    const d = await db();
    const tx = d.transaction('kv', 'readwrite');
    const cur = { ...defaultSettings(), ...((await tx.store.get('settings')) as Settings | undefined) };
    const next: Settings = { ...cur, ...patch, id: 'settings' };
    await tx.store.put(next);
    await tx.done;
    notifyChanged('kv');
    return next;
}

function withDefaults (v: Progress | undefined): Progress
{
    const d = defaultProgress();
    const p = { ...d, ...v };
    p.storyFlags = { ...d.storyFlags, ...(v?.storyFlags ?? {}) };
    return p;
}

export async function getProgress (): Promise<Progress>
{
    const v = await (await db()).get('kv', 'progress');
    return withDefaults(v as Progress | undefined);
}

export async function updateProgress (fn: (p: Progress) => Progress): Promise<Progress>
{
    const d = await db();
    const tx = d.transaction('kv', 'readwrite');
    const cur = withDefaults((await tx.store.get('progress')) as Progress | undefined);
    const next = fn(clone(cur));
    await tx.store.put(next);
    await tx.done;
    notifyChanged('kv');
    return next;
}

// ---------- попытки ----------

/** Идемпотентная запись: повторное событие завершения с тем же id не создаёт дубликат. */
export async function putAttempt (a: Attempt): Promise<void>
{
    await (await db()).put('attempts', a);
    notifyChanged('attempts');
}

export async function getAttempt (id: string): Promise<Attempt | undefined>
{
    return (await db()).get('attempts', id);
}

export async function listAttempts (): Promise<Attempt[]>
{
    const all = await (await db()).getAll('attempts');
    return all.sort((a, b) => b.startedAt - a.startedAt);
}

export async function attemptsForTask (taskId: TaskId): Promise<Attempt[]>
{
    const all = await (await db()).getAllFromIndex('attempts', 'byTask', taskId);
    return all.sort((a, b) => b.startedAt - a.startedAt);
}

/** Незавершённая попытка с контрольной точкой (после аварийного закрытия). */
export async function findRecoverable (taskId: TaskId): Promise<Attempt | undefined>
{
    const list = await attemptsForTask(taskId);
    return list.find(a => (a.status === 'running' || a.status === 'paused') && a.endedAt === null && a.checkpoint !== null);
}

// ---------- попытки в обсерватории ----------

export async function putMathAttempt (a: MathAttempt): Promise<void>
{
    await (await db()).put('mathAttempts', a);
    notifyChanged('mathAttempts');
}

export async function getMathAttempt (id: string): Promise<MathAttempt | undefined>
{
    return (await db()).get('mathAttempts', id);
}

export async function listMathAttempts (): Promise<MathAttempt[]>
{
    const all = await (await db()).getAll('mathAttempts');
    return all.sort((a, b) => b.startedAt - a.startedAt);
}

export async function mathAttemptsForTask (taskId: MathTaskId): Promise<MathAttempt[]>
{
    const all = await (await db()).getAllFromIndex('mathAttempts', 'byTask', taskId);
    return all.sort((a, b) => b.startedAt - a.startedAt);
}

// ---------- попытки в Обучающей башне ----------

export async function putMlAttempt (a: MlAttempt): Promise<void>
{
    await (await db()).put('mlAttempts', a);
    notifyChanged('mlAttempts');
}

export async function getMlAttempt (id: string): Promise<MlAttempt | undefined>
{
    return (await db()).get('mlAttempts', id);
}

export async function listMlAttempts (): Promise<MlAttempt[]>
{
    const all = await (await db()).getAll('mlAttempts');
    return all.sort((a, b) => b.startedAt - a.startedAt);
}

export async function mlAttemptsForTask (taskId: MlTaskId): Promise<MlAttempt[]>
{
    const all = await (await db()).getAllFromIndex('mlAttempts', 'byTask', taskId);
    return all.sort((a, b) => b.startedAt - a.startedAt);
}

// ---------- события и статусы ----------

function addEvidence (p: Progress, events: LearningEvent[]): Progress
{
    for (const e of events)
    {
        for (const t of e.topicIds)
        {
            const list = p.topicEvidenceIds[t] ?? [];
            if (!list.includes(e.id)) list.push(e.id);
            p.topicEvidenceIds[t] = list;
        }
    }
    return p;
}

export function makeEvent (partial: Omit<LearningEvent, 'id' | 'at'> & { at?: number }): LearningEvent
{
    return { id: uid(), at: Date.now(), ...partial };
}

export async function addEvents (events: LearningEvent[]): Promise<void>
{
    if (events.length === 0) return;
    const d = await db();
    const tx = d.transaction(['events', 'kv'], 'readwrite');
    for (const e of events) await tx.objectStore('events').put(e);
    const kv = tx.objectStore('kv');
    const p = { ...defaultProgress(), ...((await kv.get('progress')) as Progress | undefined) };
    await kv.put(addEvidence(p, events));
    await tx.done;
    notifyChanged('events', 'kv');
}

export async function listEvents (): Promise<LearningEvent[]>
{
    const all = await (await db()).getAll('events');
    return all.sort((a, b) => a.at - b.at);
}

// ---------- заметки ----------

export function topicNoteId (topicId: TopicId): string
{
    return `note-${topicId}`;
}

export function emptyTopicNote (topicId: TopicId): Note
{
    return {
        id: topicNoteId(topicId),
        topicIds: [topicId],
        title: `Мой конспект: ${TOPICS[topicId].title}`,
        editorJson: { type: 'doc', content: [{ type: 'paragraph' }] },
        blockIds: [],
        revision: 0,
        updatedAt: Date.now()
    };
}

export async function getNote (id: string): Promise<Note | undefined>
{
    return (await db()).get('notes', id);
}

export async function listNotes (): Promise<Note[]>
{
    return (await db()).getAll('notes');
}

/** id всех блоков-карточек опытов внутри JSON редактора. */
export function collectBlockIds (json: unknown): string[]
{
    const out: string[] = [];
    const walk = (n: unknown) =>
    {
        if (!n || typeof n !== 'object') return;
        const node = n as { type?: string; attrs?: { blockId?: unknown }; content?: unknown[] };
        if (node.type === 'experimentCard' && typeof node.attrs?.blockId === 'string') out.push(node.attrs.blockId);
        if (Array.isArray(node.content)) node.content.forEach(walk);
    };
    walk(json);
    return out;
}

/** Сохранение редактора. Ревизия растёт; возвращается записанная заметка. */
export async function saveNoteJson (id: string, topicId: TopicId | null, editorJson: unknown): Promise<Note>
{
    const d = await db();
    const tx = d.transaction('notes', 'readwrite');
    const cur = (await tx.store.get(id)) ?? (topicId ? emptyTopicNote(topicId) : null);
    if (!cur)
    {
        await tx.done;
        throw new Error(`note ${id} not found`);
    }
    const next: Note = {
        ...cur,
        editorJson,
        blockIds: collectBlockIds(editorJson),
        links: extractLinks(editorJson),
        revision: cur.revision + 1,
        updatedAt: Date.now()
    };
    await tx.store.put(next);
    await tx.done;
    notifyChanged('notes');
    return next;
}

// ---------- свои заметки ----------

/** Своя заметка по любому уроку: id начинается с free-, темы не привязаны. */
export async function createFreeNote (title: string): Promise<Note>
{
    const note: Note = {
        id: `free-${uid()}`,
        topicIds: [],
        title: title.trim().slice(0, 80) || 'Новая заметка',
        editorJson: { type: 'doc', content: [{ type: 'paragraph' }] },
        blockIds: [],
        links: [],
        revision: 0,
        updatedAt: Date.now()
    };
    await (await db()).put('notes', note);
    notifyChanged('notes');
    return note;
}

export async function renameNote (id: string, title: string): Promise<void>
{
    const d = await db();
    const tx = d.transaction('notes', 'readwrite');
    const cur = await tx.store.get(id);
    if (cur) await tx.store.put({ ...cur, title: title.trim().slice(0, 80) || cur.title, revision: cur.revision + 1, updatedAt: Date.now() });
    await tx.done;
    notifyChanged('notes');
}

/** Удаляет только свои заметки; конспекты тем не удаляются. */
export async function deleteFreeNote (id: string): Promise<void>
{
    if (!id.startsWith('free-')) return;
    await (await db()).delete('notes', id);
    notifyChanged('notes');
}

// ---------- опыты ----------

export type NewExperiment = Omit<Experiment, 'id' | 'noteId' | 'blockId' | 'createdAt' | 'updatedAt' | 'rubricScore'>;

/**
 * Карточка опыта и её связь с заметкой сохраняются одной транзакцией:
 * опыт, блок-ссылка в конспекте темы, события и доказательства по темам.
 */
export async function saveExperimentWithBlock (input: NewExperiment, homeTopicId: TopicId, events: LearningEvent[]): Promise<Experiment>
{
    const d = await db();
    const tx = d.transaction(['experiments', 'notes', 'events', 'kv'], 'readwrite');
    const notes = tx.objectStore('notes');
    const noteId = topicNoteId(homeTopicId);
    const note = (await notes.get(noteId)) ?? emptyTopicNote(homeTopicId);
    const blockId = uid();
    const now = Date.now();
    const experiment: Experiment = {
        ...input,
        id: uid(),
        noteId,
        blockId,
        rubricScore: null,
        createdAt: now,
        updatedAt: now
    };

    const doc = (note.editorJson && typeof note.editorJson === 'object' ? clone(note.editorJson) : { type: 'doc', content: [] }) as { type: string; content?: unknown[] };
    const content = Array.isArray(doc.content) ? doc.content : [];
    // Пустой первый абзац заменяем карточкой, чтобы конспект не начинался с пустоты.
    const onlyEmpty = content.length === 1 && (content[0] as { type?: string; content?: unknown[] }).type === 'paragraph' && !(content[0] as { content?: unknown[] }).content?.length;
    const nextContent = onlyEmpty ? [] : content;
    nextContent.push({ type: 'experimentCard', attrs: { blockId, experimentId: experiment.id } });
    nextContent.push({ type: 'paragraph' });
    doc.content = nextContent;

    await notes.put({
        ...note,
        editorJson: doc,
        blockIds: collectBlockIds(doc),
        revision: note.revision + 1,
        updatedAt: now
    });
    await tx.objectStore('experiments').put(experiment);
    const withExp = events.map(e => ({ ...e, experimentId: e.experimentId ?? experiment.id }));
    for (const e of withExp) await tx.objectStore('events').put(e);
    const kv = tx.objectStore('kv');
    const p = { ...defaultProgress(), ...((await kv.get('progress')) as Progress | undefined) };
    await kv.put(addEvidence(p, withExp));
    await tx.done;
    notifyChanged('experiments', 'notes', 'events', 'kv');
    return experiment;
}

export async function updateExperiment (id: string, patch: Partial<Omit<Experiment, 'id'>>): Promise<Experiment | undefined>
{
    const d = await db();
    const tx = d.transaction('experiments', 'readwrite');
    const cur = await tx.store.get(id);
    if (!cur)
    {
        await tx.done;
        return undefined;
    }
    const next = { ...cur, ...patch, id, updatedAt: Date.now() };
    await tx.store.put(next);
    await tx.done;
    notifyChanged('experiments');
    return next;
}

export async function getExperiment (id: string): Promise<Experiment | undefined>
{
    return (await db()).get('experiments', id);
}

export async function listExperiments (): Promise<Experiment[]>
{
    const all = await (await db()).getAll('experiments');
    return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function experimentsForTopic (topicId: TopicId): Promise<Experiment[]>
{
    const all = await (await db()).getAllFromIndex('experiments', 'byTopic', topicId);
    return all.sort((a, b) => b.createdAt - a.createdAt);
}

export async function experimentForAttempt (attemptId: string): Promise<Experiment | undefined>
{
    return (await db()).getFromIndex('experiments', 'byAttempt', attemptId);
}
