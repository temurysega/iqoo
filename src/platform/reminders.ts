import { LocalNotifications } from '@capacitor/local-notifications';
import { isNative } from './native';

// Напоминания о повторении — локальные уведомления Android: без сервера и сети.
// В браузере их нет: повторения видны в приложении.

const FIRST_ID = 7100;
const MAX = 14;

export interface ReminderDay
{
    at: number;
    title: string;
    body: string;
}

export function remindersSupported (): boolean
{
    return isNative;
}

/** На Android 13+ система спрашивает разрешение на уведомления. */
export async function askReminderPermission (): Promise<boolean>
{
    if (!isNative) return false;
    try
    {
        let p = await LocalNotifications.checkPermissions();
        if (p.display !== 'granted') p = await LocalNotifications.requestPermissions();
        return p.display === 'granted';
    }
    catch (err)
    {
        console.warn('[reminders] permission', err);
        return false;
    }
}

/** Заменяет все запланированные напоминания новым списком. Пустой список — только отмена. */
export async function scheduleReminders (days: ReminderDay[]): Promise<void>
{
    if (!isNative) return;
    const pending = await LocalNotifications.getPending();
    const ours = pending.notifications.filter(n => n.id >= FIRST_ID && n.id < FIRST_ID + MAX);
    if (ours.length) await LocalNotifications.cancel({ notifications: ours.map(n => ({ id: n.id })) });
    const now = Date.now();
    const list = days.filter(d => d.at > now + 30_000).slice(0, MAX);
    if (list.length === 0) return;
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== 'granted') return;
    await LocalNotifications.schedule({
        notifications: list.map((d, i) => ({
            id: FIRST_ID + i,
            title: d.title,
            body: d.body,
            schedule: { at: new Date(d.at), allowWhileIdle: true },
            smallIcon: 'ic_stat_review',
            iconColor: '#D5AE64',
            extra: { route: 'review' }
        }))
    });
}

/** Нажатие на уведомление открывает экран повторения. */
export function onReminderTap (cb: () => void): void
{
    if (!isNative) return;
    void LocalNotifications.addListener('localNotificationActionPerformed', () => cb());
}
