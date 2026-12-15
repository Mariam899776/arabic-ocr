// مولّد تلقائيًا من scripts/build-sw.mjs — ماتعدّلش بإيدك.
const CACHE = 'nass-f86cfbfafb18';
const BASE = '/arabic-ocr/';
const ASSETS = [
  "/arabic-ocr/assets/index-BG138QBK.js",
  "/arabic-ocr/assets/index-DRHu5d9h.css",
  "/arabic-ocr/index.html",
  "/arabic-ocr/tessdata/ara.traineddata.gz",
  "/arabic-ocr/tessdata/eng.traineddata.gz",
  "/arabic-ocr/tesseract/core/tesseract-core-simd-lstm.wasm.js",
  "/arabic-ocr/tesseract/worker.min.js"
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then((hit) => {
      if (hit) return hit;
      return fetch(request)
        .then((response) => {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy));
          return response;
        })
        .catch(() => {
          if (request.mode === 'navigate') return caches.match(BASE + 'index.html');
          return Response.error();
        });
    })
  );
});
