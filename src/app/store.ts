import { useSyncExternalStore } from 'react';
import { setSoundEnabled } from '../game/sound';
import type { AnyTaskId } from '../learning/catalog';
import type { PlanetId, SubjectId } from '../learning/subjects';
import type { TopicId } from '../learning/topics';
import type { Mode, Progress, Settings } from '../shared/model';
import { emit } from '../shared/events';
import { defaultProgress, defaultSettings, getProgress, getSettings, saveSettings, subscribe as subscribeDb } from '../storage/repo';

// Состояние оболочки: режим, текущая тема и опыт, открытые панели, маршрут конспекта.

export type NotesRoute =
    | { name: 'home' }
    | { name: 'topic'; topicId: TopicId; experimentId?: string | null }
    | { name: 'experiment'; experimentId: string }
    | { name: 'graph' }
    | { name: 'diary' }
    | { name: 'mistakes' }
    | { name: 'data' }
    | { name: 'review' }
    | { name: 'exam'; subject: SubjectId }
    | { name: 'note'; noteId: string };

export interface AppState
{
    ready: boolean;
    mode: Mode | null;
    adventure: 'map' | 'lab';
    /** Планета в приключении: у каждого предмета своя. */
    planet: PlanetId;
    /** Предмет, открытый в конспекте. */
    subject: SubjectId;
    labTaskId: AnyTaskId | null;
    /** Открытый диалог станции на карте. */
    station: AnyTaskId | null;
    /** Куда персонаж пойдёт, когда карта снова откроется. */
    pendingWalk: AnyTaskId | null;
    notesStack: NotesRoute[];
    topicId: TopicId | null;
    experimentId: string | null;
    diaryOpen: boolean;
    settingsOpen: boolean;
    toast: string | null;
    celebrate: 'lighthouse' | 'observatory' | 'tower' | null;
    settings: Settings;
    progress: Progress;
}

let state: AppState = {
    ready: false,
    mode: null,
    adventure: 'map',
    planet: 'ice',
    subject: 'physics',
    labTaskId: null,
    station: null,
    pendingWalk: null,
    notesStack: [{ name: 'home' }],
    topicId: null,
    experimentId: null,
    diaryOpen: false,
    settingsOpen: false,
    toast: null,
    celebrate: null,
    settings: defaultSettings(),
    progress: defaultProgress()
};

const listeners = new Set<() => void>();

export function getState (): AppState
{
    return state;
}

export function setState (patch: Partial<AppState> | ((s: AppState) => Partial<AppState>)): void
{
    const p = typeof patch === 'function' ? patch(state) : patch;
    state = { ...state, ...p };
    for (const l of listeners) l();
}

export function subscribe (l: () => void): () => void
{
    listeners.add(l);
    return () => { listeners.delete(l); };
}

/** Селектор должен возвращать примитив или стабильную ссылку из состояния. */
export function useApp<T> (selector: (s: AppState) => T): T
{
    return useSyncExternalStore(subscribe, () => selector(state), () => selector(state));
}

// Хуки перед сменой режима: лаборатория ставит попытку на паузу и сохраняет её.
const beforeModeChange = new Set<() => void>();
export function onBeforeModeChange (fn: () => void): () => void
{
    beforeModeChange.add(fn);
    return () => { beforeModeChange.delete(fn); };
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;
export function showToast (text: string): void
{
    if (toastTimer) clearTimeout(toastTimer);
    setState({ toast: text });
    toastTimer = setTimeout(() => setState({ toast: null }), 3200);
}

export async function initApp (): Promise<void>
{
    const [settings, progress] = await Promise.all([getSettings(), getProgress()]);
    setSoundEnabled(settings.soundEnabled);
    document.documentElement.classList.toggle('reduced-motion', settings.reducedMotion);
    setState({ ready: true, settings, progress, mode: settings.mode });
    subscribeDb(stores =>
    {
        if (stores.includes('kv')) void getProgress().then(p => setState({ progress: p }));
    });
}

export async function updateSettings (patch: Partial<Omit<Settings, 'id'>>): Promise<void>
{
    const next = await saveSettings(patch);
    setSoundEnabled(next.soundEnabled);
    document.documentElement.classList.toggle('reduced-motion', next.reducedMotion);
    setState({ settings: next });
}

export interface ModeContext
{
    topicId?: TopicId | null;
    experimentId?: string | null;
    /** Куда перейти в конспекте. */
    route?: NotesRoute;
}

/**
 * Переключение режима сохраняет текущую тему и опыт. Само по себе
 * оно не меняет учебный статус темы.
 */
export function switchMode (mode: Mode, ctx: ModeContext = {}): void
{
    for (const fn of beforeModeChange) fn();
    const topicId = ctx.topicId !== undefined ? ctx.topicId : state.topicId;
    const experimentId = ctx.experimentId !== undefined ? ctx.experimentId : state.experimentId;
    const patch: Partial<AppState> = { mode, topicId, experimentId, diaryOpen: false, station: null };
    if (mode === 'notes')
    {
        const route: NotesRoute | null = ctx.route
            ?? (experimentId ? { name: 'experiment', experimentId } : topicId ? { name: 'topic', topicId } : null);
        if (route) patch.notesStack = [{ name: 'home' }, route];
    }
    setState(patch);
    void saveSettings({ mode });
    emit('mode:change', { mode, topicId: topicId ?? null, experimentId: experimentId ?? null });
}

export function openLab (taskId: AnyTaskId): void
{
    setState({ mode: 'adventure', adventure: 'lab', labTaskId: taskId, station: null, diaryOpen: false });
}

export function closeLab (): void
{
    setState({ adventure: 'map', labTaskId: null });
}

export function notesPush (route: NotesRoute): void
{
    setState(s => ({ notesStack: [...s.notesStack, route] }));
    if (route.name === 'topic') setState({ topicId: route.topicId, experimentId: route.experimentId ?? null });
    if (route.name === 'experiment') setState({ experimentId: route.experimentId });
}

export function notesBack (): boolean
{
    if (state.notesStack.length <= 1) return false;
    setState(s => ({ notesStack: s.notesStack.slice(0, -1) }));
    return true;
}

export function notesHome (): void
{
    setState({ notesStack: [{ name: 'home' }] });
}

/** Системная кнопка «Назад» на Android: закрываем панели по очереди. */
export function goBack (): boolean
{
    if (state.toast) setState({ toast: null });
    if (state.celebrate) { setState({ celebrate: null }); return true; }
    if (state.settingsOpen) { setState({ settingsOpen: false }); return true; }
    if (state.diaryOpen) { setState({ diaryOpen: false }); return true; }
    if (state.mode === 'adventure')
    {
        if (state.station) { setState({ station: null }); return true; }
        if (state.adventure === 'lab') { closeLab(); return true; }
        return false;
    }
    if (state.mode === 'notes') return notesBack();
    return false;
}
