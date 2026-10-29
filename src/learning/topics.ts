import type { SubjectId } from './subjects';

// Каталог тем. Тексты и связи задаёт автор содержания; соответствие
// школьной программе проверяется отдельно (см. docs/CONTENT_REVIEW.md).

export type PhysicsTopicId = 'velocity' | 'acceleration' | 'force' | 'mass' | 'inertia' | 'idealization';
export type MathTopicId = 'coords' | 'linear' | 'slope' | 'intercept' | 'parallel' | 'rate';
export type MlTopicId = 'dataset' | 'model' | 'loss' | 'gradient' | 'lrate' | 'overfit';
export type TopicId = PhysicsTopicId | MathTopicId | MlTopicId;

export interface Source
{
    id: string;
    title: string;
}

export interface Topic
{
    id: TopicId;
    subject: SubjectId;
    title: string;
    contentVersion: number;
    /** Короткое проверенное объяснение. Абзацы. */
    theory: string[];
    /** Строже и подробнее — блок «Для старшеклассника и студента». */
    advanced: string[];
    formula?: string;
    /** Что открывается из узла карты понятий. */
    opens: string;
    sourceIds: string[];
    relatedTopicIds: TopicId[];
    /** Задание, в котором тему удобнее всего наблюдать (id задания любого предмета). */
    labTaskId: string;
}

export type RelationKind = 'related' | 'recall';

export interface Relation
{
    id: string;
    source: TopicId;
    target: TopicId;
    kind: RelationKind;
    note: string;
}

export const RELATION_LABEL: Record<RelationKind, string> = {
    related: 'связано с',
    recall: 'полезно вспомнить'
};

export const SOURCES: Record<string, Source> = {
    newton: { id: 'newton', title: 'И. Ньютон. «Математические начала натуральной философии» (1687): законы движения.' },
    school7: { id: 'school7', title: 'Школьный курс физики, 7 класс: тема «Взаимодействие тел» — инерция, масса, сила.' },
    school9: { id: 'school9', title: 'Школьный курс физики, 9 класс: тема «Законы взаимодействия и движения тел».' },
    alg7: { id: 'alg7', title: 'Школьный курс алгебры, 7 класс: темы «Координатная плоскость» и «Линейная функция и её график».' },
    alg8: { id: 'alg8', title: 'Школьный курс алгебры, 8–9 класс: функции, их графики и свойства.' },
    inf11: { id: 'inf11', title: 'Курс информатики, 10–11 класс (углублённый уровень): моделирование, анализ данных, введение в машинное обучение.' },
    lsq: { id: 'lsq', title: 'Метод наименьших квадратов: А. М. Лежандр (1805), К. Ф. Гаусс (1809).' },
    cauchy: { id: 'cauchy', title: 'Градиентный спуск: О. Коши, «Общий метод решения систем уравнений» (1847).' }
};

export const TOPICS: Record<TopicId, Topic> = {
    velocity: {
        id: 'velocity',
        subject: 'physics',
        title: 'Скорость',
        contentVersion: 1,
        theory: [
            'Скорость показывает, как быстро и в какую сторону меняется координата тела. В наших опытах движение идёт вдоль одной оси: знак «+» — вправо, «−» — влево.',
            'Если скорость постоянна, тело за каждую секунду проходит одно и то же расстояние, а график координаты — прямая линия.'
        ],
        advanced: [
            'Мгновенная скорость — производная координаты по времени: v = dx/dt. При равномерном движении x(t) = x₀ + v·t, и скорость равна угловому коэффициенту графика x(t).',
            'Средняя скорость на интервале: ⟨v⟩ = Δx/Δt; при неравномерном движении она не совпадает с мгновенной.'
        ],
        formula: 'v = Δx / Δt',
        opens: 'Направление движения, график координаты и текущая скорость.',
        sourceIds: ['school7', 'school9'],
        relatedTopicIds: ['acceleration', 'inertia', 'rate'],
        labTaskId: 'unpowered'
    },
    acceleration: {
        id: 'acceleration',
        subject: 'physics',
        title: 'Ускорение',
        contentVersion: 1,
        theory: [
            'Ускорение показывает, как быстро меняется скорость. Если ускорение равно нулю, скорость не меняется.',
            'Скорость и ускорение — разные величины. Платформа может ехать вправо и при этом иметь ускорение влево: тогда она тормозит.'
        ],
        advanced: [
            'a = dv/dt. При постоянном ускорении: v(t) = v₀ + a·t, x(t) = x₀ + v₀·t + a·t²/2, а также v² − v₀² = 2a·(x − x₀).',
            'Симметричный манёвр «разгон — торможение» с равными |a| занимает время t = 2√(s/|a|) на путь s и заканчивается с нулевой скоростью.'
        ],
        formula: 'a = Δv / Δt',
        opens: 'Изменение скорости и сравнение разгона при разных параметрах.',
        sourceIds: ['school9'],
        relatedTopicIds: ['velocity', 'force', 'mass'],
        labTaskId: 'cargo'
    },
    force: {
        id: 'force',
        subject: 'physics',
        title: 'Сила',
        contentVersion: 1,
        theory: [
            'Сила описывает действие одного тела на другое. У неё есть величина (в ньютонах) и направление. Результирующая сила — сумма всех сил с учётом направлений.',
            'Второй закон Ньютона: ускорение направлено так же, как результирующая сила, и равно a = F / m. Сила против скорости уменьшает её модуль; если продолжать действовать, тело остановится и поедет обратно.'
        ],
        advanced: [
            'Второй закон в векторной форме: m·a = ΣF (ускорение направлено как равнодействующая сила). В опыте одна ось и вертикальные силы скомпенсированы (N = mg), поэтому m·a = F_тяги.',
            'Импульс: Δp = F·Δt. Чтобы остановить тело со скоростью v, нужен импульс силы m·v против движения.'
        ],
        formula: 'a = F / m',
        opens: 'Направление тяги, результирующая сила и торможение.',
        sourceIds: ['newton', 'school9'],
        relatedTopicIds: ['acceleration', 'inertia', 'mass'],
        labTaskId: 'lighthouse'
    },
    mass: {
        id: 'mass',
        subject: 'physics',
        title: 'Масса',
        contentVersion: 1,
        theory: [
            'Масса — мера инертности тела: чем она больше, тем труднее изменить скорость тела.',
            'При одной и той же силе тело вдвое большей массы получает вдвое меньшее ускорение. Поэтому прежний манёвр с тяжёлым грузом даёт меньшее перемещение.'
        ],
        advanced: [
            'При одинаковой силе a₁/a₂ = m₂/m₁. Для манёвра с той же записью силы перемещение s ∝ 1/m: при удвоении массы путь и скорость уменьшаются вдвое.',
            'Инертная масса из второго закона совпадает с гравитационной — это экспериментальный факт (принцип эквивалентности).'
        ],
        formula: 'a = F / m',
        opens: 'Сравнение двух запусков с одинаковой силой.',
        sourceIds: ['school7', 'school9'],
        relatedTopicIds: ['acceleration', 'inertia', 'force'],
        labTaskId: 'cargo'
    },
    inertia: {
        id: 'inertia',
        subject: 'physics',
        title: 'Инерция',
        contentVersion: 1,
        theory: [
            'Первый закон Ньютона: если на тело не действуют силы или их действие скомпенсировано, тело сохраняет скорость — покоится или движется равномерно и прямолинейно.',
            'Чтобы двигаться с постоянной скоростью, сила не нужна. Сила нужна, чтобы скорость изменить: разогнать, затормозить или развернуть.'
        ],
        advanced: [
            'Первый закон выполняется в инерциальных системах отсчёта: если векторная сумма сил ΣF = 0, то вектор скорости v = const. Системы, движущиеся относительно них с постоянной скоростью, тоже инерциальны.',
            'График x(t) при движении по инерции — прямая с угловым коэффициентом v (см. тему «Скорость изменения» в математике).'
        ],
        opens: 'Опыт на участке без питания и объяснение сохранения скорости.',
        sourceIds: ['newton', 'school7'],
        relatedTopicIds: ['velocity', 'force', 'mass', 'idealization', 'linear'],
        labTaskId: 'unpowered'
    },
    idealization: {
        id: 'idealization',
        subject: 'physics',
        title: 'Идеализация модели',
        contentVersion: 1,
        theory: [
            'В опытах нет сопротивления: ни трения, ни сопротивления воздуха. По вертикали сила тяжести уравновешена опорой, двигатели действуют только горизонтально.',
            'Это модель. На настоящем льду есть небольшое трение, и платформа постепенно замедлилась бы. Модель показывает закон в чистом виде, но её выводы нужно сверять с реальными наблюдениями. Симуляция — не доказательство закона природы.'
        ],
        advanced: [
            'Численная модель: шаг 1/120 с; на интервале постоянной силы используется точное решение x + v·dt + a·dt²/2, а шаг делится на границах зон — ошибка не накапливается.',
            'С сухим трением F_тр = μ·N добавилась бы сила против скорости: a = (F − μmg)/m при движении; без тяги тело остановилось бы через t = v/(μg).'
        ],
        opens: 'Отсутствие сопротивления, границы опыта и отличие от реальной поверхности.',
        sourceIds: ['school7'],
        relatedTopicIds: ['inertia'],
        labTaskId: 'unpowered'
    },
    coords: {
        id: 'coords',
        subject: 'math',
        title: 'Координатная плоскость',
        contentVersion: 1,
        theory: [
            'Точка на плоскости задаётся парой чисел (x; y): x — положение по горизонтальной оси, y — по вертикальной. Оси пересекаются в начале координат (0; 0).',
            'Чтобы построить график функции, отмечают точки (x; y), где y вычислен по формуле, и соединяют их.'
        ],
        advanced: [
            'Расстояние между точками A(x₁; y₁) и B(x₂; y₂): |AB| = √((x₂ − x₁)² + (y₂ − y₁)²).',
            'Середина отрезка AB: ((x₁ + x₂)/2; (y₁ + y₂)/2).'
        ],
        formula: 'A(x; y)',
        opens: 'Звёзды-цели и их координаты на экране обсерватории.',
        sourceIds: ['alg7'],
        relatedTopicIds: ['linear'],
        labTaskId: 'beam-points'
    },
    linear: {
        id: 'linear',
        subject: 'math',
        title: 'Линейная функция',
        contentVersion: 1,
        theory: [
            'Линейная функция задаётся формулой y = kx + b. Её график — прямая. Чтобы построить прямую, достаточно двух точек.',
            'Число k отвечает за наклон прямой, число b — за то, где прямая пересекает ось y.'
        ],
        advanced: [
            'Область определения — все действительные числа. При k ≠ 0 множество значений тоже ℝ; при k = 0 функция постоянна: y = b.',
            'Через две точки с разными x проходит ровно одна прямая: k = (y₂ − y₁)/(x₂ − x₁), b = y₁ − k·x₁.'
        ],
        formula: 'y = kx + b',
        opens: 'Луч обсерватории: он идёт по прямой y = kx + b.',
        sourceIds: ['alg7'],
        relatedTopicIds: ['slope', 'intercept', 'coords'],
        labTaskId: 'beam-points'
    },
    slope: {
        id: 'slope',
        subject: 'math',
        title: 'Угловой коэффициент k',
        contentVersion: 1,
        theory: [
            'Угловой коэффициент k показывает, на сколько меняется y, когда x увеличивается на 1. Его находят по двум точкам: k = Δy / Δx.',
            'Если k > 0, прямая поднимается слева направо (функция возрастает); если k < 0 — опускается (убывает); если k = 0 — прямая горизонтальна.'
        ],
        advanced: [
            'k = tg α, где α — угол между прямой и положительным направлением оси x. Чем больше |k|, тем круче прямая.',
            'Прямые с k₁·k₂ = −1 перпендикулярны.'
        ],
        formula: 'k = Δy / Δx',
        opens: 'Наклон луча: подъём и спуск.',
        sourceIds: ['alg7', 'alg8'],
        relatedTopicIds: ['linear', 'parallel', 'rate'],
        labTaskId: 'beam-slope'
    },
    intercept: {
        id: 'intercept',
        subject: 'math',
        title: 'Свободный член b',
        contentVersion: 1,
        theory: [
            'Свободный член b — значение y при x = 0, то есть точка, где прямая пересекает ось y: (0; b).',
            'Если менять только b, прямая сдвигается вверх или вниз, не меняя наклона.'
        ],
        advanced: [
            'Точка пересечения с осью x (при k ≠ 0): x = −b/k.',
            'Сдвиг графика y = kx на b вверх даёт y = kx + b; это пример параллельного переноса.'
        ],
        formula: 'b = y(0)',
        opens: 'Где луч пересекает ось y и как он сдвигается.',
        sourceIds: ['alg7'],
        relatedTopicIds: ['linear', 'parallel'],
        labTaskId: 'beam-shift'
    },
    parallel: {
        id: 'parallel',
        subject: 'math',
        title: 'Параллельные прямые',
        contentVersion: 1,
        theory: [
            'Прямые y = k₁x + b₁ и y = k₂x + b₂ параллельны, если у них одинаковый наклон: k₁ = k₂, а b разные.',
            'Если k разные, прямые обязательно пересекаются в одной точке.'
        ],
        advanced: [
            'Точку пересечения находят из уравнения k₁x + b₁ = k₂x + b₂: x = (b₂ − b₁)/(k₁ − k₂).',
            'При k₁ = k₂ и b₁ = b₂ прямые совпадают.'
        ],
        formula: 'k₁ = k₂',
        opens: 'Новый луч параллельно старому.',
        sourceIds: ['alg7'],
        relatedTopicIds: ['slope', 'intercept'],
        labTaskId: 'beam-shift'
    },
    rate: {
        id: 'rate',
        subject: 'math',
        title: 'Скорость изменения',
        contentVersion: 1,
        theory: [
            'Скорость изменения функции показывает, на сколько меняется y за единицу x. У линейной функции она одинакова везде и равна k.',
            'В физике график x(t) при равномерном движении — прямая, а её угловой коэффициент — это скорость: x = v·t + x₀.'
        ],
        advanced: [
            'Средняя скорость изменения на [x₁; x₂]: Δy/Δx. Предел этого отношения при Δx → 0 — производная y′(x), мгновенная скорость изменения.',
            'Для x(t) = x₀ + v₀t + at²/2 производная x′(t) = v₀ + at — это скорость, а x″(t) = a — ускорение.'
        ],
        formula: 'v = Δx / Δt = k',
        opens: 'Мост между предметами: скорость — это наклон графика.',
        sourceIds: ['alg8', 'school9'],
        relatedTopicIds: ['slope', 'velocity'],
        labTaskId: 'beam-speed'
    },
    dataset: {
        id: 'dataset',
        subject: 'ml',
        title: 'Данные и шум',
        contentVersion: 1,
        theory: [
            'Модель машинного обучения учится на данных — наборе примеров. В наших опытах пример — точка (x; y): x — то, что известно (признак), y — то, что нужно предсказать (ответ).',
            'Настоящие измерения содержат шум — случайные отклонения. Поэтому точки не лежат точно на одной линии, и это нормально.'
        ],
        advanced: [
            'Обучающая выборка — данные, по которым подбирают параметры; проверочная (тестовая) — новые данные, на которых оценивают качество. Их нельзя смешивать.',
            'Модель данных с шумом: yᵢ = f(xᵢ) + εᵢ, где εᵢ — случайная ошибка со средним 0. Задача — восстановить закономерность f, а не повторить каждое εᵢ.'
        ],
        formula: '(xᵢ; yᵢ)',
        opens: 'Точки данных в лаборатории Обучающей башни.',
        sourceIds: ['inf11'],
        relatedTopicIds: ['model', 'overfit'],
        labTaskId: 'ml-fit'
    },
    model: {
        id: 'model',
        subject: 'ml',
        title: 'Модель и параметры',
        contentVersion: 1,
        theory: [
            'Модель — это формула с настраиваемыми числами, параметрами. Самая простая — прямая ŷ = kx + b с параметрами k и b; ŷ («игрек с крышкой») — предсказание модели.',
            'Обучить модель — значит подобрать параметры так, чтобы предсказания ŷ были близки к настоящим y на данных. Потом модель применяют к новым x — это прогноз.'
        ],
        advanced: [
            'Линейная регрессия: ŷ = kx + b; для нескольких признаков ŷ = w₁x₁ + … + wₘxₘ + b, веса w — параметры модели.',
            'Прогноз за пределами данных (экстраполяция) надёжен, только если закономерность там сохраняется. Для платформы без силы это так: по инерции скорость постоянна.'
        ],
        formula: 'ŷ = kx + b',
        opens: 'Прогноз положения платформы по зашумлённым замерам.',
        sourceIds: ['inf11', 'lsq'],
        relatedTopicIds: ['dataset', 'loss', 'linear'],
        labTaskId: 'ml-forecast'
    },
    loss: {
        id: 'loss',
        subject: 'ml',
        title: 'Ошибка модели MSE',
        contentVersion: 1,
        theory: [
            'Чтобы сравнивать модели, ошибку выражают числом. Для каждой точки берут разницу ŷ − y, возводят в квадрат и усредняют — это среднеквадратичная ошибка, MSE.',
            'Квадрат делает все ошибки положительными и сильнее наказывает большие промахи. Чем меньше MSE, тем лучше модель описывает данные; на шумных данных прямая не даёт нулевой ошибки.'
        ],
        advanced: [
            'MSE(k, b) = (1/n)·Σ(kxᵢ + b − yᵢ)². Это квадратичная функция от k и b; её график — «чаша» с единственным минимумом, если не все xᵢ одинаковы.',
            'Минимум находят из условий ∂MSE/∂k = 0 и ∂MSE/∂b = 0 — это метод наименьших квадратов: k = Σ(xᵢ − x̄)(yᵢ − ȳ) / Σ(xᵢ − x̄)², b = ȳ − k·x̄.'
        ],
        formula: 'MSE = (1/n)·Σ(ŷ − y)²',
        opens: 'Квадраты ошибок у каждой точки и счётчик MSE.',
        sourceIds: ['lsq', 'inf11'],
        relatedTopicIds: ['model', 'gradient'],
        labTaskId: 'ml-fit'
    },
    gradient: {
        id: 'gradient',
        subject: 'ml',
        title: 'Градиентный спуск',
        contentVersion: 1,
        theory: [
            'Градиентный спуск подбирает параметры сам: на каждом шаге он немного меняет k и b в ту сторону, где ошибка убывает быстрее всего.',
            'Представь «чашу» ошибки: модель — шарик на её склоне. Шаг за шагом шарик скатывается вниз, к минимуму MSE.'
        ],
        advanced: [
            'Градиент ∇MSE = (∂MSE/∂k; ∂MSE/∂b) указывает направление быстрейшего роста ошибки, поэтому шаг делают против него: k ← k − η·∂MSE/∂k, b ← b − η·∂MSE/∂b.',
            'Для MSE: ∂MSE/∂k = (2/n)·Σ(ŷᵢ − yᵢ)·xᵢ, ∂MSE/∂b = (2/n)·Σ(ŷᵢ − yᵢ). Тот же принцип, с поправками, используют при обучении нейросетей.'
        ],
        formula: 'k ← k − η·∂MSE/∂k',
        opens: 'Шарик на «чаше» ошибки и кривая обучения.',
        sourceIds: ['cauchy', 'inf11'],
        relatedTopicIds: ['loss', 'lrate', 'slope'],
        labTaskId: 'ml-descent'
    },
    lrate: {
        id: 'lrate',
        subject: 'ml',
        title: 'Шаг обучения η',
        contentVersion: 1,
        theory: [
            'Шаг обучения η (греческая буква «эта») задаёт, насколько сильно меняются параметры за один шаг спуска.',
            'Слишком маленький шаг — обучение идёт очень медленно. Слишком большой — модель «перепрыгивает» минимум, и ошибка начинает расти.'
        ],
        advanced: [
            'Для квадратичной ошибки спуск сходится при 0 < η < 2/λₘₐₓ, где λₘₐₓ — наибольшее собственное значение матрицы вторых производных ошибки. Оно зависит от данных, поэтому удачный шаг для одних данных может не подойти для других.',
            'На практике признаки приводят к одному масштабу (нормируют), а шаг подбирают по кривой обучения; есть и методы с подстраиваемым шагом.'
        ],
        formula: '0 < η < 2/λₘₐₓ',
        opens: 'Выбор шага: медленно, в самый раз или «взрыв» ошибки.',
        sourceIds: ['cauchy', 'inf11'],
        relatedTopicIds: ['gradient'],
        labTaskId: 'ml-descent'
    },
    overfit: {
        id: 'overfit',
        subject: 'ml',
        title: 'Переобучение',
        contentVersion: 1,
        theory: [
            'Слишком гибкая модель может пройти точно через все обучающие точки — но тогда она запоминает и шум, и плохо предсказывает новые данные. Это переобучение.',
            'Поэтому качество проверяют на точках, которых модель не видела. Хорошая модель — та, у которой мала ошибка на проверке, а не только на обучении.'
        ],
        advanced: [
            'Многочлен степени n − 1 проходит через любые n точек с разными x: ошибка на обучении равна нулю, а на новых точках может быть огромной.',
            'Слишком простая модель (недообучение) ошибается и на обучении, и на проверке. Сложность выбирают по ошибке на проверочной выборке или кросс-валидацией; помогает и регуляризация.'
        ],
        formula: 'MSE обуч. ≪ MSE пров.',
        opens: 'Многочлены разной степени и ошибка на новых точках.',
        sourceIds: ['inf11'],
        relatedTopicIds: ['dataset', 'model'],
        labTaskId: 'ml-overfit'
    }
};

export const PHYSICS_TOPICS: TopicId[] = ['inertia', 'velocity', 'acceleration', 'force', 'mass', 'idealization'];
export const MATH_TOPICS: TopicId[] = ['coords', 'linear', 'slope', 'intercept', 'parallel', 'rate'];
export const ML_TOPICS: TopicId[] = ['dataset', 'model', 'loss', 'gradient', 'lrate', 'overfit'];
/** Все темы: физика, математика, машинное обучение. */
export const TOPIC_ORDER: TopicId[] = [...PHYSICS_TOPICS, ...MATH_TOPICS, ...ML_TOPICS];

const BY_SUBJECT: Record<SubjectId, TopicId[]> = { physics: PHYSICS_TOPICS, math: MATH_TOPICS, ml: ML_TOPICS };

export function topicsOf (subject: SubjectId): TopicId[]
{
    return BY_SUBJECT[subject];
}

export const RELATIONS: Relation[] = [
    { id: 'r-acc-vel', source: 'acceleration', target: 'velocity', kind: 'recall', note: 'Ускорение — это изменение скорости' },
    { id: 'r-force-acc', source: 'force', target: 'acceleration', kind: 'related', note: 'a = F / m' },
    { id: 'r-mass-acc', source: 'mass', target: 'acceleration', kind: 'related', note: 'При той же силе' },
    { id: 'r-in-vel', source: 'inertia', target: 'velocity', kind: 'related', note: 'Без силы скорость сохраняется' },
    { id: 'r-in-force', source: 'inertia', target: 'force', kind: 'related', note: 'Сила нужна, чтобы изменить скорость' },
    { id: 'r-mass-in', source: 'mass', target: 'inertia', kind: 'recall', note: 'Масса — мера инертности' },
    { id: 'r-ideal-in', source: 'idealization', target: 'inertia', kind: 'recall', note: 'Опыт идёт без сопротивления' },
    { id: 'r-lin-coords', source: 'linear', target: 'coords', kind: 'recall', note: 'График строится по точкам' },
    { id: 'r-slope-lin', source: 'slope', target: 'linear', kind: 'related', note: 'k — наклон прямой' },
    { id: 'r-int-lin', source: 'intercept', target: 'linear', kind: 'related', note: 'b — сдвиг прямой' },
    { id: 'r-par-slope', source: 'parallel', target: 'slope', kind: 'recall', note: 'Одинаковый k' },
    { id: 'r-par-int', source: 'parallel', target: 'intercept', kind: 'related', note: 'Разные b' },
    { id: 'r-rate-slope', source: 'rate', target: 'slope', kind: 'related', note: 'Скорость изменения = k' },
    { id: 'r-model-data', source: 'model', target: 'dataset', kind: 'recall', note: 'Модель учится на данных' },
    { id: 'r-loss-model', source: 'loss', target: 'model', kind: 'related', note: 'Ошибка оценивает модель' },
    { id: 'r-grad-loss', source: 'gradient', target: 'loss', kind: 'related', note: 'Спуск уменьшает ошибку' },
    { id: 'r-lr-grad', source: 'lrate', target: 'gradient', kind: 'related', note: 'Размер шага спуска' },
    { id: 'r-over-model', source: 'overfit', target: 'model', kind: 'related', note: 'Слишком гибкая модель' },
    { id: 'r-over-data', source: 'overfit', target: 'dataset', kind: 'recall', note: 'Проверка на новых данных' },
    // Мосты между предметами.
    { id: 'x-rate-vel', source: 'rate', target: 'velocity', kind: 'related', note: 'Скорость — наклон графика x(t)' },
    { id: 'x-in-lin', source: 'inertia', target: 'linear', kind: 'related', note: 'При v = const график x(t) — прямая' },
    { id: 'x-model-lin', source: 'model', target: 'linear', kind: 'related', note: 'Линейная регрессия — это y = kx + b' },
    { id: 'x-grad-slope', source: 'gradient', target: 'slope', kind: 'recall', note: 'Градиент — наклон склона ошибки' },
    { id: 'x-model-vel', source: 'model', target: 'velocity', kind: 'related', note: 'k в прогнозе платформы — скорость' }
];

export function isTopicId (v: unknown): v is TopicId
{
    return typeof v === 'string' && (TOPIC_ORDER as string[]).includes(v);
}
