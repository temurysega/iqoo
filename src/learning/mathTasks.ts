import type { Hint, PredictionOption } from './tasks';
import type { TopicId } from './topics';

// Планета Света: луч обсерватории идёт по прямой y = kx + b.
// Чтобы зажечь звёзды-навигаторы, луч должен пройти точно через них.

export type MathTaskId = 'beam-points' | 'beam-shift' | 'beam-slope' | 'beam-speed';

export interface Pt
{
    x: number;
    y: number;
}

export interface MathTaskDef
{
    id: MathTaskId;
    subject: 'math';
    order: number;
    station: string;
    title: string;
    storyGoal: string;
    learningGoal: string;
    primaryTopicId: TopicId;
    topicIds: TopicId[];
    intro: string[];
    prediction: { question: string; options: PredictionOption[]; matchingId: string };
    hints: [Hint, Hint, Hint];
    diaryPrompt: string;
    rubric: string;
    successText: string;
    isTransfer?: boolean;
    /** Звёзды, через которые должен пройти луч. */
    targets: Pt[];
    start: { k: number; b: number };
    answer: { k: number; b: number };
    /** Прежний луч для сравнения (параллельные прямые). */
    ghost?: { k: number; b: number };
    view: { xMin: number; xMax: number; yMin: number; yMax: number };
    /** Обозначения: в задаче переноса это t, x, v и x₀. */
    names: { x: string; y: string; k: string; b: string; xUnit: string; yUnit: string };
    kStep: number;
    bStep: number;
    kRange: [number, number];
    bRange: [number, number];
}

const XY = { x: 'x', y: 'y', k: 'k', b: 'b', xUnit: '', yUnit: '' };
const VIEW = { xMin: -4, xMax: 4, yMin: -4, yMax: 8 };

export const MATH_TASKS: Record<MathTaskId, MathTaskDef> = {
    'beam-points': {
        id: 'beam-points',
        subject: 'math',
        order: 1,
        station: 'Звёздная арка',
        title: 'Луч через две звезды',
        storyGoal: 'Проведи луч обсерватории через звёзды (0; 1) и (2; 5).',
        learningGoal: 'Понять, что k — наклон прямой, а b — точка пересечения с осью y.',
        primaryTopicId: 'linear',
        topicIds: ['linear', 'slope', 'intercept', 'coords'],
        intro: [
            'На Планете Света погасли звёзды-навигаторы. Луч обсерватории может их зажечь, но идёт он только по прямой.',
            'Прямая задаётся формулой y = kx + b. Подбери k и b так, чтобы луч прошёл через обе звезды: (0; 1) и (2; 5).'
        ],
        prediction: {
            question: 'Как пойдёт луч слева направо?',
            options: [
                { id: 'up', text: 'Будет подниматься' },
                { id: 'down', text: 'Будет опускаться' },
                { id: 'flat', text: 'Пойдёт горизонтально' },
                { id: 'unsure', text: 'Пока не знаю' }
            ],
            matchingId: 'up'
        },
        hints: [
            { id: 'beam-points-1', level: 1, text: 'Посмотри на звезду при x = 0. На какой высоте луч должен пересечь ось y? Это и есть b.' },
            { id: 'beam-points-2', level: 2, text: 'Между звёздами Δx = 2 и Δy = 4. Наклон k = Δy / Δx.', reveal: 'deltas' },
            { id: 'beam-points-3', level: 3, text: 'Поставь b = 1 и k = (5 − 1) / (2 − 0) = 2.' }
        ],
        diaryPrompt: 'Угловой коэффициент k показывает…',
        rubric: 'k — на сколько меняется y при росте x на 1 (Δy/Δx); b — значение y при x = 0.',
        successText: 'Обе звезды вспыхнули: луч прошёл точно через них.',
        targets: [{ x: 0, y: 1 }, { x: 2, y: 5 }],
        start: { k: 0, b: 0 },
        answer: { k: 2, b: 1 },
        view: VIEW,
        names: XY,
        kStep: 0.5,
        bStep: 0.5,
        kRange: [-4, 4],
        bRange: [-4, 8]
    },
    'beam-shift': {
        id: 'beam-shift',
        subject: 'math',
        order: 2,
        station: 'Параллельный мост',
        title: 'Параллельный луч',
        storyGoal: 'Сдвинь прежний луч y = 2x + 1 так, чтобы он прошёл через (0; −2) и (3; 4).',
        learningGoal: 'Увидеть, что параллельные прямые имеют одинаковый k, а b сдвигает прямую.',
        primaryTopicId: 'parallel',
        topicIds: ['parallel', 'intercept', 'slope'],
        intro: [
            'Новые звёзды лежат ниже. Прежний луч y = 2x + 1 проходит мимо них.',
            'Сдвинь луч так, чтобы он прошёл через (0; −2) и (3; 4). Подумай, что менять: наклон или сдвиг.'
        ],
        prediction: {
            question: 'Что придётся изменить в формуле луча?',
            options: [
                { id: 'b', text: 'Только b' },
                { id: 'k', text: 'Только k' },
                { id: 'both', text: 'И k, и b' },
                { id: 'unsure', text: 'Пока не знаю' }
            ],
            matchingId: 'b'
        },
        hints: [
            { id: 'beam-shift-1', level: 1, text: 'Посчитай наклон между новыми звёздами: Δy / Δx. Совпадает ли он с наклоном прежнего луча?' },
            { id: 'beam-shift-2', level: 2, text: 'Δx = 3, Δy = 6, значит k = 2 — как у прежнего луча. Прямые будут параллельны.', reveal: 'deltas' },
            { id: 'beam-shift-3', level: 3, text: 'Оставь k = 2 и поставь b = −2: при x = 0 луч должен быть на y = −2.' }
        ],
        diaryPrompt: 'Чтобы сдвинуть прямую, не меняя наклона, нужно…',
        rubric: 'Параллельные прямые имеют одинаковый k; меняется только b — прямая сдвигается вверх или вниз.',
        successText: 'Новый луч лёг параллельно старому — звёзды зажглись.',
        targets: [{ x: 0, y: -2 }, { x: 3, y: 4 }],
        start: { k: 2, b: 1 },
        answer: { k: 2, b: -2 },
        ghost: { k: 2, b: 1 },
        view: VIEW,
        names: XY,
        kStep: 0.5,
        bStep: 0.5,
        kRange: [-4, 4],
        bRange: [-4, 8]
    },
    'beam-slope': {
        id: 'beam-slope',
        subject: 'math',
        order: 3,
        station: 'Звёздный спуск',
        title: 'Луч на спуск',
        storyGoal: 'Проведи луч через звёзды (−2; 4) и (2; −2).',
        learningGoal: 'Понять знак k: при k < 0 функция убывает.',
        primaryTopicId: 'slope',
        topicIds: ['slope', 'linear'],
        intro: [
            'Последние звёзды висят над спуском: левая высоко, правая низко.',
            'Проведи луч через (−2; 4) и (2; −2). Когда x растёт, y уменьшается — каким будет знак k?'
        ],
        prediction: {
            question: 'Каким будет k?',
            options: [
                { id: 'neg', text: 'Отрицательным' },
                { id: 'pos', text: 'Положительным' },
                { id: 'zero', text: 'Равным нулю' },
                { id: 'unsure', text: 'Пока не знаю' }
            ],
            matchingId: 'neg'
        },
        hints: [
            { id: 'beam-slope-1', level: 1, text: 'Иди от левой звезды к правой: x увеличивается на 4. Как меняется y?' },
            { id: 'beam-slope-2', level: 2, text: 'Δx = 4, Δy = −6, значит k = −6 / 4 = −1,5.', reveal: 'deltas' },
            { id: 'beam-slope-3', level: 3, text: 'Найди b: при x = 0 луч проходит посередине между звёздами, y = (4 + (−2)) / 2 = 1.' }
        ],
        diaryPrompt: 'Если k отрицательный, то при увеличении x значение y…',
        rubric: 'При k < 0 функция убывает: с ростом x значение y уменьшается; |k| показывает крутизну.',
        successText: 'Луч скатился по спуску и зажёг последние звёзды.',
        targets: [{ x: -2, y: 4 }, { x: 2, y: -2 }],
        start: { k: 0, b: 0 },
        answer: { k: -1.5, b: 1 },
        view: VIEW,
        names: XY,
        kStep: 0.5,
        bStep: 0.5,
        kRange: [-4, 4],
        bRange: [-4, 8]
    },
    'beam-speed': {
        id: 'beam-speed',
        subject: 'math',
        order: 4,
        station: 'Сигнал с Ледяной планеты',
        title: 'Скорость — это наклон',
        storyGoal: 'По записи движения платформы проведи прямую x = v·t + x₀ и найди её скорость.',
        learningGoal: 'Перенести понимание: скорость равномерного движения — угловой коэффициент графика x(t).',
        primaryTopicId: 'rate',
        topicIds: ['rate', 'slope', 'velocity', 'inertia'],
        intro: [
            'С Ледяной планеты пришла запись: платформа скользила по участку без питания, двигатели молчали.',
            'Отметки: t = 0 с — x = 1 м, t = 1,5 с — x = 4 м, t = 3 с — x = 7 м. Проведи прямую x = v·t + x₀ через отметки и узнай скорость.'
        ],
        prediction: {
            question: 'Какой окажется скорость платформы?',
            options: [
                { id: 'two', text: '2 м/с' },
                { id: 'seven', text: '7 м/с' },
                { id: 'three', text: '3 м/с' },
                { id: 'unsure', text: 'Пока не знаю' }
            ],
            matchingId: 'two'
        },
        hints: [
            { id: 'beam-speed-1', level: 1, text: 'Сколько метров платформа проезжает за одну секунду?' },
            { id: 'beam-speed-2', level: 2, text: 'За Δt = 3 с координата изменилась на Δx = 6 м.', reveal: 'deltas' },
            { id: 'beam-speed-3', level: 3, text: 'v = Δx / Δt = 2 м/с, x₀ = 1 м — положение при t = 0.' }
        ],
        diaryPrompt: 'На графике x(t) скорость равномерного движения — это…',
        rubric: 'Скорость равна угловому коэффициенту графика x(t); при движении по инерции график — прямая.',
        successText: 'Скорость найдена по графику. Это та же инерция, что на Ледяной планете.',
        isTransfer: true,
        targets: [{ x: 0, y: 1 }, { x: 1.5, y: 4 }, { x: 3, y: 7 }],
        start: { k: 1, b: 0 },
        answer: { k: 2, b: 1 },
        view: { xMin: 0, xMax: 5, yMin: 0, yMax: 10 },
        names: { x: 't', y: 'x', k: 'v', b: 'x₀', xUnit: 'с', yUnit: 'м' },
        kStep: 0.5,
        bStep: 0.5,
        kRange: [-2, 5],
        bRange: [-2, 9]
    }
};

export const MATH_TASK_ORDER: MathTaskId[] = ['beam-points', 'beam-shift', 'beam-slope', 'beam-speed'];
export const MATH_STORY_TASKS: MathTaskId[] = ['beam-points', 'beam-shift', 'beam-slope'];
