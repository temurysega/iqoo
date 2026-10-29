import { isNative } from './native';

// Сайт как приложение: офлайн-кэш через сервис-воркер и установка на главный экран.
// В Android-приложении (Capacitor) файлы и так лежат внутри APK — там это не нужно.

interface InstallPromptEvent extends Event
{
    prompt (): Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

let deferred: InstallPromptEvent | null = null;
const listeners = new Set<(available: boolean) => void>();

function notify (): void
{
    for (const l of listeners) l(!!deferred);
}

export function initPwa (): void
{
    if (isNative || typeof window === 'undefined') return;
    window.addEventListener('beforeinstallprompt', e =>
    {
        e.preventDefault();
        deferred = e as InstallPromptEvent;
        notify();
    });
    window.addEventListener('appinstalled', () =>
    {
        deferred = null;
        notify();
    });
    if (import.meta.env.PROD && 'serviceWorker' in navigator)
    {
        // Путь относительный: сайт работает и из подпапки.
        window.addEventListener('load', () =>
        {
            navigator.serviceWorker.register('./sw.js').catch(err => console.warn('[pwa] service worker', err));
        });
    }
}

export function onInstallAvailable (cb: (available: boolean) => void): () => void
{
    listeners.add(cb);
    cb(!!deferred);
    return () => { listeners.delete(cb); };
}

export async function promptInstall (): Promise<boolean>
{
    if (!deferred) return false;
    const e = deferred;
    deferred = null;
    await e.prompt();
    const choice = await e.userChoice;
    notify();
    return choice.outcome === 'accepted';
}

/** Открыто как установленное приложение (с главного экрана). */
export function isStandalone (): boolean
{
    try
    {
        return matchMedia('(display-mode: standalone)').matches;
    }
    catch
    {
        return false;
    }
}

/** Готова ли офлайн-версия: сервис-воркер активен и управляет страницей. */
export async function offlineReady (): Promise<boolean>
{
    if (isNative) return true;
    if (!('serviceWorker' in navigator)) return false;
    const reg = await navigator.serviceWorker.getRegistration();
    return !!reg?.active;
}
