// 京阪行：行程、票券夾、記帳、購物清單
(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  const ME_KEY = 'trip-me';
  const RATE_KEY = 'trip-rate';
  const TYPE_ICON = { flight: '✈️', train: '🚄', hotel: '🏨', activity: '🎟️', other: '📄' };
  const TYPE_NAME = { flight: '機票', train: '交通', hotel: '住宿', activity: '門票與活動', other: '其他' };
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

  function toast(msg) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast._t); toast._t = setTimeout(() => { t.hidden = true; }, 2200);
  }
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
      html += `<div class="section-title"><h2>出發前待辦</h2><span class="aside">${done} / ${todos.length}</span></div>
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
    const isToday = selectedDay === t; const nm = nowMin();
    const nextId = isToday ? (evs.find(e => toMin(e.time) != null && toMin(e.time) >= nm) || {}).id : null;
    html += evs.length ? `<div class="timeline">${evs.map(e => {
      const tm = toMin(e.time);
      const past = selectedDay < t || (isToday && tm != null && (toMin(e.end) || tm) < nm && e.id !== nextId);
      const tk = e.ticket && (S().tickets || {})[e.ticket];
      return `<div class="ev ${past ? 'past' : ''} ${e.id === nextId ? 'now' : ''}">
        <div class="time">${e.time ? esc(e.time) : '—'}${e.end ? `<small>～${esc(e.end)}</small>` : ''}</div>
        <div class="rail"></div>
        <div class="body card" data-ev="${esc(e.id)}" role="button" tabindex="0">
          <div class="title">${esc(e.title)}</div>
          ${e.note ? `<div class="note">${esc(e.note)}</div>` : ''}
          ${(e.place || tk || e.link) ? `<div class="meta">
            ${e.place ? `<a class="tag" href="${esc(mapUrl(e.map || e.place))}" target="_blank" rel="noopener" data-stop>${ICON.pin}<span>${esc(e.place)}</span></a>` : ''}
            ${tk ? `<button class="tag red" data-ticket="${esc(e.ticket)}" data-stop>${ICON.ticket}<span>${esc(tk.title)}</span></button>` : ''}
            ${e.link ? `<a class="tag gold" href="${esc(e.link)}" target="_blank" rel="noopener" data-stop>${ICON.link}<span>${esc(e.linkLabel || '相關連結')}</span></a>` : ''}
          </div>` : ''}
        </div></div>`;
    }).join('')}</div>` : '<div class="empty card">這天還沒有安排，按右下角 ＋ 新增</div>';

    el.innerHTML = html;
    const sel = el.querySelector('.day[aria-pressed="true"]'), row = $('#daysRow', el);
    if (sel && row) row.scrollLeft = sel.offsetLeft - row.clientWidth / 2 + sel.offsetWidth / 2;

    el.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { selectedDay = b.dataset.day; renderPlan(); });
    el.querySelectorAll('[data-ev]').forEach(b => b.onclick = ev => { if (ev.target.closest('[data-stop]')) return; editEvent(b.dataset.ev); });
    el.querySelectorAll('[data-ticket]').forEach(b => b.onclick = ev => { ev.stopPropagation(); showTicket(b.dataset.ticket); });
    el.querySelectorAll('[data-todo]').forEach(b => b.onclick = () => {
      const x = S().todos[b.dataset.todo]; store.set(`todos/${b.dataset.todo}/done`, !x.done);
    });
    el.querySelectorAll('[data-todo-edit]').forEach(b => b.onclick = () => editTodo(b.dataset.todoEdit));
    const ta = $('#todoAdd', el);
    if (ta) ta.onsubmit = e => {
      e.preventDefault(); const v = ta.t.value.trim(); if (!v) return;
      store.add('todos', { text: v, done: false, order: Date.now() });
    };
    $('#dayEdit', el).onclick = () => editDay(selectedDay);
  }

  function editTodo(id) {
    const x = (S().todos || {})[id]; if (!x) return;
    openSheet(head('編輯待辦') + `<form class="form" id="f">
      <label>內容<input name="text" value="${esc(x.text)}" required></label>
      <label>補充說明<textarea name="note">${esc(x.note || '')}</textarea></label>
      <div class="btn-row"><button type="button" class="btn danger" id="del">刪除</button><button class="btn red">儲存</button></div></form>`, sh => {
      const f = $('#f', sh);
      f.onsubmit = e => { e.preventDefault(); store.update('todos/' + id, { text: f.text.value.trim(), note: f.note.value.trim() || null }); closeSheet(); };
      $('#del', sh).onclick = () => { if (confirm('刪除這個待辦？')) { store.remove('todos/' + id); closeSheet(); } };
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
      <div class="btn-row">${id ? '<button type="button" class="btn danger" id="del">刪除</button>' : ''}<button class="btn red">儲存</button></div>
    </form>`, sh => {
      const f = $('#f', sh);
      f.onsubmit = ev => {
        ev.preventDefault();
        const v = k => (f[k].value || '').trim() || null;
        const data = { title: v('title'), date: f.date.value, time: v('time'), end: v('end'), place: v('place'), map: v('map'), note: v('note'), ticket: v('ticket'), link: v('link'), linkLabel: v('linkLabel'), order: e.order || Date.now() };
        if (id) store.set('events/' + id, data); else store.add('events', data);
        selectedDay = data.date; closeSheet();
      };
      const del = $('#del', sh);
      if (del) del.onclick = () => { if (confirm('刪除這個行程？')) { store.remove('events/' + id); closeSheet(); } };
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
      if (del) del.onclick = () => { if (confirm('刪除這張票券？')) { store.remove('tickets/' + id); closeSheet(); } };
    });
  }

  // ════════ 購物 ════════
  function renderShop() {
    const el = $('#view-shop');
    const all = list(S().shopping).sort((a, b) => (a.order || 0) - (b.order || 0));
    const todo = all.filter(x => !x.bought), done = all.filter(x => x.bought);
    const spent = done.reduce((s, x) => s + (Number(x.price) || 0), 0);
    const cats = ['全部', ...new Set(all.map(x => x.cat || '其他'))];
    if (!cats.includes(shopCat)) shopCat = '全部';
    let items = shopFilter === 'todo' ? todo : shopFilter === 'done' ? done : all;
    if (shopCat !== '全部') items = items.filter(x => (x.cat || '其他') === shopCat);

    el.innerHTML = `
      <div class="quick-row"><button class="quick" id="qCam">📷<span>實際要付多少</span></button></div>
      <div class="shop-summary">
        <div class="card stat"><div class="n">${todo.length}</div><div class="l">還沒買</div></div>
        <div class="card stat"><div class="n">${done.length}</div><div class="l">已買</div></div>
        <div class="card stat"><div class="n" style="font-size:20px;line-height:1.5">${spent ? yen(spent) : '—'}</div><div class="l">${spent && rate ? twd(spent) : '已買金額'}</div></div>
      </div>
      <div class="chips">
        ${[['todo', '還沒買'], ['done', '已買'], ['all', '全部']].map(([k, n]) => `<button class="chip" data-f="${k}" aria-pressed="${shopFilter === k}">${n}</button>`).join('')}
        <span style="width:1px;background:var(--line);flex:none;margin:4px 2px"></span>
        ${cats.map(c => `<button class="chip" data-c="${esc(c)}" aria-pressed="${shopCat === c}">${esc(c)}</button>`).join('')}
      </div>
      ${items.length ? `<div class="shop-grid">${items.map(x => {
        const likes = x.likes || {};
        return `<div class="card item ${x.bought ? 'bought' : ''}" data-item="${esc(x.id)}" role="button" tabindex="0">
          ${x.bought ? `<span class="badge">已買${x.boughtBy ? '・' + esc(x.boughtBy) : ''}</span>` : ''}
          <div class="pic">${x.img ? `<img src="${esc(x.img)}" alt="" loading="lazy">` : (CAT_ICON[x.cat] || '🛍️')}</div>
          <div class="info">
            <div class="cat">${esc(x.cat || '其他')}${x.where ? '・' + esc(x.where) : ''}</div>
            <div class="name">${esc(x.name)}</div>
            ${x.jp ? `<div class="jp">${esc(x.jp)}</div>` : ''}
            <div class="row">
              <div class="hearts">${people().map(p => `<button class="heart ${likes[p] ? 'on' : ''}" data-like="${esc(x.id)}" data-p="${esc(p)}">${likes[p] ? '♥' : '♡'}${esc(p)}</button>`).join('')}</div>
              <button class="buy-btn ${x.bought ? 'done' : ''}" data-buy="${esc(x.id)}" aria-label="標記已買">${x.bought ? ICON.check : ''}</button>
            </div>
          </div></div>`;
      }).join('')}</div>` : `<div class="empty">${shopFilter === 'done' ? '還沒有買任何東西' : '清單是空的，按右下角 ＋ 新增'}</div>`}`;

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
      if (confirm(`把「${x.name}」改回還沒買？${linked ? '（記帳裡的那筆也會一起刪掉）' : ''}`)) {
        if (linked) { store.remove('expenses/' + x.expense); if (linked.img) store.removeImg(x.expense).catch(() => { }); }
        store.update('shopping/' + id, { bought: false, price: null, boughtBy: null, boughtAt: null, boughtWhere: null, expense: null });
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
        <div class="two">
          <div><div class="pick-label">誰付的</div>${pick('payer', payerOpts(), me() || people()[0])}</div>
          <div><div class="pick-label">算誰的</div>${pick('split', splitOpts(), defSplit)}</div>
        </div>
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
            pay: f.pay.value, payer: f.payer.value, split: f.split.value || null, shop: id, by: me() || null, ts: Date.now(),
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
      if (del) del.onclick = () => { if (confirm(`刪除「${x.name}」？`)) { store.remove('shopping/' + id); closeSheet(); } };
    });
  }

  // ════════ 記帳 ════════
  const EXP_CATS = ['飲食', '住宿', '交通', '門票', '購物', '免稅購物', '扭蛋與小物', '其他'];
  const EXP_ICON = { 飲食: '🍜', 住宿: '🏨', 交通: '🚃', 門票: '🎟️', 購物: '🛍️', 免稅購物: '🧾', 扭蛋與小物: '🎰', 其他: '📦' };
  const PAY = { cash: '現金', card: '信用卡', ic: '交通卡', qr: '掃碼支付' };
  const FUND = '共同基金';
  const EXIT_CHECK = [
    '免稅品和收據放在好拿的地方，不能拆、不能用、不能送人',
    '託運行李前，先到海關的免稅機台掃護照（或 Visit Japan Web 的條碼）',
    '看到綠燈才去託運行李；紅燈就帶著商品到海關櫃台',
    '退稅入帳後，回來這裡填「實際退到多少」',
  ];
  let moneyTab = 'list', moneyDay = 'all', moneyCur = 'jpy', showDiff = false;

  const M = () => S().money || {};
  const ntd = n => 'NT$' + Math.round(n).toLocaleString('zh-TW');
  const fundOn = () => !!(M().fund && M().fund.on);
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

  // 每個人「付了多少」減「該負擔多少」；正數代表別人欠他
  function balances() {
    const ps = people(), bal = {}, paid = {}, own = {};
    ps.forEach(p => { bal[p] = 0; paid[p] = 0; own[p] = 0; });
    const f = M().fund || {}; const fin = ps.map(p => Number(f[p]) || 0); const ftotal = fin.reduce((a, b) => a + b, 0);
    let fundUsed = 0;
    list(S().expenses).forEach(e => {
      const amt = Number(e.amount) || 0;
      if (e.kind === 'settle') { if (e.from in bal) bal[e.from] += amt; if (e.to in bal) bal[e.to] -= amt; return; }
      if (e.payer === FUND) { fundUsed += amt; ps.forEach((p, i) => { const s = ftotal ? amt * fin[i] / ftotal : amt / ps.length; bal[p] += s; }); }
      else if (e.payer in bal) { bal[e.payer] += amt; paid[e.payer] += amt; }
      if (e.split && e.split in bal) { bal[e.split] -= amt; own[e.split] += amt; }
      else ps.forEach(p => { bal[p] -= amt / ps.length; own[p] += amt / ps.length; });
    });
    return { bal, paid, own, ftotal, fundUsed };
  }

  function renderMoney() {
    const el = $('#view-money');
    const seg = `<div class="seg">${[['list', '花費'], ['settle', '分帳'], ['tax', '退稅']].map(([k, n]) => `<button data-mt="${k}" aria-pressed="${moneyTab === k}">${n}</button>`).join('')}</div>`;
    const body = moneyTab === 'list' ? moneyList() : moneyTab === 'settle' ? moneySettle() : moneyTax();
    const quick = `<div class="quick-row"><button class="quick" id="qSnap">🧾<span>拍收據記帳</span></button><button class="quick" id="qCam">📷<span>實際要付多少</span></button></div>`;
    el.innerHTML = quick + seg + body.html;
    $('#qSnap', el).onclick = () => editExpense(null, null, { snap: true });
    $('#qCam', el).onclick = () => openPriceCam(true);
    el.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => { moneyTab = b.dataset.mt; showDiff = false; renderMoney(); });
    el.querySelectorAll('[data-exp]').forEach(b => b.onclick = () => editExpense(b.dataset.exp));
    el.querySelectorAll('[data-mset]').forEach(b => b.onclick = editMoneySettings);
    if (body.bind) body.bind(el);
  }

  function moneyList() {
    const exps = allExp().sort(byTime);
    const dates = [...new Set(exps.map(e => e.date).filter(Boolean))].sort();
    if (moneyDay !== 'all' && !dates.includes(moneyDay)) moneyDay = 'all';
    const shown = moneyDay === 'all' ? exps : exps.filter(e => e.date === moneyDay);
    if (!exps.length) return { html: `<div class="empty card" style="margin-top:12px">還沒有記帳<br><br>按右下角 ＋ 記第一筆<br><small>沒收據的（寺廟、攤販、食券機、置物櫃）也可以直接記</small></div>
      <button class="btn ghost block" data-mset style="margin-top:12px">設定換匯匯率、刷卡手續費、共同基金</button>` };

    const sumJ = shown.reduce((s, e) => s + (Number(e.amount) || 0), 0);
    const tws = shown.map(twdOf); const sumT = tws.every(Boolean) ? tws.reduce((s, t) => s + t.v, 0) : null;
    const anyEst = tws.some(t => t && t.est);
    const val = e => moneyCur === 'jpy' ? (Number(e.amount) || 0) : ((twdOf(e) || { v: 0 }).v);
    const fmt = n => moneyCur === 'jpy' ? yen(Math.round(n)) : ntd(n);
    const cats = EXP_CATS.map(c => ({ c, v: shown.filter(e => (e.cat || '其他') === c).reduce((s, e) => s + val(e), 0) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
    const max = Math.max(1, ...cats.map(x => x.v));
    const t = jstNow().date;
    const todaySum = exps.filter(e => e.date === t).reduce((s, e) => s + (Number(e.amount) || 0), 0);

    let html = `<div class="chips" style="margin-top:12px"><button class="chip" data-md="all" aria-pressed="${moneyDay === 'all'}">全部</button>${dates.map(d => `<button class="chip" data-md="${d}" aria-pressed="${moneyDay === d}">${dayLabel(d)}</button>`).join('')}</div>
      <div class="hero money-hero">
        <div class="label">${moneyDay === 'all' ? '這趟總共花了' : dayLabel(moneyDay) + ' 花了'}</div>
        <div class="big">${yen(sumJ)}</div>
        <div class="small">${sumT != null ? (anyEst ? '約 ' : '') + ntd(sumT) : '台幣要等匯率載入'}・${shown.length} 筆${moneyDay === 'all' && todaySum ? `・今天 ${yen(todaySum)}` : ''}</div>
      </div>
      <div class="section-title"><h2>花在哪裡</h2><div class="mini-seg">${[['jpy', '日幣'], ['twd', '台幣']].map(([k, n]) => `<button data-cur="${k}" aria-pressed="${moneyCur === k}">${n}</button>`).join('')}</div></div>
      <div class="card bars">${cats.map(x => `<div class="bar-row">
        <div class="bl">${EXP_ICON[x.c] || ''} ${esc(x.c)}</div>
        <div class="bt"><div class="bf" style="width:${Math.max(2, x.v / max * 100).toFixed(1)}%"></div></div>
        <div class="bv">${fmt(x.v)}</div></div>`).join('')}</div>
      <div class="section-title"><h2>明細</h2><button class="aside link-btn" data-mset>匯率設定</button></div>`;

    const byDate = {};
    shown.forEach(e => { (byDate[e.date || ''] = byDate[e.date || ''] || []).push(e); });
    html += Object.keys(byDate).sort().reverse().map(d => {
      const items = byDate[d];
      const dj = items.reduce((s, e) => s + (Number(e.amount) || 0), 0);
      return `<div class="exp-day"><span>${d ? dayLabel(d) : '沒有日期'}</span><span>${yen(dj)}</span></div>
        <div class="card exp-list">${items.map(expRow).join('')}</div>`;
    }).join('');

    return {
      html, bind: el => {
        el.querySelectorAll('[data-md]').forEach(b => b.onclick = () => { moneyDay = b.dataset.md; renderMoney(); });
        el.querySelectorAll('[data-cur]').forEach(b => b.onclick = () => { moneyCur = b.dataset.cur; renderMoney(); });
      }
    };
  }

  function expRow(e) {
    const who = e.payer === FUND ? '基金付' : `${esc(e.payer || '')}付`;
    const whose = e.split ? `・${esc(e.split)}的` : '';
    return `<button class="exp" data-exp="${esc(e.id)}">
      <div class="ico">${EXP_ICON[e.cat] || '📦'}</div>
      <div class="grow">
        <div class="t1">${esc(e.title || e.cat || '花費')}${e.img ? ' <span class="mini-tag">收據</span>' : ''}${e.tf ? ' <span class="mini-tag red">退稅</span>' : ''}</div>
        <div class="t2">${esc(e.time || '')} ${PAY[e.pay] || ''}・${who}${whose}</div>
      </div>
      <div class="amt"><div>${yen(Number(e.amount) || 0)}</div><small>${twdText(e)}</small></div>
    </button>`;
  }

  function moneySettle() {
    const ps = people(); const { bal, paid, own, ftotal, fundUsed } = balances();
    const [a, b] = ps;
    let html;
    let debt = null;
    if (bal[a] > 0.5) debt = { from: b, to: a, amt: Math.round(bal[a]) };
    else if (bal[b] > 0.5) debt = { from: a, to: b, amt: Math.round(bal[b]) };
    const cr = cashRate();
    // 用委婉的說法：不寫誰欠誰，改成「下一筆換誰請」；差額要點開才看得到
    html = `<div class="hero settle-hero">${debt ? `
        <div class="label">最近 ${esc(debt.to)} 先墊得比較多</div>
        <div class="big">下一筆換 ${esc(debt.from)} 請 ☕</div>
        ${showDiff ? `<div class="small">差額 ${yen(debt.amt)}${cr ? '・約 ' + ntd(debt.amt * cr) : ''}<br>接下來讓 ${esc(debt.from)} 多付幾筆，自然就打平了</div>`
          : `<button class="peek" id="peek">看差額</button>`}` : `
        <div class="label">我們的帳</div><div class="big">剛剛好 ✨</div><div class="small">兩個人付的差不多</div>`}
      </div>
      ${debt && showDiff ? `<button class="btn ghost block" id="settleBtn" style="margin-top:10px">已經補上了，記一筆</button>` : ''}
      <div class="section-title"><h2>兩人的花費</h2><span class="aside">日幣</span></div>
      <div class="card settle-table">
        <div class="st-row st-head"><span></span>${ps.map(p => `<span>${esc(p)}</span>`).join('')}</div>
        <div class="st-row"><span>先付的</span>${ps.map(p => `<span>${yen(Math.round(paid[p]))}</span>`).join('')}</div>
        <div class="st-row"><span>分到的</span>${ps.map(p => `<span>${yen(Math.round(own[p]))}</span>`).join('')}</div>
      </div>
      <div class="hint-text">「算誰的」選「兩人平分」的各算一半；選某個人的就算那個人的。</div>`;
    if (fundOn()) {
      const f = M().fund || {};
      html += `<div class="section-title"><h2>共同基金</h2><button class="aside link-btn" data-mset>設定</button></div>
        <div class="card settle-table">
          ${ps.map(p => `<div class="st-row two"><span>${esc(p)} 放了</span><span>${yen(Number(f[p]) || 0)}</span></div>`).join('')}
          <div class="st-row two"><span>已經花掉</span><span>${yen(Math.round(fundUsed))}</span></div>
          <div class="st-row two strong"><span>基金還剩</span><span>${yen(Math.round(ftotal - fundUsed))}</span></div>
        </div>`;
    } else {
      html += `<button class="btn ghost block" data-mset style="margin-top:16px">開啟共同基金（兩人各放一筆錢，花費自動扣）</button>`;
    }
    const settles = list(S().expenses).filter(e => e.kind === 'settle').sort((x, y) => (y.ts || 0) - (x.ts || 0));
    if (settles.length) html += `<div class="section-title"><h2>補上的紀錄</h2></div><div class="card exp-list">${settles.map(s => `
      <div class="exp"><div class="ico">💸</div><div class="grow"><div class="t1">${esc(s.from)} 補給 ${esc(s.to)}</div><div class="t2">${s.date ? dayLabel(s.date) : ''} ${esc(s.time || '')}</div></div>
      <div class="amt"><div>${yen(s.amount)}</div><small><button class="link-btn" data-unsettle="${esc(s.id)}">刪除</button></small></div></div>`).join('')}</div>`;
    return {
      html, bind: el => {
        const pk = $('#peek', el); if (pk) pk.onclick = () => { showDiff = true; renderMoney(); };
        const sb = $('#settleBtn', el);
        if (sb) sb.onclick = () => {
          const v = prompt(`${debt.from} 補給 ${debt.to} 多少日圓？`, String(debt.amt));
          const n = Math.round(Number(v)); if (!v || !n) return;
          store.add('expenses', Object.assign({ kind: 'settle', from: debt.from, to: debt.to, amount: n, ts: Date.now(), by: me() }, jstNow()));
          showDiff = false; toast('已記下 ✓');
        };
        el.querySelectorAll('[data-unsettle]').forEach(b => b.onclick = () => { if (confirm('刪除這筆紀錄？')) store.remove('expenses/' + b.dataset.unsettle); });
      }
    };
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
  const payerOpts = () => [...people().map(p => [p, p]), ...(fundOn() ? [[FUND, '基金']] : [])];
  const splitOpts = () => [['', '兩人平分'], ...people().map(p => [p, p])];

  function showImage(src) {
    const v = $('#viewer');
    v.innerHTML = `<img src="${esc(src)}" alt=""><div class="tip">點一下關閉</div>`;
    v.hidden = false; v.onclick = () => { v.hidden = true; v.innerHTML = ''; };
  }

  function editExpense(id, preset, opts) {
    const old = id ? (S().expenses || {})[id] : null;
    if (id && !old) return;
    const e = old || Object.assign({ cat: '飲食', pay: 'cash', payer: me() || people()[0], split: '' }, jstNow(), preset || {});
    const eid = id || store.newId();
    let img = null, imgChanged = false, estTouched = !!(e.tf && e.tf.est);
    const tf = e.tf || {};
    openSheet(head(id ? '這筆花費' : '記一筆', id && e.by ? `${e.by} 記的` : '') + `<form class="form" id="f">
      <div class="ai-status" id="aiSt" hidden></div>
      <div class="amount-in"><span>¥</span><input name="amount" type="number" inputmode="numeric" min="0" step="1" required value="${esc(e.amount || '')}" placeholder="0"></div>
      <div class="tw-line" id="tw"></div>
      <label>店名或買了什麼<input name="title" value="${esc(e.title || '')}" placeholder="例如：一蘭拉麵、伏見稻荷御守"></label>
      <div><div class="pick-label">分類</div>${pick('cat', EXP_CATS.map(c => [c, `${EXP_ICON[c]} ${c}`]), e.cat)}</div>
      <div><div class="pick-label">付款方式</div>${pick('pay', Object.entries(PAY), e.pay)}</div>
      <div class="two">
        <div><div class="pick-label">誰付的</div>${pick('payer', payerOpts(), e.payer)}</div>
        <div><div class="pick-label">算誰的</div>${pick('split', splitOpts(), e.split || '')}</div>
      </div>
      <div class="two">
        <label>日期<input name="date" type="date" value="${esc(e.date || '')}"></label>
        <label>時間<input name="time" type="time" value="${esc(e.time || '')}"></label>
      </div>
      <div class="photo-pick"><div class="pv" id="pv">${e.img ? '⏳' : '🧾'}</div>
        <div style="display:grid;gap:8px;flex:1">
          <label class="btn soft small" style="display:flex">拍收據或選照片<input type="file" accept="image/*" id="file" hidden></label>
          <button type="button" class="btn ghost small" id="rmImg" ${e.img ? '' : 'hidden'}>移除照片</button>
        </div></div>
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
      const pv = $('#pv', sh), rm = $('#rmImg', sh);
      if (e.img) store.getImg(eid).then(src => { if (imgChanged) return; img = src; pv.innerHTML = src ? `<img src="${src}" alt="">` : '🧾'; }).catch(() => { pv.textContent = '🧾'; });
      pv.onclick = () => { if (img) showImage(img); };
      const readReceipt = async () => {
        if (!img) return;
        if (!aiKey()) { $('#tw', sh).textContent = '💡 到 ⚙ 設定貼上「拍照辨識金鑰」，拍收據就會自動填金額'; return; }
        const st = $('#aiSt', sh); st.hidden = false; st.textContent = '⏳ 讀收據中，大約 5～15 秒…';
        try {
          const r = await askClaude(img, RECEIPT_PROMPT, RECEIPT_SCHEMA);
          if (!document.body.contains(f)) return;   // 面板已經關掉
          if (r.total) { f.amount.value = r.total; }
          if (r.store) f.title.value = r.store;
          if (/^\d{4}-\d{2}-\d{2}$/.test(r.date)) f.date.value = r.date;
          if (/^\d{1,2}:\d{2}$/.test(r.time)) f.time.value = r.time.padStart(5, '0');
          const catBtn = sh.querySelector(`.pick[data-for="cat"] [data-v="${r.category}"]`); if (catBtn) catBtn.click();
          const items = (r.items || []).filter(x => x.zh || x.ja);
          if (r.taxfree && !f.tfOn.checked) { f.tfOn.checked = true; f.tfOn.onchange(); }
          if (r.taxfree && !f.keep.value) f.keep.value = items.map(x => x.zh || x.ja).join('\n');
          if (items.length && !f.note.value) f.note.value = items.map(x => `${x.zh || x.ja}${x.zh && x.ja && x.zh !== x.ja ? '（' + x.ja + '）' : ''} ${x.price ? yen(x.price) : ''}`.trim()).join('\n');
          refresh();
          st.textContent = r.total ? '✅ 已自動填好，請核對金額' : '⚠️ 讀不到總額，請手動輸入';
        } catch (e) { st.textContent = '⚠️ ' + e.message; }
      };
      $('#file', sh).onchange = async ev => {
        const file = ev.target.files[0]; if (!file) return;
        try { img = await resizeImage(file, 1100, 0.62); imgChanged = true; pv.innerHTML = `<img src="${img}" alt="">`; rm.hidden = false; }
        catch (err) { toast('這張照片讀不到，換一張試試'); return; }
        if (!id || !f.amount.value) readReceipt();
      };
      if (opts && opts.snap) $('#file', sh).click();
      rm.onclick = () => { img = null; imgChanged = true; pv.textContent = '🧾'; rm.hidden = true; };
      f.onsubmit = ev => {
        ev.preventDefault();
        const amount = Math.round(Number(f.amount.value));
        if (!amount) { toast('請填金額'); return; }
        const isCard = f.pay.value === 'card' || f.pay.value === 'qr';
        const num = v => v === '' || v == null ? null : Number(v);
        const data = {
          amount, title: f.title.value.trim() || null, cat: f.cat.value, pay: f.pay.value, payer: f.payer.value, split: f.split.value || null,
          date: f.date.value || null, time: f.time.value || null, note: f.note.value.trim() || null,
          twd: isCard ? num(f.twd.value) : null,
          img: (imgChanged ? !!img : !!e.img) || null,
          tf: f.tfOn.checked ? { est: num(f.est.value) || 0, keep: f.keep.value.trim() || null, got: num(f.got.value) } : null,
          by: e.by || me() || null, ts: e.ts || Date.now(), shop: e.shop || null,
        };
        store.set('expenses/' + eid, data);
        if (imgChanged) (img ? store.putImg(eid, img) : store.removeImg(eid)).catch(() => toast('收據照片上傳失敗，請檢查網路'));
        closeSheet(); toast(id ? '已更新' : `已記下 ${yen(amount)}`);
      };
      const del = $('#del', sh);
      if (del) del.onclick = () => {
        if (!confirm('刪除這筆花費？')) return;
        store.remove('expenses/' + id);
        if (e.img) store.removeImg(id).catch(() => { });
        if (e.shop && (S().shopping || {})[e.shop]) store.set(`shopping/${e.shop}/expense`, null);
        closeSheet();
      };
    });
  }

  function editMoneySettings() {
    const m = M(); const f0 = m.fund || {};
    openSheet(head('匯率與共同基金') + `<form class="form" id="f">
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
      <label class="switch-row"><span>共同基金<small>兩人各放一筆錢，選「基金付」的花費從這裡扣</small></span><input type="checkbox" class="sw" name="fon" ${f0.on ? 'checked' : ''}></label>
      <div id="fbox" class="two" ${f0.on ? '' : 'hidden'}>${people().map((p, i) => `<label>${esc(p)} 放了（日圓）<input name="f${i}" type="number" inputmode="numeric" min="0" value="${esc(f0[p] || '')}"></label>`).join('')}</div>
      <button class="btn red block">儲存</button>
    </form>`, sh => {
      const f = $('#f', sh);
      const show = () => { const t = Number(f.ct.value), j = Number(f.cj.value); $('#cr', sh).textContent = t && j ? `1 日圓 ＝ ${(t / j).toFixed(4)} 台幣` : (rate ? `沒填就用每日匯率 ${rate.toFixed(4)}` : ''); };
      f.ct.oninput = show; f.cj.oninput = show; show();
      f.fon.onchange = () => { $('#fbox', sh).hidden = !f.fon.checked; };
      f.onsubmit = ev => {
        ev.preventDefault();
        const t = Number(f.ct.value) || null, j = Number(f.cj.value) || null;
        const fund = { on: f.fon.checked || null }; people().forEach((p, i) => { fund[p] = Number(f['f' + i].value) || null; });
        store.update('money', {
          cashTwd: t, cashJpy: j, cashRate: t && j ? t / j : null,
          cardRate: Number(f.kr.value) || null, cardFee: f.fee.value === '' ? null : Number(f.fee.value), fund,
        });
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
  // 傳一張照片＋說明，拿回符合格式的資料
  async function askClaude(img, prompt, schema) {
    if (!aiKey()) throw new Error('NOKEY');
    let mod = null;
    try {
      const { Anthropic, client } = await claudeClient(); mod = Anthropic;
      const m = img.match(/^data:(.+?);base64,(.*)$/);
      const base = {
        model: AI_MODEL, max_tokens: 8000,
        output_config: { effort: 'low', format: { type: 'json_schema', schema } },
        messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: m[1], data: m[2] } }, { type: 'text', text: prompt }] }],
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
    required: ['store', 'date', 'time', 'total', 'category', 'taxfree', 'items'],
    properties: {
      store: { type: 'string' },
      date: { type: 'string' },
      time: { type: 'string' },
      total: { type: 'integer' },
      category: { type: 'string', enum: EXP_CATS },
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
    document.querySelectorAll('.tab').forEach(t => t.setAttribute('aria-current', t.dataset.view === v ? 'page' : 'false'));
    document.querySelectorAll('.view').forEach(s => { s.hidden = s.id !== 'view-' + v; });
    renderFab(); renderView(); window.scrollTo(0, 0);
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

  document.querySelectorAll('.tab').forEach(t => t.onclick = () => setView(t.dataset.view));
  $('#settingsBtn').onclick = openSettings;
  $('#meBtn').onclick = () => pickMe(true);
  window.addEventListener('store-error', () => toast('同步失敗，請檢查網路'));
  window.addEventListener('hashchange', () => { if (/k=/.test(location.hash) && !location.hash.includes(store.key || '@')) location.reload(); });
  // 每分鐘更新「下一個行程」倒數
  setInterval(() => { if (view === 'plan' && $('#sheetWrap').hidden) renderPlan(); renderTop(); }, 60000);

  store.on(() => {
    renderAll();
    if (store.mode !== 'nokey' && (S().meta || store.mode === 'local')) pickMe(false);
  });
  store.init();
  loadRate();

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => { });
  }
})();
