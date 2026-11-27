'use strict';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (v) => (v == null ? '—' : '$' + Number(v).toFixed(2));
const dm = (d) => d.slice(8, 10) + '.' + d.slice(5, 7);
const LABEL = { active: 'Yoqilgan', inactive: "O'chiq", deleted: "O'chirilgan" };

let data = null;
const selectedGroup = {};
let pw = '';
try { pw = sessionStorage.getItem('pw') || ''; } catch {}

async function api(path, opts = {}) {
  const res = await fetch(path, { ...opts, headers: { ...(opts.headers || {}), 'X-Site-Password': pw } });
  const j = await res.json().catch(() => ({}));
  if (res.status === 401) { showLogin(Boolean(pw)); throw Object.assign(new Error('Parol kerak'), { silent: true }); }
  if (!res.ok) throw new Error(j.error || 'Xato');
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

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 3500);
}

async function load(fresh) {
  const r = $('#range').value;
  const q = new URLSearchParams({ range: r });
  if (r === 'custom') { q.set('since', $('#since').value); q.set('until', $('#until').value); }
  if (fresh) q.set('refresh', '1');
  $('#refresh').disabled = true;
  try {
    const j = await api('/api/data?' + q);
    data = j; render();
    const b = $('#banner');
    if (j.mode === 'snapshot') { b.className = 'banner'; b.textContent = j.note || "Namuna rejimi: jonli ma'lumot uchun Meta token kerak."; b.hidden = false; }
    else b.hidden = true;
  } catch (e) {
    if (e.silent) return;
    const b = $('#banner'); b.className = 'banner err'; b.textContent = "Ma'lumot olinmadi: " + e.message; b.hidden = false;
  } finally { $('#refresh').disabled = false; }
}

function setBrand(b) {
  if (!b) return;
  $('#brandSub').textContent = b + ' · reklama kabineti';
  $('#loginBrand').textContent = b + ' — kirish uchun parolni kiriting';
  document.title = 'Hisobotchi AI — ' + b;
}
fetch('/api/brand').then((r) => r.json()).then((j) => { setBrand(j.brand); $('#launchBtn').hidden = !j.launch; }).catch(() => {});

function render() {
  const { totals: t, days } = data;
  setBrand(data.brand);
  $('#kpis').innerHTML = [
    ['Jami xarajat', money(t.spend)],
    ['Kunlik byudjet (faol)', t.activeDailyBudget == null ? '—' : money(t.activeDailyBudget)],
    ['Yoqilgan videolar', t.active],
    ['Yoqilgan kompaniyalar', new Set(data.ads.filter((a) => a.status === 'active').map((a) => a.campaignId)).size],
  ].map(([k, v]) => `<div class="kpi"><small>${k}</small><b>${v}</b></div>`).join('');

  $('#rangeLabel').textContent = !days.length ? '' : days.length > 1 ? `${dm(days[0])} – ${dm(days.at(-1))}` : dm(days[0]);
  const max = Math.max(...days.map((d) => t.perDay[d] || 0), 1);
  $('#chart').innerHTML = days.map((d) => {
    const v = t.perDay[d] || 0;
    return `<div class="bar" title="${dm(d)}: ${money(v)}"><em>${v ? '$' + Math.round(v) : ''}</em><i style="height:${(v / max) * 100}%"></i><span>${dm(d)}</span></div>`;
  }).join('');

  // faqat Facebookda hozir yoqilgan (ACTIVE) videolar ko'rsatiladi
  const ads = data.ads.filter((a) => a.status === 'active');
  const byCamp = new Map();
  for (const a of ads) { if (!byCamp.has(a.campaignId)) byCamp.set(a.campaignId, []); byCamp.get(a.campaignId).push(a); }
  const camps = [...data.campaigns];
  for (const [id, list] of byCamp) if (!camps.find((c) => c.id === id)) camps.push({ id, name: list[0].campaignName, status: 'deleted', spend: null });
  camps.sort((a, b) => (a.status === 'active' ? 0 : 1) - (b.status === 'active' ? 0 : 1) || (b.spend || 0) - (a.spend || 0));

  const html = camps.filter((c) => byCamp.has(c.id)).map((c) => {
    const list = byCamp.get(c.id).sort((a, b) => (b.spend || 0) - (a.spend || 0));
    const budget = c.dailyBudget ?? sumBudgets(list);
    // guruhlar (ad set): har bir guruh alohida tab
    const groups = new Map();
    for (const a of list) {
      if (!groups.has(a.adsetId)) groups.set(a.adsetId, { id: a.adsetId, name: a.adsetName, budget: a.dailyBudget, spend: 0, ads: [] });
      const g = groups.get(a.adsetId); g.ads.push(a); g.spend += a.spend || 0;
    }
    const gl = [...groups.values()].sort((a, b) => b.spend - a.spend);
    let sel = selectedGroup[c.id];
    if (sel !== '__all' && !groups.has(sel)) sel = '__all';
    const all = { id: '__all', name: 'Hammasi', budget: budget, spend: list.reduce((s, a) => s + (a.spend || 0), 0), ads: list };
    const g = sel === '__all' ? all : groups.get(sel);
    const tabs = gl.length > 1 ? `<div class="gtabs" role="tablist">${[all, ...gl].map((x) => `
      <button class="gtab ${x.id === sel ? 'on' : ''}" data-camp="${esc(c.id)}" data-group="${esc(x.id)}" role="tab" aria-selected="${x.id === sel}">
        <b>${esc(x.name)}</b><small>${x.ads.length} video · ${money(x.spend)}${x.budget ? ` · kunlik ${money(x.budget)}` : ''}</small>
      </button>`).join('')}</div>` : '';
    return `<details class="camp" open><summary>
      <span class="cname">${esc(c.name)}</span>
      <span class="badge ${c.status}">${LABEL[c.status]}</span>
      <span class="muted">${gl.length} ta guruh · ${list.length} ta yoqilgan video</span>
      ${budget ? `<span>Kunlik: <b>${money(budget)}</b></span>` : ''}
      <span class="sum">Sarflandi: <b>${money(c.spend)}</b></span>
    </summary>${tabs}
    ${gl.length > 1 ? '' : `<div class="gsingle muted">Guruh: <b>${esc(g.name)}</b>${g.budget ? ` · kunlik ${money(g.budget)}` : ''}</div>`}
    <div class="grid">${g.ads.map((a) => card(a, days, gl.length > 1 && sel === '__all')).join('')}</div></details>`;
  }).join('');
  $('#campaigns').innerHTML = html || `<div class="card empty">Hozir yoqilgan video yo'q.</div>`;
  $('#updated').textContent = (data.mode === 'live' ? 'Facebookdan olindi: ' : 'Namuna sanasi: ') + new Date(data.generatedAt).toLocaleString('uz-UZ');
}

function sumBudgets(list) {
  const seen = new Set(); let s = 0;
  for (const a of list) if (a.status === 'active' && a.dailyBudget && !seen.has(a.adsetId)) { seen.add(a.adsetId); s += a.dailyBudget; }
  return s || null;
}

function card(a, days, showGroup) {
  const max = Math.max(...days.map((d) => a.perDay[d] || 0), 0.01);
  const spark = days.length > 1 && a.status !== 'deleted'
    ? `<div class="spark" title="Kunlik xarajat">${days.map((d) => `<i style="height:${((a.perDay[d] || 0) / max) * 100}%"></i>`).join('')}</div>` : '';
  const can = data.canEdit && a.status !== 'deleted';
  const acts = can ? `<div class="acts">
      ${a.status === 'active'
        ? `<button class="btn ghost" data-act="pause" data-id="${a.id}">O'chirish</button>`
        : `<button class="btn" data-act="activate" data-id="${a.id}">Yoqish</button>`}
      <button class="btn danger" data-act="delete" data-id="${a.id}" title="Butunlay o'chirish">🗑</button>
    </div>` : '';
  return `<article class="ad ${a.status}">
    <div class="thumb">${a.thumb ? `<img src="${esc(a.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : '<span class="noimg">Video</span>'}<span class="play"></span></div>
    <div class="body">
      <div class="name">${esc(a.name)}</div>
      <div><span class="badge ${a.status}" title="${esc(a.rawStatus)}">${LABEL[a.status]}</span></div>
      ${showGroup ? `<div class="row muted" title="Guruh">Guruh: ${esc(a.adsetName)}</div>` : ''}
      ${a.status === 'deleted' ? '<div class="row muted">Statistikaga kirmaydi</div>' : `
      <div class="row"><span class="muted">Kunlik byudjet</span><b>${money(a.dailyBudget)}</b></div>
      <div class="row"><span class="muted">Sarflandi</span><b>${money(a.spend)}</b></div>`}
      ${spark}${acts}
    </div></article>`;
}

// ---------- tasdiqlash oynasi ----------
const TEXT = {
  activate: ['Videoni yoqasizmi?', 'Yoqish', 'btn', "Bu video Facebookda ham darhol yoqiladi va pul sarflana boshlaydi."],
  pause: ["Videoni o'chirasizmi?", "O'chirish", 'btn', "Bu video Facebookda ham darhol to'xtatiladi (pauza). Keyin qayta yoqish mumkin."],
  delete: ["Videoni butunlay o'chirasizmi?", "Ha, o'chirish", 'btn danger', "Video Facebookdan butunlay o'chiriladi va hisobotda ko'rinmaydi. Buni QAYTARIB BO'LMAYDI."],
};

document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-act]');
  if (!b) return;
  const ad = data.ads.find((x) => x.id === b.dataset.id);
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
  // hozirgi davr bilan to'ldiramiz, bugundan keyingi sana tanlanmaydi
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
setInterval(() => !document.hidden && !$('#confirm').open && load(), 5 * 60_000);
load();

// ---------- target yoqish ----------
const LDLG = $('#launchDlg');
function lStep(text, pct) {
  $('#lProgress').hidden = false; $('#lStep').textContent = text;
  if (pct != null) $('#lBar').style.width = pct + '%';
}
function lReset(msg) {
  $('#lGo').disabled = false; $('#lCancel').disabled = false;
  if (msg) { $('#lErr').textContent = msg; $('#lErr').hidden = false; }
}
$('#launchBtn').addEventListener('click', async () => {
  $('#lErr').hidden = true; $('#lProgress').hidden = true;
  LDLG.showModal();
  try {
    const { templates } = await api('/api/launch/templates');
    $('#lTpl').innerHTML = templates.length
      ? '<option value="">— guruh tanlang —</option>' + templates.map((t) =>
        `<option value="${esc(t.id)}">${esc(t.label)} · ${esc(t.destination)}</option>`).join('')
      : '<option value="">Yoqilgan guruh yo\'q</option>';
  } catch (e) { if (!e.silent) lReset(e.message); }
});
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
    x.upload.onprogress = (e) => e.lengthComputable && lStep(`Video yuklanmoqda… ${Math.round((e.loaded / e.total) * 100)}%`, (e.loaded / e.total) * 50);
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
  const budget = Number($('#lBudget').value);
  const tplText = $('#lTpl').selectedOptions[0]?.textContent || '';
  if (!file || !$('#lTpl').value) return lReset('Guruh va videoni tanlang');
  if (file.size > 300 * 1024 * 1024) return lReset('Video 300 MB dan katta');
  const ok = confirm('Target yoqilsinmi?\n\nShablon: ' + tplText + '\nKompaniya kunlik byudjeti: ' + budget + ' USD\nVideo: ' + file.name + '\n\nFacebookda darhol yoqiladi va pul sarflana boshlaydi.');
  if (!ok) return;
  $('#lGo').disabled = true; $('#lCancel').disabled = true;
  try {
    const videoId = await uploadWithProgress(file);
    for (let i = 0; ; i++) {
      const s = await api(`/api/launch/video/${videoId}`);
      if (s.status === 'ready') break;
      if (s.status === 'error') throw new Error('Facebook videoni qabul qilmadi');
      if (i > 90) throw new Error('Video juda uzoq qayta ishlanmoqda. Birozdan keyin qayta urinib ko\'ring');
      lStep('Facebook videoni tayyorlamoqda…', 55 + Math.min(i, 30));
      await new Promise((r) => setTimeout(r, 4000));
    }
    lStep('Kompaniya, guruh va reklama yaratilmoqda…', 90);
    const r = await api('/api/launch', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ confirm: true, templateAdsetId: $('#lTpl').value, videoId, text: $('#lText').value, title: $('#lTitle').value, dailyBudget: budget }),
    });
    lStep('Tayyor! Target Facebookda yoqildi ✓', 100);
    toast('Target yoqildi. Reklama ID: ' + r.adId);
    $('#launchForm').reset(); $('#lPreview').hidden = true;
    setTimeout(() => { LDLG.close(); $('#lProgress').hidden = true; lReset(); }, 1500);
    await load(true);
  } catch (err) {
    lReset(err.silent ? '' : err.message);
  }
});
