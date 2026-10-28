// Каталог тем. Тексты и связи задаёт автор содержания; соответствие
// школьной программе проверяется отдельно (см. docs/CONTENT_REVIEW.md).

export type TopicId = 'velocity' | 'acceleration' | 'force' | 'mass' | 'inertia' | 'idealization';

export interface Source
{
    id: string;
    title: string;
}

export interface Topic
{
    id: TopicId;
    title: string;
    contentVersion: number;
    /** Короткое проверенное объяснение. Абзацы. */
    theory: string[];
    formula?: string;
    /** Что открывается из узла карты понятий. */
    opens: string;
    sourceIds: string[];
    relatedTopicIds: TopicId[];
    /** Задание, в котором тему удобнее всего наблюдать. */
    labTaskId: 'unpowered' | 'lighthouse' | 'cargo' | 'rescue';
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
    school9: { id: 'school9', title: 'Школьный курс физики, 9 класс: тема «Законы взаимодействия и движения тел».' }
};

export const TOPICS: Record<TopicId, Topic> = {
    velocity: {
        id: 'velocity',
        title: 'Скорость',
        contentVersion: 1,
        theory: [
            'Скорость показывает, как быстро и в какую сторону меняется координата тела. В наших опытах движение идёт вдоль одной оси: знак «+» — вправо, «−» — влево.',
            'Если скорость постоянна, тело за каждую секунду проходит одно и то же расстояние, а график координаты — прямая линия.'
        ],
        formula: 'v = Δx / Δt',
        opens: 'Направление движения, график координаты и текущая скорость.',
        sourceIds: ['school7', 'school9'],
        relatedTopicIds: ['acceleration', 'inertia'],
        labTaskId: 'unpowered'
    },
    acceleration: {
        id: 'acceleration',
        title: 'Ускорение',
        contentVersion: 1,
        theory: [
            'Ускорение показывает, как быстро меняется скорость. Если ускорение равно нулю, скорость не меняется.',
            'Скорость и ускорение — разные величины. Платформа может ехать вправо и при этом иметь ускорение влево: тогда она тормозит.'
        ],
        formula: 'a = Δv / Δt',
        opens: 'Изменение скорости и сравнение разгона при разных параметрах.',
        sourceIds: ['school9'],
        relatedTopicIds: ['velocity', 'force', 'mass'],
        labTaskId: 'cargo'
    },
    force: {
        id: 'force',
        title: 'Сила',
        contentVersion: 1,
        theory: [
            'Сила описывает действие одного тела на другое. У неё есть величина (в ньютонах) и направление. Результирующая сила — сумма всех сил с учётом направлений.',
            'Второй закон Ньютона: ускорение направлено так же, как результирующая сила, и равно a = F / m. Сила против скорости уменьшает её модуль; если продолжать действовать, тело остановится и поедет обратно.'
        ],
        formula: 'a = F / m',
        opens: 'Направление тяги, результирующая сила и торможение.',
        sourceIds: ['newton', 'school9'],
        relatedTopicIds: ['acceleration', 'inertia', 'mass'],
        labTaskId: 'lighthouse'
    },
    mass: {
        id: 'mass',
        title: 'Масса',
        contentVersion: 1,
        theory: [
            'Масса — мера инертности тела: чем она больше, тем труднее изменить скорость тела.',
            'При одной и той же силе тело вдвое большей массы получает вдвое меньшее ускорение. Поэтому прежний манёвр с тяжёлым грузом даёт меньшее перемещение.'
        ],
        formula: 'a = F / m',
        opens: 'Сравнение двух запусков с одинаковой силой.',
        sourceIds: ['school7', 'school9'],
        relatedTopicIds: ['acceleration', 'inertia', 'force'],
        labTaskId: 'cargo'
    },
    inertia: {
        id: 'inertia',
        title: 'Инерция',
        contentVersion: 1,
        theory: [
            'Первый закон Ньютона: если на тело не действуют силы или их действие скомпенсировано, тело сохраняет скорость — покоится или движется равномерно и прямолинейно.',
            'Чтобы двигаться с постоянной скоростью, сила не нужна. Сила нужна, чтобы скорость изменить: разогнать, затормозить или развернуть.'
        ],
        opens: 'Опыт на участке без питания и объяснение сохранения скорости.',
        sourceIds: ['newton', 'school7'],
        relatedTopicIds: ['velocity', 'force', 'mass', 'idealization'],
        labTaskId: 'unpowered'
    },
    idealization: {
        id: 'idealization',
        title: 'Идеализация модели',
        contentVersion: 1,
        theory: [
            'В опытах нет сопротивления: ни трения, ни сопротивления воздуха. По вертикали сила тяжести уравновешена опорой, двигатели действуют только горизонтально.',
            'Это модель. На настоящем льду есть небольшое трение, и платформа постепенно замедлилась бы. Модель показывает закон в чистом виде, но её выводы нужно сверять с реальными наблюдениями. Симуляция — не доказательство закона природы.'
        ],
        opens: 'Отсутствие сопротивления, границы опыта и отличие от реальной поверхности.',
        sourceIds: ['school7'],
        relatedTopicIds: ['inertia'],
        labTaskId: 'unpowered'
    }
};

export const TOPIC_ORDER: TopicId[] = ['inertia', 'velocity', 'acceleration', 'force', 'mass', 'idealization'];

export const RELATIONS: Relation[] = [
    { id: 'r-acc-vel', source: 'acceleration', target: 'velocity', kind: 'recall', note: 'Ускорение — это изменение скорости' },
    { id: 'r-force-acc', source: 'force', target: 'acceleration', kind: 'related', note: 'a = F / m' },
    { id: 'r-mass-acc', source: 'mass', target: 'acceleration', kind: 'related', note: 'При той же силе' },
    { id: 'r-in-vel', source: 'inertia', target: 'velocity', kind: 'related', note: 'Без силы скорость сохраняется' },
    { id: 'r-in-force', source: 'inertia', target: 'force', kind: 'related', note: 'Сила нужна, чтобы изменить скорость' },
    { id: 'r-mass-in', source: 'mass', target: 'inertia', kind: 'recall', note: 'Масса — мера инертности' },
    { id: 'r-ideal-in', source: 'idealization', target: 'inertia', kind: 'recall', note: 'Опыт идёт без сопротивления' }
];

export function isTopicId (v: unknown): v is TopicId
{
    return typeof v === 'string' && (TOPIC_ORDER as string[]).includes(v);
}
