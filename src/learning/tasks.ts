import { Conditions, Goal, InputEvent } from '../simulation/types';
import { TopicId } from './topics';

export type TaskId = 'unpowered' | 'lighthouse' | 'cargo' | 'rescue';

export interface Hint
{
    id: string;
    level: 1 | 2 | 3;
    text: string;
    /** Что дополнительно показывает сцена на этом уровне (физика: стрелки, графики…; математика: Δx и Δy). */
    reveal?: 'arrows' | 'reverse' | 'graphs' | 'midpoint' | 'deltas' | 'best';
}

export interface PredictionOption
{
    id: string;
    text: string;
}

export interface TaskDef
{
    id: TaskId;
    subject: 'physics';
    order: number;
    station: string;
    title: string;
    storyGoal: string;
    learningGoal: string;
    conditions: Conditions;
    goal: Goal;
    primaryTopicId: TopicId;
    topicIds: TopicId[];
    /** Две короткие реплики фонарщика, их можно пропустить и перечитать. */
    intro: string[];
    /** Вариант прогноза, совпадающий с наблюдением в модели. Прогноз не оценивается,
     *  но несовпадение попадает в фильтр «Последние ошибки» конспекта. */
    prediction: { question: string; options: PredictionOption[]; matchingId: string };
    hints: [Hint, Hint, Hint];
    /** Начало фразы, которую ученик заканчивает в дневнике. */
    diaryPrompt: string;
    /** Что ищем в объяснении (рубрика для автора содержания). */
    rubric: string;
    successText: string;
    /** Стрелки по умолчанию: в переносе первая попытка начинается без них. */
    arrowsByDefault: { velocity: boolean; force: boolean };
    /** Авторский контрольный манёвр. Это пример, а не единственная стратегия. */
    reference: InputEvent[];
    isTransfer?: boolean;
}

const TRACK = { min: 0, max: 12 };

export const TASKS: Record<TaskId, TaskDef> = {
    unpowered: {
        id: 'unpowered',
        subject: 'physics',
        order: 1,
        station: 'Станция «Тихий участок»',
        title: 'Участок без питания',
        storyGoal: 'Провези кристалл через участок, где двигатели не работают.',
        learningGoal: 'Заметить, что тело продолжает движение при нулевой результирующей силе.',
        conditions: { mass: 2, force: 4, x0: 1, v0: 0, track: TRACK, powerOff: { min: 3, max: 8 }, resistance: 0 },
        goal: { kind: 'cross', x: 8, afterPowerOff: true },
        primaryTopicId: 'inertia',
        topicIds: ['inertia', 'velocity', 'idealization'],
        intro: [
            'Маяк погас, а кристалл для него лежит за Тихим участком. Там, от 3 до 8 метров, двигатели платформы не получают питания.',
            'Разгонись до отметки 3 м и посмотри, что будет дальше. Нужно пересечь линию 8 м.'
        ],
        prediction: {
            question: 'Что произойдёт после отключения двигателя?',
            options: [
                { id: 'stops', text: 'Платформа сразу остановится' },
                { id: 'slows', text: 'Будет постепенно замедляться' },
                { id: 'keeps', text: 'Продолжит ехать с той же скоростью' },
                { id: 'unsure', text: 'Пока не знаю' }
            ],
            matchingId: 'keeps'
        },
        hints: [
            { id: 'unpowered-1', level: 1, text: 'Какая сила сейчас действует вдоль движения?' },
            { id: 'unpowered-2', level: 2, text: 'Смотри на стрелки: стрелка силы исчезла, а стрелка скорости осталась прежней.', reveal: 'arrows' },
            { id: 'unpowered-3', level: 3, text: 'Сначала разгони платформу на участке до отметки 3 м, затем наблюдай движение без двигателя.' }
        ],
        diaryPrompt: 'После выключения двигателя платформа…',
        rubric: 'Скорость сохраняется при нулевой результирующей силе без сопротивления.',
        successText: 'Кристалл проехал Тихий участок без единого толчка.',
        arrowsByDefault: { velocity: true, force: false },
        reference: [{ tick: 0, dir: 1 }]
    },
    lighthouse: {
        id: 'lighthouse',
        subject: 'physics',
        order: 2,
        station: 'Маяк',
        title: 'Остановка у маяка',
        storyGoal: 'Доставь кристалл к маяку и остановись в зоне 8,7–9,3 м.',
        learningGoal: 'Связать направление силы с изменением скорости; различать скорость и ускорение.',
        conditions: { mass: 2, force: 4, x0: 1, v0: 0, track: TRACK, resistance: 0 },
        goal: { kind: 'stop', zone: { min: 8.7, max: 9.3 }, maxSpeed: 0.1, dwell: 1 },
        primaryTopicId: 'force',
        topicIds: ['force', 'acceleration', 'velocity'],
        intro: [
            'Кристалл продолжает скользить. Как ты остановишь его у маяка?',
            'Питание есть на всём пути. Платформа должна замереть в золотой зоне хотя бы на секунду.'
        ],
        prediction: {
            question: 'Платформа едет вправо. Как остановить её у маяка?',
            options: [
                { id: 'release', text: 'Отпустить тягу заранее' },
                { id: 'reverse', text: 'Включить тягу в обратную сторону' },
                { id: 'zone', text: 'Зона маяка сама остановит платформу' },
                { id: 'unsure', text: 'Пока не знаю' }
            ],
            matchingId: 'reverse'
        },
        hints: [
            { id: 'lighthouse-1', level: 1, text: 'Платформа движется вправо. Куда направить силу, чтобы скорость уменьшалась?' },
            { id: 'lighthouse-2', level: 2, text: 'Стрелки показывают скорость и силу по отдельности. Кнопка обратной тяги подсвечена.', reveal: 'reverse' },
            { id: 'lighthouse-3', level: 3, text: 'Попробуй разгоняться до середины пути, затем столько же времени тормозить противоположной тягой.' }
        ],
        diaryPrompt: 'Чтобы уменьшить скорость, я направил силу…',
        rubric: 'Сила против скорости уменьшает её модуль; при продолжении действия движение может сменить направление.',
        successText: 'Кристалл у маяка. Фонарщик бережно подключает его к лампе.',
        arrowsByDefault: { velocity: false, force: false },
        reference: [{ tick: 0, dir: 1 }, { tick: 240, dir: -1 }, { tick: 480, dir: 0 }]
    },
    cargo: {
        id: 'cargo',
        subject: 'physics',
        order: 3,
        station: 'Причал с грузом',
        title: 'Дополнительный груз',
        storyGoal: 'Доставь второй кристалл: вместе с ящиком масса платформы теперь 4 кг.',
        learningGoal: 'Исследовать, как при той же силе масса влияет на ускорение.',
        conditions: { mass: 4, force: 4, x0: 1, v0: 0, track: TRACK, resistance: 0 },
        goal: { kind: 'stop', zone: { min: 8.7, max: 9.3 }, maxSpeed: 0.1, dwell: 1 },
        primaryTopicId: 'mass',
        topicIds: ['mass', 'force', 'acceleration'],
        intro: [
            'Второй кристалл тяжелее: с ящиком платформа весит 4 кг вместо 2. Двигатели те же.',
            'Можно повторить твой прежний манёвр и посмотреть, что изменится.'
        ],
        prediction: {
            question: 'Масса стала вдвое больше. Если повторить прежний манёвр, где остановится платформа?',
            options: [
                { id: 'same', text: 'Там же, у маяка' },
                { id: 'short', text: 'Не доедет до маяка' },
                { id: 'over', text: 'Проедет дальше маяка' },
                { id: 'unsure', text: 'Пока не знаю' }
            ],
            matchingId: 'short'
        },
        hints: [
            { id: 'cargo-1', level: 1, text: 'Что изменилось в условиях, а что осталось прежним?' },
            { id: 'cargo-2', level: 2, text: 'На графике наложены скорости при одинаковой тяге: прежняя платформа и тяжёлая.', reveal: 'graphs' },
            { id: 'cargo-3', level: 3, text: 'Увеличь длительность разгона и торможения. Ориентир переключения — середина пути, около 5 м.', reveal: 'midpoint' }
        ],
        diaryPrompt: 'При той же силе более тяжёлая платформа…',
        rubric: 'При той же силе большая масса даёт меньшее ускорение (сравнение двух запусков).',
        successText: 'Второй кристалл на месте. Маяк получает полную энергию.',
        arrowsByDefault: { velocity: false, force: false },
        reference: [{ tick: 0, dir: 1 }, { tick: 339, dir: -1 }, { tick: 678, dir: 0 }]
    },
    rescue: {
        id: 'rescue',
        subject: 'physics',
        order: 4,
        station: 'Спасательный аппарат',
        title: 'Спасательный аппарат',
        storyGoal: 'В пустом пространстве аппарат массой 3 кг должен остановиться у станции на отметке 7 м.',
        learningGoal: 'Перенести понимание на новую ситуацию с другими параметрами.',
        conditions: { mass: 3, force: 3, x0: 1, v0: 0, track: TRACK, resistance: 0 },
        goal: { kind: 'stop', zone: { min: 6.7, max: 7.3 }, maxSpeed: 0.1, dwell: 1 },
        primaryTopicId: 'force',
        topicIds: ['force', 'inertia', 'mass', 'acceleration'],
        intro: [
            'С орбиты пришёл сигнал: спасательный аппарат дрейфует к станции. Здесь нет ни льда, ни воздуха.',
            'Масса аппарата 3 кг, двигатели ±3 Н. Останови его у станции на 7 м.'
        ],
        prediction: {
            question: 'Как ты будешь останавливать аппарат у станции?',
            options: [
                { id: 'release', text: 'Отпущу тягу и подожду' },
                { id: 'reverse', text: 'Включу обратную тягу на то же время' },
                { id: 'unsure', text: 'Пока не знаю' }
            ],
            matchingId: 'reverse'
        },
        hints: [
            { id: 'rescue-1', level: 1, text: 'Что будет со скоростью аппарата, если ни одна сила на него не действует?' },
            { id: 'rescue-2', level: 2, text: 'Включены стрелки скорости и силы. Сравни их направления при торможении.', reveal: 'arrows' },
            { id: 'rescue-3', level: 3, text: 'Ускорение здесь 1 м/с². Разгоняйся до середины пути (4 м), затем столько же тормози.', reveal: 'midpoint' }
        ],
        diaryPrompt: 'Чтобы аппарат остановился у станции, я…',
        rubric: 'Без силы скорость сохраняется; чтобы остановиться, нужна сила против скорости.',
        successText: 'Аппарат пристыкован. Это была новая задача — и ты справился с ней.',
        arrowsByDefault: { velocity: false, force: false },
        reference: [{ tick: 0, dir: 1 }, { tick: 294, dir: -1 }, { tick: 588, dir: 0 }],
        isTransfer: true
    }
};

export const TASK_ORDER: TaskId[] = ['unpowered', 'lighthouse', 'cargo', 'rescue'];
export const STORY_TASKS: TaskId[] = ['unpowered', 'lighthouse', 'cargo'];

export function isTaskId (v: unknown): v is TaskId
{
    return typeof v === 'string' && (TASK_ORDER as string[]).includes(v);
}

export function nextTask (id: TaskId): TaskId | null
{
    const i = TASK_ORDER.indexOf(id);
    return i >= 0 && i < TASK_ORDER.length - 1 ? TASK_ORDER[i + 1] : null;
}
