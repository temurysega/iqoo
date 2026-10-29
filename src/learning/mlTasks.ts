import type { Pt } from './mathTasks';
import type { Hint, PredictionOption } from './tasks';
import type { TopicId } from './topics';

// Планета Данных: модели Обучающей башни стёрлись. Ученик обучает их заново —
// сначала вручную, потом градиентным спуском, затем проверяет на новых точках.

export type MlTaskId = 'ml-fit' | 'ml-descent' | 'ml-overfit' | 'ml-forecast';
/** fit — k и b вручную; descent — градиентный спуск; overfit — степень многочлена; forecast — спуск и прогноз. */
export type MlKind = 'fit' | 'descent' | 'overfit' | 'forecast';

export interface MlTaskDef
{
    id: MlTaskId;
    subject: 'ml';
    kind: MlKind;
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
    /** Обучающие точки. */
    data: Pt[];
    /** Проверочные точки: модель их не видит при обучении. */
    test?: Pt[];
    view: { xMin: number; xMax: number; yMin: number; yMax: number };
    names: { x: string; y: string; xUnit: string; yUnit: string };
    /** Цель: ошибка (на проверке — для переобучения) не больше этого числа. */
    maxLoss: number;
    /** Старт ручного подбора и спуска. */
    start: { k: number; b: number };
    kStep: number;
    bStep: number;
    kRange: [number, number];
    bRange: [number, number];
    /** Шаги обучения на выбор и число шагов спуска. */
    etas: number[];
    steps: number;
    /** Степени многочлена на выбор и масштаб x. */
    degrees: [number, number];
    scale: number;
    /** Прогноз: момент времени и где платформа оказалась на самом деле. */
    forecastAt?: number;
    actual?: number;
    /** Окно «чаши ошибки» в 3D: диапазоны k и b. */
    bowl?: { k: [number, number]; b: [number, number] };
}

const pts = (xs: number[], ys: number[]): Pt[] => xs.map((x, i) => ({ x, y: ys[i] }));

// y ≈ 1,5x + 1 с шумом. Лучшая прямая: k ≈ 1,452, b ≈ 1,024, MSE ≈ 0,213.
const LINE_DATA = pts([-3, -2, -1, 0, 1, 2, 3, 4], [-2.9, -2.4, -0.2, 0.3, 3, 3.8, 5.9, 6.5]);
// y ≈ 0,5x² − x + 1 с шумом: обучение и проверка на разных x.
const CURVE_TRAIN = pts([-3, -2.2, -1.4, -0.6, 0.2, 1, 1.8, 2.6], [8.1, 5.82, 3.98, 1.48, 1.02, 0.2, 0.42, 2.28]);
const CURVE_TEST = pts([-2.6, -1.8, -1, -0.2, 0.6, 1.4, 2.2, 3], [6.88, 4.42, 2.2, 1.52, 0.58, 0.88, 1.72, 1.9]);
// Платформа без питания: x ≈ 1 + 2t, датчик шумит.
const PLATFORM = pts([0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5], [1.2, 1.7, 3.25, 3.85, 5.3, 5.75, 7.1, 7.7, 9.2, 9.9, 11.15]);

const XY = { x: 'x', y: 'y', xUnit: '', yUnit: '' };
const COMMON = {
    subject: 'ml' as const,
    start: { k: 0, b: 0 },
    kStep: 0.5,
    bStep: 0.5,
    kRange: [-3, 4] as [number, number],
    bRange: [-4, 6] as [number, number],
    etas: [] as number[],
    steps: 0,
    degrees: [1, 1] as [number, number],
    scale: 1
};

export const ML_TASKS: Record<MlTaskId, MlTaskDef> = {
    'ml-fit': {
        ...COMMON,
        id: 'ml-fit',
        kind: 'fit',
        order: 1,
        station: 'Поле точек',
        title: 'Прямая сквозь шум',
        storyGoal: 'Подбери k и b так, чтобы ошибка модели MSE стала не больше 0,3.',
        learningGoal: 'Понять, что модель — формула с параметрами, а MSE — число, которое показывает, насколько модель ошибается.',
        primaryTopicId: 'loss',
        topicIds: ['loss', 'model', 'dataset'],
        intro: [
            'Привет! Я Бит, смотритель Обучающей башни. Башня предсказывала маршруты кораблей, но её модели стёрлись — их нужно обучить заново.',
            'Начнём с простой модели: прямая ŷ = kx + b. Датчики дали 8 точек с шумом, поэтому точно через все точки прямая не пройдёт. Подбери k и b так, чтобы ошибка MSE стала не больше 0,3.'
        ],
        prediction: {
            question: 'Можно ли провести прямую точно через все 8 точек?',
            options: [
                { id: 'no', text: 'Нет: в данных шум — любая прямая где-то ошибается' },
                { id: 'yes', text: 'Да, если точно подобрать k и b' },
                { id: 'unsure', text: 'Пока не знаю' }
            ],
            matchingId: 'no'
        },
        hints: [
            { id: 'ml-fit-1', level: 1, text: 'Квадрат у каждой точки — это квадрат её ошибки, а MSE — средняя площадь квадратов. Начни с наклона: точки поднимаются слева направо.' },
            { id: 'ml-fit-2', level: 2, text: 'Когда x растёт на 1, точки поднимаются примерно на 1,5. Попробуй k = 1,5, а потом подними прямую сдвигом b.' },
            { id: 'ml-fit-3', level: 3, text: 'Поставь k = 1,5 и b = 1: ошибка станет ≈ 0,23. Пунктир — лучшая возможная прямая, её ошибка ≈ 0,21.', reveal: 'best' }
        ],
        diaryPrompt: 'Ошибка MSE показывает…',
        rubric: 'MSE — среднее квадратов отклонений предсказаний от данных; чем она меньше, тем лучше модель описывает данные. На шумных данных прямая не даёт нулевой ошибки.',
        successText: 'Башня приняла модель: ошибка в пределах нормы.',
        data: LINE_DATA,
        view: { xMin: -4, xMax: 5, yMin: -4, yMax: 8 },
        names: XY,
        maxLoss: 0.3,
        bowl: { k: [-1, 3.5], b: [-2.5, 4] }
    },
    'ml-descent': {
        ...COMMON,
        id: 'ml-descent',
        kind: 'descent',
        order: 2,
        station: 'Чаша ошибки',
        title: 'Спуск по склону ошибки',
        storyGoal: 'Выбери шаг обучения η, чтобы за 30 шагов градиентного спуска ошибка стала не больше 0,25.',
        learningGoal: 'Увидеть, как градиентный спуск сам подбирает k и b, и как шаг обучения влияет на результат.',
        primaryTopicId: 'gradient',
        topicIds: ['gradient', 'lrate', 'loss'],
        intro: [
            'Подбирать k и b вручную долго. Модели башни учатся сами — градиентным спуском: шаг за шагом они скатываются по «чаше» ошибки вниз.',
            'Те же точки, старт с k = 0 и b = 0. Выбери шаг обучения η и запусти 30 шагов спуска. Цель — ошибка не больше 0,25.'
        ],
        prediction: {
            question: 'Что будет, если взять очень большой шаг обучения?',
            options: [
                { id: 'jump', text: 'Модель «перепрыгнет» минимум, и ошибка может начать расти' },
                { id: 'faster', text: 'Обучение пойдёт быстрее и точнее' },
                { id: 'same', text: 'Ничего не изменится' },
                { id: 'unsure', text: 'Пока не знаю' }
            ],
            matchingId: 'jump'
        },
        hints: [
            { id: 'ml-descent-1', level: 1, text: 'Смотри на кривую обучения: ошибка должна падать с каждым шагом. Почти не меняется — шаг мал; растёт — шаг велик.' },
            { id: 'ml-descent-2', level: 2, text: 'При η = 0,005 спуск идёт слишком медленно, а при η = 0,2 шарик вылетает из чаши. Нужен средний шаг.' },
            { id: 'ml-descent-3', level: 3, text: 'Попробуй η = 0,05: ошибка плавно опустится до ≈ 0,21. С η = 0,15 тоже получится, но спуск пойдёт зигзагом.' }
        ],
        diaryPrompt: 'Если шаг обучения слишком большой, то…',
        rubric: 'Градиентный спуск меняет параметры против градиента ошибки; при маленьком η обучение идёт медленно, при слишком большом ошибка растёт — спуск расходится.',
        successText: 'Модель обучилась сама: шарик скатился на дно чаши.',
        data: LINE_DATA,
        view: { xMin: -4, xMax: 5, yMin: -4, yMax: 8 },
        names: XY,
        maxLoss: 0.25,
        etas: [0.005, 0.05, 0.15, 0.2],
        steps: 30,
        bowl: { k: [-1, 3.5], b: [-2.5, 4] }
    },
    'ml-overfit': {
        ...COMMON,
        id: 'ml-overfit',
        kind: 'overfit',
        order: 3,
        station: 'Обучающая башня',
        title: 'Слишком умная модель',
        storyGoal: 'Подбери степень многочлена так, чтобы ошибка на новых, проверочных точках была не больше 0,3.',
        learningGoal: 'Понять переобучение: модель, которая идеально запомнила обучающие точки, может плохо предсказывать новые.',
        primaryTopicId: 'overfit',
        topicIds: ['overfit', 'model', 'dataset'],
        intro: [
            'Последняя модель башни — для изогнутых данных, прямая тут не годится. Возьмём многочлен: чем выше степень, тем гибче кривая.',
            'Модель учится на бирюзовых точках. Потом проверим её на новых — оранжевых, которых она не видела. Цель — ошибка на проверке не больше 0,3.'
        ],
        prediction: {
            question: 'Многочлен 7-й степени проходит точно через все 8 обучающих точек. Хорошо ли он предскажет новые?',
            options: [
                { id: 'no', text: 'Нет: он запомнил и шум, на новых точках может сильно ошибиться' },
                { id: 'yes', text: 'Да: ошибка ноль — значит, модель лучшая' },
                { id: 'unsure', text: 'Пока не знаю' }
            ],
            matchingId: 'no'
        },
        hints: [
            { id: 'ml-overfit-1', level: 1, text: 'Сравни две ошибки: на обучении и на проверке. Важна вторая — она показывает, как модель работает на новых данных.' },
            { id: 'ml-overfit-2', level: 2, text: 'Степень 1 (прямая) ошибается везде — это недообучение. Высокие степени извиваются между точками — это переобучение.' },
            { id: 'ml-overfit-3', level: 3, text: 'Точки похожи на параболу. Попробуй степень 2.' }
        ],
        diaryPrompt: 'Модель переобучена, когда…',
        rubric: 'Переобученная модель запоминает шум: ошибка на обучении мала, а на новых данных велика. Качество проверяют на данных, которых модель не видела.',
        successText: 'Модель угадала новые точки: она поняла закономерность, а не запомнила шум.',
        data: CURVE_TRAIN,
        test: CURVE_TEST,
        view: { xMin: -3.5, xMax: 3.5, yMin: -1, yMax: 9 },
        names: XY,
        maxLoss: 0.3,
        degrees: [1, 7],
        scale: 3
    },
    'ml-forecast': {
        ...COMMON,
        id: 'ml-forecast',
        kind: 'forecast',
        order: 4,
        station: 'Сигнал с Ледяной планеты',
        title: 'Прогноз для платформы',
        storyGoal: 'Обучи модель x = k·t + b по замерам платформы и предскажи, где она будет при t = 8 с.',
        learningGoal: 'Перенести обучение на новые данные: заново подобрать шаг обучения и увидеть, что k модели — это скорость движения по инерции.',
        primaryTopicId: 'model',
        topicIds: ['model', 'lrate', 'gradient', 'velocity'],
        intro: [
            'С Ледяной планеты пришли замеры: платформа скользит без питания, а датчик координаты шумит. Нужен прогноз — где платформа будет через 8 секунд после старта.',
            'Обучи прямую x = k·t + b градиентным спуском: 100 шагов, старт с нуля. Шаг обучения подбери под эти данные — цель: ошибка не больше 0,06.'
        ],
        prediction: {
            question: 'Шаг 0,15 хорошо работал на прошлых данных. Подойдёт ли он здесь?',
            options: [
                { id: 'depends', text: 'Не обязательно: у других данных другая «чаша», шаг может оказаться слишком большим' },
                { id: 'yes', text: 'Да: удачный шаг подходит для любых данных' },
                { id: 'unsure', text: 'Пока не знаю' }
            ],
            matchingId: 'depends'
        },
        hints: [
            { id: 'ml-forecast-1', level: 1, text: 'Время t здесь доходит до 5 с — значения больше, чем x в прошлом опыте. Чем «шире» данные, тем круче склоны чаши ошибки.' },
            { id: 'ml-forecast-2', level: 2, text: 'При η = 0,15 ошибка взлетает за несколько шагов, а при η = 0,002 модель за 100 шагов не успевает доучиться.' },
            { id: 'ml-forecast-3', level: 3, text: 'Возьми η = 0,05 или 0,1. Получится k ≈ 2 м/с — это скорость платформы.' }
        ],
        diaryPrompt: 'Коэффициент k в модели x = k·t + b означает…',
        rubric: 'k — скорость платформы, наклон графика x(t); без силы скорость не меняется (инерция), поэтому прогноз по прямой оправдан. Шаг обучения подбирают под данные.',
        successText: 'Прогноз совпал с тем, что увидели на Ледяной планете: x(8) ≈ 17 м.',
        isTransfer: true,
        data: PLATFORM,
        view: { xMin: 0, xMax: 9, yMin: 0, yMax: 19 },
        names: { x: 't', y: 'x', xUnit: 'с', yUnit: 'м' },
        maxLoss: 0.06,
        etas: [0.002, 0.05, 0.1, 0.15],
        steps: 100,
        forecastAt: 8,
        actual: 17,
        bowl: { k: [-0.5, 3.5], b: [-2, 4] }
    }
};

export const ML_TASK_ORDER: MlTaskId[] = ['ml-fit', 'ml-descent', 'ml-overfit', 'ml-forecast'];
export const ML_STORY_TASKS: MlTaskId[] = ['ml-fit', 'ml-descent', 'ml-overfit'];
