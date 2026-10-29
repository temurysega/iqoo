import { readFileSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))

// https://vitejs.dev/config/
export default defineConfig({
    base: './',
    define: { __APP_VERSION__: JSON.stringify(pkg.version) },
    plugins: [
        react(),
    ],
    server: {
        port: 8080,
        // Сборка Android копирует веб-файлы в android/: не перезагружаем страницу из-за этого.
        watch: { ignored: ['**/android/**', '**/release/**'] }
    }
})
