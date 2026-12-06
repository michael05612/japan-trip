// 京阪行：行程、票券夾、購物清單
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
      if (confirm(`把「${x.name}」改回還沒買？`)) store.update('shopping/' + id, { bought: false, price: null, boughtBy: null, boughtAt: null, boughtWhere: null });
      return;
    }
    openSheet(head('買到了！', x.name) + `<form class="form" id="f">
      <label>花了多少日圓 <span class="hint">（可不填）</span><input name="price" type="number" inputmode="numeric" min="0" placeholder="例如：1990"></label>
      <div class="hint" id="tw" style="margin-top:-6px"></div>
      <label>在哪裡買的 <span class="hint">（可不填）</span><input name="where" value="${esc(x.where || '')}"></label>
      <button class="btn red block">標記已買</button></form>`, sh => {
      const f = $('#f', sh);
      f.price.oninput = () => { $('#tw', sh).textContent = f.price.value ? twd(+f.price.value) : ''; };
      f.onsubmit = e => {
        e.preventDefault();
        store.update('shopping/' + id, { bought: true, price: f.price.value ? Number(f.price.value) : null, boughtWhere: f.where.value.trim() || null, boughtBy: me(), boughtAt: Date.now() });
        closeSheet(); toast('已打勾 ✓');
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
    fab.setAttribute('aria-label', view === 'plan' ? '新增行程' : view === 'tickets' ? '新增票券' : '新增想買的東西');
    fab.onclick = () => view === 'plan' ? editEvent(null, selectedDay) : view === 'tickets' ? editTicket(null) : editItem(null);
  }
  function renderView() {
    if (store.mode === 'nokey') { renderJoin(); return; }
    if (view === 'plan') renderPlan(); else if (view === 'tickets') renderTickets(); else renderShop();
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
