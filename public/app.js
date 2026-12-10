'use strict';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v) => (v == null ? '—' : '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const num = (v) => (v == null ? '—' : Number(v).toLocaleString('en-US'));
const dm = (d) => d.slice(8, 10) + '.' + d.slice(5, 7);
const LABEL = { active: 'Yoqilgan', inactive: "O'chiq", deleted: "O'chirilgan" };
const RANGE_LABEL = { today: 'Bugun', yesterday: 'Kecha', last_7d: 'Oxirgi 7 kun', last_14d: 'Oxirgi 14 kun', last_30d: 'Oxirgi 30 kun', this_month: 'Shu oy', custom: 'Tanlangan davr' };

const ICON = {
  lead: '<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  chat: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  visit: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="2"/></svg>',
  reg: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M5 12l4 4 10-10" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  spend: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  budget: '<svg viewBox="0 0 24 24" width="22" height="22"><rect x="3" y="6" width="18" height="13" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3 10h18M16 15h2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  video: '<svg viewBox="0 0 24 24" width="22" height="22"><rect x="3" y="5" width="13" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 10l5-3v10l-5-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg>',
  camp: '<svg viewBox="0 0 24 24" width="22" height="22"><path d="M4 10v4h3l6 4V6L7 10H4zM17 9a4 4 0 0 1 0 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg>',
};

let data = null;
let brandInfo = {};
let me = null; // faqat to'lov tizimi yoqilgan saytda to'ldiriladi
const can = (p) => !me || me.perms[p];
const hasMoney = () => can('money');
const selectedGroup = {};
let pw = '';
try { pw = sessionStorage.getItem('pw') || ''; } catch {}
// admin panel kabineti: parol manzil oxirida (#k=...) keladi va darhol manzildan olib tashlanadi
if (location.hash.startsWith('#k=')) {
  try { pw = decodeURIComponent(location.hash.slice(3)); sessionStorage.setItem('pw', pw); } catch {}
  history.replaceState(null, '', location.pathname + location.search);
}
if (new URLSearchParams(location.search).has('embed')) document.documentElement.classList.add('embed');

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { ...(opts.headers || {}), 'X-Site-Password': pw } });
  const j = await res.json().catch(() => ({}));
  if (res.status === 401) { showLogin(Boolean(pw)); throw Object.assign(new Error('Parol kerak'), { silent: true }); }
  if (!res.ok) throw Object.assign(new Error(j.error || 'Xato'), { needTariff: j.needTariff });
  return j;
}

function showLogin(wrong) {
  $('#login').hidden = false; $('#loginErr').hidden = !wrong; $('#pw').focus();
}
$('#loginForm').addEventListener('submit', (e) => {
  e.preventDefault(); pw = $('#pw').value;
  try { sessionStorage.setItem('pw', pw); } catch {}
  $('#login').hidden = true; load();
});

$('#pwShow').addEventListener('click', () => {
  const i = $('#pw'); const show = i.type === 'password';
  i.type = show ? 'text' : 'password'; $('#pwShow').textContent = show ? '🙈' : '👁';
  $('#pwShow').setAttribute('aria-label', show ? 'Parolni yashirish' : "Parolni ko'rsatish"); i.focus();
});

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3500);
}
function busy(text) { $('#busy').hidden = !text; if (text) $('#busyText').textContent = text; }

// Bugungi lidlar: Facebook (Meta) va sayt lidlari, sifatli/sifatsiz soni, bot/CAPI holati
async function loadLeads() {
  const box = $('#leads');
  if (!me || !me.perms || !me.perms.leads) { box.hidden = true; return; }
  try {
    const j = await api('/api/leads/report');
    const ago = (t) => { if (!t) return "yo'q"; const m = Math.round((Date.now() - t) / 60000); return m < 60 ? `${m} daqiqa oldin` : `${Math.round(m / 60)} soat oldin`; };
    const capi = !j.capi ? "hali yo'q" : j.capi.ok ? `✅ ishlayapti (${ago(j.capi.at)})` : `❌ xato: ${esc(j.capi.err)}`;
    box.hidden = false;
    box.innerHTML = `<div class="card-head"><div><h2>Bugungi lidlar</h2><p class="muted sm">Facebook reklamasi va sayt formasi. Sifatni Telegram'dagi ✅/❌ tugmalari bilan belgilanadi.</p></div></div>
      <div class="grid g3">
        <div class="card"><small class="muted">Facebook (Meta) bugun</small><h3>${j.fb && j.fb.count != null ? j.fb.count : '—'}</h3></div>
        <div class="card"><small class="muted">Sayt formasi bugun</small><h3>${j.site}</h3></div>
        <div class="card"><small class="muted">Sifatli / Sifatsiz</small><h3>${j.good} / ${j.bad}</h3></div>
      </div>
      <p class="muted sm">Hali baholanmagan: ${j.pending} ta · Oxirgi lid: ${ago(j.lastLeadAt)} · Meta'ga yuborish (CAPI): ${capi}</p>
      ${j.fb && j.fb.error ? `<p class="muted sm">Meta xatosi: ${esc(j.fb.error)}</p>` : ''}`;
  } catch { box.hidden = true; }
}

async function load(fresh) {
  const r = $('#range').value;
  const q = new URLSearchParams({ range: r });
  if (r === 'custom') { q.set('since', $('#since').value); q.set('until', $('#until').value); }
  if (fresh) q.set('refresh', '1');
  $('#refresh').disabled = true;
  try {
    await brandReady;
    if (brandInfo.billing) await refreshMe();
    const j = await api('/api/data?' + q);
    locked(false);
    data = j; render(); loadLeads();
    window.showFunnel?.(me, api);
    window.showInsights?.(me, api, data);
    window.showExtra?.(me, api, data);
    window.showScripts?.(me, api, data);
    const b = $('#banner');
    if (j.mode === 'snapshot') { b.className = 'banner'; b.textContent = j.note || "Namuna rejimi: jonli ma'lumot uchun Meta token kerak."; b.hidden = false; }
    else if (j.note) { b.className = 'banner'; b.textContent = '⏳ ' + j.note; b.hidden = false; }
    else b.hidden = true;
  } catch (e) {
    if (e.silent) return;
    if (e.needTariff) { data = null; locked(true); $('#banner').hidden = true; return; }
    const b = $('#banner'); b.className = 'banner err'; b.textContent = "Ma'lumot olinmadi: " + e.message; b.hidden = false;
  } finally { $('#refresh').disabled = false; }
}

function setBrand(b) {
  if (!b) return;
  $('#brandSub').textContent = b + ' · reklama kabineti';
  $('#loginBrand').textContent = b + ' — kirish uchun parolni kiriting';
  $('#heroTitle').textContent = b + ' — reklama hisoboti';
  document.title = 'Hisobotchi AI — ' + b;
}
const brandReady = fetch('/api/brand').then((r) => r.json()).then((j) => {
  brandInfo = j; window.__brandInfo = j; document.documentElement.classList.toggle('nofunnel', Boolean(j.funnelOff)); if (!data) setBrand(j.brand);
  if (!j.billing) $('#launchBtn').hidden = !j.launch;
  else if (!j.billing.started) {
    $('#loginNotice').textContent = `📢 ${dateUz(j.billing.startDate)}dan to'lov tizimi joriy etiladi. Tariflar: ${j.billing.tariffs.map((t) => `${t.name} ${som(t.price)}`).join(', ')}`;
    $('#loginNotice').hidden = false;
  }
}).catch(() => {});

function rangeText() {
  if (!data?.days?.length) return RANGE_LABEL[data?.range?.key] || '';
  const d = data.days;
  return d.length > 1 ? `${dm(d[0])}.${d[0].slice(0, 4)} – ${dm(d.at(-1))}.${d.at(-1).slice(0, 4)}` : `${dm(d[0])}.${d[0].slice(0, 4)}`;
}

// faqat Facebookda hozir yoqilgan (ACTIVE) videolar; kompaniya -> guruh -> videolar
function model() {
  const ads = data.ads.filter((a) => a.status === 'active');
  const byCamp = new Map();
  for (const a of ads) { if (!byCamp.has(a.campaignId)) byCamp.set(a.campaignId, []); byCamp.get(a.campaignId).push(a); }
  const camps = [...data.campaigns];
  for (const [id, list] of byCamp) if (!camps.find((c) => c.id === id)) camps.push({ id, name: list[0].campaignName, status: 'active', spend: null });
  return camps.filter((c) => byCamp.has(c.id)).map((c) => {
    const list = byCamp.get(c.id).sort((a, b) => (b.spend || 0) - (a.spend || 0));
    const groups = new Map();
    for (const a of list) {
      if (!groups.has(a.adsetId)) groups.set(a.adsetId, { id: a.adsetId, name: a.adsetName, budget: a.dailyBudget, spend: 0, ads: [] });
      const g = groups.get(a.adsetId); g.ads.push(a); g.spend += a.spend || 0;
    }
    const gl = [...groups.values()].sort((a, b) => b.spend - a.spend);
    const budget = c.dailyBudget ?? (gl.reduce((s, g) => s + (g.budget || 0), 0) || null);
    return { ...c, budget, ads: list, groups: gl, videoSpend: list.reduce((s, a) => s + (a.spend || 0), 0) };
  }).sort((a, b) => (b.spend || 0) - (a.spend || 0));
}

// Yoqilgan videolar soni: bitta video bir nechta kompaniyaga joylangan bo'lsa, bir marta sanaladi
function uniqVideoCount(camps) {
  const seen = new Set();
  for (const c of camps) for (const a of c.ads) seen.add(a.videoId ? 'v:' + a.videoId : 'n:' + String(a.name || '').toLowerCase().trim());
  return seen.size;
}

function render() {
  const { totals: t, days } = data;
  setBrand(data.brand);
  const camps = model();
  const activeAds = uniqVideoCount(camps);
  $('#rangeEyebrow').textContent = (RANGE_LABEL[data.range?.key] || 'Hisobot') + (days.length ? ' · ' + rangeText() : '');
  $('#kpis').innerHTML = [
    ['spend', 'Jami xarajat', money(t.spend)],
    ['budget', 'Kunlik byudjet (faol)', t.activeDailyBudget == null ? '—' : money(t.activeDailyBudget)],
    ['video', 'Yoqilgan videolar', activeAds],
    ['camp', 'Yoqilgan kompaniyalar', camps.length],
  ].filter(([ic]) => hasMoney() || !['spend', 'budget'].includes(ic)).map(([ic, k, v]) => `<div class="kpi"><span class="ic">${ICON[ic]}</span><div style="min-width:0"><small>${k}</small><b>${v}</b></div></div>`).join('');

  const cpr = (n) => (n ? money(t.spend / n) : '—');
  const resCards = [
    ['lead', 'Lidlar', t.leads],
    ['chat', 'Perepiska (yozishmalar)', t.chats],
    ['visit', 'Posesheniya (profilga tashrif)', t.visits],
    ['reg', "Ro'yxatdan o'tish", t.regs],
  ].filter(([, , v], i) => v != null && (i < 3 || v > 0));
  $('#results').innerHTML = resCards.map(([ic, k, v]) => `<div class="kpi res"><span class="ic">${ICON[ic]}</span><div style="min-width:0"><small>${k}</small><b>${num(v || 0)}</b></div></div>`).join('');
  $('#results').hidden = !resCards.length || data.mode !== 'live';
  $('#rangeLabel').textContent = days.length ? rangeText() : '';
  document.querySelector('.chart-card').hidden = !hasMoney();
  document.querySelector('.dl').hidden = !hasMoney();
  const vals = days.map((d) => t.perDay[d] || 0);
  const max = Math.max(...vals, 1);
  const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : 0;
  $('#chartSub').textContent = days.length ? `O'rtacha kuniga ${money(avg)} · eng ko'p ${money(Math.max(...vals, 0))}` : '';
  $('#chart').innerHTML = days.map((d, i) => `<div class="bar" title="${dm(d)}: ${money(vals[i])}"><em>${vals[i] ? '$' + Math.round(vals[i]) : ''}</em><i style="height:${(vals[i] / max) * 100}%"></i><span>${dm(d)}</span></div>`).join('')
    || '<p class="muted">Bu davrda xarajat yo\'q.</p>';

  $('#adsCount').textContent = `${camps.length} kompaniya · ${activeAds} video`;
  $('#campaigns').innerHTML = camps.map((c) => {
    let sel = selectedGroup[c.id];
    if (sel !== '__all' && !c.groups.some((g) => g.id === sel)) sel = '__all';
    const all = { id: '__all', name: 'Hammasi', budget: c.budget, spend: c.videoSpend, ads: c.ads };
    const g = sel === '__all' ? all : c.groups.find((x) => x.id === sel);
    const multi = c.groups.length > 1;
    const tabs = multi ? `<div class="gtabs" role="tablist">${[all, ...c.groups].map((x) => `
      <button class="gtab ${x.id === sel ? 'on' : ''}" data-camp="${esc(c.id)}" data-group="${esc(x.id)}" role="tab" aria-selected="${x.id === sel}">
        <b>${esc(x.name)}</b><small>${x.ads.length} video${hasMoney() ? ` · ${money(x.spend)}` : ''}${x.budget ? ` · kunlik ${money(x.budget)}` : ''}</small>
      </button>`).join('')}</div>` : '';
    return `<details class="camp" open><summary>
      <span class="cname">${esc(c.name)}</span>
      <span class="stat"><small>Guruh / video</small><b>${c.groups.length} / ${c.ads.length}</b></span>
      ${c.budget ? `<span class="stat"><small>Kunlik byudjet</small><b>${money(c.budget)}</b></span>` : ''}
      ${hasMoney() ? `<span class="stat"><small>Sarflandi</small><b>${money(c.spend)}</b></span>` : ''}
      ${c.result ? `<span class="stat res"><small>${esc(c.result.label)}${c.result.cost != null ? ' · ' + money(c.result.cost) : ''}</small><b>${num(Math.round(c.result.value))}</b></span>` : ''}
      ${c.leads && !/Lid/.test(c.result?.label || '') ? `<span class="stat"><small>Lidlar</small><b>${num(c.leads)}</b></span>` : ''}
      <svg class="chev" viewBox="0 0 24 24" width="20" height="20"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>
    </summary>${tabs}
    ${multi ? '' : `<div class="gsingle muted">Guruh: <b>${esc(c.groups[0].name)}</b>${g.budget ? ` · kunlik ${money(g.budget)}` : ''}</div>`}
    <div class="grid">${g.ads.map((a) => card(a, days, multi && sel === '__all')).join('')}</div></details>`;
  }).join('') || `<div class="card empty">Hozir yoqilgan video yo'q.</div>`;
  renderOff();
  $('#updated').textContent = (data.mode === 'live' ? 'Facebookdan olindi: ' : 'Namuna sanasi: ') + new Date(data.generatedAt).toLocaleString('uz-UZ');
}

function card(a, days, showGroup) {
  const max = Math.max(...days.map((d) => a.perDay[d] || 0), 0.01);
  const spark = days.length > 1
    ? `<div class="spark" title="Kunlik xarajat">${days.map((d) => `<i style="height:${((a.perDay[d] || 0) / max) * 100}%"></i>`).join('')}</div>` : '';
  const acts = data.canEdit && can('pause') ? `<div class="acts">
      <button class="btn ghost" data-act="pause" data-id="${a.id}">O'chirish</button>
      ${can('delete') ? `<button class="btn danger" data-act="delete" data-id="${a.id}" title="Butunlay o'chirish" aria-label="Butunlay o'chirish">🗑</button>` : ''}
    </div>` : '';
  return `<article class="ad">
    <div class="thumb" role="button" tabindex="0" data-video="${esc(a.videoId || '')}" data-ad="${esc(a.id)}" aria-label="Videoni ko'rish: ${esc(a.name)}">
      ${a.thumb ? `<img src="${esc(a.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : ''}
      <span class="play"></span>
      ${hasMoney() ? `<span class="tspend"><span>Sarflandi</span><b>${money(a.spend)}</b></span>` : ''}
    </div>
    <div class="body">
      <div class="name" title="${esc(a.name)}">${esc(a.name)}</div>
      ${showGroup ? `<div class="grp" title="Guruh">${esc(a.adsetName)}</div>` : ''}
      ${hasMoney() ? `<div class="row"><span class="muted">Kunlik byudjet</span><b>${money(a.dailyBudget)}</b></div>` : ''}
      <div class="row"><span class="muted">Ko'rishlar</span><b>${num(a.impressions)}</b></div>
      ${hasMoney() ? resultRow(a) : ''}
      ${spark}${hasMoney() ? dailyList(a, days) : ''}${acts}
    </div></article>`;
}

const RATE = { good: ['yaxshi', 'good'], ok: ["o'rtacha", 'ok'], bad: ['yomon', 'bad'], few: ["natija yo'q", 'few'] };
function resultRow(a) {
  const r = a.result;
  if (!r) return '';
  const [word, cls] = RATE[r.rating] || ['', ''];
  return `<div class="row"><span class="muted">${esc(r.label)}</span><b>${num(Math.round(r.value || 0))}${r.cost != null ? ` · ${money(r.cost)}` : ''}</b></div>
    ${word ? `<div><span class="rate ${cls}">${word}</span></div>` : ''}`;
}

// Video kunma-kun qancha sarflangani
function dailyList(a, days) {
  if (!days.length) return '';
  const rows = [...days].reverse().map((d) => `<li><span>${dm(d)}</span><b>${money(a.perDay[d] || 0)}</b></li>`).join('');
  return `<details class="daily"${days.length <= 7 ? ' open' : ''}><summary>Kunlar bo'yicha xarajat</summary><ul>${rows}</ul></details>`;
}

// ---------- video kartochkaning o'zida o'ynaydi ----------
const videoSrc = {};
document.addEventListener('click', async (e) => {
  const th = e.target.closest('.thumb');
  if (!th || th.classList.contains('playing')) return;
  const vid = th.dataset.video;
  if (!vid) return toast("Bu reklamaning videosi topilmadi");
  document.querySelectorAll('.thumb.playing video').forEach((v) => v.pause());
  th.classList.add('loading');
  try {
    if (!videoSrc[vid]) videoSrc[vid] = await api(`/api/video/${vid}?ad=${encodeURIComponent(th.dataset.ad || '')}`);
    const v = videoSrc[vid];
    if (!v.src && v.iframe) {
      // Facebookning rasmiy reklama ko'rinishi: video sayt ichida o'ynaydi
      const f = document.createElement('iframe');
      f.src = v.iframe; f.allow = 'autoplay; encrypted-media; fullscreen'; f.setAttribute('scrolling', 'no'); f.title = 'Reklama videosi';
      th.classList.add('playing', 'framed'); th.appendChild(f);
      return;
    }
    if (!v.src) {
      if (v.permalink) { window.open(v.permalink, '_blank', 'noopener'); return; }
      return toast('Video manbasi Facebookda yopiq');
    }
    const el = document.createElement('video');
    el.src = v.src; el.controls = true; el.autoplay = true; el.playsInline = true;
    const img = th.querySelector('img'); if (img) el.poster = img.src;
    el.addEventListener('error', () => toast('Video ochilmadi'));
    th.classList.add('playing');
    th.appendChild(el);
    el.play().catch(() => {});
  } catch (err) { if (!err.silent) toast(err.message); }
  finally { th.classList.remove('loading'); }
});

document.addEventListener('keydown', (e) => {
  const th = e.target.closest?.('.thumb');
  if (th && !th.classList.contains('playing') && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); th.click(); }
});

// ---------- tasdiqlash oynasi ----------
const TEXT = {
  activate: ['Videoni yoqasizmi?', 'Yoqish', 'btn', "Bu video Facebookda ham darhol yoqiladi va pul sarflana boshlaydi."],
  pause: ["Videoni o'chirasizmi?", "O'chirish", 'btn', "Bu video Facebookda ham darhol to'xtatiladi (pauza). Keyin qayta yoqish mumkin."],
  delete: ["Videoni butunlay o'chirasizmi?", "Ha, o'chirish", 'btn danger', "Video Facebookdan butunlay o'chiriladi va hisobotda ko'rinmaydi. Buni QAYTARIB BO'LMAYDI."],
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const ad = data?.ads.find((x) => x.id === b.dataset.id);
  if (!ad) return toast('Bu video tanlangan davr hisobotida yo\'q. Davrni "Oxirgi 7 kun" qiling');
  const [title, ok, cls, text] = TEXT[b.dataset.act];
  $('#cTitle').textContent = title; $('#cText').textContent = text;
  $('#cName').textContent = ad.name; $('#cCamp').textContent = ad.campaignName;
  $('#cImg').src = ad.thumb || ''; $('#cImg').hidden = !ad.thumb;
  $('#cOk').textContent = ok; $('#cOk').className = cls; $('#cOk').disabled = false;
  $('#cErr').hidden = true;
  const dlg = $('#confirm');
  dlg.dataset.id = ad.id; dlg.dataset.act = b.dataset.act;
  dlg.showModal();
});
$('#cOk').addEventListener('click', async (e) => {
  e.preventDefault();
  const dlg = $('#confirm');
  const btn = $('#cOk'); btn.disabled = true; btn.textContent = 'Bajarilmoqda…';
  try {
    await api(`/api/ads/${dlg.dataset.id}/${dlg.dataset.act}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ confirm: true }),
    });
    dlg.close();
    toast('Facebookda bajarildi. Hisobot yangilanmoqda…');
    await load(true);
    toast('Hisobot yangilandi ✓');
  } catch (err) {
    $('#cErr').textContent = err.message; $('#cErr').hidden = false;
    btn.disabled = false; btn.textContent = TEXT[dlg.dataset.act][1];
  }
});

// ---------- boshqaruv ----------
document.addEventListener('click', (e) => {
  const t = e.target.closest('.gtab');
  if (!t) return;
  selectedGroup[t.dataset.camp] = t.dataset.group;
  render();
});
$('#range').addEventListener('change', () => {
  const custom = $('#range').value === 'custom';
  $('#customDates').hidden = !custom;
  if (!custom) return load();
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' });
  $('#since').max = today; $('#until').max = today;
  if (!$('#since').value) $('#since').value = data?.range?.since || today;
  if (!$('#until').value) $('#until').value = data?.range?.until || today;
  $('#since').focus();
});
$('#since').addEventListener('change', () => { $('#until').min = $('#since').value; if ($('#until').value < $('#since').value) $('#until').value = $('#since').value; });
$('#applyDates').addEventListener('click', () => {
  if (!$('#since').value || !$('#until').value) return toast('Ikkala sanani tanlang');
  if ($('#until').value < $('#since').value) return toast("Tugash sanasi boshlanishdan oldin bo'lishi mumkin emas");
  load();
});
$('#refresh').addEventListener('click', () => load(true));

// ---------- o'chiq videolarni qayta yoqish (Max) ----------
function renderOff() {
  $('#offWrap').hidden = true; return; // o'chiq videolar ro'yxati ko'rsatilmaydi
  // faqat o'zi pauzada turgan videolar: guruh yoki kompaniya o'chiq bo'lsa, yoqish natija bermaydi
  const list = me && can('activate') && data.canEdit ? data.ads.filter((a) => a.status === 'inactive' && a.rawStatus === 'PAUSED') : [];
  $('#offWrap').hidden = !list.length;
  $('#offCount').textContent = list.length + ' video';
  $('#offList').innerHTML = list.map((a) => `<div class="off-row">
    <div><b>${esc(a.name)}</b><small class="muted">${esc(a.campaignName)} · ${esc(a.adsetName)}</small></div>
    <button class="btn sm" data-act="activate" data-id="${esc(a.id)}">Yoqish</button></div>`).join('');
}

// ---------- tariflar va to'lov ----------
const som = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm";
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const dateUz = (d) => `${Number(d.slice(8, 10))}-${MONTHS[Number(d.slice(5, 7)) - 1]}`;
const dayOf = (ms) => new Date(ms).toLocaleDateString('en-GB', { timeZone: 'Asia/Tashkent' }).replaceAll('/', '.');

async function refreshMe() {
  me = await api('/api/me');
  $('#launchBtn').hidden = !(brandInfo.launch && me.perms.launch);
  renderTariffs();
}
function renderTariffs() {
  const b = me?.billing;
  $('#tariffs').hidden = !b;
  if (!b) return;
  const sub = b.subscription; const o = b.lastOrder;
  const cur = sub && b.tariffs.find((t) => t.id === sub.tariff);
  document.documentElement.classList.toggle('is-admin', me.role === 'admin');
  if (me.role === 'admin') {
    // admin uchun: loyiha qaysi tarifni sotib olgani (sotish kartalari emas)
    const ST = { pending: '⏳ tasdiq kutilmoqda', approved: '✅ tasdiqlangan', rejected: '❌ rad etilgan' };
    $('#tTitle').textContent = 'Loyiha tarifi';
    $('#tSub').textContent = cur ? `Faol tarif: ${cur.name} (${som(cur.price)}), ${dayOf(sub.until)} gacha.` : (b.started ? "Faol tarif yo'q: mijoz cheklangan rejimda." : `Tarif sotib olinmagan. To'lov tizimi ${dateUz(b.startDate)}dan boshlanadi, ungacha hamma imkoniyat ochiq.`);
    $('#tContact').hidden = true;
    const st = $('#tState'); st.hidden = !o;
    if (o) st.textContent = `Oxirgi chek: ${(b.tariffs.find((t) => t.id === o.tariff) || {}).name || o.tariff} — ${ST[o.status] || o.status}${o.test ? ' (sinov)' : ''}`;
    $('#tCards').innerHTML = `<div class="adm-plan"><div><small>Joriy tarif</small><b>${cur ? esc(cur.name) : "Yo'q"}</b></div><div><small>Amal qiladi</small><b>${cur ? dayOf(sub.until) + ' gacha' : '—'}</b></div><div><small>To'lov kartalari</small><b>${b.cards.length} ta</b></div></div>`;
    return;
  }
  $('#tTitle').textContent = !b.started ? `📢 ${dateUz(b.startDate)}dan to'lov tizimi joriy etiladi` : 'Tariflar';
  $('#tSub').textContent = !b.started
    ? `${dateUz(b.startDate)}dan sotib olishingiz mumkin bo'lgan tariflar. Ungacha sayt hozirgidek ishlaydi.${cur ? ` Tasdiqlangan tarif: ${cur.name}.` : ''}`
    : cur ? `Faol tarif: ${cur.name}, ${dayOf(sub.until)} gacha.` : "Hisobotdan foydalanish uchun tarif tanlang.";
  // tarif tugashiga oz qolsa: yuqorida ogohlantirish
  const warn = sub && sub.daysLeft <= 3; const ban = $('#subWarn');
  if (ban) { ban.hidden = !warn; if (warn) ban.innerHTML = `⏰ ${esc(cur?.name || '')} tarifi tugashiga <b>${sub.daysLeft} kun</b> qoldi (${dayOf(sub.until)}). <a href="#tariffs">Uzaytirish</a>`; }
  const ct = $('#tContact'); ct.hidden = !b.contact;
  if (b.contact) ct.innerHTML = `Savollar va to'lov bo'yicha: <a href="https://t.me/${encodeURIComponent(b.contact)}" target="_blank" rel="noopener">@${esc(b.contact)}</a>`;
  const st = $('#tState');
  st.hidden = !o || !['pending', 'rejected'].includes(o.status);
  if (!st.hidden) st.textContent = o.status === 'pending' ? '⏳ Chekingiz yuborildi. Tasdiqlanishi kutilmoqda.' : "❌ Oxirgi chek tasdiqlanmadi. To'lovni tekshirib, qayta yuboring.";
  $('#tCards').innerHTML = b.tariffs.map((t) => `<article class="plan ${sub?.tariff === t.id ? 'on' : ''}">
    <h3>${esc(t.name)}</h3><p class="price"><b>${som(t.price)}</b> / 30 kun</p>
    <ul>${t.features.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
    ${b.canBuy ? `<button class="btn" data-buy="${t.id}" ${o?.status === 'pending' ? 'disabled' : ''}>${sub?.tariff === t.id ? 'Uzaytirish' : !b.started && me.role === 'admin' ? 'Sinov to\'lovi' : "To'lash va chek yuborish"}</button>` : ''}
  </article>`).join('');
}
function locked(on) {
  document.body.classList.toggle('locked', on);
  if (on) { $('#launchBtn').hidden = true; $('#heroTitle').textContent = (brandInfo.brand || '') + ' — tarif kerak'; $('#rangeEyebrow').textContent = 'Hisobot yopiq'; }
}
let buying = null;
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-buy]');
  if (!b) return;
  const t = me.billing.tariffs.find((x) => x.id === b.dataset.buy);
  const list = me.billing.cards;
  buying = t.id;
  $('#payForm').reset(); $('#payErr').hidden = true; $('#paySend').disabled = false;
  $('#payTitle').textContent = `${t.name} tarifi: ${som(t.price)} / 30 kun`;
  $('#payFileName').textContent = '📎 Chekni tanlang (JPG, PNG yoki PDF)';
  const note = $('#payNote'); note.hidden = me.billing.started;
  if (!me.billing.started) note.textContent = `Hozir to'lasangiz, tarif ${dateUz(me.billing.startDate)}dan boshlab 30 kun amal qiladi.`;
  $('#payCards').innerHTML = list.map((c) => `<div class="paycard"><b>${esc(c.number)}</b><span>${esc(c.name)}</span>
    <button type="button" class="btn ghost sm" data-copy="${esc(c.number)}">Raqamni nusxalash</button></div>`).join('') || '<div class="paycard">Karta hali kiritilmagan</div>';
  $('#paySend').disabled = !list.length;
  $('#payDlg').showModal();
});
$('#payCards').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-copy]');
  if (b) navigator.clipboard?.writeText(b.dataset.copy.replace(/\s/g, '')).then(() => toast('Karta raqami nusxalandi'), () => toast('Nusxalab bo\'lmadi'));
});
$('#payCancel').addEventListener('click', () => $('#payDlg').close());
$('#payForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = $('#payFile').files[0];
  const err = (m) => { $('#payErr').textContent = m; $('#payErr').hidden = false; $('#paySend').disabled = false; };
  if (!f) return err('Chekni tanlang');
  if (f.size > 8 * 1024 * 1024) return err('Fayl 8 MB dan katta');
  $('#paySend').disabled = true;
  try {
    await api('/api/billing/order?tariff=' + buying, { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: f });
    $('#payDlg').close(); toast('Chek yuborildi. Tasdiqlanishini kuting.');
    await refreshMe();
  } catch (x) { if (!x.silent) err(x.message); }
});
// chek kutilayotganda holatni tekshirib turamiz
setInterval(async () => {
  if (document.hidden || me?.billing?.lastOrder?.status !== 'pending') return;
  try { await refreshMe(); if (me.billing.lastOrder.status !== 'pending') { toast(me.billing.lastOrder.status === 'approved' ? 'Tarif faollashtirildi ✓' : 'Chek tasdiqlanmadi'); load(true); } } catch {}
}, 15_000);
setInterval(() => !document.hidden && !document.querySelector('dialog[open]') && !document.querySelector('.thumb.playing') && load(), 15 * 60_000);
load();

// ---------- yuklab olish: Excel / PowerPoint / PDF ----------
$('#dlBtn').addEventListener('click', (e) => {
  e.stopPropagation();
  const m = $('#dlMenu'); m.hidden = !m.hidden; $('#dlBtn').setAttribute('aria-expanded', String(!m.hidden));
});
document.addEventListener('click', (e) => { if (!e.target.closest('.dl')) $('#dlMenu').hidden = true; });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('#dlMenu').hidden = true; });
$('#dlMenu').addEventListener('click', async (e) => {
  const b = e.target.closest('button[data-fmt]'); if (!b) return;
  $('#dlMenu').hidden = true;
  if (!data) return toast("Avval hisobot yuklansin");
  const fmt = b.dataset.fmt;
  try {
    busy(fmt === 'xlsx' ? 'Excel tayyorlanmoqda…' : fmt === 'pptx' ? 'PowerPoint tayyorlanmoqda…' : 'PDF tayyorlanmoqda…');
    if (fmt === 'xlsx') await exportXlsx();
    if (fmt === 'pptx') await exportPptx();
    if (fmt === 'pdf') await exportPdf();
    toast('Hisobot yuklab olindi ✓');
  } catch (err) { console.error(err); toast('Yuklab bo\'lmadi: ' + err.message); }
  finally { busy(''); }
});

const libs = {};
function loadLib(src) {
  return libs[src] ||= new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = src; s.onload = res;
    s.onerror = () => { delete libs[src]; rej(new Error('kutubxona yuklanmadi')); };
    document.head.appendChild(s);
  });
}
function fileBase() {
  const b = (data.brand || 'hisobot').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const d = data.days || [];
  return `hisobot-${b}-${d[0] || ''}${d.length > 1 ? '_' + d.at(-1) : ''}`;
}
const imgCache = {};
async function imgData(url) {
  if (!url) return null;
  if (url in imgCache) return imgCache[url];
  const job = (async () => {
    try {
      const r = await fetch('/api/img?u=' + encodeURIComponent(url), { headers: { 'X-Site-Password': pw } });
      if (!r.ok) return null;
      const blob = await r.blob();
      return await new Promise((res) => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(blob); });
    } catch { return null; }
  })();
  imgCache[url] = job;
  const v = await job;
  imgCache[url] = v; // keyin sinxron o'qish uchun tayyor qiymat
  return v;
}
async function preloadImages(ads) {
  const urls = [...new Set(ads.map((a) => a.thumb).filter(Boolean))];
  for (let i = 0; i < urls.length; i += 6) await Promise.all(urls.slice(i, i + 6).map(imgData));
}

async function exportXlsx() {
  await loadLib('vendor/xlsx.full.min.js');
  const camps = model(); const t = data.totals; const days = data.days;
  const wb = XLSX.utils.book_new();
  const sheet = (rows, widths) => { const ws = XLSX.utils.aoa_to_sheet(rows); ws['!cols'] = widths.map((w) => ({ wch: w })); return ws; };
  XLSX.utils.book_append_sheet(wb, sheet([
    [`Hisobotchi AI — ${data.brand || ''}`], [],
    ['Davr', rangeText()],
    ['Jami xarajat (USD)', +t.spend.toFixed(2)],
    ['Kunlik byudjet, faol (USD)', t.activeDailyBudget ?? ''],
    ['Yoqilgan videolar', uniqVideoCount(camps)],
    ['Yoqilgan kompaniyalar', camps.length],
    ['Lidlar', t.leads ?? ''], ['Perepiska', t.chats ?? ''], ['Posesheniya', t.visits ?? ''], ["Ro'yxatdan o'tish", t.regs ?? ''],
    ['Tayyorlangan', new Date().toLocaleString('uz-UZ')],
  ], [30, 28]), 'Umumiy');
  XLSX.utils.book_append_sheet(wb, sheet([['Sana', 'Xarajat (USD)'], ...days.map((d) => [d, +(t.perDay[d] || 0).toFixed(2)])], [14, 16]), 'Kunlik xarajat');
  XLSX.utils.book_append_sheet(wb, sheet([['Kompaniya', 'Guruhlar', 'Yoqilgan videolar', 'Kunlik byudjet (USD)', 'Sarflandi (USD)', 'Asosiy natija', 'Natija soni', 'Natija narxi (USD)', 'Lidlar', 'Perepiska', 'Posesheniya', "Ro'yxatdan o'tish"],
    ...camps.map((c) => [c.name, c.groups.length, c.ads.length, c.budget ?? '', +(c.spend || 0).toFixed(2), c.result?.label || '', c.result ? Math.round(c.result.value) : '',
      c.result?.cost != null ? +Number(c.result.cost).toFixed(2) : '', c.leads || 0, c.chats || 0, c.visits || 0, c.regs || 0])], [44, 10, 18, 20, 16, 18, 12, 16, 10, 12, 12, 16]), 'Kompaniyalar');
  const head = ['Kompaniya', 'Guruh', 'Video', 'Guruh kunlik byudjeti (USD)', 'Sarflandi (USD)', "Ko'rishlar", 'Kliklar', 'CTR %', ...days];
  const rows = [];
  for (const c of camps) for (const a of c.ads) {
    rows.push([c.name, a.adsetName, a.name, a.dailyBudget ?? '', +(a.spend || 0).toFixed(2), a.impressions ?? '', a.clicks ?? '',
      a.impressions ? +((a.clicks / a.impressions) * 100).toFixed(2) : '', ...days.map((d) => +(a.perDay[d] || 0).toFixed(2))]);
  }
  XLSX.utils.book_append_sheet(wb, sheet([head, ...rows], [36, 30, 40, 16, 14, 12, 10, 8, ...days.map(() => 11)]), 'Videolar');
  XLSX.writeFile(wb, fileBase() + '.xlsx');
}

async function exportPptx() {
  await loadLib('vendor/pptxgen.bundle.js');
  const camps = model(); const t = data.totals; const days = data.days;
  await preloadImages(camps.flatMap((c) => c.ads));
  const p = new PptxGenJS(); p.layout = 'LAYOUT_WIDE';
  const BLUE = '1D4ED8', INK = '0B1B3A', MUTED = '5B6B88', FONT = 'Calibri';

  let s = p.addSlide(); s.background = { color: '1E3A8A' };
  s.addText('Hisobotchi AI', { x: 0.7, y: 2.2, w: 12, h: 0.9, fontSize: 44, bold: true, color: 'FFFFFF', fontFace: FONT });
  s.addText(`${data.brand || ''} — reklama hisoboti`, { x: 0.7, y: 3.1, w: 12, h: 0.6, fontSize: 24, color: 'DBE6FF', fontFace: FONT });
  s.addText(rangeText(), { x: 0.7, y: 3.8, w: 12, h: 0.5, fontSize: 18, color: 'BFD1FF', fontFace: FONT });

  s = p.addSlide();
  s.addText('Umumiy ko\'rsatkichlar', { x: 0.5, y: 0.35, w: 12, h: 0.6, fontSize: 26, bold: true, color: INK, fontFace: FONT });
  const k = [['Jami xarajat', money(t.spend)], ['Kunlik byudjet (faol)', t.activeDailyBudget == null ? '—' : money(t.activeDailyBudget)],
    ['Yoqilgan videolar', String(uniqVideoCount(camps))], ['Yoqilgan kompaniyalar', String(camps.length)]];
  k.forEach(([l, v], i) => {
    const x = 0.5 + i * 3.1;
    s.addShape(p.ShapeType.roundRect, { x, y: 1.15, w: 2.9, h: 1.25, fill: { color: 'EAF1FF' }, line: { color: 'EAF1FF' }, rectRadius: 0.12 });
    s.addText(l, { x: x + 0.2, y: 1.25, w: 2.6, h: 0.4, fontSize: 13, color: MUTED, fontFace: FONT });
    s.addText(v, { x: x + 0.2, y: 1.65, w: 2.6, h: 0.6, fontSize: 26, bold: true, color: BLUE, fontFace: FONT });
  });
  if (days.length) {
    s.addChart(p.ChartType.line, [{ name: 'Xarajat (USD)', labels: days.map(dm), values: days.map((d) => +(t.perDay[d] || 0).toFixed(2)) }], {
      x: 0.5, y: 2.7, w: 12.3, h: 4.4, chartColors: ['2563EB'], lineSize: 2.5, lineDataSymbol: 'circle', lineDataSymbolSize: 7,
      showValue: true, dataLabelFontSize: 10, dataLabelPosition: 't', catAxisLabelFontSize: 11, valAxisLabelFontSize: 10,
      showLegend: false, showTitle: true, title: 'Kunlik xarajat', titleFontSize: 14,
    });
  }

  if (camps.length) {
    s = p.addSlide();
    s.addText("Kompaniyalar bo'yicha xarajat", { x: 0.5, y: 0.35, w: 12, h: 0.6, fontSize: 26, bold: true, color: INK, fontFace: FONT });
    const sorted = [...camps].sort((a, b) => (b.spend || 0) - (a.spend || 0));
    s.addChart(p.ChartType.bar, [{ name: 'Sarflandi (USD)', labels: sorted.map((c) => c.name), values: sorted.map((c) => +(c.spend || 0).toFixed(2)) }], {
      x: 0.5, y: 1.1, w: 12.3, h: 5.9, barDir: 'bar', chartColors: ['2563EB'], showValue: true, dataLabelFontSize: 10,
      catAxisLabelFontSize: 11, valAxisLabelFontSize: 10, showLegend: false,
    });
  }

  for (const c of camps) {
    const per = 6;
    for (let i = 0; i < c.ads.length; i += per) {
      s = p.addSlide();
      s.addText(`Kompaniya: ${c.name}`, { x: 0.5, y: 0.3, w: 12.3, h: 0.55, fontSize: 20, bold: true, color: INK, fontFace: FONT });
      s.addText(`${c.groups.length} guruh · ${c.ads.length} video · kunlik ${money(c.budget)} · sarflandi ${money(c.spend)}${c.result ? ` · ${c.result.label}: ${num(Math.round(c.result.value))}` : ''}${c.ads.length > per ? `  (${i / per + 1}/${Math.ceil(c.ads.length / per)})` : ''}`,
        { x: 0.5, y: 0.82, w: 12.3, h: 0.4, fontSize: 13, color: MUTED, fontFace: FONT });
      const W = 1.9, G = 0.18, H = W * 14 / 9;
      c.ads.slice(i, i + per).forEach((a, j) => {
        const x = 0.5 + j * (W + G), y = 1.4;
        const img = imgCache[a.thumb] && (typeof imgCache[a.thumb] === 'string' ? imgCache[a.thumb] : null);
        s.addShape(p.ShapeType.roundRect, { x, y, w: W, h: H, fill: { color: '2563EB' }, line: { color: '2563EB' }, rectRadius: 0.08 });
        if (img) s.addImage({ data: img, x, y, w: W, h: H, sizing: { type: 'cover', w: W, h: H } });
        s.addText(a.name, { x, y: y + H + 0.08, w: W, h: 0.62, fontSize: 11, bold: true, color: INK, fontFace: FONT, valign: 'top', fit: 'shrink' });
        s.addText(`Guruh: ${a.adsetName}`, { x, y: y + H + 0.7, w: W, h: 0.4, fontSize: 9, color: MUTED, fontFace: FONT, valign: 'top', fit: 'shrink' });
        s.addText(`Sarflandi: ${money(a.spend)}${a.dailyBudget ? `\nKunlik: ${money(a.dailyBudget)}` : ''}`, { x, y: y + H + 1.08, w: W, h: 0.5, fontSize: 10, color: BLUE, bold: true, fontFace: FONT, valign: 'top' });
      });
    }
  }

  // Telegram uslubidagi qisqa xulosa
  s = p.addSlide();
  s.addText('Kompaniyalar va guruhlar', { x: 0.5, y: 0.3, w: 12.3, h: 0.6, fontSize: 24, bold: true, color: INK, fontFace: FONT });
  const lines = [];
  for (const c of camps) {
    lines.push({ text: `Kompaniya: ${c.name}${c.budget ? ` — kunlik ${money(c.budget)}` : ''}${c.result ? ` — ${c.result.label}: ${num(Math.round(c.result.value))}${c.result.cost != null ? ` (${money(c.result.cost)} dan)` : ''}` : ''}`, options: { bold: true, color: BLUE, breakLine: true } });
    for (const g of c.groups) lines.push({ text: `   • ${g.name}${g.budget ? ` — kunlik ${money(g.budget)}` : ''} — ${g.ads.length} video, ${money(g.spend)}`, options: { color: INK, breakLine: true } });
  }
  lines.push({ text: `Natijalar: lid ${num(t.leads || 0)} · perepiska ${num(t.chats || 0)} · posesheniya ${num(t.visits || 0)}${t.regs ? ` · ro'yxatdan o'tish ${num(t.regs)}` : ''}`, options: { bold: true, color: BLUE, breakLine: true } });
  lines.push({ text: `Umumiy kunlik byudjet: ${t.activeDailyBudget == null ? '—' : money(t.activeDailyBudget)}`, options: { bold: true, color: INK } });
  s.addText(lines, { x: 0.5, y: 1.0, w: 12.3, h: 6.2, fontSize: 13, fontFace: FONT, valign: 'top', fit: 'shrink' });

  await p.writeFile({ fileName: fileBase() + '.pptx' });
}

// kunlik xarajat: chiziqli (line) grafik, SVG; PDF uchun
function lineSvg(days, vals, { w = 640, h = 180 } = {}) {
  const max = Math.max(...vals, 1) * 1.15, padL = 36, padR = 12, padT = 14, padB = 26;
  const X = (i) => padL + (days.length < 2 ? 0 : i * (w - padL - padR) / (days.length - 1));
  const Y = (v) => padT + (h - padT - padB) * (1 - v / max);
  const pts = vals.map((v, i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  const area = `${X(0).toFixed(1)},${h - padB} ${pts} ${X(vals.length - 1).toFixed(1)},${h - padB}`;
  const grid = [0, 0.5, 1].map((f) => { const y = (padT + (h - padT - padB) * (1 - f)).toFixed(1); return `<line x1="${padL}" x2="${w - padR}" y1="${y}" y2="${y}" stroke="#e2e9f5"/><text x="${padL - 6}" y="${+y + 4}" font-size="10" text-anchor="end" fill="#5b6b88">$${Math.round(max * f / 1.15)}</text>`; }).join('');
  const dots = vals.map((v, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="3.5" fill="#1d4ed8"/><text x="${X(i).toFixed(1)}" y="${(Y(v) - 8).toFixed(1)}" font-size="10" font-weight="700" text-anchor="middle" fill="#0b1b3a">$${Math.round(v)}</text>`).join('');
  const xl = days.map((d, i) => `<text x="${X(i).toFixed(1)}" y="${h - 8}" font-size="10" text-anchor="middle" fill="#5b6b88">${dm(d)}</text>`).join('');
  return `<svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" xmlns="http://www.w3.org/2000/svg">${grid}<polygon points="${area}" fill="#2563eb" fill-opacity="0.12"/><polyline points="${pts}" fill="none" stroke="#2563eb" stroke-width="2.5" stroke-linejoin="round"/>${dots}${xl}</svg>`;
}
const chunk = (arr, n) => Array.from({ length: Math.ceil(arr.length / n) }, (_, i) => arr.slice(i * n, i * n + n));

async function exportPdf() {
  await loadLib('vendor/html2pdf.bundle.min.js');
  const camps = model(); const t = data.totals; const days = data.days;
  await preloadImages(camps.flatMap((c) => c.ads));
  const img = (u) => (typeof imgCache[u] === 'string' ? imgCache[u] : null);
  const vals = days.map((d) => t.perDay[d] || 0); const max = Math.max(...vals, 1);
  const root = $('#reportRoot');
  root.innerHTML = `
  <div style="font-family:Manrope,Arial,sans-serif;color:#0b1b3a;padding:0 4px">
    <div style="background:linear-gradient(135deg,#1e3a8a,#2563eb);color:#fff;border-radius:16px;padding:22px 24px;margin-bottom:16px">
      <div style="font-size:13px;opacity:.85;font-weight:700;letter-spacing:.08em;text-transform:uppercase">Hisobotchi AI</div>
      <div style="font-size:26px;font-weight:800;margin-top:4px">${esc(data.brand || '')} — reklama hisoboti</div>
      <div style="font-size:14px;opacity:.9;margin-top:4px">${esc(rangeText())} · tayyorlangan ${esc(new Date().toLocaleString('uz-UZ'))}</div>
    </div>
    <div style="display:flex;gap:10px;margin-bottom:16px">
      ${[['Jami xarajat', money(t.spend)], ['Kunlik byudjet (faol)', t.activeDailyBudget == null ? '—' : money(t.activeDailyBudget)],
        ['Yoqilgan videolar', uniqVideoCount(camps)], ['Yoqilgan kompaniyalar', camps.length]].map(([l, v]) =>
        `<div class="r-kpi" style="flex:1;background:#eaf1ff;border-radius:12px;padding:12px 14px"><div style="font-size:11.5px;color:#5b6b88;font-weight:700">${l}</div><div style="font-size:21px;font-weight:800;color:#1d4ed8">${v}</div></div>`).join('')}
    </div>
    ${data.mode === 'live' ? `<div style="display:flex;gap:10px;margin-bottom:16px">${[['Lidlar', t.leads], ['Perepiska', t.chats], ['Posesheniya', t.visits], ["Ro'yxatdan o'tish", t.regs]].filter(([, v], i) => i < 3 || v > 0).map(([l, v]) =>
        `<div class="r-kpi" style="flex:1;border:1px solid #e2e9f5;border-radius:12px;padding:12px 14px"><div style="font-size:11.5px;color:#5b6b88;font-weight:700">${l}</div><div style="font-size:21px;font-weight:800">${num(v || 0)}</div></div>`).join('')}</div>` : ''}
    ${days.length ? `<div class="r-row" style="border:1px solid #e2e9f5;border-radius:12px;padding:14px;margin-bottom:16px">
      <div style="font-weight:800;margin-bottom:4px">Kunlik xarajat</div>
      <div style="font-size:11px;color:#5b6b88;margin-bottom:6px">O'rtacha kuniga ${money(vals.reduce((a, b) => a + b, 0) / Math.max(vals.length, 1))} · eng ko'p ${money(max / 1.15)}</div>
      ${lineSvg(days, vals)}
    </div>` : ''}
    ${camps.map((c) => `
      <div style="margin:18px 0 8px;page-break-before:auto">
        <div class="r-row" style="border-left:4px solid #2563eb;padding:4px 0 4px 10px;margin-bottom:8px">
          <div style="font-size:16px;font-weight:800">Kompaniya: ${esc(c.name)}</div>
          <div style="font-size:12px;color:#5b6b88">${c.groups.length} guruh · ${c.ads.length} video · kunlik ${money(c.budget)} · sarflandi ${money(c.spend)}${c.result ? ` · <b style="color:#1d4ed8">${esc(c.result.label)}: ${num(Math.round(c.result.value))}${c.result.cost != null ? ` (${money(c.result.cost)} dan)` : ''}</b>` : ''}${c.leads && !/Lid/.test(c.result?.label || '') ? ` · lidlar ${num(c.leads)}` : ''}</div>
        </div>
        <div class="r-row" style="font-size:12px;margin:0 0 10px 14px">${c.groups.map((g) => `<div>• <b>${esc(g.name)}</b>${g.budget ? ` — kunlik ${money(g.budget)}` : ''} — ${g.ads.length} video, ${money(g.spend)}</div>`).join('')}</div>
        ${chunk(c.ads, 4).map((row) => `<div class="r-row" style="display:flex;gap:10px;margin-bottom:10px">${row.map((a) => `
          <div class="r-ad" style="width:168px;border:1px solid #e2e9f5;border-radius:10px;overflow:hidden">
            <div style="width:168px;height:261px;background:#2563eb">${img(a.thumb) ? `<img src="${img(a.thumb)}" style="width:168px;height:261px;object-fit:cover;display:block">` : ''}</div>
            <div style="padding:7px 8px">
              <div style="font-size:11px;font-weight:800;line-height:1.3;height:29px;overflow:hidden">${esc(a.name)}</div>
              <div style="font-size:9.5px;color:#5b6b88;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(a.adsetName)}</div>
              <div style="font-size:11px;font-weight:800;color:#1d4ed8;margin-top:3px">${money(a.spend)}${a.dailyBudget ? ` <span style="color:#5b6b88;font-weight:600">· kunlik ${money(a.dailyBudget)}</span>` : ''}</div>
            </div></div>`).join('')}</div>`).join('')}
      </div>`).join('')}
    <div class="r-row" style="margin-top:18px;padding:12px 14px;background:#eaf1ff;border-radius:12px;font-weight:800">Umumiy kunlik byudjet: ${t.activeDailyBudget == null ? '—' : money(t.activeDailyBudget)} · Jami xarajat: ${money(t.spend)}</div>
  </div>`;
  try {
    await html2pdf().set({
      margin: [8, 8, 10, 8], filename: fileBase() + '.pdf',
      image: { type: 'jpeg', quality: 0.9 },
      html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff', scrollX: 0, scrollY: 0 },
      jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
      pagebreak: { mode: ['css', 'legacy'], avoid: ['.r-ad', '.r-row', '.r-kpi'] },
    }).from(root.firstElementChild).save();
  } finally { root.innerHTML = ''; }
}

// ---------- target yoqish: maqsad -> video -> matn -> byudjet ----------
const LDLG = $('#launchDlg');
let lTpls = null;
function lStep(text, pct) {
  $('#lProgress').hidden = false; $('#lStep').textContent = text;
  if (pct != null) $('#lBar').style.width = pct + '%';
}
function lReset(msg) {
  $('#lGo').disabled = false; $('#lCancel').disabled = false;
  if (msg) { $('#lErr').textContent = msg; $('#lErr').hidden = false; }
}
const lGoal = () => document.querySelector('input[name=goal]:checked')?.value;
const lCampObj = () => (lTpls?.[lGoal()] || []).find((c) => c.id === $('#lCamp').value);

function lBudgetInfo() {
  const c = lCampObj(); const add = Number($('#lBudget').value);
  const el = $('#lBudgetInfo');
  if (!c || c.dailyBudget == null || !$('#lBudget').value) { el.hidden = true; return; }
  el.hidden = false;
  el.innerHTML = `Kompaniya kunlik byudjeti: <b>${money(c.dailyBudget)}</b> → <b>${money(c.dailyBudget + (add || 0))}</b>`;
}
function lFillCamps() {
  const list = lTpls?.[lGoal()] || [];
  $('#lCampWrap').hidden = !lGoal();
  if (!list.length) {
    $('#lCamp').innerHTML = '<option value="">Bu maqsadda yoqilgan kompaniya yo\'q</option>';
    $('#lCampInfo').textContent = '';
  } else {
    $('#lCamp').innerHTML = list.map((c) => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('');
  }
  $('#lCamp').disabled = list.length <= 1;
  lCampInfo(); lBudgetInfo();
}
function lCampInfo() {
  const c = lCampObj();
  $('#lCampInfo').innerHTML = c ? `Video shu kompaniyaning <b>${c.adsets.length} ta yoqilgan guruhiga</b> qo'shiladi: ${c.adsets.map((s) => esc(s.name)).join(', ')}` : '';
}

$('#launchBtn').addEventListener('click', async () => {
  $('#lErr').hidden = true; $('#lProgress').hidden = true;
  LDLG.showModal();
  try { lTpls = await api('/api/launch/templates').then((j) => j.templates); lFillCamps(); }
  catch (e) { if (!e.silent) lReset(e.message); }
});
document.querySelectorAll('input[name=goal]').forEach((r) => r.addEventListener('change', lFillCamps));
$('#lCamp').addEventListener('change', () => { lCampInfo(); lBudgetInfo(); });
$('#lBudget').addEventListener('input', lBudgetInfo);
$('#lCancel').addEventListener('click', () => LDLG.close());
$('#lVideo').addEventListener('change', () => {
  const f = $('#lVideo').files[0];
  const v = $('#lPreview');
  if (v.src) URL.revokeObjectURL(v.src);
  if (f) { v.src = URL.createObjectURL(f); v.hidden = false; } else v.hidden = true;
});

function uploadWithProgress(file) {
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', '/api/launch/video');
    x.setRequestHeader('X-Site-Password', pw);
    x.setRequestHeader('X-File-Name', encodeURIComponent(file.name));
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.upload.onprogress = (e) => {
      if (!e.lengthComputable) return;
      const p = e.loaded / e.total;
      lStep(p < 1 ? `Video yuklanmoqda… ${Math.round(p * 100)}%` : 'Video Facebookka yuborilmoqda…', p * 45);
    };
    x.onload = () => {
      let j = {}; try { j = JSON.parse(x.responseText); } catch {}
      x.status === 200 ? resolve(j.videoId) : reject(new Error(j.error || 'Video yuklanmadi'));
    };
    x.onerror = () => reject(new Error('Internet aloqasi uzildi'));
    x.send(file);
  });
}

$('#launchForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#lErr').hidden = true;
  const file = $('#lVideo').files[0];
  const add = Number($('#lBudget').value);
  const c = lCampObj();
  if (!lGoal()) return lReset('Maqsadni tanlang: Perepiska yoki Posesheniya');
  if (!c) return lReset('Bu maqsadda yoqilgan kompaniya yo\'q');
  if (!file) return lReset('Videoni tanlang');
  if (file.size > 300 * 1024 * 1024) return lReset('Video 300 MB dan katta');
  const ok = confirm(`Target yoqilsinmi?\n\nMaqsad: ${lGoal() === 'perepiska' ? 'Perepiska' : 'Posesheniya'}\nKompaniya: ${c.name}\nGuruhlar: ${c.adsets.length} ta (video har biriga qo'shiladi)\nKunlik byudjet: $${c.dailyBudget ?? 0} → $${(c.dailyBudget ?? 0) + add}\nVideo: ${file.name}\n\nFacebookda darhol yoqiladi.`);
  if (!ok) return;
  $('#lGo').disabled = true; $('#lCancel').disabled = true;
  try {
    const videoId = await uploadWithProgress(file);
    for (let i = 0; ; i++) {
      const s = await api(`/api/launch/video/${videoId}`);
      if (s.status === 'ready') break;
      if (s.status === 'error') throw new Error('Facebook videoni qabul qilmadi');
      if (i > 90) throw new Error('Video juda uzoq qayta ishlanmoqda. Birozdan keyin qayta urinib ko\'ring');
      lStep('Facebook videoni tayyorlamoqda…', 50 + Math.min(i, 35));
      await new Promise((r) => setTimeout(r, 4000));
    }
    lStep('Guruhlarga video qo\'shilmoqda, byudjet oshirilmoqda…', 90);
    const r = await api('/api/launch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: true, campaignId: c.id, videoId, text: $('#lText').value, title: $('#lTitle').value, addBudget: add }),
    });
    lStep(`Tayyor ✓ ${r.ads.length} guruhga qo'shildi, byudjet $${r.oldBudget} → $${r.newBudget}`, 100);
    toast(`Target yoqildi: ${r.ads.length} guruh, kunlik $${r.newBudget}`);
    $('#launchForm').reset(); $('#lPreview').hidden = true; $('#lCampWrap').hidden = true; $('#lBudgetInfo').hidden = true;
    setTimeout(() => { LDLG.close(); $('#lProgress').hidden = true; lReset(); }, 2200);
    await load(true);
  } catch (err) {
    lReset(err.silent ? '' : err.message);
  }
});

// ---------- tez o'tish menyusi: ko'rinib turgan bo'limlar ----------
const QUICK = [['videolar', '🎬 Videolar'], ['goal', '🎯 Maqsad'], ['compare', '📊 Solishtirish'], ['audience', '👥 Auditoriya'], ['fatigue', '🔁 Charchash'], ['funnel', '🔻 Voronka'], ['scripts', '🎬 Ssenariylar'], ['spy', '🕵️ Raqobatchilar'], ['xarajat', '💵 Xarajat'], ['tariffs', '💳 Tarif']];
function buildQuick() {
  const nav = $('#quick'); if (!nav) return;
  const items = QUICK.filter(([id]) => { const el = document.getElementById(id); return el && !el.hidden && el.offsetParent !== null; });
  nav.hidden = items.length < 3;
  nav.innerHTML = `<div class="quick-in">${items.map(([id, t]) => `<a href="#${id}" data-q="${id}">${t}</a>`).join('')}</div>`;
}
document.addEventListener('click', (e) => {
  const q = e.target.closest('[data-q]'); if (!q) return;
  e.preventDefault();
  document.getElementById(q.dataset.q)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});
new MutationObserver(() => { clearTimeout(buildQuick.t); buildQuick.t = setTimeout(buildQuick, 300); })
  .observe(document.querySelector('main'), { attributes: true, attributeFilter: ['hidden'], subtree: true, childList: true });

$('#payFile')?.addEventListener('change', (e) => { const f = e.target.files[0]; $('#payFileName').textContent = f ? `✅ ${f.name}` : '📎 Chekni tanlang (JPG, PNG yoki PDF)'; });
