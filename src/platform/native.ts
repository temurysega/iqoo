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
    return saveTextFile(fileName, json, 'application/json', 'Экспорт «Живого конспекта»', 'Резервная копия заметок и опытов');
}

export async function saveTextFile (fileName: string, text: string, mime: string, title: string, description: string): Promise<'shared' | 'downloaded'>
{
    if (isNative)
    {
        const res = await Filesystem.writeFile({ path: fileName, data: text, directory: Directory.Cache, encoding: Encoding.UTF8 });
        await Share.share({
            title,
            text: description,
            files: [res.uri],
            dialogTitle: 'Сохранить или отправить файл'
        });
        return 'shared';
    }
    const blob = new Blob([text], { type: `${mime};charset=utf-8` });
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

/** Копирование в буфер обмена с запасным путём для старых WebView. */
export async function copyText (text: string): Promise<boolean>
{
    try
    {
        await navigator.clipboard.writeText(text);
        return true;
    }
    catch
    {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
    }
}
