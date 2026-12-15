// بيولّد سيرفس وركر بعد البناء: بيحفظ كل ملفات الموقع (والموديل والـ wasm)
// عشان الصفحة تفتح وتقرا صور وهي مقفولة النت.
import { readdir, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';

const BASE = '/arabic-ocr/';
const DIST = path.resolve('docs');

async function walk(dir, files = []) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) await walk(full, files);
    else files.push(full);
  }
  return files;
}

const all = await walk(DIST);
const entries = [];
for (const file of all) {
  const relative = '/' + path.relative(DIST, file).split(path.sep).join('/');
  if (relative === '/sw.js' || relative === '/precache.json') continue;
  // نسخة الـ wasm من غير SIMD بتتحفظ في المستودع كخطة بديلة، لكن مش بتتحفظ في الكاش
  // عشان أول تحميل يفضل خفيف. كل المتصفحات الحالية فيها SIMD.
  if (relative === '/tesseract/core/tesseract-core-lstm.wasm.js') continue;
  const info = await stat(file);
  entries.push({ url: BASE.replace(/\/$/, '') + relative, size: info.size, path: relative });
}
entries.sort((a, b) => a.url.localeCompare(b.url));

const build = createHash('sha256')
  .update(entries.map((entry) => `${entry.url}:${entry.size}`).join('|'))
  .digest('hex')
  .slice(0, 12);

const manifest = {
  build,
  totalBytes: entries.reduce((sum, entry) => sum + entry.size, 0),
  files: entries.map((entry) => ({ url: entry.url, size: entry.size })),
};
await writeFile(path.join(DIST, 'precache.json'), JSON.stringify(manifest, null, 2));

const sw = `// مولّد تلقائيًا من scripts/build-sw.mjs — ماتعدّلش بإيدك.
const CACHE = 'nass-${build}';
const BASE = '${BASE}';
const ASSETS = ${JSON.stringify(entries.map((entry) => entry.url), null, 2)};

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
`;
await writeFile(path.join(DIST, 'sw.js'), sw);
console.log(`[build-sw] ${entries.length} ملف, ${(manifest.totalBytes / 1048576).toFixed(2)} ميجا, build ${build}`);
