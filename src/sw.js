/*
 * The offline shell. The build fills in the list of the site's own files and a
 * version made from their contents (see vite.config.js), so a new deploy is a
 * new cache and the old one is dropped.
 *
 * It answers only requests for the site's own files. Anything to another
 * origin, the backend included, is never touched: team data is not cached here.
 * A page is fetched from the network first, so a deploy shows up on the next
 * visit; with no connection the saved copy opens instead.
 */
const VERSION = '__CPZ_VERSION__';
const FILES = '__CPZ_FILES__';
const CACHE = 'cpz-shell-' + VERSION;
const here = (path) => new URL(path, self.location).href;
/*
 * A saved file is matched by its address alone. The server's Vary header is
 * ignored: a page asks for its scripts with an Origin header and the list above
 * was saved without one, and without this the saved copy would never be found.
 */
const kept = (request) => caches.match(request, { ignoreVary: true });

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(FILES.map(here)))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('cpz-shell-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function page(request) {
  try {
    return await fetch(request);
  } catch (err) {
    const url = new URL(request.url);
    const saved = (await kept(url.origin + url.pathname)) || (await kept(url.origin + url.pathname + '.html')) || (await kept(here('./')));
    if (saved) return saved;
    throw err;
  }
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(page(request));
    return;
  }
  event.respondWith(kept(request).then((saved) => saved || fetch(request)));
});
