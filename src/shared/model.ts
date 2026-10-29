import type { AnyTaskId } from '../learning/catalog';
import type { MathTaskId, Pt } from '../learning/mathTasks';
import type { MlTaskId } from '../learning/mlTasks';
import type { TaskId } from '../learning/tasks';
import type { TopicId } from '../learning/topics';
import type { Conditions, Goal, InputEvent, Sample, SimState } from '../simulation/types';

// Сущности хранилища (раздел 14 спецификации).

export type Mode = 'adventure' | 'notes';

export type AttemptStatus = 'ready' | 'running' | 'paused' | 'finished' | 'aborted';
/** manual — удержание кнопок; program — программа импульсов (помечается отдельно);
 *  replay — повтор записанного манёвра; compare — режим СБОЙ. */
export type AttemptKind = 'manual' | 'program' | 'replay' | 'compare';
export type AttemptOutcome = 'success' | 'out_of_bounds' | 'aborted' | 'replay_end';

export interface AttemptResult
{
    outcome: AttemptOutcome;
    tick: number;
    t: number;
    x: number;
    v: number;
}

export interface Prediction
{
    optionId: string | null;
    text: string;
    at: number;
}

export interface Attempt
{
    id: string;
    taskId: TaskId;
    modelVersion: string;
    kind: AttemptKind;
    conditions: Conditions;
    goal: Goal;
    prediction: Prediction | null;
    inputLog: InputEvent[];
    checkpoint: { state: SimState; savedAt: number } | null;
    result: AttemptResult | null;
    hintIds: string[];
    arrowsShown: boolean;
    status: AttemptStatus;
    /** Восстановлена после аварийного закрытия: успех автоматически не присваивается. */
    recovered: boolean;
    /** Повтор записи другой попытки. */
    replayOfAttemptId: string | null;
    /** «Повторить в лаборатории»: связь с исходным опытом. */
    sourceExperimentId: string | null;
    /** Прореженная траектория для графиков и карточки опыта. */
    samples: Sample[];
    /** Для режима СБОЙ: итог той же записи в модели гипотезы. */
    compare: { modelId: string; x: number; v: number; samples: Sample[] } | null;
    startedAt: number;
    endedAt: number | null;
}

export type RubricScore = 0 | 1 | 2;

export interface Experiment
{
    id: string;
    attemptId: string;
    taskId: AnyTaskId;
    topicIds: TopicId[];
    noteId: string;
    blockId: string;
    observedSummary: string;
    /** null — ученик выбрал «Вернусь к объяснению». Пропуск не превращается в проверку. */
    learnerConclusion: string | null;
    /** Только для режима СБОЙ. Результат не засчитывается как решение задачи. */
    misconceptionModelId: string | null;
    hypothesis: string | null;
    /** «Нужна повторная проверка», если различие всё ещё неясно. */
    stillUnclear: boolean;
    /** Оценка автора содержания по рубрике; null — «не проверено». */
    rubricScore: RubricScore | null;
    createdAt: number;
    updatedAt: number;
}

export interface Note
{
    id: string;
    topicIds: TopicId[];
    title: string;
    /** JSON редактора Tiptap. */
    editorJson: unknown;
    blockIds: string[];
    /** Нормализованные названия [[ссылок]] из текста — для обратных ссылок и карты. */
    links?: string[];
    revision: number;
    updatedAt: number;
}

export type LearningEventType =
    | 'prediction_recorded'
    | 'experiment_done'
    | 'conclusion_added'
    | 'conclusion_skipped'
    | 'transfer_solved'
    | 'hint_used'
    | 'misconception_checked'
    | 'story'
    /** Повторение через 1, 3 и 7 дней: data.result — ok | partial | forgot. */
    | 'review_done'
    /** Вопрос мини-проверки «Подготовка к контрольной»: data.correct. */
    | 'exam_answered';

export interface LearningEvent
{
    id: string;
    type: LearningEventType;
    at: number;
    taskId: AnyTaskId | null;
    attemptId: string | null;
    experimentId: string | null;
    topicIds: TopicId[];
    data: Record<string, unknown>;
}

export interface PersonalLink
{
    id: string;
    source: TopicId;
    target: TopicId;
    label: string;
    createdAt: number;
}

export interface Progress
{
    id: 'progress';
    /** Сюжет хранится отдельно от учебных статусов. */
    storyFlags: StoryFlags;
    /** topicId → id событий-доказательств. Статусы выводятся из событий. */
    topicEvidenceIds: Partial<Record<TopicId, string[]>>;
    personalLinks: PersonalLink[];
}

export interface StoryFlags
{
    delivered: AnyTaskId[];
    lighthouseLit: boolean;
    rescueDocked: boolean;
    /** Планета Света: все три звезды зажжены. */
    observatoryLit: boolean;
    /** Задача-мост «скорость — это наклон» решена. */
    bridgeDone: boolean;
    /** Планета Данных: три модели башни обучены. */
    towerLit: boolean;
    /** Прогноз для платформы с Ледяной планеты сделан. */
    forecastDone: boolean;
}

/** Попытка в обсерватории: один выстрел лучом с выбранными k и b. */
export interface MathAttempt
{
    id: string;
    taskId: MathTaskId;
    modelVersion: string;
    prediction: Prediction | null;
    k: number;
    b: number;
    targets: Pt[];
    hits: boolean[];
    success: boolean;
    /** Номер выстрела в этом заходе на станцию. */
    shot: number;
    hintIds: string[];
    startedAt: number;
    endedAt: number;
}

/** Попытка в Обучающей башне: одна проверка модели (подбор, спуск или степень многочлена). */
export interface MlAttempt
{
    id: string;
    taskId: MlTaskId;
    modelVersion: string;
    prediction: Prediction | null;
    /** Что выбрал ученик: k и b вручную, шаг обучения или степень многочлена. */
    params: { k?: number; b?: number; eta?: number; steps?: number; degree?: number };
    /** Итоговая прямая (после подбора или спуска); null для многочлена. */
    k: number | null;
    b: number | null;
    /** Коэффициенты многочлена при u⁰…uᵈ, u = x / scale. */
    coeffs: number[] | null;
    /** Ошибка на обучающих точках. */
    loss: number;
    /** Ошибка на проверочных точках (переобучение). */
    testLoss: number | null;
    /** Кривая обучения: ошибка после каждого шага спуска. */
    curve: number[] | null;
    /** Прогноз модели в момент forecastAt. */
    forecast: number | null;
    diverged: boolean;
    success: boolean;
    /** Номер проверки в этом заходе на станцию. */
    shot: number;
    hintIds: string[];
    startedAt: number;
    endedAt: number;
}

export type Audience = 'school' | 'student';

export interface Settings
{
    id: 'settings';
    mode: Mode | null;
    /** Школьник — через приключение; старшеклассник или студент — быстрый вход в конспект. */
    audience: Audience | null;
    soundEnabled: boolean;
    reducedMotion: boolean;
    inputMode: 'hold' | 'program';
    /** «Простая графика» для слабых телефонов: без теней, меньше декора, пиксели 1×. */
    graphics: 'full' | 'simple';
    /** Напоминания о повторении (уведомления Android) и час, в который они приходят. */
    reminders: boolean;
    reminderHour: number;
    schemaVersion: number;
}

export const MISCONCEPTION_CAPTION = 'Гипотеза ученика — физически неверная модель';

export function uid (): string
{
    const c = globalThis.crypto;
    if (c && typeof c.randomUUID === 'function') return c.randomUUID();
    const b = new Uint8Array(16);
    if (c && typeof c.getRandomValues === 'function') c.getRandomValues(b);
    else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    const h = [...b].map(x => x.toString(16).padStart(2, '0')).join('');
    return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
