// 離線用：先試網路，沒網路就拿上次存的檔案
const CACHE = 'trip-2026-12-07.0424';
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(['./', 'index.html', 'css/style.css', 'js/app.js', 'js/store.js', 'js/config.js', 'js/version.js', 'icons/icon-180.png'])).catch(() => { }));
  self.skipWaiting();
});
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isApp = url.origin === location.origin;
  const isSdk = url.hostname === 'www.gstatic.com';
  if (!isApp && !isSdk) return;   // 資料庫、匯率等交給瀏覽器
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok || res.type === 'opaque') {
        const copy = res.clone();
        caches.open(CACHE).then(c => c.put(isApp ? new Request(url.origin + url.pathname) : req, copy));
      }
      return res;
    }).catch(() => caches.match(isApp ? new Request(url.origin + url.pathname) : req).then(r => r || caches.match('index.html')))
  );
});
