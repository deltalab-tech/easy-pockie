// The placeholders are filled in by the build (see vite.config.ts).
const CACHE = 'easy-pockie-__BUILD_ID__';
const ASSETS = [/* __ASSETS__ */];
const LANGUAGES = {/* __LANGUAGES__ */};
const CORE = ['./', './index.html', './manifest.webmanifest', './privacy.html', './terms.html', './icons/icon-192.png', './icons/icon-512.png', './icons/favicon.png'];

// Static files are the same for everyone, so a `Vary` header must not hide the offline copy.
const fromCache = (request) => caches.match(request, { ignoreVary: true });

/** Languages already used on this device, so an update does not leave them unavailable offline. */
async function languagesInUse() {
  const names = await caches.keys();
  // Versions before the languages were split had all of them.
  if (names.some((name) => name.startsWith('financas-shell'))) return Object.values(LANGUAGES);
  const codes = new Set();
  for (const name of names) {
    for (const request of await (await caches.open(name)).keys()) {
      const code = /\/messages\.(\w{2})-/.exec(request.url)?.[1];
      if (code) codes.add(code);
    }
  }
  return [...codes].map((code) => LANGUAGES[code]).filter(Boolean);
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then(async (cache) => {
        await cache.addAll(CORE).catch(() => undefined);
        await cache.addAll(ASSETS).catch(() => undefined);
        await cache.addAll(await languagesInUse()).catch(() => undefined);
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  // Other pages, such as the privacy policy and the terms, must not replace the offline copy of the app.
  const scope = new URL(self.registration.scope).pathname;
  if (request.mode === 'navigate' && url.pathname !== scope && url.pathname !== `${scope}index.html`) {
    event.respondWith(fetch(request).catch(() => fromCache(request).then((cached) => cached || fromCache('./index.html'))));
    return;
  }
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // An error page must never replace the offline copy of the app.
          if (response.ok) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put('./index.html', copy)).catch(() => undefined);
          }
          return response;
        })
        .catch(() => fromCache('./index.html'))
        .then((cached) => cached || fromCache('./')),
    );
    return;
  }
  event.respondWith(
    fromCache(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok) {
          const copy = response.clone();
          caches.open(CACHE).then((cache) => cache.put(request, copy)).catch(() => undefined);
        }
        return response;
      });
    }),
  );
});
