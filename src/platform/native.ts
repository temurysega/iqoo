import { App } from '@capacitor/app';
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

// Android-обвязка через Capacitor. В браузере те же функции работают через веб-API.

export const isNative = Capacitor.isNativePlatform();

export function initNative (handlers: { back: () => boolean; background: () => void }): void
{
    if (!isNative) return;
    // Тёмные значки строки состояния на светлом фоне приложения.
    void SystemBars.setStyle({ style: SystemBarsStyle.Light }).catch(() => undefined);
    void App.addListener('backButton', () =>
    {
        if (!handlers.back()) void App.minimizeApp();
    });
    // Уход в фон: опыт ставится на паузу, ввод очищается, данные записываются.
    void App.addListener('pause', handlers.background);
}

/** Экспорт: на Android — системное меню «Поделиться» (Диск, Файлы, мессенджер); в браузере — скачивание. */
export async function saveJsonFile (fileName: string, json: string): Promise<'shared' | 'downloaded'>
{
    if (isNative)
    {
        const res = await Filesystem.writeFile({ path: fileName, data: json, directory: Directory.Cache, encoding: Encoding.UTF8 });
        await Share.share({
            title: 'Экспорт «Живого конспекта»',
            text: 'Резервная копия заметок и опытов',
            files: [res.uri],
            dialogTitle: 'Сохранить или отправить файл'
        });
        return 'shared';
    }
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    return 'downloaded';
}
