import { MISCONCEPTION_CAPTION } from '../shared/model';
import type { Attempt, Experiment, LearningEvent, MathAttempt, MlAttempt, Note, Progress, Settings } from '../shared/model';
import { BackupRecord, db, SCHEMA_VERSION } from './db';
import { defaultProgress, defaultSettings, notifyChanged } from './repo';

// Экспорт и импорт. Импорт проверяет структуру и размеры до изменения базы,
// сначала создаёт локальную резервную копию и заменяет данные одной транзакцией.

export const EXPORT_FORMAT = 'zhivoy-konspekt';
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
const MAX_ITEMS = 20000;
const MAX_TEXT = 20000;

export interface ExportFile
{
    format: typeof EXPORT_FORMAT;
    schemaVersion: number;
    exportedAt: string;
    notes: Note[];
    attempts: Attempt[];
    /** С версии схемы 2; в файлах версии 1 отсутствует. */
    mathAttempts?: MathAttempt[];
    /** С версии схемы 3. */
    mlAttempts?: MlAttempt[];
    experiments: (Experiment & { caption?: string })[];
    events: LearningEvent[];
    progress: Progress;
    settings: Settings;
}

export async function exportAll (): Promise<ExportFile>
{
    const d = await db();
    const [notes, attempts, mathAttempts, mlAttempts, experiments, events, progress, settings] = await Promise.all([
        d.getAll('notes'),
        d.getAll('attempts'),
        d.getAll('mathAttempts'),
        d.getAll('mlAttempts'),
        d.getAll('experiments'),
        d.getAll('events'),
        d.get('kv', 'progress'),
        d.get('kv', 'settings')
    ]);
    return {
        format: EXPORT_FORMAT,
        schemaVersion: SCHEMA_VERSION,
        exportedAt: new Date().toISOString(),
        notes,
        attempts,
        mathAttempts,
        mlAttempts,
        // Подпись гипотезы присутствует и в экспорте.
        experiments: experiments.map(e => e.misconceptionModelId ? { ...e, caption: MISCONCEPTION_CAPTION } : e),
        events,
        progress: { ...defaultProgress(), ...(progress as Progress | undefined) },
        settings: { ...defaultSettings(), ...(settings as Settings | undefined) }
    };
}

export type ImportCheck =
    | { ok: true; data: ExportFile; counts: Record<string, number> }
    | { ok: false; reason: 'too_big' | 'not_json' | 'wrong_format' | 'newer_schema' | 'invalid'; message: string };

const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isStr = (v: unknown, max = MAX_TEXT) => typeof v === 'string' && v.length <= max;
const isNum = (v: unknown) => typeof v === 'number' && Number.isFinite(v);

function checkList (raw: unknown, name: string, item: (v: Record<string, unknown>) => boolean): string | null
{
    if (!Array.isArray(raw)) return `Раздел «${name}» должен быть списком.`;
    if (raw.length > MAX_ITEMS) return `В разделе «${name}» слишком много записей.`;
    const ids = new Set<string>();
    for (const v of raw)
    {
        if (!isObj(v) || !isStr(v.id, 200) || !item(v)) return `Запись в разделе «${name}» повреждена.`;
        if (ids.has(v.id as string)) return `В разделе «${name}» повторяется id ${v.id as string}.`;
        ids.add(v.id as string);
    }
    return null;
}

export function checkImport (text: string): ImportCheck
{
    if (text.length > MAX_IMPORT_BYTES)
    {
        return { ok: false, reason: 'too_big', message: 'Файл больше 10 МБ. Данные не изменены.' };
    }
    let raw: unknown;
    try
    {
        raw = JSON.parse(text);
    }
    catch
    {
        return { ok: false, reason: 'not_json', message: 'Это не файл экспорта: не удалось прочитать JSON. Данные не изменены.' };
    }
    if (!isObj(raw) || raw.format !== EXPORT_FORMAT)
    {
        return { ok: false, reason: 'wrong_format', message: 'Файл создан не «Живым конспектом». Данные не изменены.' };
    }
    if (!isNum(raw.schemaVersion))
    {
        return { ok: false, reason: 'invalid', message: 'В файле нет версии схемы. Данные не изменены.' };
    }
    if ((raw.schemaVersion as number) > SCHEMA_VERSION)
    {
        return {
            ok: false,
            reason: 'newer_schema',
            message: `Файл создан более новой версией приложения (схема ${raw.schemaVersion as number}, поддерживается ${SCHEMA_VERSION}). Обновите приложение — данные не заменены даже частично.`
        };
    }
    const problems = [
        checkList(raw.notes, 'заметки', v => Array.isArray(v.topicIds) && isNum(v.revision) && isObj(v.editorJson)),
        checkList(raw.attempts, 'попытки', v => isStr(v.taskId, 40) && isStr(v.modelVersion, 80) && isObj(v.conditions) && Array.isArray(v.inputLog) && isNum(v.startedAt)),
        checkList(raw.experiments, 'опыты', v => isStr(v.attemptId, 200) && Array.isArray(v.topicIds) && (v.learnerConclusion === null || isStr(v.learnerConclusion))),
        checkList(raw.events, 'события', v => isStr(v.type, 60) && isNum(v.at) && Array.isArray(v.topicIds)),
        raw.mathAttempts === undefined ? null : checkList(raw.mathAttempts, 'опыты обсерватории', v => isStr(v.taskId, 40) && isNum(v.k) && isNum(v.b) && Array.isArray(v.hits)),
        raw.mlAttempts === undefined ? null : checkList(raw.mlAttempts, 'опыты Обучающей башни', v => isStr(v.taskId, 40) && isObj(v.params) && isNum(v.loss) && typeof v.success === 'boolean')
    ].filter(Boolean);
    if (problems.length > 0)
    {
        return { ok: false, reason: 'invalid', message: `${problems[0]} Данные не изменены.` };
    }
    const data = raw as unknown as ExportFile;
    return {
        ok: true,
        data,
        counts: {
            notes: data.notes.length,
            attempts: data.attempts.length + (data.mathAttempts?.length ?? 0) + (data.mlAttempts?.length ?? 0),
            experiments: data.experiments.length,
            events: data.events.length
        }
    };
}

/** Резервная копия текущих данных перед импортом. */
export async function backupCurrent (): Promise<BackupRecord>
{
    const snapshot = await exportAll();
    const rec: BackupRecord = { id: 'backup', createdAt: Date.now(), json: JSON.stringify(snapshot) };
    await (await db()).put('kv', rec);
    return rec;
}

export async function getBackup (): Promise<BackupRecord | undefined>
{
    return (await db()).get('kv', 'backup') as Promise<BackupRecord | undefined>;
}

/** Замена данных: всё или ничего. Импорт старых схем сохраняет modelVersion попыток. */
export async function importAll (data: ExportFile): Promise<void>
{
    const d = await db();
    const tx = d.transaction(['notes', 'attempts', 'mathAttempts', 'mlAttempts', 'experiments', 'events', 'kv'], 'readwrite');
    await Promise.all([
        tx.objectStore('notes').clear(),
        tx.objectStore('attempts').clear(),
        tx.objectStore('mathAttempts').clear(),
        tx.objectStore('mlAttempts').clear(),
        tx.objectStore('experiments').clear(),
        tx.objectStore('events').clear()
    ]);
    for (const n of data.notes) await tx.objectStore('notes').put(n);
    for (const a of data.attempts) await tx.objectStore('attempts').put(a);
    for (const a of data.mathAttempts ?? []) await tx.objectStore('mathAttempts').put(a);
    for (const a of data.mlAttempts ?? []) await tx.objectStore('mlAttempts').put(a);
    for (const e of data.experiments)
    {
        const { caption: _caption, ...rest } = e;
        void _caption;
        await tx.objectStore('experiments').put(rest);
    }
    for (const e of data.events) await tx.objectStore('events').put(e);
    const kv = tx.objectStore('kv');
    const dp = defaultProgress();
    await kv.put({ ...dp, ...data.progress, storyFlags: { ...dp.storyFlags, ...(data.progress?.storyFlags ?? {}) }, id: 'progress' });
    const curSettings = (await kv.get('settings')) as Settings | undefined;
    await kv.put({ ...defaultSettings(), ...curSettings, ...data.settings, id: 'settings', schemaVersion: SCHEMA_VERSION });
    await tx.done;
    notifyChanged('notes', 'attempts', 'mathAttempts', 'mlAttempts', 'experiments', 'events', 'kv');
}
