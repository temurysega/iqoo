import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { offlineWorker } from './offline.mjs';

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

// Сборка для Android (Capacitor берёт файлы из dist). Ключей сервисов в сборке нет.
export default defineConfig({
    base: './',
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },
    plugins: [react(), offlineWorker()],
    logLevel: 'warning',
    build: {
        chunkSizeWarningLimit: 1600,
        rollupOptions: {
            output: {
                manualChunks: {
                    three: ['three'],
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
