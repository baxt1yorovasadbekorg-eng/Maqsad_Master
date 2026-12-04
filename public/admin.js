'use strict';
// Hisobotchi Admin: loyiha kabinetlari, to'lovlar, tariflar, to'lov kartalari.
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const som = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";
const when = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Asia/Tashkent', dateStyle: 'short', timeStyle: 'short' }).replaceAll('/', '.');
const day = (ms) => new Date(ms).toLocaleDateString('en-GB', { timeZone: 'Asia/Tashkent' }).replaceAll('/', '.');
const STATUS = { pending: ['Kutilmoqda', 'wait'], approved: ['Tasdiqlangan', 'ok'], rejected: ['Rad etilgan', 'bad'] };
const svg = (d) => `<svg viewBox="0 0 24 24" width="19" height="19"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const ICON = {
  pay: 'M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3',
  plans: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5', card: 'M3 6h18v13H3zM3 10h18M7 15h4', plus: 'M12 5v14M5 12h14',
  key: 'M15 7a4 4 0 1 1-3.9 5H8v3H5v-3H3v-3h8.1A4 4 0 0 1 15 7z',
};

let pw = ''; try { pw = localStorage.getItem('adminpw') || sessionStorage.getItem('adminpw') || ''; } catch {}
let info = null;          // /api/admin/overview
let remote = {};          // loyiha id -> to'lov ma'lumoti (overview) yoki null
let orderFilter = 'pending';

function toast(t) { const el = $('#toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => { el.hidden = true; }, 3500); }
function showLogin(text) { $('#login').hidden = false; $('#app').hidden = true; $('#loginErr').textContent = text || ''; $('#loginErr').hidden = !text; $('#pw').focus(); }
async function raw(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { ...(opts.headers || {}), 'X-Site-Password': pw } });
  if (r.status === 401 || r.status === 403) {
    showLogin(!pw ? '' : r.status === 403 ? 'Bu mijoz paroli. Admin parolini kiriting' : "Admin paroli noto'g'ri");
    throw Object.assign(new Error('Kirish kerak'), { silent: true });
  }
  return r;
}
async function api(path, body) {
  const r = await raw(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || (r.status === 429 ? "Juda ko'p urinish, 10 daqiqadan keyin" : 'Xato'));
  return j;
}

// ---------- ma'lumot ----------
async function loadAll() {
  info = await api('/api/admin/overview');
  remote = {};
  await Promise.all(info.projects.filter((p) => p.hasPassword).map(async (p) => {
    try { const r = await api(`/api/admin/projects/${p.id}/remote/overview`); remote[p.id] = r.manage ? r : (r.reason === 'client' ? { needAdmin: true } : null); }
    catch (e) { remote[p.id] = { error: e.message }; }
  }));
  $('#login').hidden = true; $('#app').hidden = false;
  nav(); route();
}
// mijoz paroli saqlangan loyihalar: to'lovni boshqarish uchun admin paroli kerak
function needAdminBlock() {
  const list = info.projects.filter((p) => remote[p.id]?.needAdmin);
  return list.map((p) => `<div class="card"><h2>${esc(p.name)}: admin paroli kerak</h2>
    <p class="muted">Bu loyihaga mijoz paroli kiritilgan. To'lovlar, tariflar va kartalarni boshqarish uchun loyihaning admin parolini kiriting (Railway'dagi ADMIN_PASSWORD).</p>
    <form class="form" data-pass="${esc(p.id)}"><label>Loyihaning admin paroli<div class="pw-wrap"><input name="password" type="password" required autocomplete="off"><button type="button" class="pw-eye" data-eye>👁</button></div></label>
    <button class="btn" type="submit">Saqlash</button></form></div>`).join('');
}
const billed = () => info.projects.filter((p) => remote[p.id]?.billing);
const pendingCount = () => billed().reduce((s, p) => s + remote[p.id].orders.filter((o) => o.status === 'pending').length, 0);

// ---------- menyu ----------
function nav() {
  const h = location.hash || '';
  const item = (href, icon, text, extra = '') => `<a class="nav-i ${h === href ? 'on' : ''}" href="${href}">${icon}<span>${text}</span>${extra}</a>`;
  const pc = pendingCount();
  $('#nav').innerHTML = `<div class="nav-h">Kabinetlar</div>
    ${info.projects.map((p) => item(`#k/${p.id}`, `<span class="dot ${p.hasPassword ? 'live' : ''}"></span>`, esc(p.name))).join('') || '<p class="sm muted" style="padding:0 12px">Loyiha yo\'q</p>'}
    <div class="nav-h">Moliya</div>
    ${item('#tolovlar', svg(ICON.pay), "To'lovlar", pc ? `<span class="cnt">${pc}</span>` : '')}
    ${item('#tariflar', svg(ICON.plans), 'Tariflar')}
    ${item('#kartalar', svg(ICON.card), "To'lov kartalari")}
    <div class="nav-h">Sozlamalar</div>
    ${item('#qoshish', svg(ICON.plus), "Loyiha qo'shish")}
    ${item('#parol', svg(ICON.key), 'Parolni yangilash')}`;
}
function head(eyebrow, title, acts = '') { $('#eyebrow').textContent = eyebrow; $('#title').textContent = title; $('#barActs').innerHTML = acts; }

// ---------- yuqori asboblar paneli: qidiruv, loyiha chiplari, Board/List, yuklab olish, yangi ----------
const initials = (s) => esc(String(s).trim().split(/\s+/).slice(0, 2).map((w) => w[0] || '').join('').toUpperCase());
function toolbar(h) {
  const tb = $('#toolbar');
  if (!tb) return;
  if (h.startsWith('k/') || !info) { tb.hidden = true; return; }
  tb.hidden = false;
  const mode = localStorage.getItem('adminMode') === 'list' ? 'list' : 'board';
  $('#view').classList.toggle('list', mode === 'list');
  tb.innerHTML = `
    <label class="tb-search"><span aria-hidden="true">🔍</span><input id="tbQ" type="search" placeholder="Qidirish…" aria-label="Qidirish"></label>
    <div class="tb-avatars" role="group" aria-label="Loyihalar">${info.projects.map((p) => `<button type="button" class="av ${h === 'k/' + p.id ? 'on' : ''}" data-go="k/${esc(p.id)}" title="${esc(p.name)}"><span>${initials(p.name)}</span></button>`).join('')}</div>
    <div class="tb-mode" role="group" aria-label="Ko'rinish">
      <button type="button" data-mode="board" class="${mode === 'board' ? 'on' : ''}" aria-pressed="${mode === 'board'}">Board</button>
      <button type="button" data-mode="list" class="${mode === 'list' ? 'on' : ''}" aria-pressed="${mode === 'list'}">List</button>
    </div>
    <button type="button" class="tb-ico" id="tbPrint" title="Yuklab olish (PDF)" aria-label="Yuklab olish">⤓</button>
    <button type="button" class="btn tb-new" data-go="qoshish">+ Yangi loyiha</button>`;
  $('#tbQ').addEventListener('input', (e) => {
    const q = e.target.value.trim().toLowerCase();
    document.querySelectorAll('#view .order, #view .plan').forEach((el) => { el.hidden = Boolean(q) && !el.textContent.toLowerCase().includes(q); });
  });
}
document.addEventListener('click', (e) => {
  const go = e.target.closest('#toolbar [data-go]');
  if (go) { location.hash = go.dataset.go; return; }
  const md = e.target.closest('#toolbar [data-mode]');
  if (md) { try { localStorage.setItem('adminMode', md.dataset.mode); } catch {} toolbar(location.hash.slice(1)); return; }
  if (e.target.closest('#tbPrint')) window.print();
});

function route() {
  const h = location.hash.slice(1);
  $('#side').classList.remove('open');
  const view = $('#view'); view.classList.remove('full');
  if (!h) { const first = info.projects[0]; location.replace(first ? `#k/${first.id}` : '#qoshish'); return; }
  nav();
  toolbar(h);
  if (h.startsWith('k/')) return cabinet(h.slice(2));
  if (h === 'tolovlar') return payments();
  if (h === 'tariflar') return tariffs();
  if (h === 'kartalar') return cards();
  if (h === 'qoshish') return addProject();
  if (h === 'parol') return passwordView();
  location.replace('#');
}

// ---------- kabinet: loyiha saytining o'zi ----------
async function cabinet(id) {
  const p = info.projects.find((x) => x.id === id);
  const view = $('#view');
  if (!p) { view.innerHTML = '<div class="card empty">Loyiha topilmadi</div>'; return; }
  head('Kabinet', `${p.name} — reklama hisoboti`);
  if (!p.hasPassword) {
    view.innerHTML = `<div class="card cab-empty"><h2>${esc(p.name)} kabinetini ulash</h2><p class="muted">Kabinetni ochish uchun shu loyiha saytining parolini bir marta kiriting. Parol shifrlangan holda saqlanadi.</p>
      <form class="form" data-pass="${esc(p.id)}"><label>Loyiha sayti paroli<div class="pw-wrap"><input name="password" type="password" required autocomplete="off"><button type="button" class="pw-eye" data-eye>👁</button></div></label>
      <button class="btn" type="submit">Ulash</button></form><p class="sm muted">Sayt: <a href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url)}</a></p></div>`;
    return;
  }
  view.innerHTML = '<div class="card empty">Kabinet ochilmoqda…</div>';
  try {
    const o = await api(`/api/admin/projects/${p.id}/open`);
    if (location.hash !== `#k/${id}`) return;
    const src = `${o.url}/?embed=1#k=${encodeURIComponent(o.pass)}${o.scope ? '&s=' + encodeURIComponent(o.scope) : ''}`;
    view.classList.add('full');
    view.innerHTML = `<iframe class="cab" title="${esc(p.name)} kabineti" src="${esc(src)}" allow="autoplay; fullscreen; clipboard-write" referrerpolicy="no-referrer"></iframe>`;
    head('Kabinet', `${p.name} — reklama hisoboti`, `<a class="btn ghost sm" href="${esc(o.url)}" target="_blank" rel="noopener">Saytni ochish ↗</a><button class="btn line sm" type="button" data-reload>Yangilash</button>`);
  } catch (e) { if (!e.silent) view.innerHTML = `<div class="card empty">${esc(e.message)}</div>`; }
}

// ---------- to'lovlar ----------
function payments() {
  head('Moliya', "To'lovlar");
  const list = billed().flatMap((p) => remote[p.id].orders.map((o) => ({ ...o, p })));
  const shown = list.filter((o) => orderFilter === 'all' || o.status === orderFilter).sort((a, b) => b.createdAt - a.createdAt);
  const cnt = (s) => list.filter((o) => s === 'all' || o.status === s).length;
  const approvedSum = list.filter((o) => o.status === 'approved' && !o.test).reduce((s, o) => s + (tariffOf(o.p, o.tariff)?.price || 0), 0);
  $('#view').innerHTML = needAdminBlock() + `<div class="grid g3" style="margin-bottom:18px">
      <div class="stat"><small>Kutilayotgan cheklar</small><b>${cnt('pending')}</b></div>
      <div class="stat"><small>Tasdiqlangan to'lovlar</small><b>${cnt('approved')}</b></div>
      <div class="stat"><small>Tasdiqlangan summa</small><b>${som(approvedSum)}</b></div></div>
    <div class="card"><div class="filters">${[['pending', 'Kutilmoqda'], ['approved', 'Tasdiqlangan'], ['rejected', 'Rad etilgan'], ['all', 'Hammasi']].map(([k, t]) => `<button class="chipb ${orderFilter === k ? 'on' : ''}" data-filter="${k}" type="button">${t} (${cnt(k)})</button>`).join('')}</div>
    ${shown.length ? shown.map(orderRow).join('') : `<div class="empty">${billed().length ? "Bu bo'limda to'lov yo'q" : "To'lov tizimi yoqilgan loyiha yo'q yoki paroli kiritilmagan"}</div>`}</div>
    ${billed().map((p) => `<div class="card"><div class="card-head"><div><h2>To'lov kartasi qo'shish · ${esc(p.name)}</h2><p class="muted sm">Mijoz tarif sotib olayotganda shu kartaga pul o'tkazadi. Hozir ${remote[p.id].cards.length} ta karta bor.</p></div><a class="btn ghost sm" href="#kartalar">Kartalarni boshqarish</a></div>
      <form class="form" data-card="${esc(p.id)}"><div class="row"><input name="number" inputmode="numeric" placeholder="8600 0000 0000 0000" maxlength="19" required style="flex:2;min-width:200px"><input name="name" placeholder="Karta egasi" maxlength="60" required style="flex:1;min-width:160px"></div>
      <button class="btn" type="submit">Kartani qo'shish</button></form></div>`).join('')}`;
  for (const o of shown) loadReceipt(o);
}
const tariffOf = (p, id) => remote[p.id]?.billing?.tariffs.find((t) => t.id === id);
function orderRow(o) {
  const [st, cls] = STATUS[o.status] || [o.status, ''];
  const t = tariffOf(o.p, o.tariff);
  return `<div class="order"><button class="rc" type="button" data-rc="${esc(o.p.id)}/${esc(o.id)}" aria-label="Chekni kattalashtirish"><span class="sm muted">Chek</span></button>
    <div><b>${esc(o.p.name)} · ${esc(t?.name || o.tariff)}${t ? ` · ${som(t.price)}` : ''}</b><span class="sm muted">${when(o.createdAt)}${o.test ? ' · sinov' : ''}</span><div style="margin-top:6px"><span class="pill ${cls}">${st}</span></div></div>
    <div class="acts">${o.status === 'pending' ? `<button class="btn ok sm" type="button" data-order="${esc(o.p.id)}/${esc(o.id)}/approve">Tasdiqlash</button><button class="btn danger sm" type="button" data-order="${esc(o.p.id)}/${esc(o.id)}/reject">Rad etish</button>` : ''}</div></div>`;
}
const receipts = {};
async function loadReceipt(o) {
  const key = `${o.p.id}/${o.id}`;
  try {
    if (!receipts[key]) {
      const r = await raw(`/api/admin/projects/${o.p.id}/remote/receipt/${o.id}`);
      if (!r.ok) throw new Error();
      receipts[key] = URL.createObjectURL(await r.blob());
    }
    const el = document.querySelector(`[data-rc="${key}"]`);
    if (el) el.innerHTML = `<img src="${receipts[key]}" alt="Chek">`;
  } catch {}
}

// ---------- tariflar ----------
function tariffs() {
  head('Moliya', 'Tariflar');
  const list = billed();
  $('#view').innerHTML = needAdminBlock() + (list.length ? list.map((p) => {
    const b = remote[p.id].billing; const sub = b.subscription;
    const cur = sub && b.tariffs.find((t) => t.id === sub.tariff);
    return `<div class="card"><div class="card-head"><div><h2>${esc(p.name)}</h2>
      <p class="muted sm">To'lov tizimi: ${b.started ? 'ishlayapti' : `${esc(b.startDate)} dan boshlanadi (ungacha hamma imkoniyat ochiq)`}</p></div>
      ${cur ? `<span class="pill ok">Faol: ${esc(cur.name)} · ${day(sub.until)} gacha</span>` : '<span class="pill wait">Faol tarif yo\'q</span>'}</div>
      <div class="plans">${b.tariffs.map((t) => `<div class="plan ${cur?.id === t.id ? 'on' : ''}"><h4>${esc(t.name)}</h4><div class="price">${som(t.price)} <span class="sm muted">/ 30 kun</span></div>
        <ul>${t.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
        <button class="btn ${cur?.id === t.id ? 'ghost' : ''} sm" type="button" data-grant="${esc(p.id)}/${esc(t.id)}">${cur?.id === t.id ? '30 kunga uzaytirish' : 'Shu tarifni yoqish'}</button></div>`).join('')}</div>
      ${cur ? `<p style="margin-top:12px"><button class="btn line sm" type="button" data-revoke="${esc(p.id)}">Tarifni o'chirish</button></p>` : ''}</div>`;
  }).join('') : (needAdminBlock() ? '' : `<div class="card empty">To'lov tizimi yoqilgan loyiha yo'q yoki paroli kiritilmagan</div>`));
}

// ---------- to'lov kartalari ----------
function cards() {
  head('Moliya', "To'lov kartalari");
  const list = billed();
  $('#view').innerHTML = needAdminBlock() + (list.length ? list.map((p) => {
    const cs = remote[p.id].cards || [];
    return `<div class="card"><div class="card-head"><div><h2>${esc(p.name)}</h2><p class="muted sm">Mijoz tarif sotib olayotganda faqat yoqilgan kartalar ko'rinadi.</p></div></div>
      <div class="grid g3">${cs.map((c) => `<div class="bank ${c.active ? '' : 'off'}"><div class="sm">${c.active ? 'Yoqilgan' : "O'chirilgan"}</div>
        <div class="num">${esc(c.number)}</div><div class="card-head" style="margin:0;align-items:center"><b>${esc(c.name)}</b>
        <div class="acts"><button class="btn sm" type="button" data-cardact="${esc(p.id)}/${esc(c.id)}/toggle">${c.active ? "O'chirish" : 'Yoqish'}</button><button class="btn sm" type="button" data-cardact="${esc(p.id)}/${esc(c.id)}/delete" aria-label="Kartani o'chirish">🗑</button></div></div></div>`).join('')}</div>
      ${cs.length ? '' : '<div class="empty">Hali karta qo\'shilmagan</div>'}
      <h3>Yangi karta</h3><form class="form" data-card="${esc(p.id)}"><div class="row">
        <input name="number" inputmode="numeric" placeholder="8600 0000 0000 0000" maxlength="19" required style="flex:2;min-width:200px">
        <input name="name" placeholder="Karta egasi" maxlength="60" required style="flex:1;min-width:160px"></div>
        <button class="btn" type="submit">Kartani qo'shish</button></form></div>`;
  }).join('') : (needAdminBlock() ? '' : `<div class="card empty">To'lov tizimi yoqilgan loyiha yo'q yoki paroli kiritilmagan</div>`));
}

// ---------- loyiha qo'shish ----------
function addProject() {
  head('Sozlamalar', "Loyiha qo'shish");
  $('#view').innerHTML = `<div class="card"><h2>Yangi loyiha kabineti</h2><p class="muted">Loyiha o'z saytida, o'z tokeni bilan ishlaydi. Bu yerga uning manzili va paroli qo'shiladi, ma'lumotlar aralashmaydi.</p>
    <form class="form" id="addForm"><label>Loyiha nomi<input name="name" placeholder="Masalan: Mono Mebel" maxlength="60" required></label>
    <label>Sayt manzili<input name="url" type="url" placeholder="https://..." required></label>
    <label>Sayt paroli<div class="pw-wrap"><input name="password" type="password" required autocomplete="off"><button type="button" class="pw-eye" data-eye>👁</button></div></label>
    <button class="btn" type="submit">Qo'shish</button></form></div>
    <div class="card"><h2>Loyihalar</h2>${info.projects.map((p) => `<div class="order" style="grid-template-columns:1fr auto"><div><b>${esc(p.name)}</b><span class="sm muted">${esc(p.url)} · ${p.hasPassword ? 'ulangan' : 'parol kiritilmagan'}</span></div>
      <div class="acts"><button class="btn line sm" type="button" data-del="${esc(p.id)}">Ro'yxatdan olib tashlash</button></div></div>`).join('') || '<div class="empty">Loyiha yo\'q</div>'}</div>`;
}

// ---------- parolni yangilash ----------
function passwordView() {
  head('Sozlamalar', 'Parolni yangilash');
  $('#view').innerHTML = `<div class="card"><h2>Loyiha parolini yangilash</h2><p class="muted">Loyiha saytining paroli o'zgarsa, yangisini shu yerga kiriting. Parol avval saytning o'zida tekshiriladi.</p>
    <form class="form" id="passForm"><label>Loyiha<select name="id">${info.projects.map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('')}</select></label>
    <label>Yangi parol<div class="pw-wrap"><input name="password" type="password" required autocomplete="off"><button type="button" class="pw-eye" data-eye>👁</button></div></label>
    <button class="btn" type="submit">Saqlash</button></form>
    <p class="sm muted">Admin panelning o'z paroli Railway'dagi ADMIN_PASSWORD orqali o'zgartiriladi.</p></div>`;
}

// ---------- hodisalar ----------
async function act(fn, ok) {
  try { await fn(); if (ok) toast(ok); await loadAll(); } catch (e) { if (!e.silent) toast(e.message); }
}
document.addEventListener('click', (e) => {
  const t = e.target;
  if (t.closest('[data-eye]') || t.id === 'pwShow') { const i = t.closest('.pw-wrap').querySelector('input'); i.type = i.type === 'password' ? 'text' : 'password'; return; }
  if (t.closest('[data-reload]')) { const f = $('#view iframe'); if (f) f.src = f.src; return; }
  const fl = t.closest('[data-filter]'); if (fl) { orderFilter = fl.dataset.filter; return payments(); }
  const rc = t.closest('[data-rc]'); if (rc) { const src = receipts[rc.dataset.rc]; if (src) { $('#imgBig').src = src; $('#imgDlg').showModal(); } return; }
  if (t.closest('[data-close]') || t.id === 'imgDlg') return $('#imgDlg').close();
  const od = t.closest('[data-order]');
  if (od) {
    const [pid, oid, a] = od.dataset.order.split('/');
    if (!confirm(a === 'approve' ? "To'lov kartaga tushganini tasdiqlaysizmi? Tarif 30 kunga yoqiladi." : 'Chek rad etilsinmi?')) return;
    return act(() => api(`/api/admin/projects/${pid}/remote/orders/${oid}/${a}`, {}), a === 'approve' ? 'Tasdiqlandi, tarif yoqildi' : 'Rad etildi');
  }
  const g = t.closest('[data-grant]');
  if (g) { const [pid, tid] = g.dataset.grant.split('/'); if (!confirm('Tarif 30 kunga yoqilsinmi?')) return; return act(() => api(`/api/admin/projects/${pid}/remote/subscription`, { tariff: tid }), 'Tarif yoqildi'); }
  const rv = t.closest('[data-revoke]');
  if (rv) { if (!confirm("Faol tarif o'chirilsinmi? Mijoz cheklangan rejimga o'tadi.")) return; return act(() => api(`/api/admin/projects/${rv.dataset.revoke}/remote/subscription`, {}), "Tarif o'chirildi"); }
  const ca = t.closest('[data-cardact]');
  if (ca) { const [pid, cid, a] = ca.dataset.cardact.split('/'); if (a === 'delete' && !confirm("Karta o'chirilsinmi?")) return; return act(() => api(`/api/admin/projects/${pid}/remote/cards/${cid}/${a}`, {}), 'Saqlandi'); }
  const dl = t.closest('[data-del]');
  if (dl) { if (!confirm("Loyiha admin ro'yxatidan olib tashlansinmi? Saytning o'ziga tegilmaydi.")) return; return act(() => api(`/api/admin/projects/${dl.dataset.del}/delete`, {}), 'Olib tashlandi'); }
  if (t.closest('#burger')) $('#side').classList.toggle('open');
});
document.addEventListener('submit', (e) => {
  const f = e.target; const d = Object.fromEntries(new FormData(f));
  if (f.id === 'loginForm') { e.preventDefault(); pw = $('#pw').value.trim(); try { localStorage.setItem('adminpw', pw); } catch {} loadAll().catch((err) => { if (!err.silent) showLogin(err.message); }); return; }
  e.preventDefault();
  const btn = f.querySelector('button[type=submit]'); if (btn) btn.disabled = true;
  const done = () => { if (btn) btn.disabled = false; };
  if (f.id === 'addForm') return act(() => api('/api/admin/projects', d), "Loyiha qo'shildi").finally(done);
  if (f.id === 'passForm') return act(() => api(`/api/admin/projects/${d.id}/password`, { password: d.password }), 'Parol yangilandi').finally(done);
  if (f.dataset.pass) return act(() => api(`/api/admin/projects/${f.dataset.pass}/password`, { password: d.password }), 'Kabinet ulandi').finally(done);
  if (f.dataset.card) return act(() => api(`/api/admin/projects/${f.dataset.card}/remote/cards`, { number: d.number, name: d.name }), "Karta qo'shildi").finally(done);
});
$('#logout').addEventListener('click', () => { pw = ''; try { localStorage.removeItem('adminpw'); sessionStorage.removeItem('adminpw'); } catch {} showLogin(''); });
window.addEventListener('hashchange', () => { if (info) route(); });

if (pw) loadAll().catch((e) => { if (!e.silent) showLogin(e.message); }); else showLogin('');

// ---------- ilova sifatida o'rnatish (telefon va kompyuter) ----------
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
(() => {
  const btn = $('#installApp'); const fab = $('#installFab'); if (!btn) return;
  const show = (v) => { btn.hidden = !v; if (fab) fab.hidden = !v ; };
  const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (standalone) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  let deferred = null;
  if (ios) show(true);
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; show(true); });
  addEventListener('appinstalled', () => { show(false); toast("Admin ilovasi o'rnatildi"); });
  const go = async () => {
    if (deferred) { deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; show(false); return; }
    if (ios) { $('#iosDlg').showModal(); return; }
    toast("Brauzer menyusidan (⋮) \"Ilovani o'rnatish\" ni tanlang");
  };
  btn.addEventListener('click', go); fab?.addEventListener('click', go);
  $('#iosDlg')?.addEventListener('click', (e) => { if (e.target.closest('[data-close]') || e.target.id === 'iosDlg') $('#iosDlg').close(); });
})();
