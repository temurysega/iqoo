import { useMemo } from 'react';
import { buildReviews, isDue, ReviewItem } from '../learning/review';
import { listEvents, listExperiments } from '../storage/repo';
import { useDb } from './hooks';

/** Карточки повторения, пересчитываются после записи опытов и событий. */
export function useReviews (): ReviewItem[] | undefined
{
    const experiments = useDb(listExperiments, [], ['experiments']);
    const events = useDb(listEvents, [], ['events']);
    return useMemo(() => (experiments && events ? buildReviews(experiments, events) : undefined), [experiments, events]);
}

/** Сколько повторений ждёт сегодня — для значка в верхней панели. */
export function useDueCount (): number
{
    const items = useReviews();
    return items ? items.filter(i => isDue(i, Date.now())).length : 0;
}
