import type { CapacitorConfig } from '@capacitor/cli';

// Android-оболочка: веб-сборка из dist упаковывается в APK и работает без сети.
const config: CapacitorConfig = {
    appId: 'ru.zhivoykonspekt.app',
    appName: 'Живой конспект',
    webDir: 'dist',
    android: {
        backgroundColor: '#F4F2EA'
    },
    plugins: {
        SystemBars: {
            insetsHandling: 'css',
            style: 'LIGHT'
        },
        // Напоминания о повторении: свой белый значок и золотой акцент.
        LocalNotifications: {
            smallIcon: 'ic_stat_review',
            iconColor: '#D5AE64'
        }
    }
};

export default config;
