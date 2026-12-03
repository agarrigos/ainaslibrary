// =====================================================
//  Aina's Library — service worker
//  · La app (HTML, CSS, JS, iconos) se sirve al instante desde el móvil y se
//    actualiza en segundo plano. Si hay versión nueva, la app avisa para recargar.
//  · Fuentes, librerías y portadas se guardan una vez y no se vuelven a descargar.
//  · Los datos de Supabase NUNCA se guardan aquí: siempre van a internet.
// =====================================================

const SHELL = 'shell-v1';
const RUNTIME = 'runtime-v1';
const COVERS = 'covers-v3'; // v3: las portadas llegan por wsrv.nl; se vacía la caché anterior
const MAX_COVERS = 1500; // en WebP ~10-20 KB cada una: ~25 MB como mucho

const SHELL_FILES = [
  './',
  'index.html',
  'styles.css',
  'app.js',
  'config.js',
  'manifest.json',
  'icon-180.jpg',
  'icon-192.jpg',
  'icon-512.jpg',
  'jack-240.jpg',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL)
      .then((cache) => cache.addAll(SHELL_FILES.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  const keep = [SHELL, RUNTIME, COVERS];
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !keep.includes(k)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Datos y sesión de Supabase: siempre por internet
  if (url.hostname.endsWith('.supabase.co')) return;

  if (url.origin === self.location.origin) {
    event.respondWith(appShell(event));
    return;
  }
  if (url.hostname === 'wsrv.nl' || url.hostname === 'covers.openlibrary.org' || url.hostname.endsWith('.archive.org')
    || (url.hostname === 'books.google.com' && url.pathname.startsWith('/books/content'))) {
    event.respondWith(cover(req));
    return;
  }
  if (['fonts.googleapis.com', 'fonts.gstatic.com', 'cdn.jsdelivr.net'].includes(url.hostname)) {
    event.respondWith(cacheFirst(req, RUNTIME));
  }
});

// ---------- La app: al instante desde el móvil y se revisa en segundo plano ----------
let refreshing = null;

async function appShell(event) {
  const req = event.request;
  const cache = await caches.open(SHELL);
  // Todas las páginas de la app son index.html
  const key = req.mode === 'navigate' ? 'index.html' : req;
  const cached = await cache.match(key, { ignoreSearch: req.mode === 'navigate' });

  const update = fetch(req.mode === 'navigate' ? 'index.html' : req, { cache: 'no-cache' })
    .then(async (res) => {
      if (!res || !res.ok) return res;
      const changed = cached && changedFile(cached, res);
      await cache.put(key, res.clone());
      // Si ha cambiado algún archivo de la app, se descargan todos juntos (para que
      // no se mezclen versiones) y se avisa a la app para que ofrezca recargar
      if (changed) event.waitUntil(refreshShell());
      return res;
    })
    .catch(() => null);

  if (cached) {
    event.waitUntil(update);
    return cached;
  }
  return (await update) || new Response('Sin conexión', { status: 503, statusText: 'Offline' });
}

function changedFile(oldRes, newRes) {
  const a = oldRes.headers.get('etag') || oldRes.headers.get('last-modified');
  const b = newRes.headers.get('etag') || newRes.headers.get('last-modified');
  return Boolean(a && b && a !== b);
}

function refreshShell() {
  if (!refreshing) {
    refreshing = caches.open(SHELL)
      .then((cache) => cache.addAll(SHELL_FILES.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.clients.matchAll({ type: 'window' }))
      .then((clients) => clients.forEach((c) => c.postMessage({ type: 'app-updated' })))
      .catch(() => {})
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

// ---------- Fuentes y librerías: no cambian ----------
async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const cached = await cache.match(req, { ignoreVary: true });
  if (cached) return cached;
  const res = await fetch(req);
  if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
  return res;
}

// ---------- Portadas ----------
// Se guardan hasta MAX_COVERS. Cuando sobran se borran las que hace más tiempo que no se usan: cada
// portada lleva la fecha en que se guardó o se usó por última vez y, si se vuelve a usar pasados
// unos días, se mueve al final de la cola (no se hace en cada uso, para no escribir sin parar).
const SAVED_AT = 'x-saved-at';
const TOUCH_AFTER = 3 * 24 * 60 * 60 * 1000;

async function cover(req) {
  const cache = await caches.open(COVERS);
  const cached = await cache.match(req, { ignoreVary: true });
  // Una copia «opaca» no sirve para una petición que pide permisos (CORS): el navegador la rechazaría
  if (cached && !(cached.type === 'opaque' && req.mode === 'cors')) {
    touchCover(cache, req, cached);
    return cached;
  }
  try {
    return await fetchCover(cache, req);
  } catch (err) {
    return new Response('', { status: 504 });
  }
}

async function fetchCover(cache, req) {
  // wsrv.nl permite CORS: se pide así para que la respuesta no sea «opaca». El navegador cuenta
  // cada respuesta opaca como varios MB de espacio y acabaría borrando la caché.
  const proxied = new URL(req.url).hostname === 'wsrv.nl';
  const res = await fetch(proxied ? new Request(req.url, { mode: 'cors', credentials: 'omit' }) : req);
  if (res && res.ok && res.type !== 'opaque') {
    await cache.put(req.url, await stamped(res.clone()));
    trimCovers(cache);
  } else if (res && res.type === 'opaque') {
    await cache.put(req, res.clone());
    trimCovers(cache);
  }
  return res;
}

// Copia de la respuesta con la fecha de hoy (las opacas no se pueden copiar: se quedan sin fecha)
async function stamped(res) {
  const headers = new Headers(res.headers);
  headers.set(SAVED_AT, String(Date.now()));
  return new Response(await res.blob(), { status: res.status, statusText: res.statusText, headers });
}

async function touchCover(cache, req, cached) {
  const saved = Number(cached.headers.get(SAVED_AT));
  if (!saved || Date.now() - saved < TOUCH_AFTER) return;
  try {
    // Borrar y volver a guardar la deja al final: será de las últimas en borrarse
    const fresh = await stamped(cached.clone());
    await cache.delete(req.url);
    await cache.put(req.url, fresh);
  } catch (err) { /* no pasa nada: se queda donde estaba */ }
}

// Se recorta la caché como mucho una vez cada 25 portadas nuevas
let trimming = false;
let addedSinceTrim = 0;
async function trimCovers(cache, force = false) {
  addedSinceTrim++;
  if (trimming || (!force && addedSinceTrim < 25)) return;
  trimming = true;
  addedSinceTrim = 0;
  try {
    const keys = await cache.keys();
    const extra = keys.length - MAX_COVERS;
    for (let i = 0; i < extra; i++) await cache.delete(keys[i]);
  } finally {
    trimming = false;
  }
}

// ---------- Precarga: la app manda las portadas de la biblioteca para tenerlas ya guardadas ----------
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'warm-covers' || !Array.isArray(event.data.urls)) return;
  event.waitUntil(warmCovers(event.data.urls.slice(0, 500)));
});

async function warmCovers(urls) {
  const cache = await caches.open(COVERS);
  const queue = [...new Set(urls)].filter((u) => typeof u === 'string' && u.startsWith('https://wsrv.nl/'));
  // De 3 en 3, para no acaparar la conexión mientras se usa la app
  const worker = async () => {
    while (queue.length) {
      const url = queue.shift();
      const req = new Request(url, { mode: 'cors', credentials: 'omit' });
      const cached = await cache.match(req, { ignoreVary: true });
      if (cached) { await touchCover(cache, req, cached); continue; }
      try { await fetchCover(cache, req); } catch (err) { /* sin conexión: ya se intentará otro día */ }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  await trimCovers(cache, true);
}
