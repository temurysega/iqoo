import { useEffect, useState } from 'react';
import { showToast } from '../app/store';
import { isNative } from '../platform/native';
import { isStandalone, offlineReady, onInstallAvailable, promptInstall } from '../platform/pwa';

// Сайт как приложение: установка на главный экран и состояние офлайн-кэша.
// В Android-приложении карточка не нужна: всё уже внутри APK.

export function InstallCard ({ compact = false }: { compact?: boolean })
{
    const [available, setAvailable] = useState(false);
    const [offline, setOffline] = useState<boolean | null>(null);
    useEffect(() => onInstallAvailable(setAvailable), []);
    useEffect(() =>
    {
        let alive = true;
        void offlineReady().then(v => { if (alive) setOffline(v); });
        return () => { alive = false; };
    }, []);

    if (isNative) return null;
    const standalone = isStandalone();
    // На главной — только когда браузер предлагает установку.
    if (compact && (!available || standalone)) return null;

    const install = async () =>
    {
        const ok = await promptInstall();
        showToast(ok ? 'Готово: «Живой конспект» на главном экране' : 'Установку можно сделать позже — кнопка останется в настройках');
    };

    return (
        <section className={`card stack install-card ${compact ? 'compact' : ''}`}>
            <h3>{standalone ? 'Открыто как приложение' : 'Установить на главный экран'}</h3>
            <p className="small muted">
                {standalone
                    ? 'Сайт работает как отдельное приложение.'
                    : 'Сайт можно поставить на телефон как приложение: своя иконка, полный экран, запуск без браузера.'}
                {' '}
                {offline === null ? '' : offline ? 'Офлайн-версия готова: сайт откроется и без интернета.' : 'Офлайн-версия появится после первого открытия по HTTPS.'}
            </p>
            {!standalone && (
                available
                    ? <div className="row"><button className="btn primary" onClick={() => void install()}>Установить</button></div>
                    : <p className="tiny muted">Если кнопки нет: меню браузера → «Добавить на главный экран».</p>
            )}
        </section>
    );
}
