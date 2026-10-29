// Предметы: у каждого своя планета в приключении и свой раздел конспекта.

export type SubjectId = 'physics' | 'math' | 'ml';
export type PlanetId = 'ice' | 'light' | 'data';

export interface Subject
{
    id: SubjectId;
    title: string;
    /** Коротко о содержании: что изучается на планете. */
    tagline: string;
    planet: PlanetId;
    planetTitle: string;
    icon: string;
}

export const SUBJECTS: Record<SubjectId, Subject> = {
    physics: { id: 'physics', title: 'Физика', tagline: 'Инерция, сила и масса', planet: 'ice', planetTitle: 'Ледяная планета', icon: '❄' },
    math: { id: 'math', title: 'Математика', tagline: 'Линейная функция y = kx + b', planet: 'light', planetTitle: 'Планета Света', icon: '✦' },
    ml: { id: 'ml', title: 'Машинное обучение', tagline: 'Регрессия, ошибка и градиентный спуск', planet: 'data', planetTitle: 'Планета Данных', icon: '◆' }
};

export const SUBJECT_ORDER: SubjectId[] = ['physics', 'math', 'ml'];
export const PLANET_ORDER: PlanetId[] = ['ice', 'light', 'data'];

const PLANET_SUBJECT: Record<PlanetId, SubjectId> = { ice: 'physics', light: 'math', data: 'ml' };

export function subjectOfPlanet (p: PlanetId): SubjectId
{
    return PLANET_SUBJECT[p];
}
