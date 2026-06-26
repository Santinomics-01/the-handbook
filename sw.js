/* ============================================================
   The Handbook · DeMolay — service worker
   Cachea el shell + assets para que la PWA funcione offline.
   Subí CACHE para invalidar todo tras un deploy (hb-vN).
   No corre bajo file:// (se registra solo en http/https).
   ============================================================ */
var CACHE = 'hb-v2';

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

function offlineResponse() { return new Response('', { status: 504, statusText: 'Offline' }); }
function cachePut(req, res) {
  if (res && res.ok && res.type === 'basic') {
    var copy = res.clone();
    caches.open(CACHE).then(function (c) { c.put(req, copy); });
  }
  return res;
}
// Para el shell que cambia en cada deploy (html, app.js, css, data.*.js):
// red primero (fresco online), caché de respaldo (offline). Evita servir JS viejo.
function networkFirst(req, fallbackKey) {
  return fetch(req).then(function (res) {
    return cachePut(req, res);
  }).catch(function () {
    return caches.match(req).then(function (r) {
      if (r) return r;
      return fallbackKey ? caches.match(fallbackKey).then(function (f) { return f || offlineResponse(); }) : offlineResponse();
    });
  });
}
// Para assets inmutables (fuentes, iconos): caché primero, revalida en segundo plano.
function staleWhileRevalidate(req) {
  return caches.match(req).then(function (cached) {
    var network = fetch(req).then(function (res) { return cachePut(req, res); }).catch(function () { return null; });
    return cached || network.then(function (r) { return r || offlineResponse(); });
  });
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // solo mismo origen

  // Navegación → red primero, con fallback al index cacheado (offline).
  if (req.mode === 'navigate') {
    e.respondWith(networkFirst(req, 'index.html'));
    return;
  }
  // Código/contenido (.js, .css, incluye data.<lang>.js) → red primero para no
  // quedar pegado a un shell viejo tras un deploy. El resto → stale-while-revalidate.
  if (/\.(?:js|css)(?:\?|$)/.test(url.pathname)) {
    e.respondWith(networkFirst(req));
  } else {
    e.respondWith(staleWhileRevalidate(req));
  }
});
