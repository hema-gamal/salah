var V = '218b673a';
var CACHE = 'slh-' + V;

var CORE = [
    './',
    'index.html',
    'app.css',
    'app.js',
    'features.js',
    'adhkar.js',
    'asma.js',
    'prayer.js',
    'manifest.webmanifest',
    'fonts/plex-arabic-normal-400.woff2',
    'fonts/plex-arabic-normal-500.woff2',
    'fonts/plex-arabic-normal-600.woff2',
    'fonts/plex-arabic-normal-700.woff2',
    'fonts/amiri-quran.woff2',
    'icon-192.png',
    'icon-512.png',
    'apple-touch-icon.png'
];

var HEAVY = ['quran.js', 'adhan.mp3'];

self.addEventListener('install', function (e) {
    e.waitUntil(
        caches.open(CACHE).then(function (c) {
            return c.addAll(CORE).then(function () {
                return c.addAll(HEAVY).catch(function () {});
            });
        }).then(function () { return self.skipWaiting(); })
    );
});

self.addEventListener('activate', function (e) {
    e.waitUntil(
        caches.keys().then(function (keys) {
            return Promise.all(keys.map(function (k) {
                if (k !== CACHE && k.indexOf('slh-') === 0) return caches.delete(k);
            }));
        }).then(function () { return self.clients.claim(); })
    );
});

self.addEventListener('fetch', function (e) {
    var req = e.request;
    if (req.method !== 'GET') return;
    var url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    if (url.pathname.slice(-12) === 'version.json') return;

    if (req.mode === 'navigate') {
        e.respondWith(
            fetch(req).then(function (res) {
                var copy = res.clone();
                caches.open(CACHE).then(function (c) { c.put('index.html', copy); });
                return res;
            }).catch(function () {
                return caches.match('index.html').then(function (r) {
                    return r || caches.match('./');
                });
            })
        );
        return;
    }

    e.respondWith(
        caches.match(req).then(function (hit) {
            if (hit) return hit;
            return fetch(req).then(function (res) {
                if (res && res.status === 200) {
                    var copy = res.clone();
                    caches.open(CACHE).then(function (c) { c.put(req, copy); });
                }
                return res;
            });
        })
    );
});
