const cacheName = 'photo-archive-v12';
const scope = new URL(self.registration.scope);
const shell = [
  './', 'index.html', 'style.css', 'app.js', 'library.js', 'themes.js',
  'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png',
  'vendor/exifr.js', 'vendor/instrument-serif.woff2',
  ...['alpine', 'coast', 'cedar', 'lake', 'peaks', 'dunes', 'waves', 'woods', 'rocks', 'road', 'slope', 'shore']
    .map(name => 'photos/' + name + '.jpg')
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(cacheName).then(cache =>
    cache.addAll(shell.map(path => new Request(new URL(path, scope), {cache: 'reload'})))
  ));
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(name => name.startsWith('photo-archive-') && name !== cacheName)
      .map(name => caches.delete(name)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', event => {
  if (event.data === 'activate-update') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  if (event.request.mode === 'navigate' || shell.some(path => new URL(path, scope).pathname === url.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(cacheName);
      const key = event.request.mode === 'navigate' ? new URL('index.html', scope) : event.request;
      return await cache.match(key, {ignoreSearch: true}) || fetch(event.request);
    })());
  }
});
