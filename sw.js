// 静的ファイルだけをキャッシュする。/api/（③の本文）はキャッシュしない＝端末に本文を残さない。
const CACHE = 'ams-v0.7.1';
const ASSETS = ['./', 'index.html', 'css/app.css', 'css/nixie.css', 'js/app.js', 'js/view.js', 'js/mock.js', 'js/config.js', 'js/nixie.js', 'js/theme.js', 'js/version.js', 'manifest.webmanifest', 'icons/icon.svg', 'icons/icon-180.png', 'icons/icon-512.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(ASSETS)).then(() => self.skipWaiting()));
});
// 消すのはこのアプリの古い写しだけ（同じ配信元に Amadeus のほかのアプリの写しもある）
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('ams-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  // ネットワーク優先、失敗時のみキャッシュ（古い画面を最新と誤認させないため）
  e.respondWith(fetch(e.request).then((r) => {
    const copy = r.clone();
    caches.open(CACHE).then((c) => c.put(e.request, copy));
    return r;
  }).catch(() => caches.match(e.request)));
});
