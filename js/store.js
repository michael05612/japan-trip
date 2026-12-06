// 儲存層
//   雲端模式：有「行程代碼」→ 資料放在 Firebase 的 trips/<行程代碼>，兩支手機即時同步
//   本機模式：只在電腦預覽（localhost）時使用，資料存在這台瀏覽器
// 每次收到雲端資料都會存一份在手機裡，沒網路時打開也看得到。
(function () {
  const SDK = 'https://www.gstatic.com/firebasejs/10.12.2/';
  const KEY_STORE = 'trip-key';
  const LOCAL_DATA = 'trip-local-data';
  const cfg = window.TRIP_CONFIG || {};
  const listeners = [];

  let state = {};
  let mode = 'starting';   // starting | nokey | local | cloud | error
  let online = false;
  let key = null, db = null, tripRef = null;
  const imgMem = new Map();
  let markReady; const ready = new Promise(r => { markReady = r; });

  const emit = () => listeners.forEach(fn => fn(state));
  const clean = o => JSON.parse(JSON.stringify(o === undefined ? null : o));
  const isLocalhost = ['localhost', '127.0.0.1'].includes(location.hostname);

  function rid(n) {
    const a = 'abcdefghijkmnpqrstuvwxyz23456789';
    const v = crypto.getRandomValues(new Uint8Array(n));
    return Array.from(v, x => a[x % a.length]).join('');
  }

  function readKeyFromUrl() {
    const m = location.hash.match(/k=([a-z0-9-]{20,48})/i);
    return m ? m[1].toLowerCase() : null;
  }

  function loadScript(src) {
    return new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = src; s.onload = res; s.onerror = () => rej(new Error('載入失敗 ' + src));
      document.head.appendChild(s);
    });
  }

  // ── 路徑工具（本機模式用）──
  function getAt(obj, path) {
    return path.split('/').filter(Boolean).reduce((o, k) => (o == null ? undefined : o[k]), obj);
  }
  function setAt(obj, path, val) {
    const parts = path.split('/').filter(Boolean);
    let o = obj;
    parts.slice(0, -1).forEach(k => { if (typeof o[k] !== 'object' || o[k] === null) o[k] = {}; o = o[k]; });
    const last = parts[parts.length - 1];
    if (val === null || val === undefined) delete o[last]; else o[last] = val;
  }

  function cacheKey() { return 'trip-cache-' + key; }
  function saveCache() {
    try { localStorage.setItem(mode === 'local' ? LOCAL_DATA : cacheKey(), JSON.stringify(state)); }
    catch (e) { console.warn('手機空間不足，無法存離線備份', e); }
  }

  // ── 初始化 ──
  async function init() {
    key = readKeyFromUrl() || localStorage.getItem(KEY_STORE);
    if (key) localStorage.setItem(KEY_STORE, key);

    if (!key) {
      if (isLocalhost) return initLocal();
      mode = 'nokey'; emit(); return;
    }
    // 先用手機裡的備份畫出來，再連雲端
    try { state = JSON.parse(localStorage.getItem(cacheKey()) || '{}') || {}; } catch (e) { state = {}; }
    mode = 'cloud'; emit();
    try {
      await loadScript(SDK + 'firebase-app-compat.js');
      await loadScript(SDK + 'firebase-auth-compat.js');
      await loadScript(SDK + 'firebase-database-compat.js');
      firebase.initializeApp(cfg.firebase);
      db = firebase.database();
      db.ref('.info/connected').on('value', s => { online = !!s.val(); emit(); });
      let user = await new Promise(res => { const off = firebase.auth().onAuthStateChanged(u => { off(); res(u); }); });
      if (!user) user = (await firebase.auth().signInAnonymously()).user;
      tripRef = db.ref('trips/' + key);
      markReady();
      tripRef.on('value', snap => {
        state = snap.val() || {};
        saveCache(); emit();
      }, err => {
        console.warn(err);
        mode = 'error'; emit();
      });
    } catch (e) {
      console.warn('無法連上雲端', e);
      online = false; emit();   // 保留離線備份，畫面照常顯示
    }
  }

  async function initLocal() {
    mode = 'local'; online = true;
    try { state = JSON.parse(localStorage.getItem(LOCAL_DATA) || 'null'); } catch (e) { state = null; }
    if (!state) {
      try {
        const r = await fetch('seed.local.json', { cache: 'no-store' });
        state = r.ok ? await r.json() : {};
        delete state.key;
      } catch (e) { state = {}; }
      saveCache();
    }
    emit();
  }

  // ── 寫入 ──
  function write(path, val) {
    val = clean(val);
    if (mode === 'local') { setAt(state, path, val); saveCache(); emit(); return Promise.resolve(); }
    if (!tripRef) return Promise.reject(new Error('還沒連上雲端'));
    // 先改畫面，雲端稍後同步（離線時 Firebase 會排隊，恢復網路自動送出）
    setAt(state, path, val); saveCache(); emit();
    return tripRef.child(path).set(val)
      .then(() => window.dispatchEvent(new CustomEvent('store-saved', { detail: path })))
      .catch(e => { console.warn(e); window.dispatchEvent(new CustomEvent('store-error', { detail: e })); });
  }

  window.store = {
    init,
    on(fn) { listeners.push(fn); },
    get state() { return state; },
    get mode() { return mode; },
    get online() { return online; },
    get key() { return key; },
    get canImport() { return isLocalhost; },
    get(path) { return getAt(state, path); },
    set: write,
    update(path, obj) { return Promise.all(Object.entries(obj).map(([k, v]) => write(path + '/' + k, v))); },
    add(coll, obj) { const id = Date.now().toString(36) + rid(4); return write(coll + '/' + id, obj).then(() => id); },
    remove(path) { return write(path, null); },
    newId: () => Date.now().toString(36) + rid(4),
    // 收據照片另外存（不放在主資料裡，避免每次同步都下載全部照片、手機離線備份爆掉）
    putImg(id, dataUrl) {
      imgMem.set(id, dataUrl);
      if (mode === 'local') { try { localStorage.setItem('trip-img-' + id, dataUrl); } catch (e) { } return Promise.resolve(); }
      return ready.then(() => db.ref('trips/' + key + '-img/' + id).set(dataUrl));
    },
    getImg(id) {
      if (imgMem.has(id)) return Promise.resolve(imgMem.get(id));
      if (mode === 'local') return Promise.resolve(localStorage.getItem('trip-img-' + id));
      return ready.then(() => db.ref('trips/' + key + '-img/' + id).once('value')).then(s => { const v = s.val(); if (v) imgMem.set(id, v); return v; });
    },
    removeImg(id) {
      imgMem.delete(id);
      if (mode === 'local') { localStorage.removeItem('trip-img-' + id); return Promise.resolve(); }
      return ready.then(() => db.ref('trips/' + key + '-img/' + id).remove());
    },
    joinLink() { return location.origin + location.pathname + '#k=' + key; },
    setKey(k) { localStorage.setItem(KEY_STORE, k.toLowerCase()); location.hash = 'k=' + k.toLowerCase(); location.reload(); },
    // 只在電腦預覽時用：把 seed.local.json 整份寫進雲端（新的行程代碼）
    async importToCloud(k) {
      const r = await fetch('seed.local.json', { cache: 'no-store' });
      const data = await r.json();
      delete data.key;
      await loadScript(SDK + 'firebase-app-compat.js');
      await loadScript(SDK + 'firebase-auth-compat.js');
      await loadScript(SDK + 'firebase-database-compat.js');
      if (!firebase.apps.length) firebase.initializeApp(cfg.firebase);
      const u = firebase.auth().currentUser || (await firebase.auth().signInAnonymously()).user;
      await firebase.database().ref('trips/' + k).set(clean(data));
      return u.uid;
    },
  };
})();
