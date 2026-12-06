// 離線與訊號差時用：
//   先向網路拿最新版，但最多等 2 秒；等不到就先用手機裡存的那份，網路回來後在背景更新（下次打開就是新版）
//   沒網路就直接用手機裡存的
// 網站檔案依版本分開存（網址後面的 ?v=版本），舊畫面一定配舊程式、新畫面配新程式，不會混在一起
const CACHE = 'trip-2026-12-07.0438';
const VER = CACHE.slice(5);
const WAIT_MS = 2000;
const FILES = ['./', 'index.html', `css/style.css?v=${VER}`, `js/app.js?v=${VER}`, `js/store.js?v=${VER}`, `js/config.js?v=${VER}`, `js/version.js?v=${VER}`, 'icons/icon-180.png'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).catch(() => { }));
  self.skipWaiting();
});

// 新版存好了才刪舊版（避免沒網路時更新到一半，連舊的都沒了）
self.addEventListener('activate', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  if (await c.match('./')) {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith('trip-') && n !== CACHE).map(n => caches.delete(n)));
  }
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const isApp = url.origin === location.origin;
  const isSdk = url.hostname === 'www.gstatic.com';
  if (!isApp && !isSdk) return;   // 資料庫、匯率、拍照辨識交給瀏覽器
  const v = url.searchParams.get('v');
  const key = isApp ? new Request(url.origin + url.pathname + (v ? '?v=' + v : '')) : req;

  const net = fetch(req).then(res => {
    if (res.ok || res.type === 'opaque') {
      const copy = res.clone();
      return caches.open(CACHE).then(c => c.put(key, copy)).then(() => res, () => res);
    }
    return res;
  });
  e.waitUntil(net.catch(() => { }));   // 就算先回了手機裡的，也讓背景更新跑完

  e.respondWith((async () => {
    const cached = await caches.match(key);
    if (cached) {
      if (isSdk) return cached;   // 同步程式庫的網址含版本號，內容不會變
      const late = new Promise(r => setTimeout(() => r(null), WAIT_MS));
      return (await Promise.race([net.catch(() => null), late])) || cached;
    }
    try { return await net; }
    catch (err) {
      // 沒網路又沒存過這個版本：拿任何一版頂著
      return (await caches.match(key, { ignoreSearch: true })) || (await caches.match('./')) || Response.error();
    }
  })());
});
