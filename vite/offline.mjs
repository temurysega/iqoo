import { createHash } from 'node:crypto';

// Сервис-воркер для офлайн-работы сайта. Список файлов берётся из сборки,
// поэтому кэш всегда совпадает с выложенной версией; имя кэша — хэш списка.

const PUBLIC_FILES = ['./', 'index.html', 'favicon.png', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png'];

function workerSource (cacheName, files)
{
    return `/* Живой конспект: офлайн-кэш (создаётся при сборке) */
const CACHE = ${JSON.stringify(cacheName)};
const FILES = ${JSON.stringify(files)};

self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
    event.waitUntil(caches.keys()
        .then(keys => Promise.all(keys.filter(k => k.startsWith('zk-') && k !== CACHE).map(k => caches.delete(k))))
        .then(() => self.clients.claim()));
});

self.addEventListener('fetch', event => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    if (req.mode === 'navigate') {
        // Страница — сначала из сети (свежая версия), без сети — из кэша.
        event.respondWith(fetch(req).catch(() => caches.match(new URL('index.html', self.registration.scope).href)));
        return;
    }
    // Файлы сборки неизменны (хэш в имени): сначала кэш.
    event.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
        if (res.ok && url.pathname.includes('/assets/')) {
            const copy = res.clone();
            caches.open(CACHE).then(cache => cache.put(req, copy));
        }
        return res;
    })));
});
`;
}

export function offlineWorker ()
{
    return {
        name: 'zhivoy-offline-worker',
        apply: 'build',
        enforce: 'post',
        generateBundle (_options, bundle)
        {
            const built = Object.keys(bundle).filter(f => f !== 'sw.js' && !f.endsWith('.map'));
            const files = [...new Set([...PUBLIC_FILES, ...built])].sort();
            const cacheName = `zk-${createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12)}`;
            this.emitFile({ type: 'asset', fileName: 'sw.js', source: workerSource(cacheName, files) });
        }
    };
}
