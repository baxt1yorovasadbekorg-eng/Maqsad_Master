'use strict';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v) => (v == null ? '—' : '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const num = (v) => (v == null ? '—' : Number(v).toLocaleString('en-US'));
const som = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";
const dm = (d) => d.slice(8, 10) + '.' + d.slice(5, 7);
const dmy = (d) => `${dm(d)}.${d.slice(0, 4)}`;
const when = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Asia/Tashkent', dateStyle: 'short', timeStyle: 'short' }).replaceAll('/', '.');
const STATUS = { pending: 'Kutilmoqda', approved: 'Tasdiqlangan', rejected: 'Rad etilgan' };
const RANGE_LABEL = { today: 'Bugun', yesterday: 'Kecha', last_7d: 'Oxirgi 7 kun', last_14d: 'Oxirgi 14 kun', last_30d: 'Oxirgi 30 kun', this_month: 'Shu oy', custom: 'Tanlangan davr' };

const svg = (d, s = 22) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
const PATH = {
  home: 'M3 11l9-8 9 8M5 10v10h14V10', pay: 'M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3',
  plans: 'M12 3l9 5-9 5-9-5zM3 13l9 5 9-5', card: 'M3 6h18v13H3zM3 10h18M7 15h4', plus: 'M12 5v14M5 12h14',
  lead: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 4-6 8-6s8 2 8 6', chat: 'M4 5h16v11H9l-5 4z', visit: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
  reg: 'M5 12l4 4 10-10', budget: 'M3 6h18v13H3zM3 10h18M16 15h2', video: 'M3 5h13v14H3zM16 10l5-3v10l-5-3', camp: 'M4 10v4h3l6 4V6L7 10zM17 9a4 4 0 0 1 0 6',
};

let pw = ''; try { pw = sessionStorage.getItem('adminpw') || ''; } catch {}
let info = null;       // admin overview
let bills = null;      // to'lovi boshqariladigan loyihalar
let turn = 0;          // eskirgan so'rov natijasi ekranga chiqmasligi uchun
let current = null;    // ochiq kabinet: { p, data }
const group = {};
const videoSrc = {};

function showLogin(text) { $('#login').hidden = false; $('#app').hidden = true; $('#loginErr').textContent = text || ''; $('#loginErr').hidden = !text; }
async function raw(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { ...(opts.headers || {}), 'X-Site-Password': pw } });
  if (r.status === 401 || r.status === 403) { showLogin(!pw ? '' : r.status === 403 ? "Bu sayt paroli. Admin parolini (ADMIN_PASSWORD) kiriting" : "Admin paroli noto'g'ri"); throw Object.assign(new Error('Kirish kerak'), { silent: true }); }
  return r;
}
async function api(path, body) {
  const r = await raw(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || (r.status === 429 ? "Juda ko'p urinish" : 'Xato'));
  return j;
}
function toast(m) { const t = $('#toast'); t.textContent = m; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3500); }
function fail(e) { if (!e.silent) { $('#msg').textContent = e.message; $('#msg').hidden = false; scrollTo({ top: 0 }); } }

const projects = () => [...(info.hub ? [] : [{ id: 'self', name: info.brand, url: location.origin, hasPassword: true }]), ...info.projects];
const base = (id) => (id === 'self' ? '/api/admin' : `/api/admin/projects/${id}/remote`);
function rangeQuery(fresh) {
  const q = new URLSearchParams({ range: $('#range').value });
  if ($('#range').value === 'custom') { q.set('since', $('#since').value); q.set('until', $('#until').value); }
  if (fresh) q.set('refresh', '1');
  return q;
}
const projectData = (p, fresh) => api(p.id === 'self' ? `/api/data?${rangeQuery(fresh)}` : `/api/admin/projects/${p.id}/data?${rangeQuery(fresh)}`);

async function loadBills() {
  const list = await Promise.all(projects().filter((p) => p.hasPassword).map(async (p) => {
    try {
      const d = p.id === 'self' ? { manage: true, ...info } : await api(base(p.id) + '/overview');
      return d.manage && d.billing ? { p, ...d } : null;
    } catch (e) { return e.silent ? null : { p, error: e.message }; }
  }));
  bills = list.filter(Boolean);
}
async function reload(fresh) {
  try {
    info = await api('/api/admin/overview');
    $('#login').hidden = true; $('#app').hidden = false;
    await loadBills();
    route(fresh);
  } catch (e) { if (!e.silent) { showLogin(e.message); } }
}

// ---------- menyu va yo'nalish ----------
function nav(active) {
  const item = (hash, icon, label, extra = '') => `<a class="nav-item ${active === hash ? 'on' : ''}" href="#${hash}" ${active === hash ? 'aria-current="page"' : ''}>${icon}<span>${esc(label)}</span>${extra}</a>`;
  const waiting = (bills || []).reduce((n, b) => n + (b.orders || []).filter((o) => o.status === 'pending').length, 0);
  $('#nav').innerHTML = item('umumiy', svg(PATH.home, 18), 'Umumiy')
    + '<p class="nav-label">Kabinetlar</p>' + projects().map((p) => item('p-' + p.id, `<i class="avatar" style="font-style:normal">${esc(p.name.slice(0, 1).toUpperCase())}</i>`, p.name)).join('')
    + '<p class="nav-label">Boshqaruv</p>' + item('tolovlar', svg(PATH.pay, 18), "To'lovlar", waiting ? `<em>${waiting}</em>` : '')
    + item('tariflar', svg(PATH.plans, 18), 'Tariflar') + item('kartalar', svg(PATH.card, 18), "To'lov kartalari") + item('qoshish', svg(PATH.plus, 18), "Loyiha qo'shish");
  $('#nav .on')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
function head(eyebrow, title, withRange) {
  $('#eyebrow').textContent = eyebrow; $('#title').textContent = title; $('#controls').hidden = !withRange;
  document.title = 'Hisobotchi AI — ' + title;
}
const kpi = (icon, label, value, cls = '') => `<div class="kpi ${cls}"><span class="ic">${svg(PATH[icon])}</span><div style="min-width:0"><small>${esc(label)}</small><b>${value}</b></div></div>`;
function kpis(main = [], res = []) { $('#kpis').innerHTML = main.join(''); $('#results').innerHTML = res.join(''); $('#kpis').hidden = !main.length; $('#results').hidden = !res.length; }

function route(fresh) {
  if (!info) return;
  const hash = location.hash.slice(1) || 'umumiy';
  const my = ++turn; current = null; $('#msg').hidden = true; kpis();
  nav(hash);
  const p = hash.startsWith('p-') && projects().find((x) => x.id === hash.slice(2));
  if (p) return cabinet(p, my, fresh);
  if (hash === 'tolovlar') return payments();
  if (hash === 'tariflar') return tariffs();
  if (hash === 'kartalar') return cardsPage();
  if (hash === 'qoshish') return addPage();
  return overview(my, fresh);
}
const periodText = (d) => (d.days?.length ? (d.days.length > 1 ? `${dmy(d.days[0])} – ${dmy(d.days.at(-1))}` : dmy(d.days[0])) : '');

// ---------- umumiy ----------
async function overview(my, fresh) {
  head(RANGE_LABEL[$('#range').value], 'Barcha loyihalar', true);
  const list = projects();
  $('#view').innerHTML = `<div class="proj-grid">${list.map((p) => `<a class="card proj" href="#p-${p.id}" data-over="${p.id}">
    <div class="proj-head"><i class="avatar" style="font-style:normal">${esc(p.name.slice(0, 1).toUpperCase())}</i><div><h2>${esc(p.name)}</h2><small class="muted">${esc(p.url.replace(/^https?:\/\//, ''))}</small></div></div>
    <div class="over muted">${p.hasPassword ? 'Yuklanmoqda…' : "Kabinetni ulash uchun parol kiriting →"}</div></a>`).join('')}</div>`
    || '<div class="card state">Hali loyiha yo\'q.</div>';
  const got = [];
  await Promise.all(list.filter((p) => p.hasPassword).map(async (p) => {
    let html;
    try {
      const d = await projectData(p, fresh); got.push(d);
      const t = d.totals; const on = d.ads.filter((a) => a.status === 'active');
      html = `<div class="proj-stats">${[['Jami xarajat', money(t.spend)], ['Kunlik byudjet', money(t.activeDailyBudget)], ['Yoqilgan video', on.length], ['Lidlar', num(t.leads)], ['Perepiska', num(t.chats)], ['Tashrif', num(t.visits)]].map(([k, v]) => `<div><small>${k}</small><b>${v}</b></div>`).join('')}</div>
        <div class="thumbs">${[...on].sort((a, b) => (b.spend || 0) - (a.spend || 0)).filter((a) => a.thumb).slice(0, 6).map((a) => `<img src="${esc(a.thumb)}" alt="${esc(a.name)}" referrerpolicy="no-referrer" loading="lazy">`).join('')}</div>
        <span class="proj-more">Kabinetni ochish →</span>`;
    } catch (e) { if (e.silent) return; html = `<p class="err">${esc(e.message)}</p>`; }
    if (my !== turn) return;
    const box = document.querySelector(`[data-over="${p.id}"] .over`); box.className = 'over'; box.innerHTML = html;
    const sum = (f) => got.reduce((s, d) => s + (f(d) || 0), 0);
    if (got.length) kpis([
      kpi('pay', 'Jami xarajat', money(sum((d) => d.totals.spend))), kpi('budget', 'Kunlik byudjet (faol)', money(sum((d) => d.totals.activeDailyBudget))),
      kpi('video', 'Yoqilgan videolar', num(sum((d) => d.ads.filter((a) => a.status === 'active').length))), kpi('camp', 'Loyihalar', num(list.length)),
    ], [kpi('lead', 'Lidlar', num(sum((d) => d.totals.leads)), 'res'), kpi('chat', 'Perepiska (yozishmalar)', num(sum((d) => d.totals.chats)), 'res'), kpi('visit', 'Posesheniya (profilga tashrif)', num(sum((d) => d.totals.visits)), 'res')]);
  }));
}

// ---------- kabinet: hisobot dizayni ----------
function connectForm(p, error) {
  return `<section class="card panel narrow">${error ? `<p class="err">${esc(error)}</p>` : ''}<h2>Kabinetni ulash</h2><p class="muted">${esc(p.name)} saytining parolini kiriting. To'lovni ham boshqarish uchun o'sha saytning admin parolini kiriting.</p>
    <form class="stack connect" data-name="${esc(p.name)}" data-url="${esc(p.url)}"><input class="field" type="password" name="pass" placeholder="Sayt paroli" autocomplete="new-password" required><button class="btn">Ulash</button></form></section>`;
}
async function cabinet(p, my, fresh) {
  head(RANGE_LABEL[$('#range').value], `${p.name} — reklama hisoboti`, p.hasPassword);
  if (!p.hasPassword) { $('#view').innerHTML = connectForm(p); return; }
  $('#view').innerHTML = '<div class="card state">Hisobot yuklanmoqda…</div>';
  let d;
  try { d = await projectData(p, fresh); }
  catch (e) { if (my === turn && !e.silent) $('#view').innerHTML = p.id === 'self' ? `<div class="card state err">${esc(e.message)}</div>` : connectForm(p, e.message); return; }
  if (my !== turn) return;
  current = { p, data: d };
  renderCabinet();
}
function model(data) {
  const byCamp = new Map();
  for (const a of data.ads.filter((x) => x.status === 'active')) { if (!byCamp.has(a.campaignId)) byCamp.set(a.campaignId, []); byCamp.get(a.campaignId).push(a); }
  return [...byCamp].map(([id, ads]) => {
    const c = data.campaigns.find((x) => x.id === id) || { id, name: ads[0].campaignName, spend: null };
    ads.sort((a, b) => (b.spend || 0) - (a.spend || 0));
    const groups = new Map();
    for (const a of ads) {
      if (!groups.has(a.adsetId)) groups.set(a.adsetId, { id: a.adsetId, name: a.adsetName, budget: a.dailyBudget, spend: 0, ads: [] });
      const g = groups.get(a.adsetId); g.ads.push(a); g.spend += a.spend || 0;
    }
    const gl = [...groups.values()].sort((a, b) => b.spend - a.spend);
    return { ...c, ads, groups: gl, budget: c.dailyBudget ?? (gl.reduce((s, g) => s + (g.budget || 0), 0) || null) };
  }).sort((a, b) => (b.spend || 0) - (a.spend || 0));
}
function videoCard(a, days, showGroup) {
  const max = Math.max(...days.map((d) => a.perDay[d] || 0), 0.01);
  return `<article class="ad"><div class="thumb" role="button" tabindex="0" data-video="${esc(a.videoId || '')}" aria-label="Videoni ko'rish: ${esc(a.name)}">
      ${a.thumb ? `<img src="${esc(a.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}<span class="play"></span>
      <span class="tspend"><span>Sarflandi</span><b>${money(a.spend)}</b></span></div>
    <div class="body"><div class="name" title="${esc(a.name)}">${esc(a.name)}</div>${showGroup ? `<div class="grp">${esc(a.adsetName)}</div>` : ''}
      <div class="row"><span class="muted">Kunlik byudjet</span><b>${money(a.dailyBudget)}</b></div>
      <div class="row"><span class="muted">Ko'rishlar</span><b>${num(a.impressions)}</b></div>
      ${days.length > 1 ? `<div class="spark" title="Kunlik xarajat">${days.map((d) => `<i style="height:${((a.perDay[d] || 0) / max) * 100}%"></i>`).join('')}</div>` : ''}</div></article>`;
}
function renderCabinet() {
  const { p, data } = current; const t = data.totals; const days = data.days || [];
  const camps = model(data); const count = camps.reduce((s, c) => s + c.ads.length, 0);
  head(`${RANGE_LABEL[data.range?.key] || 'Hisobot'}${days.length ? ' · ' + periodText(data) : ''}`, `${p.name} — reklama hisoboti`, true);
  kpis([kpi('pay', 'Jami xarajat', money(t.spend)), kpi('budget', 'Kunlik byudjet (faol)', money(t.activeDailyBudget)), kpi('video', 'Yoqilgan videolar', count), kpi('camp', 'Yoqilgan kompaniyalar', camps.length)],
    data.mode === 'live' ? [kpi('lead', 'Lidlar', num(t.leads || 0), 'res'), kpi('chat', 'Perepiska (yozishmalar)', num(t.chats || 0), 'res'), kpi('visit', 'Posesheniya (profilga tashrif)', num(t.visits || 0), 'res'), ...(t.regs > 0 ? [kpi('reg', "Ro'yxatdan o'tish", num(t.regs), 'res')] : [])] : []);
  const vals = days.map((d) => t.perDay[d] || 0); const max = Math.max(...vals, 1);
  const chart = vals.length ? `<section class="card chart-card"><div class="card-head"><div><h2>Kunlik xarajat</h2><p class="muted sm">O'rtacha kuniga ${money(vals.reduce((a, b) => a + b, 0) / vals.length)} · eng ko'p ${money(Math.max(...vals))}</p></div><span class="pill">${periodText(data)}</span></div>
    <div class="chart">${days.map((d, i) => `<div class="bar" title="${dm(d)}: ${money(vals[i])}"><em>${vals[i] ? '$' + Math.round(vals[i]) : ''}</em><i style="height:${(vals[i] / max) * 100}%"></i><span>${dm(d)}</span></div>`).join('')}</div></section>` : '';
  const blocks = camps.map((c) => {
    let sel = group[c.id]; if (!c.groups.some((g) => g.id === sel)) sel = '__all';
    const all = { id: '__all', name: 'Hammasi', ads: c.ads, budget: c.budget, spend: c.ads.reduce((s, a) => s + (a.spend || 0), 0) };
    const g = sel === '__all' ? all : c.groups.find((x) => x.id === sel); const multi = c.groups.length > 1;
    return `<details class="camp" open><summary><span class="cname">${esc(c.name)}</span>
      <span class="stat"><small>Guruh / video</small><b>${c.groups.length} / ${c.ads.length}</b></span>
      ${c.budget ? `<span class="stat"><small>Kunlik byudjet</small><b>${money(c.budget)}</b></span>` : ''}
      <span class="stat"><small>Sarflandi</small><b>${money(c.spend)}</b></span>
      ${c.result ? `<span class="stat res"><small>${esc(c.result.label)}${c.result.cost != null ? ' · ' + money(c.result.cost) : ''}</small><b>${num(Math.round(c.result.value))}</b></span>` : ''}
      <svg class="chev" viewBox="0 0 24 24" width="20" height="20"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></summary>
      ${multi ? `<div class="gtabs">${[all, ...c.groups].map((x) => `<button class="gtab ${x.id === sel ? 'on' : ''}" data-camp="${esc(c.id)}" data-group="${esc(x.id)}"><b>${esc(x.name)}</b><small>${x.ads.length} video · ${money(x.spend)}</small></button>`).join('')}</div>` : `<div class="gsingle muted">Guruh: <b>${esc(c.groups[0].name)}</b></div>`}
      <div class="grid">${g.ads.map((a) => videoCard(a, days, multi && sel === '__all')).join('')}</div></details>`;
  }).join('') || '<div class="card empty">Hozir yoqilgan video yo\'q.</div>';
  $('#view').innerHTML = `${data.mode === 'live' ? '' : '<p class="note">Namuna rejimi: jonli ma\'lumot emas.</p>'}${chart}
    <div class="section-head"><h2>Yoqilgan videolar</h2><span class="pill">${camps.length} kompaniya · ${count} video</span></div>${blocks}
    <p class="muted foot">Facebookdan olindi: ${when(Date.parse(data.generatedAt))}</p>`;
}

// ---------- to'lov bo'limlari ----------
function billingPage(title, render) {
  head('Boshqaruv', title, false);
  if (!bills.length) { $('#view').innerHTML = `<div class="card state">To'lov boshqaruvi ulanmagan. <a href="#qoshish">Loyiha qo'shish</a> bo'limida Uyum Mebel uchun uning <b>admin parolini</b> saqlang.</div>`; return; }
  $('#view').innerHTML = bills.map((b) => `<div data-b="${b.p.id}">${bills.length > 1 ? `<div class="section-head"><h2>${esc(b.p.name)}</h2></div>` : ''}${b.error ? `<div class="card state err">${esc(b.p.name)}: ${esc(b.error)}</div>` : render(b)}</div>`).join('');
}
const planName = (b, id) => b.billing.tariffs.find((t) => t.id === id)?.name || id;
function payments() {
  billingPage("To'lovlar", (b) => {
    const sub = b.billing.subscription; const orders = b.orders || [];
    if (bills.length === 1) kpis([
      kpi('reg', 'Faol tarif', sub ? esc(planName(b, sub.tariff)) : "Yo'q"), kpi('budget', 'Amal qilish muddati', sub ? when(sub.until).slice(0, 10) : '—'),
      kpi('chat', 'Kutilayotgan cheklar', orders.filter((o) => o.status === 'pending').length), kpi('lead', 'Telegram', !b.telegram.configured ? "Yo'q" : b.telegram.linked ? 'Ulangan' : '/start kerak'),
    ]);
    return `<section class="card panel"><div class="panel-head"><h2>Cheklar</h2><span class="pill">To'lov ${dmy(b.billing.startDate)} dan</span></div>
      ${orders.length ? `<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Sana</th><th>Loyiha</th><th>Tarif</th><th>Holat</th><th>Amallar</th></tr></thead><tbody>${orders.map((o) => `<tr><td>${when(o.createdAt)}</td><td>${esc(b.p.name)}</td><td><b>${esc(planName(b, o.tariff))}</b>${o.test ? ' <small class="muted">sinov</small>' : ''}</td><td><span class="st ${esc(o.status)}">${STATUS[o.status]}</span></td>
        <td><div class="actions"><button class="btn ghost sm" data-rc="${esc(o.id)}">Chekni ko'rish</button>${o.status === 'pending' ? `<button class="btn sm" data-order="${esc(o.id)}" data-do="approve">Tasdiqlash</button><button class="btn danger sm" data-order="${esc(o.id)}" data-do="reject">Rad etish</button>` : ''}</div></td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">Hali chek kelmagan. Mijoz chek yuklaganda shu yerda va Telegramda chiqadi.</p>'}</section>`;
  });
}
function tariffs() {
  billingPage('Tariflar', (b) => {
    const sub = b.billing.subscription;
    return `<section class="card panel"><div class="panel-head"><h2>${sub ? `Faol: ${esc(planName(b, sub.tariff))}, ${when(sub.until).slice(0, 10)} gacha` : "Faol tarif yo'q"}</h2>${sub ? '<button class="btn ghost sm" data-revoke>Tarifni o\'chirish</button>' : ''}</div>
      <div class="plans">${b.billing.tariffs.map((t) => `<article class="plan ${sub?.tariff === t.id ? 'on' : ''}"><h3>${esc(t.name)}</h3><p class="price"><b>${som(t.price)}</b> / 30 kun</p><ul>${t.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
        <button class="btn ${sub?.tariff === t.id ? '' : 'ghost'}" data-grant="${esc(t.id)}">${sub?.tariff === t.id ? '30 kunga uzaytirish' : "Qo'lda yoqish"}</button></article>`).join('')}</div></section>`;
  });
}
function cardsPage() {
  billingPage("To'lov kartalari", (b) => `<div class="bank-grid">${(b.cards || []).map((c) => `<div class="bank ${c.active ? '' : 'off'}"><div class="num">${esc(c.number)}</div><div class="who"><span>${esc(c.name)}</span><small>${c.active ? "Mijozga ko'rinadi" : 'Yashirilgan'}</small></div>
      <div class="actions"><button class="btn white" data-card="${esc(c.id)}" data-do="toggle">${c.active ? 'Yashirish' : "Ko'rsatish"}</button><button class="btn glass" data-card="${esc(c.id)}" data-do="delete">O'chirish</button></div></div>`).join('') || '<div class="card state">Karta yo\'q: mijoz to\'lov qila olmaydi.</div>'}</div>
    <section class="card panel narrow"><h2>Yangi karta qo'shish</h2><form class="stack card-add"><label>Karta raqami<input class="field" name="number" inputmode="numeric" placeholder="0000 0000 0000 0000" maxlength="23" autocomplete="off" required></label><label>Karta egasi<input class="field" name="owner" placeholder="Ism Familiya" maxlength="60" required></label><button class="btn">Karta qo'shish</button></form></section>`);
}
function addPage() {
  head('Boshqaruv', "Loyiha qo'shish", false);
  $('#view').innerHTML = `<section class="card panel narrow"><h2>Yangi loyiha yoki parolni yangilash</h2><p class="muted">Mavjud manzil kiritilsa, uning paroli yangilanadi.</p>
    <form id="add" class="stack"><label>Loyiha nomi<input class="field" name="title" placeholder="Masalan: Mono Mebel" required></label><label>Sayt manzili<input class="field" name="url" type="url" placeholder="https://…" required></label>
    <label>Sayt paroli<input class="field" name="pass" type="password" autocomplete="new-password" placeholder="To'lovni boshqarish uchun admin paroli" required></label><button class="btn">Saqlash</button></form></section>
    <section class="card panel"><h2>Ulangan loyihalar</h2><div class="tbl-wrap"><table class="tbl"><tbody>${info.projects.map((p) => `<tr><td><b>${esc(p.name)}</b><br><small class="muted">${esc(p.url)}</small></td><td><span class="st ${p.hasPassword ? 'ok' : 'pending'}">${p.hasPassword ? 'Parol saqlangan' : 'Parol kerak'}</span></td>
    <td><div class="actions"><button class="btn ghost sm" data-edit="${esc(p.id)}">Parolni yangilash</button><button class="btn ghost sm" data-del="${esc(p.id)}">Olib tashlash</button></div></td></tr>`).join('') || '<tr><td class="muted">Hali yo\'q</td></tr>'}</tbody></table></div></section>`;
}

// ---------- hodisalar ----------
async function act(path, body, done) {
  await api(path, body || {});
  toast(done);
  await reload();
}
document.addEventListener('click', async (e) => {
  const th = e.target.closest('.thumb');
  if (th && current && !th.classList.contains('playing')) return play(th);
  const b = e.target.closest('button'); if (!b || b.closest('form')) return;
  if (b.dataset.group && current) { group[b.dataset.camp] = b.dataset.group; return renderCabinet(); }
  const id = b.closest('[data-b]')?.dataset.b;
  try {
    if (b.dataset.rc) {
      const r = await raw(`${base(id)}/receipt/${b.dataset.rc}`);
      if (!r.ok) throw new Error('Chek ochilmadi');
      URL.revokeObjectURL($('#rcImg').src); $('#rcImg').src = URL.createObjectURL(await r.blob()); $('#rcDlg').showModal();
    } else if (b.dataset.order) {
      const yes = b.dataset.do === 'approve';
      if (confirm(yes ? 'Pul kartangizga tushdimi? Tasdiqlaysizmi?' : 'Chek rad etilsinmi?')) await act(`${base(id)}/orders/${b.dataset.order}/${b.dataset.do}`, {}, yes ? 'Tasdiqlandi' : 'Rad etildi');
    } else if (b.dataset.card) {
      if (b.dataset.do !== 'delete' || confirm("Karta o'chirilsinmi?")) await act(`${base(id)}/cards/${b.dataset.card}/${b.dataset.do}`, {}, 'Saqlandi');
    } else if (b.dataset.grant) {
      if (confirm("Tarif to'lovsiz, qo'lda yoqilsinmi?")) await act(`${base(id)}/subscription`, { tariff: b.dataset.grant }, 'Tarif yoqildi');
    } else if ('revoke' in b.dataset) {
      if (confirm("Faol tarif o'chirilsinmi?")) await act(`${base(id)}/subscription`, { tariff: null }, "Tarif o'chirildi");
    } else if (b.dataset.del) {
      if (confirm("Loyiha ro'yxatdan olib tashlansinmi?")) await act(`/api/admin/projects/${b.dataset.del}/delete`, {}, 'Olib tashlandi');
    } else if (b.dataset.edit) {
      const p = info.projects.find((x) => x.id === b.dataset.edit); const f = $('#add');
      f.elements.title.value = p.name; f.elements.url.value = p.url; f.elements.pass.focus(); f.scrollIntoView({ block: 'center' });
    }
  } catch (x) { fail(x); }
});
document.addEventListener('submit', async (e) => {
  const f = e.target;
  if (f.id === 'loginForm' || f.closest('dialog')) return;
  e.preventDefault();
  const v = (n) => f.elements.namedItem(n).value;
  try {
    if (f.classList.contains('card-add')) await act(base(f.closest('[data-b]').dataset.b) + '/cards', { number: v('number'), name: v('owner') }, "Karta qo'shildi");
    else if (f.classList.contains('connect')) await act('/api/admin/projects', { name: f.dataset.name, url: f.dataset.url, password: v('pass') }, 'Saqlandi');
    else if (f.id === 'add') await act('/api/admin/projects', { name: v('title'), url: v('url'), password: v('pass') }, 'Loyiha saqlandi');
  } catch (x) { fail(x); }
});
async function play(th) {
  const vid = th.dataset.video; const { p } = current;
  if (!vid) return toast('Bu reklamaning videosi topilmadi');
  document.querySelectorAll('.thumb.playing video').forEach((v) => v.pause());
  th.classList.add('loading');
  try {
    const key = p.id + ':' + vid;
    const v = videoSrc[key] ||= await api(p.id === 'self' ? `/api/video/${vid}` : `/api/admin/projects/${p.id}/video/${vid}`);
    if (!v.src) { if (v.permalink?.startsWith('https://www.facebook.com')) window.open(v.permalink, '_blank', 'noopener'); else toast('Video manbasi Facebookda yopiq'); return; }
    const el = document.createElement('video'); el.src = v.src; el.controls = true; el.autoplay = true; el.playsInline = true;
    th.classList.add('playing'); th.appendChild(el); el.play().catch(() => {});
  } catch (x) { if (!x.silent) toast(x.message); }
  finally { th.classList.remove('loading'); }
}
document.addEventListener('keydown', (e) => {
  const th = e.target.closest?.('.thumb');
  if (th && !th.classList.contains('playing') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); th.click(); }
});
window.addEventListener('hashchange', () => { scrollTo({ top: 0 }); route(); });
$('#range').addEventListener('change', () => {
  const custom = $('#range').value === 'custom'; $('#customDates').hidden = !custom;
  if (!custom) return route();
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' });
  $('#since').max = today; $('#until').max = today; $('#since').value ||= today; $('#until').value ||= today;
});
$('#applyDates').addEventListener('click', (e) => { e.preventDefault(); if (!$('#since').value || !$('#until').value) return toast('Ikkala sanani tanlang'); route(); });
$('#refresh').addEventListener('click', () => reload(true));
$('#logout').addEventListener('click', () => { pw = ''; info = null; turn++; try { sessionStorage.removeItem('adminpw'); } catch {} $('#view').innerHTML = ''; showLogin(); });
$('#pwShow').addEventListener('change', (e) => { $('#pw').type = e.target.checked ? 'text' : 'password'; });
$('#loginForm').addEventListener('submit', (e) => { e.preventDefault(); pw = $('#pw').value.trim(); $('#pw').value = ''; try { sessionStorage.setItem('adminpw', pw); } catch {} reload(); });
if (pw) reload(); else showLogin();
