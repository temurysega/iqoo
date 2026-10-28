import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Сборка для Android (Capacitor берёт файлы из dist). Ключей сервисов в сборке нет.
export default defineConfig({
    base: './',
    plugins: [react()],
    logLevel: 'warning',
    build: {
        chunkSizeWarningLimit: 1600,
        rollupOptions: {
            output: {
                manualChunks: {
                    phaser: ['phaser'],
                    editor: ['@tiptap/react', '@tiptap/starter-kit', '@tiptap/extensions', '@tiptap/core', '@tiptap/pm/state', '@tiptap/pm/view', '@tiptap/pm/model'],
                    graph: ['@xyflow/react']
                }
            }
        },
        minify: 'terser',
        terserOptions: {
            compress: { passes: 2 },
            mangle: true,
            format: { comments: false }
        }
    }
});
