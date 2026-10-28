import { DBSchema, IDBPDatabase, openDB } from 'idb';
import type { Attempt, Experiment, LearningEvent, Note, Progress, Settings } from '../shared/model';

export const DB_NAME = 'zhivoy-konspekt';
/** Версия схемы данных: попадает в экспорт и проверяется при импорте. */
export const SCHEMA_VERSION = 1;

export interface BackupRecord
{
    id: 'backup';
    createdAt: number;
    json: string;
}

export type KvValue = Progress | Settings | BackupRecord;

interface LivingNotesDB extends DBSchema
{
    notes: { key: string; value: Note };
    attempts: { key: string; value: Attempt; indexes: { byTask: string; byStarted: number } };
    experiments: { key: string; value: Experiment; indexes: { byAttempt: string; byTopic: string; byCreated: number } };
    events: { key: string; value: LearningEvent; indexes: { byType: string; byAt: number } };
    kv: { key: string; value: KvValue };
}

export type DataStore = 'notes' | 'attempts' | 'experiments' | 'events' | 'kv';
export const DATA_STORES: DataStore[] = ['notes', 'attempts', 'experiments', 'events', 'kv'];

let dbPromise: Promise<IDBPDatabase<LivingNotesDB>> | null = null;

export function db (): Promise<IDBPDatabase<LivingNotesDB>>
{
    if (!dbPromise)
    {
        dbPromise = openDB<LivingNotesDB>(DB_NAME, SCHEMA_VERSION, {
            upgrade (database, oldVersion)
            {
                // Миграции идут по порядку; старые попытки сохраняют свой modelVersion.
                if (oldVersion < 1)
                {
                    database.createObjectStore('notes', { keyPath: 'id' });
                    const attempts = database.createObjectStore('attempts', { keyPath: 'id' });
                    attempts.createIndex('byTask', 'taskId');
                    attempts.createIndex('byStarted', 'startedAt');
                    const experiments = database.createObjectStore('experiments', { keyPath: 'id' });
                    experiments.createIndex('byAttempt', 'attemptId');
                    experiments.createIndex('byTopic', 'topicIds', { multiEntry: true });
                    experiments.createIndex('byCreated', 'createdAt');
                    const events = database.createObjectStore('events', { keyPath: 'id' });
                    events.createIndex('byType', 'type');
                    events.createIndex('byAt', 'at');
                    database.createObjectStore('kv', { keyPath: 'id' });
                }
            },
            blocked ()
            {
                console.warn('[db] upgrade blocked by another tab');
            }
        });
    }
    return dbPromise;
}

/** Только для тестов. */
export function resetDbConnection (): void
{
    dbPromise = null;
}
