/* Radar service worker: keeps the shell available offline. Market data is
   never cached - the app has its own embedded fallback candles.

   Update path: the shell is cached under versioned URLs (?v=N), the install
   takes them from the network, the new worker activates immediately and the
   old caches are deleted, so a new build can never be shadowed by an old one. */
const VERSION = 'radar-v10';
const SHELL = [
    './',
    './index.html?v=10',
    './app.js?v=10',
    './app.css?v=10',
    './manifest.webmanifest',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/icon-maskable-512.png',
    './icons/apple-touch-icon-180.png',
];
const SHELL_HTML = './index.html?v=10';

self.addEventListener('install', (event) => {
    event.waitUntil(
        caches
            .open(VERSION)
            // cache: 'reload' so a new build is taken from the network, not from
            // whatever the browser still holds in its HTTP cache.
            .then((cache) => cache.addAll(SHELL.map((u) => new Request(u, { cache: 'reload' }))))
            .then(() => self.skipWaiting())
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return; // market data stays live
    if (req.mode === 'navigate') {
        // cache: 'reload' takes the page itself from the network on every open,
        // so a freshly deployed build cannot sit behind the browser's HTTP cache.
        event.respondWith(
            fetch(new Request(req.url, { cache: 'reload' })).catch(() =>
                caches.match(SHELL_HTML).then((r) => r || caches.match('./') || Response.error())
            )
        );
        return;
    }
    event.respondWith(
        caches.match(req).then((hit) => {
            if (hit) return hit;
            return fetch(req).then((res) => {
                const copy = res.clone();
                caches.open(VERSION).then((cache) => cache.put(req, copy)).catch(() => {});
                return res;
            });
        })
    );
});
