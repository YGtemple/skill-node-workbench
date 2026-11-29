/* Service Worker：应用壳缓存优先，离线可打开工作台。
 * 不缓存模型通道请求（避免携带凭据的响应被持久化）。 */
const CACHE_NAME = 'skill-node-workbench.v2.5.0';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './assets/icon.svg',
  './assets/icon-maskable.svg',
  './assets/icon-192.png',
  './assets/icon-512.png',
  './src/config.js',
  './src/format.js',
  './src/schema.js',
  './src/catalog.js',
  './src/store.js',
  './src/orchestrator.js',
  './src/channel.js',
  './src/importer.js',
  './src/exporter.js',
  './src/views-common.js',
  './src/views-feedback.js',
  './src/views-pipeline.js',
  './src/views-library.js',
  './src/views-editor.js',
  './src/views-runcontrol.js',
  './src/views-run.js',
  './src/views.js',
  './src/app.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 跨域（含模型通道）不走缓存

  event.respondWith(
    caches.match(req).then((cached) => {
      if (cached) return cached;
      return fetch(req).then((res) => {
        if (res && res.ok && req.destination !== 'image') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(req, copy));
        }
        return res;
      }).catch(() => {
        if (req.mode === 'navigate') return caches.match('./index.html');
        return undefined;
      });
    })
  );
});
