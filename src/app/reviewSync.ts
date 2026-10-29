import { taskMeta } from '../learning/catalog';
import { buildReviews, reviewPlan } from '../learning/review';
import { onReminderTap, scheduleReminders } from '../platform/reminders';
import { listEvents, listExperiments, subscribe as subscribeDb } from '../storage/repo';
import { getState, subscribe as subscribeState, switchMode } from './store';

// Расписание уведомлений пересчитывается после каждого опыта и повторения,
// а также при смене настроек напоминаний.

let timer: ReturnType<typeof setTimeout> | null = null;

function settingsKey (): string
{
    const s = getState().settings;
    return `${s.reminders}|${s.reminderHour}`;
}

async function sync (): Promise<void>
{
    try
    {
        const { reminders, reminderHour } = getState().settings;
        if (!reminders)
        {
            await scheduleReminders([]);
            return;
        }
        const [experiments, events] = await Promise.all([listExperiments(), listEvents()]);
        const plan = reviewPlan(buildReviews(experiments, events), Date.now());
        await scheduleReminders(plan.map(p =>
        {
            const at = new Date(p.day);
            at.setHours(reminderHour, 0, 0, 0);
            const titles = p.taskIds.slice(0, 3).map(id => `«${taskMeta(id).title}»`).join(', ');
            const more = p.taskIds.length > 3 ? ` и ещё ${p.taskIds.length - 3}` : '';
            return {
                at: at.getTime(),
                title: 'Повторить сегодня',
                body: `${titles}${more}. Вспомни вывод своими словами — это пара минут.`
            };
        }));
    }
    catch (err)
    {
        console.warn('[reminders] sync', err);
    }
}

export function startReviewSync (): () => void
{
    const run = () =>
    {
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => void sync(), 800);
    };
    const offDb = subscribeDb(stores => { if (stores.includes('events') || stores.includes('experiments')) run(); });
    let prev = settingsKey();
    const offState = subscribeState(() =>
    {
        const k = settingsKey();
        if (k === prev) return;
        prev = k;
        run();
    });
    onReminderTap(() => switchMode('notes', { route: { name: 'review' } }));
    run();
    return () =>
    {
        offDb();
        offState();
        if (timer) clearTimeout(timer);
    };
}
