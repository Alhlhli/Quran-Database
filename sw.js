const CACHE_PREFIX = 'quran-port3-' + self.registration.scope + '-';
const CACHE = CACHE_PREFIX + '4';
const ASSETS = [
    './', 'index.html', 'quiz.html', 'mushaf.html', 'reader.html', 'stats.html', 'compare.html',
    'entities.html', 'revelation.html', 'letters.html', 'faq.html', 'methodology.html',
    'style.css', 'quiz/quiz.css', 'mushaf.css', 'reader.css', 'methodology.css',
    'core.js', 'app.js', 'quiz.js', 'stats.js', 'compare.js', 'entities.js',
    'revelation.js', 'letters.js', 'faq.js', 'methodology.js',
    'data-bundle.js', 'quiz/verse-bank.js', 'quiz/order-bank.js',
    'mushaf.js', 'reader.js', 'mushaf-data.js', 'mushaf-bismillah.js', 'mushaf-locations.js',
    'mushaf-links.js', 'mushaf-search.js', 'prophet-witnesses.js',
    'number-witnesses.js', 'color-witnesses.js', 'animal-witnesses.js',
    'divine-name-witnesses.json',
    'manifest.json', 'icon.svg', 'icon-192.png', 'icon-512.png',
    'vendor/chart.umd.min.js', 'vendor/exceljs.min.js',
    'vendor/fontawesome/css/all.min.css',
    'vendor/fontawesome/webfonts/fa-solid-900.woff2',
    'vendor/fontawesome/webfonts/fa-brands-400.woff2',
    'vendor/fontawesome/webfonts/fa-regular-400.woff2',
    'vendor/qcf4/QCF4_QBSML.woff2',
    ...Array.from({ length: 47 }, (_, i) =>
        'vendor/qcf4/QCF4_Hafs_' + String(i + 1).padStart(2, '0') + '_W.woff2'),
];
const scope = new URL(self.registration.scope);
const available = new Set(ASSETS.map(asset => new URL(asset, scope).pathname));

self.addEventListener('install', event => {
    event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
    event.waitUntil(caches.keys().then(keys => Promise.all(
        keys.filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE).map(key => caches.delete(key))
    )).then(() => self.clients.claim()));
});

async function respond(request, url) {
    const cache = await caches.open(CACHE);
    const cached = () => cache.match(request, { ignoreSearch: true });
    if (url.pathname.startsWith(scope.pathname + 'vendor/')) {
        const hit = await cached();
        if (hit) return hit;
    }
    try {
        const response = await fetch(request);
        if (response.ok) await cache.put(request, response.clone()).catch(() => {});
        return response;
    } catch (_) {
        return await cached() || new Response('غير متصل بالإنترنت', { status: 503 });
    }
}

self.addEventListener('fetch', event => {
    if (event.request.method !== 'GET') return;
    const url = new URL(event.request.url);
    if (url.origin === scope.origin && available.has(url.pathname)) event.respondWith(respond(event.request, url));
});
