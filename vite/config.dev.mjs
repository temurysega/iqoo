import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
    base: './',
    plugins: [
        react(),
    ],
    server: {
        port: 8080,
        // Сборка Android копирует веб-файлы в android/: не перезагружаем страницу из-за этого.
        watch: { ignored: ['**/android/**', '**/release/**'] }
    }
})
