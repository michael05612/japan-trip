// 京阪行：行程、票券夾、記帳、願望清單
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  const ME_KEY = 'trip-me';
  const RATE_KEY = 'trip-rate';
  const TODO_FOLD_KEY = 'trip-todo-fold';
  const TYPE_ICON = { flight: '✈️', train: '🚄', hotel: '🏨', activity: '🎟️', other: '📄' };
  const TYPE_NAME = { flight: '機票', train: '交通', hotel: '住宿', activity: '門票與活動', other: '其他' };
  const CAT_COLOR = { 服飾: ['#2f4a6d', '#e4eaf2'], 藥妝: ['#3f7a52', '#e2f0e5'], 藥品: ['#3f7a52', '#e2f0e5'], 食品: ['#a87a2c', '#f5ecd9'], 用品: ['#6b4f8a', '#ece6f3'], 伴手禮: ['#c2412a', '#f7e4dd'], 其他: ['#6f665c', '#eee8df'] };
  const catStyle = c => { const [a, b] = CAT_COLOR[c] || (c === '全部' ? ['#2a2723', '#ebe4d9'] : CAT_COLOR.其他); return `--c:${a};--cs:${b}`; };
  const CAT_ICON = { 服飾: '👕', 藥妝: '💊', 藥品: '💊', 食品: '🍡', 用品: '🧺', 伴手禮: '🎁', 其他: '🛍️' };
  const ICON = {
    pin: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7Zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5Z"/></svg>',
    ticket: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a3 3 0 0 0 0 6v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a3 3 0 0 0 0-6V7Z"/></svg>',
    check: '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
    link: '<svg viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/></svg>',
  };

  let view = 'plan';
  let selectedDay = null;
  let shopFilter = 'todo';
  let shopCat = '全部';
  let rate = null;   // 1 日圓 = ? 台幣

  // ── 小工具 ──
  const S = () => store.state || {};
  const people = () => (S().meta && S().meta.people) || ['麥摳', '鉛筆'];
  const me = () => localStorage.getItem(ME_KEY);
  const list = obj => Object.entries(obj || {}).map(([id, v]) => Object.assign({ id }, v));
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const todayStr = () => ymd(new Date());
  const md = s => { const d = parseYmd(s); return `${d.getMonth() + 1}/${d.getDate()}`; };
  const wk = s => WEEK[parseYmd(s).getDay()];
  const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
  const toMin = t => { if (!t) return null; const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const mapUrl = q => 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(q);
  // 從現在的位置搭大眾運輸過去
  const dirUrl = q => 'https://www.google.com/maps/dir/?api=1&travelmode=transit&destination=' + encodeURIComponent(q);
  const yen = n => '¥' + Number(n).toLocaleString('ja-JP');
  const twd = n => rate ? '約 NT$' + Math.round(n * rate).toLocaleString('zh-TW') : '';

  function tripDays() {
    const m = S().meta || {};
    if (!m.start || !m.end) return Object.keys(S().days || {}).sort();
    const out = []; const d = parseYmd(m.start); const end = parseYmd(m.end);
    while (d <= end) { out.push(ymd(d)); d.setDate(d.getDate() + 1); }
    return out;
  }
  function eventsOf(day) {
    return list(S().events).filter(e => e.date === day).sort((a, b) => {
      const ta = toMin(a.time), tb = toMin(b.time);
      if (ta == null && tb == null) return (a.order || 0) - (b.order || 0);
      if (ta == null) return 1; if (tb == null) return -1;
      return ta - tb;
    });
  }

  function toast(msg, act, ms) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    if (act) { const b = document.createElement('button'); b.type = 'button'; b.className = 'toast-act'; b.textContent = act.label; b.onclick = () => { t.hidden = true; act.run(); }; t.appendChild(b); }
    t.classList.toggle('has-act', !!act);
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, ms || 2200);
  }

  // 刪除後可復原：先記下原本的樣子再改，跳出「復原」6 秒；時間到才做收尾（例如刪收據照片）
  const UNDO_MS = 6000;
  let undoPending = null;
  function commitUndo() { const u = undoPending; undoPending = null; if (u) { clearTimeout(u.t); if (u.later) u.later(); } }
  function undoable(msg, changes, later) {
    commitUndo();
    const before = changes.map(([path]) => { const v = store.get(path); return [path, v == null ? null : JSON.parse(JSON.stringify(v))]; });
    changes.forEach(([path, val]) => store.set(path, val));
    const u = undoPending = { later, t: setTimeout(commitUndo, UNDO_MS) };
    toast(msg, { label: '復原', run: () => {
      if (undoPending !== u) return;
      clearTimeout(u.t); undoPending = null;
      before.forEach(([path, v]) => store.set(path, v));
      toast('已復原');
    } }, UNDO_MS);
  }
  window.addEventListener('pagehide', commitUndo);
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('已複製'); }
    catch (e) { prompt('長按複製：', text); }
  }

  // ── 底部面板 ──
  function openSheet(html, mount) {
    const sh = $('#sheet');
    sh.innerHTML = '<div class="grab"></div>' + html;
    $('#sheetWrap').hidden = false;
    sh.scrollTop = 0;
    document.body.style.overflow = 'hidden';
    sh.querySelectorAll('[data-close]').forEach(b => b.onclick = closeSheet);
    if (mount) mount(sh);
  }
  function closeSheet() { $('#sheetWrap').hidden = true; document.body.style.overflow = ''; }
  $('#sheetBackdrop').onclick = closeSheet;
  const head = (title, sub) => `<div class="sheet-head"><div><h3>${esc(title)}</h3>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div><button class="close-x" data-close aria-label="關閉">✕</button></div>`;

  // ── 頂部狀態 ──
  function renderTop() {
    const m = S().meta || {};
    $('#tripTitle').textContent = m.title || '京阪行';
    const days = tripDays(); const t = todayStr();
    let status = '';
    if (days.length) {
      if (t < days[0]) {
        const n = Math.round((parseYmd(days[0]) - parseYmd(t)) / 86400000);
        status = `${md(days[0])} 出發・還有 ${n} 天`;
      } else if (t > days[days.length - 1]) status = '旅程結束，辛苦了';
      else {
        const i = days.indexOf(t) + 1;
        const day = (S().days || {})[t] || {};
        status = `第 ${i} 天・${day.city || ''}`;
      }
    }
    $('#tripStatus').textContent = status;
    const dot = $('#syncDot');
    dot.className = 'sync ' + (store.mode === 'local' ? 'on' : store.online ? 'on' : 'off');
    dot.title = store.mode === 'local' ? '本機預覽' : store.online ? '已同步' : '離線中（資料會在恢復網路後同步）';
    const who = me();
    $('#meBtn').textContent = who || '選身分';
    $('#meBtn').hidden = store.mode === 'nokey';
    $('#sosBtn').hidden = store.mode === 'nokey';
  }

  // ════════ 行程 ════════
  function renderPlan() {
    const el = $('#view-plan');
    const days = tripDays();
    if (!days.length) { el.innerHTML = '<div class="empty">還沒有行程資料</div>'; return; }
    const t = todayStr();
    if (!selectedDay || !days.includes(selectedDay)) selectedDay = days.includes(t) ? t : days[0];
    let html = '';

    // 出發前：倒數＋待辦；旅途中：下一個行程
    if (t < days[0]) {
      const n = Math.round((parseYmd(days[0]) - parseYmd(t)) / 86400000);
      html += `<div class="hero"><div class="label">距離出發</div><div class="big">${n} 天</div><div class="small">${md(days[0])}（${wk(days[0])}）～ ${md(days[days.length - 1])}（${wk(days[days.length - 1])}）</div></div>`;
    } else if (days.includes(t)) {
      const nm = nowMin();
      const next = eventsOf(t).find(e => toMin(e.time) != null && toMin(e.time) >= nm);
      if (next) {
        const diff = toMin(next.time) - nm;
        const left = diff >= 60 ? `${Math.floor(diff / 60)} 小時 ${diff % 60} 分` : `${diff} 分鐘`;
        html += `<button class="hero next" data-ev="${esc(next.id)}" style="width:100%;text-align:left"><div class="label">下一個行程・還有 ${left}</div><div class="big">${esc(next.time)} ${esc(next.title)}</div>${next.place ? `<div class="small">📍 ${esc(next.place)}</div>` : ''}</button>`;
      }
    }

    const todos = list(S().todos).sort((a, b) => (a.order || 0) - (b.order || 0));
    if (t <= days[0] || todos.some(x => !x.done)) {
      const done = todos.filter(x => x.done).length;
      const allDone = todos.length > 0 && done === todos.length;
      // 收合：每次變成「全部打勾」就自動收起來（另一支手機打勾也算）；
      // 自己按收合／展開就照自己的，直到下一次「全部完成」的狀態改變
      if (localStorage.getItem(TODO_FOLD_KEY + '-all') !== String(+allDone)) {
        localStorage.setItem(TODO_FOLD_KEY + '-all', String(+allDone));
        localStorage.removeItem(TODO_FOLD_KEY);
      }
      const manual = localStorage.getItem(TODO_FOLD_KEY);
      const folded = manual ? manual === '1' : allDone;
      html += `<button class="section-title fold-head" id="todoFold" aria-expanded="${!folded}"><h2>出發前待辦</h2>
        <span class="aside">${allDone ? '全部完成 ✓' : `${done} / ${todos.length}`}<span class="fold-btn">${folded ? '展開' : '收合'}</span></span></button>`;
      if (!folded) html += `
      <div class="card todo-list">${todos.map(x => `
        <div class="todo ${x.done ? 'done' : ''}">
          <button class="check ${x.done ? 'done' : ''}" data-todo="${esc(x.id)}" aria-label="完成">${x.done ? ICON.check : ''}</button>
          <div class="txt" data-todo-edit="${esc(x.id)}">${esc(x.text)}${x.note ? `<small>${esc(x.note)}</small>` : ''}</div>
        </div>`).join('')}
        <form class="todo-add" id="todoAdd"><input name="t" placeholder="新增待辦…" autocomplete="off"><button class="btn small">加入</button></form>
      </div>`;
    }

    html += `<div class="section-title"><h2>每日行程</h2></div><div class="days" id="daysRow">${days.map(d => {
      const info = (S().days || {})[d] || {};
      return `<button class="day ${d === t ? 'today' : ''}" data-day="${d}" aria-pressed="${d === selectedDay}">
        <div class="dw">${wk(d)}</div><div class="dd">${parseYmd(d).getDate()}</div><div class="dc">${esc(info.city || '')}</div></button>`;
    }).join('')}</div>`;

    const info = (S().days || {})[selectedDay] || {};
    html += `<div class="day-head"><div><div class="city">${esc(info.city || '')}</div><h2>${md(selectedDay)}（${wk(selectedDay)}）</h2></div>
      <button class="btn small ghost" id="dayEdit">備註</button></div>`;
    if (info.note) html += `<div class="day-note">${esc(info.note)}</div>`;

    const evs = eventsOf(selectedDay);
    html += weatherHtml(selectedDay, info.city || '', evs);
    const stay = hotelOn(selectedDay);
    if (stay) {
      const st = fieldOf(stay, /車站/), addr = fieldOf(stay, /地址/);
      html += `<div class="card stay"><div class="stay-l"><small>🏨 這晚住</small><b>${esc(stay.title)}</b>${st ? `<small>${esc(st)}</small>` : ''}</div>
        <div class="stay-a"><a class="btn small soft" href="${esc(dirUrl(addr || stay.title))}" target="_blank" rel="noopener">🧭 導航回去</a><button class="btn small ghost" data-hotel="${esc(stay.id)}">給司機看</button></div></div>`;
    }
    const isToday = selectedDay === t; const nm = nowMin();
    const nextId = isToday ? (evs.find(e => toMin(e.time) != null && toMin(e.time) >= nm) || {}).id : null;
    html += evs.length ? `<div class="timeline">${evs.map(e => {
      const tm = toMin(e.time);
      const past = selectedDay < t || (isToday && tm != null && (toMin(e.end) || tm) < nm && e.id !== nextId);
      const tk = e.ticket && (S().tickets || {})[e.ticket];
      const lk = (e.linkFor && e.linkFor[me()]) || e;   // 依目前身分換成自己的連結（例如各自的登機證）
      return `<div class="ev ${past ? 'past' : ''} ${e.id === nextId ? 'now' : ''}">
        <div class="time">${e.time ? esc(e.time) : '—'}${e.end ? `<small>～${esc(e.end)}</small>` : ''}</div>
        <div class="rail"></div>
        <div class="body card" data-ev="${esc(e.id)}" role="button" tabindex="0">
          <div class="title">${esc(e.title)}</div>
          ${e.note ? `<div class="note">${esc(e.note)}</div>` : ''}
          ${(e.place || tk || lk.link) ? `<div class="meta">
            ${e.place ? `<a class="tag" href="${esc(mapUrl(e.map || e.place))}" target="_blank" rel="noopener" data-stop>${ICON.pin}<span>${esc(e.place)}</span></a>
              <a class="tag indigo" href="${esc(dirUrl(e.map || e.place))}" target="_blank" rel="noopener" data-stop>🚃<span>怎麼去</span></a>` : ''}
            ${tk ? `<button class="tag red" data-ticket="${esc(e.ticket)}" data-stop>${ICON.ticket}<span>${esc(tk.title)}</span></button>` : ''}
            ${lk.link ? `<a class="tag gold" href="${esc(lk.link)}" target="_blank" rel="noopener" data-stop>${ICON.link}<span>${esc(lk.linkLabel || '相關連結')}</span></a>` : ''}
          </div>` : ''}
        </div></div>`;
    }).join('')}</div>` : '<div class="empty card">這天還沒有安排，按右下角 ＋ 新增</div>';

    el.innerHTML = html;
    const sel = el.querySelector('.day[aria-pressed="true"]'), row = $('#daysRow', el);
    if (sel && row) row.scrollLeft = sel.offsetLeft - row.clientWidth / 2 + sel.offsetWidth / 2;

    el.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { selectedDay = b.dataset.day; renderPlan(); });
    el.querySelectorAll('[data-ev]').forEach(b => b.onclick = ev => { if (ev.target.closest('[data-stop]')) return; editEvent(b.dataset.ev); });
    el.querySelectorAll('[data-ticket]').forEach(b => b.onclick = ev => { ev.stopPropagation(); showTicket(b.dataset.ticket); });
    el.querySelectorAll('[data-hotel]').forEach(b => b.onclick = () => showHotel(b.dataset.hotel));
    el.querySelectorAll('[data-todo]').forEach(b => b.onclick = () => {
      const x = S().todos[b.dataset.todo]; store.set(`todos/${b.dataset.todo}/done`, !x.done);
    });
    el.querySelectorAll('[data-todo-edit]').forEach(b => b.onclick = () => editTodo(b.dataset.todoEdit));
    const fb = $('#todoFold', el);
    if (fb) fb.onclick = () => {
      const nowFolded = fb.getAttribute('aria-expanded') !== 'true';
      localStorage.setItem(TODO_FOLD_KEY, nowFolded ? '0' : '1');
      renderPlan();
    };
    const ta = $('#todoAdd', el);
    if (ta) ta.onsubmit = e => {
      e.preventDefault(); const v = ta.t.value.trim(); if (!v) return;
      store.add('todos', { text: v, done: false, order: Date.now() });
    };
    $('#dayEdit', el).onclick = () => editDay(selectedDay);
  }

  // ── 天氣（Open-Meteo，免金鑰；3 小時更新一次，沒網路用上次的）──
  const WX_KEY = 'trip-wx';
  const WX_PLACES = { 京都: [35.0116, 135.7681], 大阪: [34.6937, 135.5023], 奈良: [34.6851, 135.8048] };
  let wx = null;
  try { wx = JSON.parse(localStorage.getItem(WX_KEY) || 'null'); } catch (e) { wx = null; }
  async function loadWeather(force) {
    if (!force && wx && Date.now() - wx.ts < 3 * 3600e3) return;
    const names = Object.keys(WX_PLACES);
    const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + names.map(n => WX_PLACES[n][0]).join(',') + '&longitude=' + names.map(n => WX_PLACES[n][1]).join(',')
      + '&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=Asia%2FTokyo&forecast_days=16';
    try {
      const j = await (await fetch(url)).json();
      const arr = Array.isArray(j) ? j : [j];
      const data = {};
      names.forEach((n, i) => { const d = arr[i] && arr[i].daily; if (!d) return;
        d.time.forEach((day, k) => { (data[day] = data[day] || {})[n] = { c: d.weather_code[k], hi: d.temperature_2m_max[k], lo: d.temperature_2m_min[k], p: d.precipitation_probability_max[k] }; }); });
      wx = { ts: Date.now(), data };
      localStorage.setItem(WX_KEY, JSON.stringify(wx));
      if (view === 'plan' && $('#sheetWrap').hidden) renderPlan();
    } catch (e) { /* 沒網路就用上次的 */ }
  }
  function wxIcon(c) {
    if (c === 0) return '☀️'; if (c <= 2) return '🌤️'; if (c === 3) return '☁️'; if (c <= 48) return '🌫️';
    if (c <= 57) return '🌦️'; if (c <= 67) return '🌧️'; if (c <= 77) return '🌨️'; if (c <= 82) return '🌧️'; if (c <= 86) return '🌨️'; return '⛈️';
  }
  function weatherHtml(day, city, evs) {
    const w = wx && wx.data && wx.data[day];
    const names = Object.keys(WX_PLACES).filter(n => city.includes(n)).sort((a, b) => city.indexOf(a) - city.indexOf(b));
    if (!names.length) return '';
    if (!w) return day >= todayStr() ? '<div class="wx"><span class="wx-none">天氣預報大約前 2 週才會出來</span></div>' : '';
    const got = names.filter(n => w[n]);
    if (!got.length) return '';
    const lo = Math.min(...got.map(n => w[n].lo)), p = Math.max(...got.map(n => w[n].p || 0));
    const snow = got.some(n => (w[n].c >= 71 && w[n].c <= 77) || w[n].c === 85 || w[n].c === 86);
    const tips = [];
    if (lo <= 2) tips.push('🧣 很冷：發熱衣、羽絨外套、手套、暖暖包都帶');
    else if (lo <= 6) tips.push('🧥 偏冷：保暖外套加圍巾');
    if (snow) tips.push('❄️ 可能下雪，穿防滑的鞋');
    else if (p >= 60) tips.push('☔ 大概會下雨，記得帶傘');
    else if (p >= 30) tips.push('🌂 可能下雨，包包放把折傘');
    if (p >= 30 && evs.some(e => /小火車|トロッコ/.test(e.title || ''))) tips.push('🚃 小火車富貴號是開放車廂，下雨會淋濕、車上不能撐傘，穿防水外套');
    return `<div class="wx">${got.map(n => `<span class="wx-c"><b>${n}</b> ${wxIcon(w[n].c)} ${Math.round(w[n].lo)}～${Math.round(w[n].hi)}°C<small>降雨 ${w[n].p == null ? '—' : w[n].p}%</small></span>`).join('')}
      ${tips.length ? `<div class="wx-tip">${tips.join('<br>')}</div>` : ''}</div>`;
  }
  // 這天晚上住哪間：住宿票券的副標寫「12/12 ～ 12/16」
  function hotelOn(day) {
    const y = day.slice(0, 4);
    return hotels().find(h => {
      const m = String(h.sub || '').match(/(\d{1,2})\/(\d{1,2}).*?(\d{1,2})\/(\d{1,2})/);
      if (!m) return false;
      const a = `${y}-${pad(m[1])}-${pad(m[2])}`, b = `${y}-${pad(m[3])}-${pad(m[4])}`;
      return day >= a && day < b;
    });
  }

  function editTodo(id) {
    const x = (S().todos || {})[id]; if (!x) return;
    openSheet(head('編輯待辦') + `<form class="form" id="f">
      <label>內容<input name="text" value="${esc(x.text)}" required></label>
      <label>補充說明<textarea name="note">${esc(x.note || '')}</textarea></label>
      <div class="btn-row"><button type="button" class="btn danger" id="del">刪除</button><button class="btn red">儲存</button></div></form>`, sh => {
      const f = $('#f', sh);
      f.onsubmit = e => { e.preventDefault(); store.update('todos/' + id, { text: f.text.value.trim(), note: f.note.value.trim() || null }); closeSheet(); };
      $('#del', sh).onclick = () => { if (confirm('刪除這個待辦？')) { undoable('已刪除待辦', [['todos/' + id, null]]); closeSheet(); } };
    });
  }

  function editDay(day) {
    const info = (S().days || {})[day] || {};
    openSheet(head(`${md(day)}（${wk(day)}）`, '這天的城市與備註') + `<form class="form" id="f">
      <label>城市<input name="city" value="${esc(info.city || '')}" placeholder="例如：京都"></label>
      <label>備註<textarea name="note" placeholder="例如：今天要早起、記得帶外套">${esc(info.note || '')}</textarea></label>
      <button class="btn red block">儲存</button></form>`, sh => {
      const f = $('#f', sh);
      f.onsubmit = e => { e.preventDefault(); store.update('days/' + day, { city: f.city.value.trim(), note: f.note.value.trim() || null }); closeSheet(); };
    });
  }

  function editEvent(id, presetDay) {
    const e = id ? (S().events || {})[id] : { date: presetDay || selectedDay };
    if (!e) return;
    const tickets = list(S().tickets).sort((a, b) => (a.order || 0) - (b.order || 0));
    openSheet(head(id ? '編輯行程' : '新增行程') + `<form class="form" id="f">
      <label>標題<input name="title" value="${esc(e.title || '')}" required placeholder="例如：伏見稻荷大社"></label>
      <div class="two">
        <label>日期<select name="date">${tripDays().map(d => `<option value="${d}" ${d === e.date ? 'selected' : ''}>${md(d)}（${wk(d)}）</option>`).join('')}</select></label>
        <label>時間<input name="time" type="time" value="${esc(e.time || '')}"></label>
      </div>
      <label>結束時間 <span class="hint">（可不填）</span><input name="end" type="time" value="${esc(e.end || '')}"></label>
      <label>地點 <span class="hint">點了會開 Google 地圖</span><input name="place" value="${esc(e.place || '')}" placeholder="例如：伏見稻荷大社"></label>
      <label>地圖搜尋字 <span class="hint">（地點名稱搜不到時才填，例如完整地址）</span><input name="map" value="${esc(e.map || '')}"></label>
      <label>備註<textarea name="note">${esc(e.note || '')}</textarea></label>
      <label>相關票券<select name="ticket"><option value="">（無）</option>${tickets.map(t => `<option value="${esc(t.id)}" ${t.id === e.ticket ? 'selected' : ''}>${esc(t.title)}</option>`).join('')}</select></label>
      <div class="two">
        <label>連結名稱<input name="linkLabel" value="${esc(e.linkLabel || '')}" placeholder="例如：官網"></label>
        <label>連結網址<input name="link" type="url" value="${esc(e.link || '')}" placeholder="https://"></label>
      </div>
      ${e.linkFor ? `<div class="hint">${esc(Object.keys(e.linkFor).join('、'))}看到的是自己專屬的連結，這裡改的是其他人看到的那個。</div>` : ''}
      <div class="btn-row">${id ? '<button type="button" class="btn danger" id="del">刪除</button>' : ''}<button class="btn red">儲存</button></div>
    </form>`, sh => {
      const f = $('#f', sh);
      f.onsubmit = ev => {
        ev.preventDefault();
        const v = k => (f[k].value || '').trim() || null;
        const data = { title: v('title'), date: f.date.value, time: v('time'), end: v('end'), place: v('place'), map: v('map'), note: v('note'), ticket: v('ticket'), link: v('link'), linkLabel: v('linkLabel'), linkFor: e.linkFor || null, order: e.order || Date.now() };
        if (id) store.set('events/' + id, data); else store.add('events', data);
        selectedDay = data.date; closeSheet();
      };
      const del = $('#del', sh);
      if (del) del.onclick = () => { if (confirm('刪除這個行程？')) { undoable('已刪除行程', [['events/' + id, null]]); closeSheet(); } };
    });
  }

  // ════════ 票券 ════════
  function renderTickets() {
    const el = $('#view-tickets');
    const all = list(S().tickets).sort((a, b) => (a.order || 0) - (b.order || 0));
    let html = '';
    ['flight', 'train', 'hotel', 'activity', 'other'].forEach(type => {
      const items = all.filter(t => (t.type || 'other') === type);
      if (!items.length) return;
      html += `<div class="section-title"><h2>${TYPE_NAME[type]}</h2></div>` + items.map(t => `
        <button class="card ticket" data-ticket="${esc(t.id)}">
          <div class="ico ${type}">${TYPE_ICON[type]}</div>
          <div class="grow"><div class="t1">${esc(t.title)}</div>${t.sub ? `<div class="t2">${esc(t.sub)}</div>` : ''}</div>
          <div class="arrow">›</div>
        </button>`).join('');
    });
    if (!html) html = '<div class="empty">還沒有票券</div>';
    if (S().meta && S().meta.drive) html += `<div class="links" style="margin-top:22px"><a href="${esc(S().meta.drive)}" target="_blank" rel="noopener">📁 打開雲端硬碟「京坂行」資料夾<span>›</span></a></div>`;
    el.innerHTML = html;
    el.querySelectorAll('[data-ticket]').forEach(b => b.onclick = () => showTicket(b.dataset.ticket));
  }

  function showTicket(id) {
    const t = (S().tickets || {})[id]; if (!t) return;
    const fields = t.fields || [], links = t.links || [], notes = t.notes || [];
    openSheet(head(t.title, t.sub) + `
      ${links.length ? `<div class="links">${links.map((l, i) => `<a class="${i === 0 ? 'primary' : ''}" href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.label)}<span>›</span></a>`).join('')}</div>` : ''}
      ${fields.length ? `<div class="fields">${fields.map((f, i) => `
        <div class="field ${f.big ? 'big' : ''}"><div class="k">${esc(f.k)}</div><div class="v">${esc(f.v)}</div>${f.copy !== false ? `<button class="copy" data-copy="${i}">複製</button>` : ''}</div>`).join('')}</div>` : ''}
      ${notes.length ? `<ul class="notes">${notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}
      <div class="btn-row" style="margin-top:16px"><button class="btn ghost" id="edit">編輯</button></div>`, sh => {
      sh.querySelectorAll('[data-copy]').forEach(b => b.onclick = () => copy(fields[+b.dataset.copy].v));
      $('#edit', sh).onclick = () => editTicket(id);
    });
  }

  function editTicket(id) {
    const t = id ? (S().tickets || {})[id] : { type: 'activity' };
    const lines = (arr, fn) => (arr || []).map(fn).join('\n');
    openSheet(head(id ? '編輯票券' : '新增票券') + `<form class="form" id="f">
      <div class="two">
        <label>類別<select name="type">${Object.keys(TYPE_NAME).map(k => `<option value="${k}" ${k === t.type ? 'selected' : ''}>${TYPE_NAME[k]}</option>`).join('')}</select></label>
        <label>標題<input name="title" value="${esc(t.title || '')}" required></label>
      </div>
      <label>副標 <span class="hint">（日期、時間等一句話）</span><input name="sub" value="${esc(t.sub || '')}"></label>
      <label>資料 <span class="hint">一行一筆：「名稱｜內容」；名稱前加 ★ 會放大顯示（例如密碼）</span>
        <textarea name="fields" rows="6">${esc(lines(t.fields, f => (f.big ? '★' : '') + f.k + '｜' + f.v))}</textarea></label>
      <label>連結 <span class="hint">一行一筆：「名稱｜網址」；第一個會用紅色大按鈕</span>
        <textarea name="links" rows="4">${esc(lines(t.links, l => l.label + '｜' + l.url))}</textarea></label>
      <label>注意事項 <span class="hint">一行一則</span><textarea name="notes" rows="4">${esc(lines(t.notes, n => n))}</textarea></label>
      <div class="btn-row">${id ? '<button type="button" class="btn danger" id="del">刪除</button>' : ''}<button class="btn red">儲存</button></div>
    </form>`, sh => {
      const f = $('#f', sh);
      const split = s => { const i = s.search(/[｜|]/); return i < 0 ? [s.trim(), ''] : [s.slice(0, i).trim(), s.slice(i + 1).trim()]; };
      const rows = s => s.split('\n').map(x => x.trim()).filter(Boolean);
      f.onsubmit = e => {
        e.preventDefault();
        const data = {
          type: f.type.value, title: f.title.value.trim(), sub: f.sub.value.trim() || null, order: t.order || Date.now(),
          fields: rows(f.fields.value).map(r => { const [k, v] = split(r); const big = k.startsWith('★'); return { k: k.replace(/^★/, ''), v, big: big || null }; }),
          links: rows(f.links.value).map(r => { const [label, url] = split(r); return { label: label || '連結', url }; }).filter(l => /^https?:\/\//.test(l.url)),
          notes: rows(f.notes.value),
        };
        if (id) store.set('tickets/' + id, data); else store.add('tickets', data);
        closeSheet(); toast('已儲存');
      };
      const del = $('#del', sh);
      if (del) del.onclick = () => { if (confirm('刪除這張票券？')) { undoable('已刪除票券', [['tickets/' + id, null]]); closeSheet(); } };
    });
  }

  // ════════ 願望清單 ════════
  function renderShop() {
    const el = $('#view-shop');
    const all = list(S().shopping).sort((a, b) => (a.order || 0) - (b.order || 0));
    const todo = all.filter(x => !x.bought), done = all.filter(x => x.bought);
    const spent = done.reduce((s, x) => s + (Number(x.price) || 0), 0);
    const cats = ['全部', ...new Set(all.map(x => x.cat || '其他'))];
    if (!cats.includes(shopCat)) shopCat = '全部';
    let items = shopFilter === 'todo' ? todo : shopFilter === 'done' ? done : all;
    if (shopCat !== '全部') items = items.filter(x => (x.cat || '其他') === shopCat);

    // 依分類分組（只看一類時不分組）；同一組裡還沒買的排前面
    const groups = [];
    items.forEach(x => { const c = x.cat || '其他'; let g = groups.find(g => g.c === c); if (!g) groups.push(g = { c, xs: [] }); g.xs.push(x); });
    groups.forEach(g => g.xs.sort((a, b) => (!!a.bought - !!b.bought) || (a.order || 0) - (b.order || 0)));
    const pct = all.length ? Math.round(done.length / all.length * 100) : 0;
    const row = x => {
      const likes = x.likes || {};
      const meta = [x.where ? `<span>📍${esc(x.where)}</span>` : '', x.qty ? `<span>${esc(x.qty)}</span>` : '', x.budget ? `<span>預算 ${esc(/^\d+$/.test(x.budget) ? yen(x.budget) : x.budget)}</span>` : '',
        x.bought && x.price ? `<span class="paid">${yen(x.price)}${x.boughtBy ? '・' + esc(x.boughtBy) + '買的' : ''}</span>` : ''].filter(Boolean).join('');
      return `<div class="sl-row ${x.bought ? 'bought' : ''}" data-item="${esc(x.id)}" role="button" tabindex="0">
        <button class="buy-btn ${x.bought ? 'done' : ''}" data-buy="${esc(x.id)}" aria-label="${x.bought ? '改回還沒買' : '標記已買'}">${x.bought ? ICON.check : ''}</button>
        <div class="sl-main">
          <div class="sl-name">${esc(x.name)}</div>
          ${x.jp ? `<div class="sl-jp">${esc(x.jp)}</div>` : ''}
          ${meta ? `<div class="sl-meta">${meta}</div>` : ''}
          ${x.note && !x.bought ? `<div class="sl-note">${esc(x.note)}</div>` : ''}
        </div>
        <div class="sl-hearts">${people().map(p => `<button class="heart ${likes[p] ? 'on' : ''}" data-like="${esc(x.id)}" data-p="${esc(p)}" aria-label="${esc(p)}想要">${likes[p] ? '♥' : '♡'}<span>${esc(p.slice(0, 1))}</span></button>`).join('')}</div>
      </div>`;
    };

    el.innerHTML = `
      <div class="quick-row"><button class="quick" id="qCam">📷<span>實際要付多少</span></button></div>
      <div class="card sl-progress">
        <div class="sl-pg-top"><div><b>${done.length}</b> / ${all.length} 件已買</div><div class="sl-spent">${spent ? `${yen(spent)}${rate ? `<small>${twd(spent)}</small>` : ''}` : '還沒花錢'}</div></div>
        <div class="sl-bar"><i style="width:${pct}%"></i></div>
      </div>
      <div class="seg sl-seg">${[['todo', '還沒買', todo.length], ['done', '已買', done.length], ['all', '全部', all.length]].map(([k, n, c]) => `<button data-f="${k}" aria-pressed="${shopFilter === k}">${n}<span class="cnt">${c}</span></button>`).join('')}</div>
      <div class="sl-cats"><span class="sl-cats-label">分類</span>${cats.map(c => { const n = c === '全部' ? null : all.filter(x => (x.cat || '其他') === c && (shopFilter === 'all' || !!x.bought === (shopFilter === 'done'))).length;
        return `<button class="sl-cat" data-c="${esc(c)}" aria-pressed="${shopCat === c}" style="${catStyle(c)}">${c === '全部' ? '' : '<i></i>'}${esc(c)}${n != null ? `<span>${n}</span>` : ''}</button>`; }).join('')}</div>
      ${items.length ? groups.map(g => `<section class="sl-group" style="${catStyle(g.c)}">
        <div class="sl-ghead"><span class="sl-gname"><i></i>${esc(g.c)}</span><span class="sl-gcount">${g.xs.length} 件</span></div>
        <div class="card sl-list">${g.xs.map(row).join('')}</div></section>`).join('')
      : `<div class="empty">${shopFilter === 'done' ? '還沒有買任何東西' : shopFilter === 'todo' && all.length ? '都買齊了 🎉' : '清單是空的，按右下角 ＋ 新增'}</div>`}`;

    $('#qCam', el).onclick = () => openPriceCam(true);
    el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { shopFilter = b.dataset.f; renderShop(); });
    el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { shopCat = b.dataset.c; renderShop(); });
    el.querySelectorAll('[data-item]').forEach(b => b.onclick = ev => { if (ev.target.closest('[data-like],[data-buy]')) return; showItem(b.dataset.item); });
    el.querySelectorAll('[data-like]').forEach(b => b.onclick = () => {
      const p = b.dataset.p;
      if (p !== me()) { toast(`只能幫自己按愛心（你是 ${me()}）`); return; }
      const x = S().shopping[b.dataset.like];
      store.set(`shopping/${b.dataset.like}/likes/${p}`, (x.likes || {})[p] ? null : true);
    });
    el.querySelectorAll('[data-buy]').forEach(b => b.onclick = () => toggleBought(b.dataset.buy));
  }

  function toggleBought(id) {
    const x = (S().shopping || {})[id]; if (!x) return;
    if (x.bought) {
      const linked = x.expense && (S().expenses || {})[x.expense];
      const fromReceipt = !linked && x.receipt && (S().expenses || {})[x.receipt];
      if (confirm(`把「${x.name}」改回還沒買？${linked ? '（記帳裡的那筆也會一起刪掉）' : fromReceipt ? '（收據那筆記帳會保留）' : ''}`)) {
        const ch = ['bought', 'price', 'boughtBy', 'boughtAt', 'boughtWhere', 'expense', 'receipt'].map(k => [`shopping/${id}/${k}`, null]);
        if (linked) ch.push(['expenses/' + x.expense, null]);
        undoable(`「${x.name}」改回還沒買`, ch, linked ? () => removeExpImgs(x.expense, linked) : null);
      }
      return;
    }
    const likers = Object.keys(x.likes || {}).filter(k => x.likes[k]);
    const defSplit = likers.length === 1 ? likers[0] : '';
    openSheet(head('買到了！', x.name) + `<form class="form" id="f">
      <label>花了多少日圓 <span class="hint">（可不填）</span><input name="price" type="number" inputmode="numeric" min="0" placeholder="例如：1990"></label>
      <div class="hint" id="tw" style="margin-top:-6px"></div>
      <label>在哪裡買的 <span class="hint">（可不填）</span><input name="where" value="${esc(x.where || '')}"></label>
      <label class="switch-row"><span>同時記進記帳<small>有填金額才會記</small></span><input type="checkbox" class="sw" name="rec" checked></label>
      <div id="recBox" style="display:grid;gap:12px">
        <div><div class="pick-label">付款方式</div>${pick('pay', Object.entries(PAY), 'card')}</div>
        <div><div class="pick-label">算誰的</div>${pick('split', splitOpts(), defSplit)}</div>
        <label class="switch-row"><span>這筆要退稅<small>在免稅商店結帳的才勾</small></span><input type="checkbox" class="sw" name="tfOn"></label>
      </div>
      <button class="btn red block">標記已買</button></form>`, sh => {
      const f = $('#f', sh);
      bindPicks(sh);
      f.price.oninput = () => { $('#tw', sh).textContent = f.price.value ? twd(+f.price.value) : ''; };
      f.rec.onchange = () => { $('#recBox', sh).hidden = !f.rec.checked; };
      f.onsubmit = e => {
        e.preventDefault();
        const price = f.price.value ? Math.round(Number(f.price.value)) : null;
        const where = f.where.value.trim() || null;
        let expense = null;
        if (f.rec.checked && price) {
          expense = store.newId();
          store.set('expenses/' + expense, Object.assign({
            amount: price, title: x.name + (where ? '（' + where + '）' : ''), cat: f.tfOn.checked ? '免稅購物' : '購物',
            pay: f.pay.value, payer: me() || null, split: f.split.value || null, shop: id, by: me() || null, ts: Date.now(),
            tf: f.tfOn.checked ? { est: Math.floor(price * 10 / 110), keep: x.name } : null,
          }, jstNow()));
        }
        store.update('shopping/' + id, { bought: true, price, boughtWhere: where, boughtBy: me(), boughtAt: Date.now(), expense });
        closeSheet(); toast(expense ? '已打勾，也記進記帳了 ✓' : '已打勾 ✓');
      };
    });
  }

  function showItem(id) {
    const x = (S().shopping || {})[id]; if (!x) return;
    const likes = Object.keys(x.likes || {}).filter(k => x.likes[k]);
    const rows = [
      x.jp && ['日文名稱', x.jp], ['分類', x.cat || '其他'], x.where && ['哪裡買', x.where], x.qty && ['數量', x.qty],
      x.budget && ['預算', `${yen(x.budget)} ${twd(x.budget)}`], likes.length && ['誰想要', likes.join('、')],
      x.bought && ['已買', [x.boughtBy, x.price ? `${yen(x.price)} ${twd(x.price)}` : '', x.boughtWhere].filter(Boolean).join('・') || '是'],
    ].filter(Boolean);
    openSheet(head(x.name, x.note || '') + `
      <div class="big-pic">${x.img ? `<img src="${esc(x.img)}" alt="">` : (CAT_ICON[x.cat] || '🛍️')}</div>
      <div class="fields">${rows.map(([k, v]) => `<div class="field"><div class="k">${esc(k)}</div><div class="v">${esc(v)}</div></div>`).join('')}</div>
      <div class="btn-row">
        <button class="btn soft" id="staff">給店員看</button>
        <button class="btn ${x.bought ? 'ghost' : 'red'}" id="buy">${x.bought ? '改回還沒買' : '買到了'}</button>
      </div>
      <div class="btn-row" style="margin-top:10px">
        <button class="btn ghost" id="edit">編輯</button>
        ${x.jp ? `<a class="btn ghost" href="https://www.google.com/search?tbm=isch&q=${encodeURIComponent(x.jp)}" target="_blank" rel="noopener">搜尋圖片</a>` : ''}
      </div>`, sh => {
      $('#staff', sh).onclick = () => showStaff(x);
      $('#buy', sh).onclick = () => { closeSheet(); toggleBought(id); };
      $('#edit', sh).onclick = () => editItem(id);
    });
  }

  function showStaff(x) {
    const el = $('#showStaff');
    el.className = 'show-staff';
    el.innerHTML = `${x.img ? `<img src="${esc(x.img)}" alt="">` : ''}
      <div class="jp">${esc(x.jp || x.name)}</div>
      <div class="ask">これはありますか？</div>
      <div class="zh">（請問有這個嗎？）</div>
      <div class="tip">點一下關閉</div>`;
    el.hidden = false;
    el.onclick = () => { el.hidden = true; };
  }

  function resizeImage(file, max = 720, q = 0.72) {
    return new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(img.src);
        res(c.toDataURL('image/jpeg', q));
      };
      img.onerror = rej;
      img.src = URL.createObjectURL(file);
    });
  }

  function editItem(id) {
    const x = id ? (S().shopping || {})[id] : { cat: '服飾', likes: me() ? { [me()]: true } : {} };
    let img = x.img || null;
    const cats = ['服飾', '藥妝', '食品', '用品', '伴手禮', '其他'];
    if (x.cat && !cats.includes(x.cat)) cats.push(x.cat);
    openSheet(head(id ? '編輯品項' : '新增想買的東西') + `<form class="form" id="f">
      <div class="photo-pick"><div class="pv" id="pv">${img ? `<img src="${esc(img)}" alt="">` : '📷'}</div>
        <div style="display:grid;gap:8px;flex:1">
          <label class="btn soft small" style="display:flex">拍照或選照片<input type="file" accept="image/*" id="file" hidden></label>
          ${img ? '<button type="button" class="btn ghost small" id="rmImg">移除照片</button>' : ''}
        </div></div>
      <label>名稱<input name="name" value="${esc(x.name || '')}" required placeholder="例如：欣表飛鳴S"></label>
      <label>日文名稱 <span class="hint">給店員看、搜尋用</span><input name="jp" value="${esc(x.jp || '')}" placeholder="例如：新ビオフェルミンS錠"></label>
      <div class="two">
        <label>分類<select name="cat">${cats.map(c => `<option ${c === x.cat ? 'selected' : ''}>${esc(c)}</option>`).join('')}</select></label>
        <label>數量<input name="qty" value="${esc(x.qty || '')}" placeholder="例如：2 盒"></label>
      </div>
      <div class="two">
        <label>預算（日圓）<input name="budget" type="number" inputmode="numeric" min="0" value="${esc(x.budget || '')}"></label>
        <label>哪裡買<input name="where" value="${esc(x.where || '')}" placeholder="例如：藥妝店"></label>
      </div>
      <label>備註<textarea name="note">${esc(x.note || '')}</textarea></label>
      <div class="btn-row">${id ? '<button type="button" class="btn danger" id="del">刪除</button>' : ''}<button class="btn red">儲存</button></div>
    </form>`, sh => {
      const f = $('#f', sh);
      $('#file', sh).onchange = async e => {
        const file = e.target.files[0]; if (!file) return;
        try { img = await resizeImage(file); $('#pv', sh).innerHTML = `<img src="${img}" alt="">`; }
        catch (err) { toast('這張照片讀不到，換一張試試'); }
      };
      const rm = $('#rmImg', sh); if (rm) rm.onclick = () => { img = null; $('#pv', sh).innerHTML = '📷'; rm.remove(); };
      f.onsubmit = e => {
        e.preventDefault();
        const v = k => (f[k].value || '').trim() || null;
        const data = Object.assign({}, x, { name: v('name'), jp: v('jp'), cat: f.cat.value, qty: v('qty'), budget: f.budget.value ? Number(f.budget.value) : null, where: v('where'), note: v('note'), img, order: x.order || Date.now() });
        delete data.id;
        if (id) store.set('shopping/' + id, data); else store.add('shopping', data);
        closeSheet(); toast('已儲存');
      };
      const del = $('#del', sh);
      if (del) del.onclick = () => { if (confirm(`刪除「${x.name}」？`)) { undoable(`已刪除「${x.name}」`, [['shopping/' + id, null]]); closeSheet(); } };
    });
  }

  // ════════ 記帳 ════════
  const EXP_CATS = ['飲食', '住宿', '交通', '門票', '購物', '免稅購物', '扭蛋與小物', '其他'];
  const EXP_ICON = { 飲食: '🍜', 住宿: '🏨', 交通: '🚃', 門票: '🎟️', 購物: '🛍️', 免稅購物: '🧾', 扭蛋與小物: '🎰', 其他: '📦' };
  const PAY = { cash: '現金', card: '信用卡', ic: '交通卡', qr: '掃碼支付' };
  const EXIT_CHECK = [
    '免稅品和收據放在好拿的地方，不能拆、不能用、不能送人',
    '託運行李前，先到海關的免稅機台掃護照（或 Visit Japan Web 的條碼）',
    '看到綠燈才去託運行李；紅燈就帶著商品到海關櫃台',
    '退稅入帳後，回來這裡填「實際退到多少」',
  ];
  let moneyTab = 'list', moneyDay = 'all', moneyCur = 'jpy', moneyWho = null;

  const M = () => S().money || {};
  const ntd = n => 'NT$' + Math.round(n).toLocaleString('zh-TW');
  function jstNow() {
    const d = new Date(Date.now() + 9 * 3600000);
    return { date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` };
  }
  const cashRate = () => Number(M().cashRate) || rate;
  const cardRate = () => Number(M().cardRate) || rate;
  const cardFee = () => M().cardFee == null || M().cardFee === '' ? 1.5 : Number(M().cardFee);
  // 一筆花費換成台幣：刷卡、掃碼用匯率＋手續費估算（填了帳單金額就用實際的），現金、交通卡用換匯匯率
  function twdOf(e) {
    if (e.twd) return { v: Number(e.twd), est: false };
    const amt = Number(e.amount) || 0;
    if (e.pay === 'card' || e.pay === 'qr') { const r = cardRate(); return r ? { v: amt * r * (1 + cardFee() / 100), est: true } : null; }
    const r = cashRate(); return r ? { v: amt * r, est: !M().cashRate } : null;
  }
  const twdText = e => { const t = twdOf(e); return t ? (t.est ? '約 ' : '') + ntd(t.v) : ''; };
  const allExp = () => list(S().expenses).filter(e => e.kind !== 'settle');
  const byTime = (a, b) => ((b.date || '') + (b.time || '')).localeCompare((a.date || '') + (a.time || '')) || (b.ts || 0) - (a.ts || 0);
  const dayLabel = d => `${md(d)}（${wk(d)}）`;
  // 某個人在這筆花費裡分到多少（兩人平分就是一半；只算某人的就全部算他的）
  function shareOf(e, who) {
    const amt = Number(e.amount) || 0;
    if (who === 'all') return amt;
    if (!e.split) return amt / people().length;
    return e.split === who ? amt : 0;
  }
  const curWho = () => { if (!moneyWho || (moneyWho !== 'all' && !people().includes(moneyWho))) moneyWho = me() || 'all'; return moneyWho; };

  const sheetLink = () => M().sheetUrl ? `<a class="link-btn" href="${esc(M().sheetUrl)}" target="_blank" rel="noopener">📊 試算表</a>` : '';

  // 記帳一有變動（確定存到雲端之後），通知 Google 試算表馬上同步；沒設定網址就靠試算表自己每分鐘檢查
  let sheetPingT = null;
  window.addEventListener('store-saved', ev => {
    if (!/^(expenses|money\/(cash|card))/.test(ev.detail || '')) return;
    const hook = M().sheetHook; if (!hook) return;
    clearTimeout(sheetPingT);
    sheetPingT = setTimeout(() => fetch(hook + '?t=' + Date.now(), { mode: 'no-cors', cache: 'no-store' }).catch(() => { }), 1500);
  });

  function renderMoney() {
    const el = $('#view-money');
    if (!['list', 'tax'].includes(moneyTab)) moneyTab = 'list';
    const seg = `<div class="seg">${[['list', '花費'], ['tax', '退稅']].map(([k, n]) => `<button data-mt="${k}" aria-pressed="${moneyTab === k}">${n}</button>`).join('')}</div>`;
    const body = moneyTab === 'list' ? moneyList() : moneyTax();
    const quick = `<div class="quick-row three"><button class="quick" id="qSnap">🧾<span>拍收據記帳</span></button><button class="quick" id="qCam">📷<span>實際要付多少</span></button><button class="quick" id="qTk">🎫<span>餐券機小卡</span></button></div>`;
    el.innerHTML = quick + seg + body.html;
    $('#qSnap', el).onclick = () => editExpense(null, null, { snap: true });
    $('#qCam', el).onclick = () => openPriceCam(true);
    $('#qTk', el).onclick = () => openTicketMachine(false);
    el.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => { moneyTab = b.dataset.mt; renderMoney(); });
    el.querySelectorAll('[data-exp]').forEach(b => b.onclick = () => editExpense(b.dataset.exp));
    el.querySelectorAll('[data-mset]').forEach(b => b.onclick = editMoneySettings);
    if (body.bind) body.bind(el);
  }

  function moneyList() {
    const who = curWho();
    const whoBar = `<div class="mini-seg who-seg" style="margin-top:12px">${[...people().map(p => [p, p]), ['all', '兩人合計']].map(([k, n]) => `<button data-who="${esc(k)}" aria-pressed="${who === k}">${esc(n)}</button>`).join('')}</div>`;
    const bindWho = el => {
      el.querySelectorAll('[data-who]').forEach(b => b.onclick = () => { moneyWho = b.dataset.who; renderMoney(); });
      el.querySelectorAll('[data-wallet]').forEach(b => b.onclick = () => editWallet(b.dataset.wallet));
    };
    const exps = allExp().filter(e => shareOf(e, who) > 0).sort(byTime);
    const dates = [...new Set(exps.map(e => e.date).filter(Boolean))].sort();
    if (moneyDay !== 'all' && !dates.includes(moneyDay)) moneyDay = 'all';
    const shown = moneyDay === 'all' ? exps : exps.filter(e => e.date === moneyDay);
    if (!exps.length) return {
      html: whoBar + (who !== 'all' ? walletHtml(who) : '') + `<div class="empty card" style="margin-top:12px">${who === 'all' ? '還沒有記帳' : esc(who) + ' 還沒有花費'}<br><br>按右下角 ＋ 記一筆<br><small>沒收據的（寺廟、攤販、食券機、置物櫃）也可以直接記</small></div>
      <button class="btn ghost block" data-mset style="margin-top:12px">設定換匯匯率、刷卡手續費</button>${M().sheetUrl ? `<a class="btn ghost block" style="margin-top:8px" href="${esc(M().sheetUrl)}" target="_blank" rel="noopener">📊 打開記帳試算表</a>` : ''}`, bind: bindWho
    };

    const ratio = e => shareOf(e, who) / (Number(e.amount) || 1);
    const jOf = e => shareOf(e, who);
    const tOf = e => { const t = twdOf(e); return t ? { v: t.v * ratio(e), est: t.est } : null; };
    const sumJ = shown.reduce((s, e) => s + jOf(e), 0);
    const tws = shown.map(tOf); const sumT = tws.every(Boolean) ? tws.reduce((s, t) => s + t.v, 0) : null;
    const anyEst = tws.some(t => t && t.est);
    const val = e => moneyCur === 'jpy' ? jOf(e) : ((tOf(e) || { v: 0 }).v);
    const fmt = n => moneyCur === 'jpy' ? yen(Math.round(n)) : ntd(n);
    const cats = EXP_CATS.map(c => ({ c, v: shown.filter(e => (e.cat || '其他') === c).reduce((s, e) => s + val(e), 0) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
    const max = Math.max(1, ...cats.map(x => x.v));
    const t = jstNow().date;
    const todaySum = exps.filter(e => e.date === t).reduce((s, e) => s + jOf(e), 0);
    const whoName = who === 'all' ? '兩人' : who;

    let html = whoBar + `<div class="chips" style="margin-top:10px"><button class="chip" data-md="all" aria-pressed="${moneyDay === 'all'}">全部日期</button>${dates.map(d => `<button class="chip" data-md="${d}" aria-pressed="${moneyDay === d}">${dayLabel(d)}</button>`).join('')}</div>
      <div class="hero money-hero">
        <div class="label">${esc(whoName)}${moneyDay === 'all' ? ' 這趟花了' : ' ' + dayLabel(moneyDay) + ' 花了'}</div>
        <div class="big">${yen(Math.round(sumJ))}</div>
        <div class="small">${sumT != null ? (anyEst ? '約 ' : '') + ntd(sumT) : '台幣要等匯率載入'}・${shown.length} 筆${moneyDay === 'all' && todaySum ? `・今天 ${yen(Math.round(todaySum))}` : ''}</div>
      </div>
      ${who !== 'all' ? walletHtml(who) : ''}
      <div class="section-title"><h2>花在哪裡</h2><div class="mini-seg">${[['jpy', '日幣'], ['twd', '台幣']].map(([k, n]) => `<button data-cur="${k}" aria-pressed="${moneyCur === k}">${n}</button>`).join('')}</div></div>
      <div class="card bars">${cats.map(x => `<div class="bar-row">
        <div class="bl">${EXP_ICON[x.c] || ''} ${esc(x.c)}</div>
        <div class="bt"><div class="bf" style="width:${Math.max(2, x.v / max * 100).toFixed(1)}%"></div></div>
        <div class="bv">${fmt(x.v)}</div></div>`).join('')}</div>
      <div class="section-title"><h2>明細</h2><span class="aside">${sheetLink()}<button class="link-btn" data-mset>匯率設定</button></span></div>`;

    const byDate = {};
    shown.forEach(e => { (byDate[e.date || ''] = byDate[e.date || ''] || []).push(e); });
    html += Object.keys(byDate).sort().reverse().map(d => {
      const items = byDate[d];
      const dj = items.reduce((s, e) => s + jOf(e), 0);
      return `<div class="exp-day"><span>${d ? dayLabel(d) : '沒有日期'}</span><span>${yen(Math.round(dj))}</span></div>
        <div class="card exp-list">${items.map(e => expRow(e, who)).join('')}</div>`;
    }).join('');

    return {
      html, bind: el => {
        bindWho(el);
        el.querySelectorAll('[data-md]').forEach(b => b.onclick = () => { moneyDay = b.dataset.md; renderMoney(); });
        el.querySelectorAll('[data-cur]').forEach(b => b.onclick = () => { moneyCur = b.dataset.cur; renderMoney(); });
      }
    };
  }

  // ── 錢包剩多少：最後一次「出發帶了／點錢包」的金額＋之後提款－之後付的現金 ──
  const walletLog = p => list(((M().wallet || {})[p] || {}).log).sort((a, b) => a.ts - b.ts);
  function walletOf(p) {
    const logs = walletLog(p);
    if (!logs.length) return null;
    const base = [...logs].reverse().find(l => l.kind === 'fix' || l.kind === 'start');
    const from = base ? base.ts : 0;
    const added = logs.filter(l => l.kind === 'add' && l.ts > from).reduce((s, l) => s + (Number(l.amt) || 0), 0);
    const spent = allExp().filter(e => e.pay === 'cash' && (e.payer || e.by) === p && (e.ts || 0) > from).reduce((s, e) => s + (Number(e.amount) || 0), 0);
    return { left: (base ? Number(base.amt) || 0 : 0) + added - spent, base: base ? Number(base.amt) || 0 : 0, kind: base ? base.kind : null, added, spent };
  }
  function walletHtml(p) {
    const w = walletOf(p);
    if (!w) return `<div class="card wallet"><div class="wl-l"><small>👛 ${esc(p)}的錢包</small><b class="muted">還沒設定</b><small>填出發帶了多少日圓現金，之後記帳選「現金」就會自動扣</small></div><button class="btn small soft" data-wallet="${esc(p)}">設定</button></div>`;
    const low = w.left < 5000;
    return `<div class="card wallet ${low ? 'low' : ''}"><div class="wl-l"><small>👛 ${esc(p)}的錢包</small><b>${w.left < 0 ? '算起來不夠了' : '大約剩 ' + yen(w.left)}</b>
      <small>${w.kind === 'fix' ? '上次點錢包' : '出發帶了'} ${yen(w.base)}${w.added ? `＋提款 ${yen(w.added)}` : ''}－之後付現金 ${yen(w.spent)}</small></div>
      <button class="btn small soft" data-wallet="${esc(p)}">更新</button></div>
      ${w.left < 0 ? '<div class="warn">可能有現金花費沒記到，或提款沒記；按「更新」數一下錢包裡實際有多少</div>' : low ? '<div class="warn">現金快用完了：7-11 的 ATM 可以用有開跨國提款的卡領日圓</div>' : ''}`;
  }
  function editWallet(p) {
    const logs = walletLog(p);
    const KIND = { start: '出發帶了', add: '提款／換錢', fix: '點錢包' };
    const opts = logs.some(l => l.kind === 'start') ? [['fix', '點錢包（實際剩多少）'], ['add', '提款／換錢']] : [['start', '出發帶了多少'], ['add', '提款／換錢']];
    openSheet(head(p + '的錢包', '只算日圓現金；記帳時付款方式選「現金」會自動扣') + `<form class="form" id="f">
      <div>${pick('kind', opts, opts[0][0])}</div>
      <div class="amount-in"><span>¥</span><input name="amt" type="number" inputmode="numeric" min="0" step="1" required placeholder="0"></div>
      <div class="hint" id="kh"></div>
      <button class="btn red block">儲存</button>
      ${logs.length ? `<div class="pick-label" style="margin-top:6px">紀錄</div><div class="wl-log">${logs.slice(-8).reverse().map(l => `<div class="wl-row"><span>${KIND[l.kind] || ''}</span><span>${yen(l.amt)}</span><small>${new Date(l.ts).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })}</small><button type="button" class="link-btn" data-wdel="${esc(l.id)}">刪除</button></div>`).join('')}</div>` : ''}
    </form>`, sh => {
      const f = $('#f', sh);
      const hint = () => { $('#kh', sh).textContent = { start: '出發時錢包裡的日圓現金', add: '在 ATM 領的、或另外換的日圓', fix: '數一下錢包裡實際有多少，之後從這個數字重新算' }[f.kind.value]; };
      bindPicks(sh, hint); hint();
      setTimeout(() => f.amt.focus(), 50);
      f.onsubmit = e => {
        e.preventDefault();
        const amt = Math.round(Number(f.amt.value)); if (!(amt >= 0) || f.amt.value === '') { toast('請填金額'); return; }
        store.add(`money/wallet/${p}/log`, { kind: f.kind.value, amt, ts: Date.now(), by: me() || null });
        closeSheet(); toast('已更新錢包');
      };
      sh.querySelectorAll('[data-wdel]').forEach(b => b.onclick = () => { if (confirm('刪除這筆錢包紀錄？')) { undoable('已刪除錢包紀錄', [[`money/wallet/${p}/log/${b.dataset.wdel}`, null]]); closeSheet(); } });
    });
  }

  function expRow(e, who) {
    const amt = Number(e.amount) || 0;
    const mine = shareOf(e, who || 'all');
    const half = mine !== amt;
    const t = twdOf(e);
    const tw = t ? (t.est ? '約 ' : '') + ntd(t.v * mine / (amt || 1)) : '';
    return `<button class="exp" data-exp="${esc(e.id)}">
      <div class="ico">${EXP_ICON[e.cat] || '📦'}</div>
      <div class="grow">
        <div class="t1">${esc(e.title || e.cat || '花費')}${e.img ? ' <span class="mini-tag">收據</span>' : ''}${e.tf ? ' <span class="mini-tag red">退稅</span>' : ''}</div>
        <div class="t2">${esc(e.time || '')} ${PAY[e.pay] || ''}・${e.split ? esc(e.split) + '的' : '兩人平分'}${half ? `・總額 ${yen(amt)}` : ''}</div>
      </div>
      <div class="amt"><div>${yen(Math.round(mine))}</div><small>${tw}</small></div>
    </button>`;
  }

  function moneyTax() {
    const tf = allExp().filter(e => e.tf).sort(byTime);
    const est = tf.reduce((s, e) => s + (Number(e.tf.est) || 0), 0);
    const got = tf.filter(e => e.tf.got).reduce((s, e) => s + Number(e.tf.got), 0);
    const pending = tf.filter(e => !e.tf.got);
    const check = M().exitCheck || {};
    // 同店同日加起來未稅不到 5,000 日圓（含稅約 5,500）就不能免稅
    const groups = {};
    tf.forEach(e => { const k = (e.date || '') + '｜' + (e.title || '（沒寫店名）'); groups[k] = (groups[k] || 0) + (Number(e.amount) || 0); });
    const low = Object.entries(groups).filter(([, v]) => v < 5500);

    let html = `<div class="shop-summary" style="margin-top:12px">
        <div class="card stat"><div class="n">${pending.length}</div><div class="l">待退稅</div></div>
        <div class="card stat"><div class="n" style="font-size:20px;line-height:1.5">${est ? yen(est) : '—'}</div><div class="l">預估退稅</div></div>
        <div class="card stat"><div class="n" style="font-size:20px;line-height:1.5">${got ? yen(got) : '—'}</div><div class="l">已經退到</div></div>
      </div>
      <ul class="notes">
        <li>新制：結帳先付含稅價，出境時再退。退稅公司會扣手續費，機場領現金大約再少一成。</li>
        <li>同一家店、同一天，未稅要滿 5,000 日圓才能免稅（含稅大約 5,500）。</li>
        <li>旅途中想先吃先用的東西，要和免稅品分開結帳。同一張收據有一件不在，整張都不退。</li>
      </ul>
      ${low.map(([k, v]) => `<div class="warn">⚠️ ${esc(k.split('｜')[1])}（${md(k.split('｜')[0] || jstNow().date)}）只有 ${yen(v)}，可能不到免稅門檻</div>`).join('')}
      <div class="section-title"><h2>要退稅的收據</h2><span class="aside">${tf.length} 張</span></div>`;
    html += tf.length ? tf.map(e => {
      const keep = String(e.tf.keep || '').split('\n').map(s => s.trim()).filter(Boolean);
      return `<button class="card tf-card" data-exp="${esc(e.id)}">
        <div class="tf-top"><div class="grow"><div class="t1">${esc(e.title || '免稅購物')}</div><div class="t2">${e.date ? dayLabel(e.date) : ''} ${esc(e.time || '')}・付了 ${yen(e.amount)}</div></div>
          <span class="tag ${e.tf.got ? 'green' : 'red'}">${e.tf.got ? '已退 ' + yen(e.tf.got) : '預估退 ' + yen(e.tf.est || 0)}</span></div>
        ${keep.length ? `<div class="keep"><span>不能拆、不能用：</span>${keep.map(k => `<em>${esc(k)}</em>`).join('')}</div>` : '<div class="keep muted">還沒寫收據上有哪些東西（點進去補）</div>'}
      </button>`;
    }).join('') : '<div class="empty card">記帳時打開「這張要退稅」，就會出現在這裡</div>';
    html += `<div class="section-title"><h2>出境那天的檢查清單</h2></div>
      <div class="card todo-list">${EXIT_CHECK.map((t, i) => `<div class="todo ${check[i] ? 'done' : ''}">
        <button class="check ${check[i] ? 'done' : ''}" data-xc="${i}" aria-label="完成">${check[i] ? ICON.check : ''}</button><div class="txt">${esc(t)}</div></div>`).join('')}</div>`;
    return {
      html, bind: el => {
        el.querySelectorAll('[data-xc]').forEach(b => b.onclick = () => store.set('money/exitCheck/' + b.dataset.xc, check[b.dataset.xc] ? null : true));
      }
    };
  }

  // 選項按鈕組（取代下拉選單，一點就選）
  const pick = (name, opts, cur) => `<input type="hidden" name="${name}" value="${esc(cur == null ? '' : cur)}"><div class="pick" data-for="${name}">${opts.map(([v, n]) => `<button type="button" class="chip" data-v="${esc(v)}" aria-pressed="${String(v) === String(cur == null ? '' : cur)}">${n}</button>`).join('')}</div>`;
  function bindPicks(sh, onChange) {
    sh.querySelectorAll('.pick').forEach(g => g.querySelectorAll('[data-v]').forEach(b => b.onclick = () => {
      const f = b.closest('form'); f[g.dataset.for].value = b.dataset.v;
      g.querySelectorAll('[data-v]').forEach(x => x.setAttribute('aria-pressed', x === b));
      if (onChange) onChange(g.dataset.for);
    }));
  }
  const splitOpts = () => [['', '兩人平分'], ...people().map(p => [p, p])];

  // 收據照片：第 1 張存在 <花費編號>，第 2 張起存在 <花費編號>-2、-3…
  const imgCount = e => e && e.img ? (Number(e.imgN) || 1) : 0;
  const imgId = (eid, i) => i ? `${eid}-${i + 1}` : eid;
  function removeExpImgs(eid, e) { for (let i = 0; i < imgCount(e); i++) store.removeImg(imgId(eid, i)).catch(() => { }); }

  function showImage(src) {
    const v = $('#viewer');
    v.innerHTML = `<img src="${esc(src)}" alt=""><div class="tip">點一下關閉</div>`;
    v.hidden = false; v.onclick = () => { v.hidden = true; v.innerHTML = ''; };
  }

  function editExpense(id, preset, opts) {
    const old = id ? (S().expenses || {})[id] : null;
    if (id && !old) return;
    const e = old || Object.assign({ cat: '飲食', pay: 'cash', payer: me() || people()[0], split: me() || '' }, jstNow(), preset || {});
    const eid = id || store.newId();
    const oldN = imgCount(e);
    let imgs = [], imgsChanged = false, loadingImgs = oldN > 0, estTouched = !!(e.tf && e.tf.est);
    let aiNote = null, aiKeep = null, readSeq = 0;
    const tf = e.tf || {};
    openSheet(head(id ? '這筆花費' : '記一筆', id && e.by ? `${e.by} 記的` : '') + `<form class="form" id="f">
      <div class="ai-status" id="aiSt" hidden></div>
      <div class="rc-match" id="match" hidden></div>
      <div class="amount-in"><span>¥</span><input name="amount" type="number" inputmode="numeric" min="0" step="1" required value="${esc(e.amount || '')}" placeholder="0"></div>
      <div class="tw-line" id="tw"></div>
      <label>店名或買了什麼<input name="title" value="${esc(e.title || '')}" placeholder="例如：一蘭拉麵、伏見稻荷御守"></label>
      <div><div class="pick-label">分類</div>${pick('cat', EXP_CATS.map(c => [c, `${EXP_ICON[c]} ${c}`]), e.cat)}</div>
      <div><div class="pick-label">付款方式</div>${pick('pay', Object.entries(PAY), e.pay)}</div>
      <div><div class="pick-label">算誰的</div>${pick('split', splitOpts(), e.split || '')}</div>
      <div class="two">
        <label>日期<input name="date" type="date" value="${esc(e.date || '')}"></label>
        <label>時間<input name="time" type="time" value="${esc(e.time || '')}"></label>
      </div>
      <div><div class="pick-label">收據照片 <span class="hint">收據太長可以分段拍，會一起辨識</span></div>
        <div class="rc-strip" id="strip"></div>
        <input type="file" accept="image/*" multiple id="file" hidden></div>
      <label id="twdRow">帳單上的實際台幣 <span class="hint">（帳單出來再填，填了就不用估算）</span><input name="twd" type="number" inputmode="decimal" min="0" value="${esc(e.twd || '')}"></label>
      <label class="switch-row"><span>這張要退稅<small>免稅商店結帳的收據</small></span><input type="checkbox" class="sw" name="tfOn" ${e.tf ? 'checked' : ''}></label>
      <div id="tfBox" class="tf-box" ${e.tf ? '' : 'hidden'}>
        <label>預估退稅（日圓） <span class="hint">預設是含稅價的 10/110，食品等 8% 的要自己改</span><input name="est" type="number" inputmode="numeric" min="0" value="${esc(tf.est || '')}"></label>
        <label>收據上的東西 <span class="hint">一行一件；出境前都不能拆、不能用、不能送人</span><textarea name="keep" rows="3" placeholder="例如：欣表飛鳴S 540錠&#10;資生堂防曬">${esc(tf.keep || '')}</textarea></label>
        <label>實際退到多少（日圓） <span class="hint">入帳後再填</span><input name="got" type="number" inputmode="numeric" min="0" value="${esc(tf.got || '')}"></label>
      </div>
      <label>備註<textarea name="note" rows="2">${esc(e.note || '')}</textarea></label>
      <div class="btn-row">${id ? '<button type="button" class="btn danger" id="del">刪除</button>' : ''}<button class="btn red">儲存</button></div>
    </form>`, sh => {
      const f = $('#f', sh);
      const refresh = () => {
        const isCard = f.pay.value === 'card' || f.pay.value === 'qr';
        $('#twdRow', sh).hidden = !isCard;
        const amt = Number(f.amount.value) || 0;
        const t = twdOf({ amount: amt, pay: f.pay.value, twd: isCard ? f.twd.value : null });
        $('#tw', sh).textContent = !amt || !t ? '' : t.est ? `約 ${ntd(t.v)}${isCard ? `（含 ${cardFee()}% 海外手續費）` : '（用每日匯率，可在匯率設定改成換匯匯率）'}` : ntd(t.v);
        if (f.tfOn.checked && !estTouched) f.est.value = amt ? Math.floor(amt * 10 / 110) : '';
      };
      bindPicks(sh, refresh);
      f.amount.oninput = refresh; f.twd.oninput = refresh;
      f.est.oninput = () => { estTouched = true; };
      f.tfOn.onchange = () => {
        $('#tfBox', sh).hidden = !f.tfOn.checked;
        if (f.tfOn.checked && f.cat.value === '購物') sh.querySelector('.pick[data-for="cat"] [data-v="免稅購物"]').click();
        refresh();
      };
      refresh();
      if (!id && !(opts && opts.snap)) setTimeout(() => f.amount.focus(), 50);
      const strip = $('#strip', sh), fileIn = $('#file', sh);
      const drawStrip = () => {
        strip.innerHTML = (loadingImgs ? Array.from({ length: oldN }, () => '<div class="rc-th">⏳</div>').join('') :
          imgs.map((src, i) => `<div class="rc-th"><img src="${src}" alt="" data-pic="${i}"><span class="rc-n">${i + 1}</span><button type="button" class="rc-x" data-rm="${i}" aria-label="移除第 ${i + 1} 張">✕</button></div>`).join(''))
          + `<button type="button" class="rc-add" id="addPic">${imgs.length ? '＋<span>接著拍下一段</span>' : '🧾<span>拍收據或選照片</span>'}</button>`
          + (imgs.length && !loadingImgs ? `<button type="button" class="rc-re" id="reRead">重新辨識</button>` : '');
        strip.querySelectorAll('[data-pic]').forEach(im => im.onclick = () => showImage(imgs[+im.dataset.pic]));
        strip.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { imgs.splice(+b.dataset.rm, 1); imgsChanged = true; drawStrip(); });
        $('#addPic', strip).onclick = () => fileIn.click();
        const rr = $('#reRead', strip); if (rr) rr.onclick = () => readReceipt();
      };
      drawStrip();
      if (oldN) Promise.all(Array.from({ length: oldN }, (_, i) => store.getImg(imgId(eid, i)).catch(() => null)))
        .then(list => { if (imgsChanged) return; imgs = list.filter(Boolean); loadingImgs = false; drawStrip(); });

      // 願望清單裡還沒買的東西，辨識時一起對照
      const pendingShop = () => list(S().shopping).filter(x => !x.bought);
      const drawMatches = (ms) => {
        const box = $('#match', sh);
        const shopping = S().shopping || {};
        ms = (ms || []).filter(m => shopping[m.id] && !shopping[m.id].bought);
        if (!ms.length) { box.hidden = true; box.innerHTML = ''; return; }
        box.innerHTML = `<div class="rc-mt">🛍️ 願望清單裡的這些買到了嗎？<small>勾著的會在儲存時一起打勾「已買」</small></div>
          ${ms.map(m => `<label class="rc-mi"><input type="checkbox" name="m" value="${esc(m.id)}" data-price="${Number(m.price) || ''}" checked><span>${esc(shopping[m.id].name)}</span><b>${m.price ? yen(m.price) : ''}</b></label>`).join('')}`;
        box.hidden = false;
      };

      const readReceipt = async () => {
        if (!imgs.length) return;
        if (!aiKey()) { $('#tw', sh).textContent = '💡 到 ⚙ 設定貼上「拍照辨識金鑰」，拍收據就會自動填金額'; return; }
        const seq = ++readSeq;
        const st = $('#aiSt', sh); st.hidden = false;
        st.textContent = imgs.length > 1 ? `⏳ ${imgs.length} 張一起讀，大約 10～25 秒…` : '⏳ 讀收據中，大約 5～15 秒…';
        const shopList = pendingShop();
        let prompt = RECEIPT_PROMPT, schema = RECEIPT_SCHEMA;
        if (imgs.length > 1) prompt = `這 ${imgs.length} 張照片是「同一張」收據由上到下分段拍的，段落之間可能有重疊；重疊的品項只算一次，總額以最後的合計為準。\n` + prompt;
        if (shopList.length) {
          schema = JSON.parse(JSON.stringify(RECEIPT_SCHEMA));
          schema.required.push('matches');
          schema.properties.matches = { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'price'], properties: { id: { type: 'string', enum: shopList.map(x => x.id) }, price: { type: 'integer' } } } };
          prompt += `\n- matches：下面是我們的購物清單（還沒買的）。收據上有買到清單裡的東西，就列出它的 id 和收據上的金額（同一樣買好幾個就加總，讀不到給 0）。品牌、品名對得上才算，不確定就不要列。\n${JSON.stringify(shopList.map(x => ({ id: x.id, 中文: x.name, 日文: x.jp || '', 備註: x.note || '' })))}`;
        }
        try {
          const r = await askClaude(imgs, prompt, schema);
          if (!document.body.contains(f) || seq !== readSeq) return;   // 面板關了，或已經有更新的辨識
          if (r.total) { f.amount.value = r.total; }
          if (r.store) f.title.value = r.store;
          if (/^\d{4}-\d{2}-\d{2}$/.test(r.date)) f.date.value = r.date;
          if (/^\d{1,2}:\d{2}$/.test(r.time)) f.time.value = r.time.padStart(5, '0');
          const catBtn = sh.querySelector(`.pick[data-for="cat"] [data-v="${r.category}"]`); if (catBtn) catBtn.click();
          const payBtn = r.pay && sh.querySelector(`.pick[data-for="pay"] [data-v="${r.pay}"]`); if (payBtn) payBtn.click();
          const items = (r.items || []).filter(x => x.zh || x.ja);
          if (r.taxfree && !f.tfOn.checked) { f.tfOn.checked = true; f.tfOn.onchange(); }
          // 自己改過的備註不蓋掉；上一次自動填的就換成新的
          const keepTxt = items.map(x => x.zh || x.ja).join('\n');
          if (r.taxfree && (!f.keep.value || f.keep.value === aiKeep)) { f.keep.value = keepTxt; aiKeep = keepTxt; }
          const noteTxt = items.map(x => `${x.zh || x.ja}${x.zh && x.ja && x.zh !== x.ja ? '（' + x.ja + '）' : ''} ${x.price ? yen(x.price) : ''}`.trim()).join('\n');
          if (items.length && (!f.note.value || f.note.value === aiNote)) { f.note.value = noteTxt; aiNote = noteTxt; }
          drawMatches(r.matches);
          refresh();
          const nm = (r.matches || []).length;
          st.textContent = (r.total ? '✅ 已自動填好，請核對金額' : '⚠️ 讀不到總額，請手動輸入') + (nm ? `；願望清單對到 ${nm} 件` : '');
        } catch (e) { if (seq === readSeq) st.textContent = '⚠️ ' + e.message; }
      };
      fileIn.onchange = async ev => {
        const files = [...ev.target.files]; ev.target.value = '';
        if (!files.length) return;
        let added = 0;
        for (const file of files) {
          try { imgs.push(await resizeImage(file, 1100, 0.62)); added++; }
          catch (err) { toast('有一張照片讀不到，換一張試試'); }
        }
        if (!added) return;
        imgsChanged = true; loadingImgs = false; drawStrip();
        if (!id || !f.amount.value || imgs.length > 1) readReceipt();
      };
      if (opts && opts.snap) fileIn.click();
      f.onsubmit = ev => {
        ev.preventDefault();
        const amount = Math.round(Number(f.amount.value));
        if (!amount) { toast('請填金額'); return; }
        const isCard = f.pay.value === 'card' || f.pay.value === 'qr';
        const num = v => v === '' || v == null ? null : Number(v);
        const data = {
          amount, title: f.title.value.trim() || null, cat: f.cat.value, pay: f.pay.value, payer: e.payer || me() || null, split: f.split.value || null,
          date: f.date.value || null, time: f.time.value || null, note: f.note.value.trim() || null,
          twd: isCard ? num(f.twd.value) : null,
          img: (imgsChanged ? imgs.length > 0 : !!e.img) || null,
          imgN: (imgsChanged ? imgs.length : imgCount(e)) > 1 ? (imgsChanged ? imgs.length : imgCount(e)) : null,
          tf: f.tfOn.checked ? { est: num(f.est.value) || 0, keep: f.keep.value.trim() || null, got: num(f.got.value) } : null,
          by: e.by || me() || null, ts: e.ts || Date.now(), shop: e.shop || null,
        };
        // 願望清單對到的：一起打勾已買（記在這張收據底下，改回還沒買不會刪掉這筆）
        const got = [...sh.querySelectorAll('#match input[name="m"]:checked')].map(c => ({ id: c.value, price: Number(c.dataset.price) || null }));
        data.shopItems = [...new Set([...(e.shopItems || []), ...got.map(g => g.id)])];
        if (!data.shopItems.length) data.shopItems = null;
        store.set('expenses/' + eid, data);
        got.forEach(g => store.update('shopping/' + g.id, { bought: true, price: g.price, boughtWhere: data.title, boughtBy: me() || null, boughtAt: Date.now(), receipt: eid, expense: null }));
        if (imgsChanged) {
          Promise.all([...imgs.map((src, i) => store.putImg(imgId(eid, i), src)),
            ...Array.from({ length: Math.max(0, oldN - imgs.length) }, (_, k) => store.removeImg(imgId(eid, imgs.length + k)))])
            .catch(() => toast('收據照片上傳失敗，請檢查網路'));
        }
        closeSheet(); toast((id ? '已更新' : `已記下 ${yen(amount)}`) + (got.length ? `，願望清單打勾 ${got.length} 件 ✓` : ''));
      };
      const del = $('#del', sh);
      if (del) del.onclick = () => {
        if (!confirm('刪除這筆花費？')) return;
        const ch = [['expenses/' + id, null]];
        if (e.shop && (S().shopping || {})[e.shop]) ch.push([`shopping/${e.shop}/expense`, null]);
        (e.shopItems || []).forEach(sid => { const x = (S().shopping || {})[sid]; if (x && x.receipt === id) ch.push([`shopping/${sid}/receipt`, null]); });
        undoable(`已刪除 ${e.title || '這筆花費'}`, ch, () => removeExpImgs(id, e));
        closeSheet();
      };
    });
  }

  function editMoneySettings() {
    const m = M();
    openSheet(head('匯率設定') + `<form class="form" id="f">
      <div class="pick-label" style="margin-bottom:-6px">出發前換的日幣 <span class="hint">（現金、交通卡用這個匯率算台幣）</span></div>
      <div class="two">
        <label>付了多少台幣<input name="ct" type="number" inputmode="decimal" min="0" value="${esc(m.cashTwd || '')}" placeholder="例如：30000"></label>
        <label>拿到多少日圓<input name="cj" type="number" inputmode="numeric" min="0" value="${esc(m.cashJpy || '')}" placeholder="例如：140000"></label>
      </div>
      <div class="tw-line" id="cr"></div>
      <div class="two">
        <label>刷卡匯率 <span class="hint">留空用每日匯率</span><input name="kr" type="number" inputmode="decimal" step="0.0001" min="0" value="${esc(m.cardRate || '')}" placeholder="${rate ? rate.toFixed(4) : ''}"></label>
        <label>海外手續費 % <input name="fee" type="number" inputmode="decimal" step="0.1" min="0" value="${esc(m.cardFee == null ? 1.5 : m.cardFee)}"></label>
      </div>
      <label>記帳試算表即時同步網址 <span class="hint">選填，設定一次兩人都會用</span><input name="hook" type="url" inputmode="url" value="${esc(m.sheetHook || '')}" placeholder="例：https://script.google.com/macros/s/…/exec"></label>
      <button class="btn red block">儲存</button>
    </form>`, sh => {
      const f = $('#f', sh);
      const show = () => { const t = Number(f.ct.value), j = Number(f.cj.value); $('#cr', sh).textContent = t && j ? `1 日圓 ＝ ${(t / j).toFixed(4)} 台幣` : (rate ? `沒填就用每日匯率 ${rate.toFixed(4)}` : ''); };
      f.ct.oninput = show; f.cj.oninput = show; show();
      f.onsubmit = ev => {
        ev.preventDefault();
        const hook = f.hook.value.trim();
        if (hook && !/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(hook)) { toast('同步網址格式不對，要是 script.google.com 開頭、/exec 結尾'); return; }
        const t = Number(f.ct.value) || null, j = Number(f.cj.value) || null;
        store.update('money', {
          cashTwd: t, cashJpy: j, cashRate: t && j ? t / j : null,
          cardRate: Number(f.kr.value) || null, cardFee: f.fee.value === '' ? null : Number(f.fee.value),
        });
        if (hook !== (m.sheetHook || '')) store.set('money/sheetHook', hook || null);
        closeSheet(); toast('已儲存');
      };
    });
  }

  // ════════ 雲端人工智慧（Claude）看圖 ════════
  // 金鑰只存在這支手機（localStorage），不會寫進資料庫或 GitHub。
  const AI_KEY = 'trip-claude-key';
  const AI_MODEL = 'claude-opus-5-5';
  const SDK_URL = 'https://esm.sh/@anthropic-ai/sdk';
  const aiKey = () => localStorage.getItem(AI_KEY) || '';
  let sdkMod = null;
  async function claudeClient() {
    if (!sdkMod) sdkMod = await import(SDK_URL);
    const Anthropic = sdkMod.default;
    return { Anthropic, client: new Anthropic({ apiKey: aiKey(), dangerouslyAllowBrowser: true, maxRetries: 1 }) };
  }
  function aiErrorText(e, Anthropic) {
    if (e && e.message === 'NOKEY') return '還沒設定金鑰：右上角 ⚙ 設定 →「拍照辨識金鑰」';
    if (Anthropic) {
      if (e instanceof Anthropic.AuthenticationError) return '金鑰不對或已失效，請到設定重新貼上';
      if (e instanceof Anthropic.PermissionDeniedError) return '這把金鑰沒有權限，請檢查帳號';
      if (e instanceof Anthropic.RateLimitError) return '用太快或額度用完了，等一下再試，或到帳號加值';
      if (e instanceof Anthropic.APIConnectionError) return '連不上網路，等有訊號再試';
      if (e instanceof Anthropic.APIError) return `辨識失敗（${e.status || ''}）：${String(e.message || '').slice(0, 120)}`;
    }
    if (e && e.message === 'REFUSED') return '這張照片沒辦法辨識，請手動輸入';
    return '辨識失敗：' + String((e && e.message) || e).slice(0, 120);
  }
  // 傳照片（一張、多張或不帶）＋說明，拿回符合格式的資料
  async function askClaude(img, prompt, schema) {
    if (!aiKey()) throw new Error('NOKEY');
    let mod = null;
    try {
      const { Anthropic, client } = await claudeClient(); mod = Anthropic;
      const content = [];
      (Array.isArray(img) ? img : img ? [img] : []).forEach(src => {
        const m = src.match(/^data:(.+?);base64,(.*)$/);
        if (m) content.push({ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } });
      });
      content.push({ type: 'text', text: prompt });
      const base = {
        model: AI_MODEL, max_tokens: 8000,
        output_config: { effort: 'low', format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content }],
      };
      let res;
      try {
        // 被安全機制擋下時，自動改用其他模型再試一次
        res = await client.beta.messages.create(Object.assign({ betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' }, base));
      } catch (e) {
        if (e instanceof Anthropic.BadRequestError) res = await client.messages.create(base);
        else throw e;
      }
      if (res.stop_reason === 'refusal') throw new Error('REFUSED');
      const t = res.content.find(b => b.type === 'text');
      if (!t) throw new Error('沒有拿到結果');
      return JSON.parse(t.text);
    } catch (e) {
      console.warn(e);
      const err = new Error(aiErrorText(e, mod)); err.cause = e; throw err;
    }
  }

  const RECEIPT_SCHEMA = {
    type: 'object', additionalProperties: false,
    required: ['store', 'date', 'time', 'total', 'category', 'pay', 'taxfree', 'items'],
    properties: {
      store: { type: 'string' },
      date: { type: 'string' },
      time: { type: 'string' },
      total: { type: 'integer' },
      category: { type: 'string', enum: EXP_CATS },
      pay: { type: 'string', enum: ['cash', 'card', 'ic', 'qr', ''] },
      taxfree: { type: 'boolean' },
      items: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['ja', 'zh', 'price'], properties: { ja: { type: 'string' }, zh: { type: 'string' }, price: { type: 'integer' } } } },
    },
  };
  const RECEIPT_PROMPT = `這是一張在日本拿到的收據或發票。請讀出：
- store：店名（照收據上的寫法）
- date：日期，格式 YYYY-MM-DD（和曆「令和8年」＝2026年；讀不到就給空字串）
- time：時間，格式 HH:MM（讀不到就給空字串）
- total：實際付款的含稅總額（日圓整數）。看「合計」「お会計」「税込合計」「ご請求額」；不要用「お預り」「お釣り」「小計」。
- category：從清單選最合適的一個；餐廳、咖啡、お通し、便利商店吃的都算「飲食」；收據上有「免税」「Tax-free」就選「免稅購物」。
- pay：付款方式。現金／お預り＋お釣り→cash；クレジット、カード、VISA 等→card；交通系、ICOCA、Suica、電子マネー→ic；PayPay 等掃碼→qr；看不出來給空字串
- taxfree：收據是否為免稅（有「免税」「Tax-free」「輸出物品販売」等字樣）
- items：品項，每項給日文原名 ja、繁體中文翻譯 zh、金額 price（日圓整數，讀不到給 0）。最多 30 項，折扣列不用列。
中文一律用台灣慣用的繁體中文。`;

  const PRICE_SCHEMA = {
    type: 'object', additionalProperties: false,
    required: ['items', 'izakaya', 'service_pct', 'note'],
    properties: {
      items: {
        type: 'array', items: {
          type: 'object', additionalProperties: false,
          required: ['ja', 'zh', 'price', 'tax', 'kind', 'addon'],
          properties: {
            ja: { type: 'string' }, zh: { type: 'string' }, price: { type: 'integer' },
            tax: { type: 'string', enum: ['含稅', '未稅', '看不出來'] },
            kind: { type: 'string', enum: ['餐飲', '食品', '商品'] },
            addon: { type: 'boolean' },
          },
        },
      },
      izakaya: { type: 'boolean' },
      service_pct: { type: 'number' },
      note: { type: 'string' },
    },
  };
  const PRICE_PROMPT = `這是在日本拍的價格牌、吊牌、菜單或貨架標價。請列出看得到的每個品項：
- ja：日文原名；zh：台灣繁體中文翻譯（菜名請翻成台灣人看得懂的說法）
- price：標示的價格（日圓整數）。同時有含稅和未稅價時，用含稅價並把 tax 設為「含稅」。
- tax：價格是否含稅。看「税込」「内税」→含稅；「税抜」「本体価格」「+税」「外税」→未稅；完全看不出來→看不出來。注意整張菜單底下常有一行「表示価格は税抜です」之類的說明，要套用到全部品項。
- kind：餐飲（餐廳、居酒屋的菜和飲料）、食品（超市、便利商店的食物飲料）、商品（衣服、藥妝、紀念品等）
- addon：是不是加購價（例如「+220円でセット」「トッピング +100円」）
- izakaya：看起來是不是居酒屋或有お通し（小菜費）的店
- service_pct：有寫服務費就填百分比數字（例如 10），沒有就填 0
- note：一句話的重要提醒（例如「需另付お通し」「價格為未稅」），沒有就給空字串
最多列 40 項。`;

  // ── 「實際要付多少」相機 ──
  let pcState = { items: [], dine: 'in', people: 2, otoshi: 0, service: 0, picked: {} };
  function taxedPrice(it, dine) {
    if (it.tax === '含稅' || it.tax === '看不出來') return it.price;
    const r = it.kind === '商品' ? 0.10 : it.kind === '食品' ? 0.08 : (dine === 'out' ? 0.08 : 0.10);
    return Math.floor(it.price * (1 + r));
  }
  function preTax(it, dine) {
    if (it.tax === '未稅') return it.price;
    const r = it.kind === '商品' ? 0.10 : it.kind === '食品' ? 0.08 : (dine === 'out' ? 0.08 : 0.10);
    return Math.round(it.price / (1 + r));
  }
  const cashTw = j => { const r = cashRate(); return r ? ntd(j * r) : ''; };
  const cardTw = j => { const r = cardRate(); return r ? ntd(j * r * (1 + cardFee() / 100)) : ''; };

  function openPriceCam(autoSnap) {
    pcState = { items: [], dine: 'in', people: people().length, otoshi: 0, service: 0, picked: {}, note: '', izakaya: false };
    openSheet(head('實際要付多少', '拍價格牌、吊牌或菜單，算出含稅日幣和台幣') + `<div id="pc"></div>`, sh => {
      drawPriceCam(sh);
      if (autoSnap) { const f = $('#pcFile', sh); if (f) f.click(); }
    });
  }
  function drawPriceCam(sh) {
    const s = pcState, box = $('#pc', sh);
    const its = s.items;
    const sum = Object.keys(s.picked).filter(i => s.picked[i]).reduce((a, i) => a + taxedPrice(its[i], s.dine), 0);
    const pre = Object.keys(s.picked).filter(i => s.picked[i]).reduce((a, i) => a + preTax(its[i], s.dine), 0);
    const extra = s.izakaya ? (Number(s.otoshi) || 0) * (Number(s.people) || 0) : 0;
    const subtotal = sum + extra;
    const total = Math.floor(subtotal * (1 + (Number(s.service) || 0) / 100));
    const anyFood = its.some(it => it.kind === '餐飲');
    const anyGoods = its.some(it => it.kind === '商品');
    box.innerHTML = `
      <label class="btn red block pc-snap">📷 ${its.length ? '再拍一張' : '拍照或選照片'}<input type="file" accept="image/*" id="pcFile" hidden></label>
      <div id="pcStatus" class="tw-line" style="margin:8px 4px 0"></div>
      ${!aiKey() ? `<div class="warn" style="margin-top:10px">還沒設定金鑰，先到右上角 ⚙ 設定 貼上「拍照辨識金鑰」</div>` : ''}
      ${its.length ? `
        ${anyFood ? `<div class="pc-opts"><div class="mini-seg">${[['in', '內用 10%'], ['out', '外帶 8%']].map(([k, n]) => `<button data-dine="${k}" aria-pressed="${s.dine === k}">${n}</button>`).join('')}</div>
          <label class="pc-izk"><input type="checkbox" id="izk" ${s.izakaya ? 'checked' : ''}> 居酒屋（加お通し、服務費）</label></div>` : ''}
        ${s.izakaya ? `<div class="form pc-izk-box"><div class="two">
          <label>お通し每人（日圓）<input id="otoshi" type="number" inputmode="numeric" min="0" value="${esc(s.otoshi || '')}" placeholder="例如：500"></label>
          <label>人數<input id="ppl" type="number" inputmode="numeric" min="1" value="${esc(s.people)}"></label></div>
          <label>服務費 %<input id="svc" type="number" inputmode="decimal" min="0" value="${esc(s.service || '')}" placeholder="沒有就留空"></label></div>` : ''}
        ${s.note ? `<div class="warn">💡 ${esc(s.note)}</div>` : ''}
        <div class="hint-text" style="margin:10px 4px 6px">點品項可以加進合計${anyGoods ? '；同一家店同一天未稅滿 5,000 日圓可以免稅' : ''}</div>
        <div class="card pc-list">${its.map((it, i) => {
          const tp = taxedPrice(it, s.dine);
          return `<button class="pc-item ${s.picked[i] ? 'on' : ''}" data-pi="${i}">
            <div class="grow"><div class="t1">${esc(it.zh || it.ja)}${it.addon ? ' <span class="mini-tag">加購</span>' : ''}</div>
              <div class="t2">${esc(it.ja)}・標價 ${yen(it.price)}（${esc(it.tax)}）</div></div>
            <div class="amt"><div>${yen(tp)}</div><small>現金 ${cashTw(tp)}<br>刷卡 ${cardTw(tp)}</small></div>
          </button>`;
        }).join('')}</div>
        <div class="pc-total card">
          <div class="row"><span>已選 ${Object.values(s.picked).filter(Boolean).length} 項</span><b>${yen(total)}</b></div>
          ${extra ? `<div class="row small"><span>含お通し ${yen(s.otoshi)} × ${esc(s.people)} 人</span><span>${yen(extra)}</span></div>` : ''}
          ${s.service ? `<div class="row small"><span>含服務費 ${esc(s.service)}%</span><span></span></div>` : ''}
          <div class="row small"><span>現金</span><span>${cashTw(total)}</span></div>
          <div class="row small"><span>刷卡（含 ${cardFee()}% 手續費）</span><span>${cardTw(total)}</span></div>
          ${anyGoods && sum ? `<div class="row small"><span>未稅合計</span><span>${yen(pre)} ${pre >= 5000 ? '✅ 已達免稅門檻' : `（還差 ${yen(5000 - pre)} 才能免稅）`}</span></div>` : ''}
          <button class="btn soft block" id="pcRec" ${total ? '' : 'disabled'} style="margin-top:10px">把這個金額記一筆</button>
        </div>` : ''}`;
    $('#pcFile', box).onchange = async ev => {
      const file = ev.target.files[0]; if (!file) return;
      const st = $('#pcStatus', box);
      try {
        st.textContent = '⏳ 照片處理中…';
        const img = await resizeImage(file, 1100, 0.7);
        st.textContent = '⏳ 辨識中，大約 5～15 秒…';
        const r = await askClaude(img, PRICE_PROMPT, PRICE_SCHEMA);
        pcState.items = (r.items || []).filter(it => it.price > 0);
        pcState.izakaya = !!r.izakaya; pcState.service = r.service_pct || 0; pcState.note = r.note || '';
        pcState.picked = {};
        if (pcState.items.length === 1) pcState.picked[0] = true;
        drawPriceCam(sh);
        if (!pcState.items.length) $('#pcStatus', box).textContent = '找不到價格，換個角度、靠近一點再拍';
      } catch (e) { st.textContent = '⚠️ ' + e.message; }
    };
    box.querySelectorAll('[data-dine]').forEach(b => b.onclick = () => { s.dine = b.dataset.dine; drawPriceCam(sh); });
    box.querySelectorAll('[data-pi]').forEach(b => b.onclick = () => { s.picked[b.dataset.pi] = !s.picked[b.dataset.pi]; drawPriceCam(sh); });
    const izk = $('#izk', box); if (izk) izk.onchange = () => { s.izakaya = izk.checked; drawPriceCam(sh); };
    [['otoshi', 'otoshi'], ['ppl', 'people'], ['svc', 'service']].forEach(([id, k]) => {
      const inp = $('#' + id, box); if (inp) inp.onchange = () => { s[k] = Number(inp.value) || 0; drawPriceCam(sh); };
    });
    const rec = $('#pcRec', box);
    if (rec) rec.onclick = () => {
      const names = Object.keys(s.picked).filter(i => s.picked[i]).map(i => its[i].zh || its[i].ja);
      editExpense(null, { amount: total, title: names.slice(0, 3).join('、') + (names.length > 3 ? ' 等' : ''), cat: its.some(it => it.kind === '商品') ? '購物' : '飲食' });
    };
  }

  // ── 餐券機小卡：拍餐券機 → 勾要吃的 → 做成「要按哪顆、準備幾張千圓鈔」的小卡 ──
  const TICKET_LAST = 'trip-ticket-last';
  const TICKET_SCHEMA = {
    type: 'object', additionalProperties: false,
    required: ['store', 'buttons', 'cash_note', 'note'],
    properties: {
      store: { type: 'string' },
      buttons: {
        type: 'array', items: {
          type: 'object', additionalProperties: false,
          required: ['ja', 'zh', 'price', 'pos', 'kind', 'sold_out'],
          properties: {
            ja: { type: 'string' }, zh: { type: 'string' }, price: { type: 'integer' },
            pos: { type: 'string' },
            kind: { type: 'string', enum: ['主餐', '套餐', '配料加點', '飲料', '其他'] },
            sold_out: { type: 'boolean' },
          },
        },
      },
      cash_note: { type: 'string' },
      note: { type: 'string' },
    },
  };
  const TICKET_PROMPT = `這是日本餐廳門口的餐券機（食券機）按鈕面板，也可能是旁邊貼的菜單。請列出每一顆有標價的按鈕：
- ja：按鈕上的日文；zh：台灣繁體中文翻譯（菜名翻成台灣人看得懂的說法，例如「味玉」→溏心蛋、「大盛」→大份、「替玉」→加麵）
- price：價格（日圓整數；沒寫價格的按鈕不要列）
- pos：這顆按鈕在照片裡的位置，用中文寫，讓人站在機器前一眼找到。格式像「第2排・左數第3顆」，排數從上往下數、顆數從左往右數；按鈕有明顯顏色或特別大就加上，例如「第1排・左數第1顆（紅色大按鈕）」。
- kind：主餐、套餐、配料加點、飲料、其他
- sold_out：按鈕亮「売切」或熄燈表示賣完就是 true
- store：看得到店名就寫，沒有就空字串
- cash_note：看得到投幣口、紙鈔口的標示就說明收哪些錢（例如「只收千圓鈔」「可用一萬圓鈔」「可刷交通卡」），看不出來就空字串
- note：一句話提醒（例如「招牌是左上角的紅色按鈕」「加麵要另外買券」），沒有就空字串
最多列 60 顆。`;

  let tk = { buttons: [], qty: {}, store: '', cashNote: '', note: '' };
  const tkTotal = () => tk.buttons.reduce((s, b, i) => s + b.price * (tk.qty[i] || 0), 0);
  const tkCount = () => Object.values(tk.qty).reduce((s, n) => s + (n || 0), 0);

  function openTicketMachine(autoSnap) {
    tk = { buttons: [], qty: {}, store: '', cashNote: '', note: '' };
    openSheet(head('餐券機小卡', '拍餐券機，勾要吃的，做成照著按的小卡') + `<div id="tkBox"></div>`, sh => {
      drawTicket(sh);
      if (autoSnap) { const f = $('#tkFile', sh); if (f) f.click(); }
    });
  }

  function drawTicket(sh) {
    const box = $('#tkBox', sh);
    const total = tkTotal(), n = tkCount();
    let last = null; try { last = JSON.parse(localStorage.getItem(TICKET_LAST) || 'null'); } catch (e) { }
    const KIND_ORDER = ['主餐', '套餐', '配料加點', '飲料', '其他'];
    const groups = KIND_ORDER.map(k => ({ k, items: tk.buttons.map((b, i) => ({ b, i })).filter(x => x.b.kind === k) })).filter(g => g.items.length);
    box.innerHTML = `
      <label class="btn red block pc-snap">📷 ${tk.buttons.length ? '再拍一張（加進來）' : '拍餐券機或菜單'}<input type="file" accept="image/*" id="tkFile" hidden></label>
      <div id="tkStatus" class="tw-line" style="margin:8px 4px 0"></div>
      ${!aiKey() ? `<div class="warn" style="margin-top:10px">還沒設定金鑰，先到右上角 ⚙ 設定 貼上「拍照辨識金鑰」</div>` : ''}
      ${!tk.buttons.length && last ? `<button class="btn ghost block" id="tkLast" style="margin-top:10px">打開上一張小卡（${esc(last.store || '未命名')}・${yen(last.total)}）</button>` : ''}
      ${tk.buttons.length ? `
        ${tk.note ? `<div class="warn" style="margin-top:10px">💡 ${esc(tk.note)}</div>` : ''}
        ${tk.cashNote ? `<div class="warn">💴 ${esc(tk.cashNote)}</div>` : ''}
        <div class="hint-text" style="margin:10px 4px 6px">按 ＋ 選要吃的份數</div>
        ${groups.map(g => `<div class="tk-group">${esc(g.k)}</div><div class="card pc-list">${g.items.map(({ b, i }) => `
          <div class="pc-item tk-item ${tk.qty[i] ? 'on' : ''} ${b.sold_out ? 'sold' : ''}">
            <div class="grow"><div class="t1">${esc(b.zh || b.ja)}${b.sold_out ? ' <span class="mini-tag">賣完</span>' : ''}</div>
              <div class="t2">${esc(b.ja)}・${esc(b.pos)}</div></div>
            <div class="tk-right"><div class="tk-price">${yen(b.price)}</div>
              <div class="stepper"><button data-dec="${i}" aria-label="減少">−</button><span>${tk.qty[i] || 0}</span><button data-inc="${i}" aria-label="增加" ${b.sold_out ? 'disabled' : ''}>＋</button></div></div>
          </div>`).join('')}</div>`).join('')}
        <div class="pc-total card">
          <div class="row"><span>${n} 張券</span><b>${yen(total)}</b></div>
          ${total ? `<div class="row small"><span>準備</span><span>${cashPlan(total)}</span></div>
          <div class="row small"><span>現金</span><span>${cashTw(total)}</span></div>` : ''}
          <div class="btn-row" style="margin-top:10px">
            <button class="btn red" id="tkShow" ${total ? '' : 'disabled'}>顯示小卡</button>
            <button class="btn soft" id="tkRec" ${total ? '' : 'disabled'}>記一筆</button>
          </div>
        </div>` : ''}`;
    $('#tkFile', box).onchange = async ev => {
      const file = ev.target.files[0]; if (!file) return;
      const st = $('#tkStatus', box);
      try {
        st.textContent = '⏳ 照片處理中…';
        const img = await resizeImage(file, 1400, 0.72);
        st.textContent = '⏳ 辨識中，大約 5～20 秒…';
        const r = await askClaude(img, TICKET_PROMPT, TICKET_SCHEMA);
        const add = (r.buttons || []).filter(b => b.price > 0);
        tk.buttons = tk.buttons.concat(add);
        if (r.store && !tk.store) tk.store = r.store;
        if (r.cash_note) tk.cashNote = r.cash_note;
        if (r.note) tk.note = r.note;
        drawTicket(sh);
        if (!add.length) $('#tkStatus', box).textContent = '找不到按鈕價格，靠近一點、正面再拍一次';
      } catch (e) { st.textContent = '⚠️ ' + e.message; }
    };
    box.querySelectorAll('[data-inc]').forEach(b => b.onclick = () => { const i = b.dataset.inc; tk.qty[i] = (tk.qty[i] || 0) + 1; drawTicket(sh); });
    box.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => { const i = b.dataset.dec; tk.qty[i] = Math.max(0, (tk.qty[i] || 0) - 1); drawTicket(sh); });
    const lastBtn = $('#tkLast', box); if (lastBtn) lastBtn.onclick = () => showTicketCard(last);
    const show = $('#tkShow', box);
    if (show) show.onclick = () => {
      const card = {
        store: tk.store, total, ts: Date.now(),
        steps: tk.buttons.map((b, i) => ({ b, q: tk.qty[i] || 0 })).filter(x => x.q).map(({ b, q }) => ({ ja: b.ja, zh: b.zh, pos: b.pos, price: b.price, q })),
      };
      localStorage.setItem(TICKET_LAST, JSON.stringify(card));
      showTicketCard(card);
    };
    const rec = $('#tkRec', box);
    if (rec) rec.onclick = () => {
      const names = tk.buttons.map((b, i) => tk.qty[i] ? (b.zh || b.ja) : null).filter(Boolean);
      editExpense(null, { amount: total, title: tk.store || names.slice(0, 2).join('、'), cat: '飲食', pay: 'cash', note: names.join('、') });
    };
  }

  // 準備幾張千圓鈔、會找多少
  function cashPlan(total) {
    const bills = Math.ceil(total / 1000);
    const change = bills * 1000 - total;
    return `千圓鈔 ${bills} 張${change ? `（找 ${yen(change)}）` : '（剛好）'}`;
  }

  // 全螢幕小卡：照順序按，按完一顆點一下劃掉
  function showTicketCard(card) {
    if (!card || !card.steps) return;
    const el = $('#showStaff');
    const done = {};
    const draw = () => {
      el.innerHTML = `<div class="tk-card">
        <div class="tk-title">${esc(card.store || '餐券機')}</div>
        <div class="tk-sub">照順序按，按完點一下劃掉</div>
        <ol class="tk-steps">${card.steps.map((s, i) => `<li class="${done[i] ? 'done' : ''}" data-step="${i}">
          <div class="tk-pos">${esc(s.pos)}</div>
          <div class="tk-ja">${esc(s.ja)}${s.q > 1 ? ` <b>× ${s.q}</b>` : ''}</div>
          <div class="tk-zh">${esc(s.zh)}・${yen(s.price)}${s.q > 1 ? ` × ${s.q} 次` : ''}</div></li>`).join('')}</ol>
        <div class="tk-sum"><div>合計 <b>${yen(card.total)}</b></div><div>${cashPlan(card.total)}</div></div>
        <div class="tk-help">機器不收大鈔時，跟店員說：<b>両替お願いします</b>（請幫我換零錢）</div>
        <button class="btn red block" id="tkClose">完成</button>
      </div>`;
      el.querySelectorAll('[data-step]').forEach(li => li.onclick = () => { done[li.dataset.step] = !done[li.dataset.step]; draw(); });
      $('#tkClose', el).onclick = () => { el.hidden = true; el.className = 'show-staff'; el.innerHTML = ''; };
    };
    el.className = 'show-staff tk-mode';
    el.onclick = null;
    draw();
    el.hidden = false;
  }

  // ════════ 緊急求助（沒網路也能看：資料都在手機的離線備份裡）════════
  const SOS_CALLS = [
    { tel: '050-3816-2787', name: '日本觀光局旅客熱線', note: '24 小時，有中文。生病、受傷、天災、不知道怎麼辦都能問' },
    { tel: '090-8794-4568', name: '駐大阪辦事處急難電話', note: '護照遺失、被捕、重大意外；不是急難請勿撥' },
    { tel: '+886-800-085-095', name: '外交部急難專線（打回台灣）', note: '24 小時，要付國際電話費' },
    { tel: '#7119', name: '急救諮詢（救急安心センター）', note: '不確定要不要叫救護車時打，日語；京都、大阪都有' },
  ];
  const SOS_PHRASES = [
    ['救急車を呼んでください。', '請幫我叫救護車。'],
    ['警察を呼んでください。', '請幫我叫警察。'],
    ['病院に連れて行ってください。', '請帶我去醫院。'],
    ['気分が悪いです。', '我身體不舒服。'],
    ['ここが痛いです。', '這裡很痛。（指著痛的地方）'],
    ['近くの薬局はどこですか？', '附近的藥局在哪裡？'],
    ['財布をなくしました。', '我的錢包不見了。'],
    ['スマートフォンをなくしました。', '我的手機不見了。'],
    ['パスポートをなくしました。', '我的護照不見了。'],
    ['近くの交番はどこですか？', '附近的派出所在哪裡？'],
    ['連れとはぐれてしまいました。', '我跟同伴走散了。'],
    ['電話を貸していただけますか？', '可以借我打一通電話嗎？'],
    ['日本語が話せません。中国語か英語が話せる方はいますか？', '我不會說日文，有人會說中文或英文嗎？'],
  ];
  const MED_FIELDS = [
    ['nameEn', '護照英文姓名', '氏名', '例：WANG XIAO MING'],
    ['birth', '出生日期', '生年月日', '例：1995-01-31'],
    ['blood', '血型', '血液型', '例：A 型'],
    ['allergy', '過敏', 'アレルギー', '例：盤尼西林、蝦、花生；沒有就寫「無」'],
    ['meds', '長期用藥', '服用中の薬', '例：氣喘吸入劑'],
    ['cond', '病史或身體狀況', '持病・既往歴', '例：氣喘、心臟病'],
    ['contact', '台灣緊急聯絡人', '緊急連絡先（台湾）', '例：媽媽 +886-912-345-678'],
    ['insurer', '旅平險公司', '旅行保険会社', '例：○○產險'],
    ['policy', '保單號碼', '保険証券番号', ''],
    ['insTel', '保險海外急難電話', '保険会社の緊急電話', '保單上寫的海外救援電話'],
  ];
  const SOS = () => S().sos || {};
  const telHref = t => 'tel:' + String(t).replace(/[^\d+]/g, '');
  const hotels = () => list(S().tickets).filter(t => t.type === 'hotel').sort((a, b) => (a.order || 0) - (b.order || 0));
  const fieldOf = (t, re) => ((t.fields || []).find(f => re.test(f.k)) || {}).v || '';

  function openSos() {
    const extra = list(SOS().phones).sort((a, b) => (a.order || 0) - (b.order || 0));
    const meds = SOS().people || {};
    // iPhone 不讓網頁撥含 # 的號碼，這種就顯示出來自己撥
    const callRow = c => /[#*]/.test(c.tel)
      ? `<div class="sos-row"><div><b>${esc(c.name)}</b><small>${esc(c.note || '')}・要自己在電話撥號</small></div><span class="sos-num">${esc(c.tel)}</span></div>`
      : `<a class="sos-row" href="${telHref(c.tel)}"><div><b>${esc(c.name)}</b><small>${esc(c.note || '')}</small></div><span class="sos-num">${esc(c.tel)}</span></a>`;
    openSheet(head('緊急求助', '沒網路也看得到；點號碼直接撥') + `
      <div class="sos-big">
        <a href="tel:110"><b>110</b><span>警察</span><small>被偷、被搶、車禍</small></a>
        <a href="tel:119"><b>119</b><span>救護車・火災</span><small>先說「救急です」</small></a>
      </div>
      <div class="sos-list">${SOS_CALLS.map(callRow).join('')}
        ${extra.map(c => `<div class="sos-row-wrap">${callRow(c)}<button class="link-btn" data-ph="${esc(c.id)}">改</button></div>`).join('')}
      </div>
      <button class="btn ghost block" id="addPh">＋ 加電話（信用卡掛失、保險救援…）</button>
      <div class="sos-tip">旅遊 eSIM 多半只能上網、不能打一般電話。要打上面這些號碼，可以開台灣門號漫遊，或請飯店、店家幫忙撥。</div>

      <div class="section-title"><h2>給別人看</h2><span class="aside">點一下放大</span></div>
      <div class="sos-phrases">${SOS_PHRASES.map((p, i) => `<button data-phr="${i}"><span class="ja">${esc(p[0])}</span><span>${esc(p[1])}</span></button>`).join('')}</div>

      ${hotels().length ? `<div class="section-title"><h2>回住宿</h2><span class="aside">給司機或路人看</span></div>
      <div class="sos-list">${hotels().map(h => `<button class="sos-row" data-ho="${esc(h.id)}"><div><b>${esc(h.title)}</b><small>${esc(fieldOf(h, /地址/))}</small></div><span class="sos-go">給司機看 ›</span></button>`).join('')}</div>` : ''}

      <div class="section-title"><h2>醫療卡</h2><span class="aside">就醫時給醫護人員看</span></div>
      <div class="sos-list">${people().map(p => { const m = meds[p] || {}; const filled = MED_FIELDS.some(([k]) => m[k]);
        return `<div class="sos-med"><div class="sos-med-head"><b>${esc(p)}</b>${filled ? `<span class="small">${esc([m.blood, m.allergy ? '過敏：' + m.allergy : ''].filter(Boolean).join('・'))}</span>` : '<span class="small">還沒填</span>'}</div>
          <div class="btn-row">${filled ? `<button class="btn red" data-medshow="${esc(p)}">給醫護人員看</button>` : ''}<button class="btn ghost" data-medit="${esc(p)}">${filled ? '修改' : '填寫'}</button></div></div>`; }).join('')}</div>
    `, sh => {
      sh.querySelectorAll('[data-phr]').forEach(b => b.onclick = () => { const [ja, zh] = SOS_PHRASES[+b.dataset.phr]; showBig(`<div class="jp">${esc(ja)}</div><div class="zh">（${esc(zh)}）</div><div class="tip">點一下關閉</div>`); });
      sh.querySelectorAll('[data-ho]').forEach(b => b.onclick = () => showHotel(b.dataset.ho));
      sh.querySelectorAll('[data-medshow]').forEach(b => b.onclick = () => showMed(b.dataset.medshow));
      sh.querySelectorAll('[data-medit]').forEach(b => b.onclick = () => editMed(b.dataset.medit));
      sh.querySelectorAll('[data-ph]').forEach(b => b.onclick = () => editPhone(b.dataset.ph));
      $('#addPh', sh).onclick = () => editPhone(null);
    });
  }

  // ════════ 說日文（萬用「給店員看」）════════
  const SAY_PRESETS = [
    ['點餐', [
      ['兩位，沒有預約。', '二人です。予約はしていません。', 'ふたりです。よやくはしていません。'],
      ['有中文菜單嗎？', '中国語のメニューはありますか？', 'ちゅうごくごの めにゅーは ありますか？'],
      ['推薦哪一個？', 'おすすめはどれですか？', 'おすすめは どれですか？'],
      ['請不要加冰塊。', '氷なしでお願いします。', 'こおりなしで おねがいします。'],
      ['我們要外帶。', '持ち帰りでお願いします。', 'もちかえりで おねがいします。'],
      ['麻煩結帳。', 'お会計お願いします。', 'おかいけい おねがいします。'],
    ]],
    ['購物', [
      ['可以刷卡嗎？', 'カードで払えますか？', 'かーどで はらえますか？'],
      ['這個價格含稅嗎？', 'この値段は税込みですか？', 'この ねだんは ぜいこみですか？'],
      ['可以免稅嗎？我有帶護照。', '免税できますか？パスポートはあります。', 'めんぜい できますか？ ぱすぽーとは あります。'],
      ['這兩個可以分開包嗎？', 'これ、別々に包んでもらえますか？', 'これ、べつべつに つつんで もらえますか？'],
      ['不用袋子，謝謝。', '袋は大丈夫です。', 'ふくろは だいじょうぶです。'],
      ['請給我收據。', 'レシートをください。', 'れしーとを ください。'],
    ]],
    ['問路與其他', [
      ['請問廁所在哪裡？', 'トイレはどこですか？', 'といれは どこですか？'],
      ['這附近有投幣置物櫃嗎？', 'この近くにコインロッカーはありますか？', 'この ちかくに こいんろっかーは ありますか？'],
      ['可以幫我們拍照嗎？', '写真を撮っていただけますか？', 'しゃしんを とって いただけますか？'],
      ['我想去這裡。', 'ここに行きたいです。', 'ここに いきたいです。'],
    ]],
  ];
  const SAY_SCHEMA = { type: 'object', additionalProperties: false, required: ['ja', 'reading', 'back'], properties: { ja: { type: 'string' }, reading: { type: 'string' }, back: { type: 'string' } } };
  function showSay(zh, ja, reading) {
    showBig(`<div class="jp">${esc(ja)}</div>${reading ? `<div class="say-read">${esc(reading)}</div>` : ''}<div class="zh">（${esc(zh)}）</div><div class="tip">點一下關閉</div>`);
  }
  function openSay() {
    const saved = list(S().phrases).sort((a, b) => (b.ts || 0) - (a.ts || 0));
    let cur = null;
    openSheet(head('說日文', '打中文翻成有禮貌的日文，全螢幕給對方看') + `
      <form class="form say-form" id="f">
        <textarea name="zh" rows="2" placeholder="例如：可以幫我把這兩個分開結帳嗎？"></textarea>
        <button class="btn red block">翻成日文</button>
      </form>
      <div class="ai-status" id="aiSt" hidden></div>
      <div id="sayOut"></div>
      ${saved.length ? `<div class="section-title"><h2>我們存的</h2><span class="aside">沒網路也能看</span></div>
      <div class="sos-phrases">${saved.map(x => `<div class="say-saved"><button data-sv="${esc(x.id)}"><span class="ja">${esc(x.ja)}</span><span>${esc(x.zh)}</span></button><button class="link-btn" data-sdel="${esc(x.id)}" aria-label="刪除">✕</button></div>`).join('')}</div>` : ''}
      ${SAY_PRESETS.map(([g, arr], gi) => `<div class="section-title"><h2>${esc(g)}</h2></div>
      <div class="sos-phrases">${arr.map((p, i) => `<button data-pre="${gi}-${i}"><span class="ja">${esc(p[1])}</span><span>${esc(p[0])}</span></button>`).join('')}</div>`).join('')}
    `, sh => {
      const f = $('#f', sh), out = $('#sayOut', sh), st = $('#aiSt', sh);
      const drawOut = () => {
        out.innerHTML = cur ? `<div class="card say-res"><div class="say-ja">${esc(cur.ja)}</div><div class="say-read">${esc(cur.reading)}</div><div class="say-back">意思：${esc(cur.back)}</div>
          <div class="btn-row"><button class="btn red" id="sayBig">全螢幕給對方看</button><button class="btn ghost" id="saySave">存起來</button></div></div>` : '';
        if (!cur) return;
        $('#sayBig', out).onclick = () => showSay(cur.zh, cur.ja, cur.reading);
        $('#saySave', out).onclick = () => { store.add('phrases', { zh: cur.zh, ja: cur.ja, reading: cur.reading, by: me() || null, ts: Date.now() }); toast('存好了，沒網路也能看'); openSay(); };
      };
      f.onsubmit = async e => {
        e.preventDefault();
        const zh = f.zh.value.trim(); if (!zh) return;
        st.hidden = false; st.textContent = '⏳ 翻譯中…'; cur = null; drawOut();
        try {
          const r = await askClaude(null, `把下面這句中文翻成日本人在店裡、路上聽了會覺得自然又有禮貌的日文（です・ます體，簡短）。
- ja：日文句子
- reading：整句的平假名讀音，詞和詞之間空一格，方便照著唸
- back：把你的日文翻回繁體中文，讓我確認意思沒跑掉
中文：${zh}`, SAY_SCHEMA);
          if (!document.body.contains(f)) return;
          cur = { zh, ja: r.ja, reading: r.reading, back: r.back }; st.hidden = true; drawOut();
        } catch (err) { st.textContent = '⚠️ ' + err.message; }
      };
      sh.querySelectorAll('[data-pre]').forEach(b => b.onclick = () => { const [gi, i] = b.dataset.pre.split('-').map(Number); const p = SAY_PRESETS[gi][1][i]; showSay(p[0], p[1], p[2]); });
      sh.querySelectorAll('[data-sv]').forEach(b => b.onclick = () => { const x = (S().phrases || {})[b.dataset.sv]; if (x) showSay(x.zh, x.ja, x.reading); });
      sh.querySelectorAll('[data-sdel]').forEach(b => b.onclick = () => { if (confirm('刪除這句？')) { undoable('已刪除這句', [['phrases/' + b.dataset.sdel, null]]); openSay(); } });
    });
  }

  // 全螢幕大字（點一下關閉）
  function showBig(html, cls) {
    const el = $('#showStaff');
    el.className = 'show-staff' + (cls ? ' ' + cls : '');
    el.innerHTML = html;
    el.hidden = false;
    el.onclick = () => { el.hidden = true; el.className = 'show-staff'; };
  }

  function showHotel(id) {
    const h = (S().tickets || {})[id]; if (!h) return;
    const addr = fieldOf(h, /地址/), tel = fieldOf(h, /電話$/);
    showBig(`<div class="ask">ここまでお願いします</div>
      <div class="zh">（請載我到這裡）</div>
      <div class="sos-addr">${esc(h.title)}</div>
      ${addr ? `<div class="jp sos-addr-jp">${esc(addr)}</div>` : ''}
      ${tel ? `<div class="sos-hotel-tel">☎ ${esc(tel)}</div>` : ''}
      <div class="tip">點一下關閉</div>`);
  }

  function showMed(p) {
    const m = (SOS().people || {})[p] || {};
    const rows = MED_FIELDS.filter(([k]) => m[k] || m[k + 'Ja']).map(([k, zh, ja]) =>
      `<div class="med-row"><div class="k">${esc(ja)}<small>${esc(zh)}</small></div><div class="v">${esc(m[k + 'Ja'] || m[k])}${m[k + 'Ja'] && m[k + 'Ja'] !== m[k] ? `<small>${esc(m[k])}</small>` : ''}</div></div>`).join('');
    showBig(`<div class="med-card">
      <div class="med-title">医療情報<small>醫療資料</small></div>
      <div class="med-lead">台湾から来た旅行者です。日本語が話せません。<small>我是台灣來的旅客，不會說日文。</small></div>
      ${rows}
      <div class="tip-in">點一下關閉</div></div>`, 'med-mode');
  }

  function editMed(p) {
    const m = (SOS().people || {})[p] || {};
    const needJa = ['allergy', 'meds', 'cond'];
    openSheet(head(p + ' 的醫療卡', '存在你們兩人的行程資料裡，不會放到公開網站') + `<form class="form" id="f">
      ${MED_FIELDS.map(([k, zh, , ph]) => `<label>${esc(zh)}<input name="${k}" value="${esc(m[k] || '')}" placeholder="${esc(ph)}" ${k === 'nameEn' ? 'autocapitalize="characters"' : ''} ${k === 'insTel' ? 'inputmode="tel"' : ''}></label>
        ${needJa.includes(k) ? `<label class="ja-field">↳ 日文 <span class="hint">給醫護人員看的，可按下方自動翻譯</span><input name="${k}Ja" value="${esc(m[k + 'Ja'] || '')}"></label>` : ''}`).join('')}
      <div class="ai-status" id="aiSt" hidden></div>
      <button type="button" class="btn soft block" id="tr">自動翻成日文（要網路）</button>
      <div class="btn-row"><button class="btn red">儲存</button></div>
    </form>`, sh => {
      const f = $('#f', sh);
      $('#tr', sh).onclick = async () => {
        const src = {}; needJa.forEach(k => { if (f[k].value.trim()) src[k] = f[k].value.trim(); });
        if (!Object.keys(src).length) { toast('先填過敏、用藥或病史'); return; }
        const st = $('#aiSt', sh); st.hidden = false; st.textContent = '⏳ 翻譯中…';
        try {
          const r = await askClaude(null, `把下面這些醫療資訊翻成日本醫護人員看得懂的日文（用日本常用的醫學名稱，簡短，不加說明）。「無」翻成「なし」。\n${JSON.stringify(src)}`,
            { type: 'object', properties: Object.fromEntries(needJa.map(k => [k, { type: 'string' }])), required: needJa, additionalProperties: false });
          needJa.forEach(k => { if (src[k] && r[k]) f[k + 'Ja'].value = r[k]; });
          st.textContent = '翻好了，看一下沒問題就儲存';
        } catch (e) { st.textContent = e.message; }
      };
      f.onsubmit = e => {
        e.preventDefault();
        const data = {};
        MED_FIELDS.forEach(([k]) => { const v = f[k].value.trim(); if (v) data[k] = v; });
        needJa.forEach(k => { const v = f[k + 'Ja'].value.trim(); if (v && data[k]) data[k + 'Ja'] = v; });
        store.set('sos/people/' + p, Object.keys(data).length ? data : null);
        toast('已儲存'); openSos();
      };
    });
  }

  function editPhone(id) {
    const c = id ? (SOS().phones || {})[id] || {} : {};
    openSheet(head(id ? '修改電話' : '加電話') + `<form class="form" id="f">
      <label>名稱<input name="name" value="${esc(c.name || '')}" placeholder="例：國泰信用卡掛失" required></label>
      <label>電話 <span class="hint">從日本撥打的號碼，例如 +886-2-1234-5678</span><input name="tel" inputmode="tel" value="${esc(c.tel || '')}" required></label>
      <label>備註<input name="note" value="${esc(c.note || '')}" placeholder="例：卡片背面也有"></label>
      <div class="btn-row">${id ? '<button type="button" class="btn danger" id="del">刪除</button>' : ''}<button class="btn red">儲存</button></div>
    </form>`, sh => {
      const f = $('#f', sh);
      f.onsubmit = e => {
        e.preventDefault();
        const data = { name: f.name.value.trim(), tel: f.tel.value.trim(), note: f.note.value.trim() || null, order: c.order || Date.now() };
        if (id) store.set('sos/phones/' + id, data); else store.add('sos/phones', data);
        toast('已儲存'); openSos();
      };
      const del = $('#del', sh);
      if (del) del.onclick = () => { if (confirm('刪除這支電話？')) { undoable('已刪除電話', [['sos/phones/' + id, null]]); openSos(); } };
    });
  }

  // ════════ 設定、身分、加入 ════════
  function pickMe(force) {
    if (me() && !force) return;
    openSheet(head('你是誰？', '用來記錄誰按的愛心、誰買的東西') + `<div class="who">${people().map((p, i) => `<button data-p="${esc(p)}">${esc(p)}<small>${i === 0 ? '' : ''}</small></button>`).join('')}</div>`, sh => {
      sh.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { localStorage.setItem(ME_KEY, b.dataset.p); closeSheet(); renderAll(); });
    });
  }

  function openSettings() {
    const link = store.key ? store.joinLink() : '';
    openSheet(head('設定') + `
      <div class="settings-list">
        <div class="row"><span>我是</span><button class="btn small soft" id="sw">${esc(me() || '未選')}・切換</button></div>
        <div class="row"><span>匯率</span><span class="v">${rate ? `1 日圓 ≈ ${rate.toFixed(4)} 台幣` : '讀取中'}<br><small>${esc(localStorage.getItem(RATE_KEY + '-date') || '')}</small></span></div>
        <div class="row"><span>同步</span><span class="v">${store.mode === 'local' ? '本機預覽' : store.online ? '已連線' : '離線（恢復網路後自動同步）'}</span></div>
        <div class="row"><span>版本</span><span class="v">${esc(window.TRIP_APP_VERSION)}</span></div>
      </div>
      <h3 style="font-size:17px;margin-top:18px">拍照辨識金鑰</h3>
      <div class="sub">拍收據自動填金額、「實際要付多少」相機要用。金鑰只存在這支手機，不會上傳到資料庫或 GitHub；兩支手機要各貼一次。</div>
      <form id="keyForm" class="form" style="margin-top:0"><input name="k" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="${aiKey() ? '已設定（貼上新的會取代）' : 'sk-ant-…'}">
        <div class="btn-row"><button class="btn soft">儲存</button>${aiKey() ? '<button type="button" class="btn ghost" id="keyDel">刪除</button>' : ''}</div></form>
      ${link ? `<h3 style="font-size:17px;margin-top:18px">分享給旅伴</h3>
      <div class="sub">把這個連結傳給對方，用 Safari 打開，就會看到同一份行程。連結就是鑰匙，不要傳給別人。</div>
      <div class="code-box">${esc(link)}</div>
      <button class="btn soft block" id="copyLink">複製連結</button>` : ''}
      <h3 style="font-size:17px;margin-top:18px">加到主畫面</h3>
      <div class="sub">用 Safari 打開 → 按下方「分享」→「加入主畫面」。之後從主畫面圖示打開，就像 App 一樣全螢幕。</div>
      ${store.canImport ? `<h3 style="font-size:17px;margin-top:18px">電腦預覽工具</h3>
      <div class="sub">把 seed.local.json 寫進雲端，產生一個行程代碼。</div>
      <button class="btn ghost block" id="imp">匯入到雲端</button>` : ''}
    `, sh => {
      $('#sw', sh).onclick = () => pickMe(true);
      const kf = $('#keyForm', sh);
      kf.onsubmit = e => {
        e.preventDefault(); const v = kf.k.value.trim();
        if (!/^sk-ant-/.test(v)) { toast('金鑰應該是 sk-ant- 開頭'); return; }
        localStorage.setItem(AI_KEY, v); kf.k.value = ''; toast('已存在這支手機'); openSettings();
      };
      const kd = $('#keyDel', sh); if (kd) kd.onclick = () => { if (confirm('從這支手機刪除金鑰？')) { localStorage.removeItem(AI_KEY); openSettings(); } };
      const cl = $('#copyLink', sh); if (cl) cl.onclick = () => copy(link);
      const imp = $('#imp', sh);
      if (imp) imp.onclick = async () => {
        const k = prompt('行程代碼（留空會自動產生）') || (crypto.getRandomValues(new Uint32Array(4)).reduce((s, n) => s + n.toString(36), '') + 'trip').slice(0, 26);
        try { await store.importToCloud(k); alert('完成！行程代碼：' + k); store.setKey(k); }
        catch (e) { alert('匯入失敗：' + e.message); }
      };
    });
  }

  function renderJoin() {
    $('#view-plan').innerHTML = `<div class="join">
      <div class="mark">旅</div>
      <h2>京阪行</h2>
      <p>請用旅伴傳給你的連結打開，<br>或貼上行程代碼。</p>
      <form id="join"><input name="k" placeholder="行程代碼" autocomplete="off" autocapitalize="off"><button class="btn red block">加入行程</button></form>
    </div>`;
    $('#join').onsubmit = e => {
      e.preventDefault();
      let v = e.target.k.value.trim();
      const m = v.match(/k=([a-z0-9-]{20,48})/i); if (m) v = m[1];
      if (!/^[a-z0-9-]{20,48}$/i.test(v)) { toast('代碼格式不對'); return; }
      store.setKey(v);
    };
  }

  // ── 匯率（每天抓一次，失敗就用上次的）──
  async function loadRate() {
    const today = todayStr();
    const cached = Number(localStorage.getItem(RATE_KEY));
    if (cached) rate = cached;
    if (localStorage.getItem(RATE_KEY + '-date') === today && cached) return;
    try {
      const r = await fetch('https://open.er-api.com/v6/latest/JPY');
      const j = await r.json();
      if (j && j.rates && j.rates.TWD) {
        rate = j.rates.TWD;
        localStorage.setItem(RATE_KEY, String(rate));
        localStorage.setItem(RATE_KEY + '-date', today);
        renderAll();
      }
    } catch (e) { /* 沒網路就用舊匯率 */ }
  }

  // ── 分頁切換 ──
  function setView(v) {
    view = v;
    document.querySelectorAll('.tab[data-view]').forEach(t => t.setAttribute('aria-current', t.dataset.view === v ? 'page' : 'false'));
    document.querySelectorAll('.view').forEach(s => { s.hidden = s.id !== 'view-' + v; });
    renderFab(); renderView(); window.scrollTo(0, 0);
    const fab = $('#fab'); if (fab) fab.classList.remove('away');
  }
  function renderFab() {
    let fab = $('#fab');
    if (!fab) { fab = document.createElement('button'); fab.id = 'fab'; fab.className = 'fab'; fab.textContent = '＋'; document.body.appendChild(fab); }
    fab.hidden = store.mode === 'nokey';
    fab.setAttribute('aria-label', { plan: '新增行程', tickets: '新增票券', money: '記一筆', shop: '新增想買的東西' }[view]);
    fab.onclick = () => view === 'plan' ? editEvent(null, selectedDay) : view === 'tickets' ? editTicket(null) : view === 'money' ? editExpense(null) : editItem(null);
  }
  function renderView() {
    if (store.mode === 'nokey') { renderJoin(); return; }
    if (view === 'plan') renderPlan(); else if (view === 'tickets') renderTickets(); else if (view === 'money') renderMoney(); else renderShop();
  }
  function renderAll() {
    renderTop(); renderFab();
    $('#tabs').hidden = store.mode === 'nokey';
    // 面板開著時不重畫背景以外的東西，避免打字被打斷
    renderView();
  }

  document.querySelectorAll('.tab[data-view]').forEach(t => t.onclick = () => setView(t.dataset.view));
  $('#settingsBtn').onclick = openSettings;
  $('#sosBtn').onclick = openSos;
  $('#sayBtn').onclick = openSay;
  // 往下滑時把右下角＋收起來，不擋內容；往上滑或到頂端再出現
  let lastY = 0;
  window.addEventListener('scroll', () => {
    const y = window.scrollY, fab = $('#fab'); if (!fab) return;
    if (y < 80 || y < lastY - 6) fab.classList.remove('away');
    else if (y > lastY + 6) fab.classList.add('away');
    lastY = y;
  }, { passive: true });
  $('#meBtn').onclick = () => pickMe(true);
  window.addEventListener('store-error', () => toast('同步失敗，請檢查網路'));
  window.addEventListener('hashchange', () => { if (/k=/.test(location.hash) && !location.hash.includes(store.key || '@')) location.reload(); });
  // 從背景切回來：離開超過 2 小時或日期已經換了，就回到「行程」分頁的今天
  // （iPhone 主畫面打開常常直接回到上次畫面，不會重新載入）
  const AWAY_MS = 2 * 60 * 60000;
  let hiddenAt = null, hiddenDay = null;
  function backToToday() {
    if (hiddenAt == null) return;
    const away = Date.now() - hiddenAt, dayChanged = todayStr() !== hiddenDay;
    hiddenAt = null;
    if (!(away >= AWAY_MS || dayChanged)) return;
    if (!$('#sheetWrap').hidden || !$('#showStaff').hidden || !$('#viewer').hidden) return;   // 正在填表單或看東西，不打斷
    if (store.mode === 'nokey') return;
    selectedDay = null;
    if (view !== 'plan') setView('plan'); else { renderAll(); window.scrollTo(0, 0); }
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); hiddenDay = todayStr(); }
    else { backToToday(); loadWeather(); }
  });
  window.addEventListener('pageshow', e => { if (e.persisted) backToToday(); });

  // 每分鐘更新「下一個行程」倒數
  setInterval(() => { if (view === 'plan' && $('#sheetWrap').hidden) renderPlan(); renderTop(); }, 60000);

  store.on(() => {
    renderAll();
    if (store.mode !== 'nokey' && (S().meta || store.mode === 'local')) pickMe(false);
  });
  store.init();
  loadRate();
  loadWeather();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => { });
  }
})();
