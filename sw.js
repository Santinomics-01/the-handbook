/* ============================================================
   The Handbook · DeMolay — service worker
   Cachea el shell + assets para que la PWA funcione offline.
   Subí CACHE para invalidar todo tras un deploy (hb-vN).
   No corre bajo file:// (se registra solo en http/https).
   ============================================================ */
var CACHE = 'hb-v1';

/* Shell estático. Los data.<lang>.js NO van acá: se cachean on-demand
   en el primer fetch (cada quien cachea su idioma). */
var SHELL = [
  './',
  'index.html',
  'css/styles.css',
  'js/app.js',
  'manifest.json',
  'assets/logo-white.png',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/icon-maskable-512.png',
  'assets/fonts/bebas-neue-400.woff2',
  'assets/fonts/lato-400.woff2',
  'assets/fonts/lato-400-italic.woff2',
  'assets/fonts/lato-700.woff2',
  'assets/fonts/lato-900.woff2',
  'assets/fonts/crimson-pro-400.woff2',
  'assets/fonts/crimson-pro-400-italic.woff2'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      // addAll falla si UN recurso falla; usamos add individual tolerante.
      return Promise.all(SHELL.map(function (u) {
        return c.add(u).catch(function () {});
      }));
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.filter(function (k) { return k !== CACHE; })
        .map(function (k) { return caches.delete(k); }));
    }).then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // solo mismo origen

  // Navegación → network-first con fallback al index cacheado (offline).
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).catch(function () {
        return caches.match('index.html').then(function (r) { return r || caches.match('./'); });
      })
    );
    return;
  }

  // Resto (css, js, data.<lang>.js, fuentes, iconos) → stale-while-revalidate.
  e.respondWith(
    caches.match(req).then(function (cached) {
      var network = fetch(req).then(function (res) {
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
        }
        return res;
      }).catch(function () { return cached; });
      return cached || network;
    })
  );
});
