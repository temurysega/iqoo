// Предметы: у каждого своя планета в приключении и свой раздел конспекта.

export type SubjectId = 'physics' | 'math';
export type PlanetId = 'ice' | 'light';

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
    math: { id: 'math', title: 'Математика', tagline: 'Линейная функция y = kx + b', planet: 'light', planetTitle: 'Планета Света', icon: '✦' }
};

export const SUBJECT_ORDER: SubjectId[] = ['physics', 'math'];

export function subjectOfPlanet (p: PlanetId): SubjectId
{
    return p === 'ice' ? 'physics' : 'math';
}
