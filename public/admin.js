'use strict';
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = (v) => (v == null ? '—' : '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const when = (ms) => new Date(ms).toLocaleString('en-GB', { timeZone: 'Asia/Tashkent', dateStyle: 'short', timeStyle: 'short' });
const STATUS = { pending: 'Kutilmoqda', approved: 'Tasdiqlangan', rejected: 'Rad etilgan' };
let pw = ''; try { pw = sessionStorage.getItem('adminpw') || ''; } catch {}
let info = null;

function showLogin(text) { $('#login').hidden = false; $('#panel').hidden = true; $('#loginErr').textContent = text || ''; $('#loginErr').hidden = !text; }
async function raw(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { ...(opts.headers || {}), 'X-Site-Password': pw } });
  if (r.status === 401 || r.status === 403) { showLogin(pw ? "Admin paroli noto'g'ri" : ''); throw Object.assign(new Error('Kirish kerak'), { silent: true }); }
  return r;
}
async function api(path, body) {
  const r = await raw(path, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Xato');
  return j;
}
const fail = (e) => { if (!e.silent) { $('#msg').textContent = e.message; $('#msg').hidden = false; } };

async function load() {
  $('#msg').hidden = true;
  try { info = await api('/api/admin/overview'); } catch (e) { return fail(e); }
  $('#login').hidden = true; $('#panel').hidden = false;
  const b = info.billing; const sub = b?.subscription;
  $('#payInfo').textContent = [
    !b ? "Bu saytda to'lov tizimi yoqilmagan." : `${info.brand}: ${sub ? `${sub.tariff.toUpperCase()}, ${when(sub.until)} gacha` : "faol tarif yo'q"}. To'lov ${b.startDate} dan.`,
    !info.telegram.configured ? 'Telegram bot sozlanmagan.' : info.telegram.linked ? 'Telegram ulangan.' : 'Telegram: botga /start yuboring.',
    info.persistent ? '' : "DIQQAT: saqlash joyi (volume) ulanmagan.",
  ].join(' ');
  $('#orders').innerHTML = info.orders.map((o) => `<div class="off-row"><div><b>${esc(o.tariff.toUpperCase())}${o.test ? ' (sinov)' : ''}</b><small class="muted">${when(o.createdAt)} · ${STATUS[o.status]}</small></div>
    <div class="adm-row"><button class="btn ghost sm" data-rc="${o.id}">Chek</button>${o.status === 'pending' ? `<button class="btn sm" data-order="${o.id}" data-do="approve">Tasdiqlash</button><button class="btn danger sm" data-order="${o.id}" data-do="reject">Rad etish</button>` : ''}</div></div>`).join('') || '<p class="muted">Hali chek yo\'q.</p>';
  renderProjects();
}

function renderProjects() {
  const list = [{ id: 'self', name: info.brand, url: location.origin, hasPassword: true }, ...info.projects];
  $('#projects').innerHTML = list.map((p) => `<section class="card adm" data-p="${p.id}">
    <div class="card-head"><div><h2>${esc(p.name)}</h2><a class="sm" href="${esc(p.url)}" target="_blank" rel="noopener">${esc(p.url)}</a></div>
    ${p.id === 'self' ? '' : `<button class="btn ghost sm" data-del="${p.id}">Ro'yxatdan olib tashlash</button>`}</div>
    <div class="body muted">${p.hasPassword ? 'Yuklanmoqda…' : "Parol kiritilmagan. Pastdagi formada shu manzil va parolni saqlang."}</div></section>`).join('');
  list.filter((p) => p.hasPassword).forEach(loadProject);
}
async function loadProject(p) {
  const range = $('#range').value;
  const box = document.querySelector(`[data-p="${p.id}"] .body`);
  try {
    const d = await api(p.id === 'self' ? `/api/data?range=${range}` : `/api/admin/projects/${p.id}/data?range=${range}`);
    if (range !== $('#range').value || !box.isConnected) return;
    const t = d.totals; const on = d.ads.filter((a) => a.status === 'active');
    box.className = 'body';
    box.innerHTML = `${d.mode === 'live' ? '' : '<p class="note">Namuna rejimi: jonli ma\'lumot emas.</p>'}<div class="adm-stats">${[
      ['Xarajat', usd(t.spend)], ['Kunlik byudjet', usd(t.activeDailyBudget)], ['Lidlar', t.leads ?? '—'], ['Perepiska', t.chats ?? '—'], ['Tashrif', t.visits ?? '—'], ['Yoqilgan video', on.length],
    ].map(([k, v]) => `<div><small class="muted">${k}</small><b>${esc(v)}</b></div>`).join('')}</div>
    <details><summary>Yoqilgan videolar</summary>${on.map((a) => `<div class="off-row"><div><b>${esc(a.name)}</b><small class="muted">${esc(a.campaignName)}</small></div><b>${usd(a.spend)}</b></div>`).join('') || '<p class="muted">Yo\'q</p>'}</details>`;
  } catch (e) { if (!e.silent) { box.className = 'body err'; box.textContent = e.message; } }
}

document.addEventListener('click', async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  try {
    if (b.dataset.rc) {
      const r = await raw('/api/admin/receipt/' + b.dataset.rc);
      if (!r.ok) throw new Error('Chek ochilmadi');
      const url = URL.createObjectURL(await r.blob());
      const img = new Image(); img.src = url; img.alt = 'Chek'; img.className = 'receipt';
      b.closest('.off-row').after(img); b.disabled = true;
    } else if (b.dataset.order) {
      if (!confirm(b.dataset.do === 'approve' ? 'Pul kartangizga tushdimi? Tasdiqlaysizmi?' : 'Chek rad etilsinmi?')) return;
      await api(`/api/admin/orders/${b.dataset.order}/${b.dataset.do}`, {}); load();
    } else if (b.dataset.del) {
      if (!confirm("Loyiha ro'yxatdan olib tashlansinmi?")) return;
      await api(`/api/admin/projects/${b.dataset.del}/delete`, {}); load();
    } else if (b.id === 'grant') {
      if (!confirm('Tarif qo\'lda yoqilsinmi?')) return;
      await api('/api/admin/subscription', { tariff: $('#manual').value }); load();
    } else if (b.id === 'revoke') {
      if (!confirm("Faol tarif o'chirilsinmi?")) return;
      await api('/api/admin/subscription', { tariff: null }); load();
    }
  } catch (x) { fail(x); }
});
$('#add').addEventListener('submit', async (e) => {
  e.preventDefault();
  try { await api('/api/admin/projects', { name: $('#pName').value, url: $('#pUrl').value, password: $('#pPass').value }); $('#add').reset(); load(); } catch (x) { fail(x); }
});
$('#range').addEventListener('change', renderProjects);
$('#reload').addEventListener('click', load);
$('#logout').addEventListener('click', () => { pw = ''; try { sessionStorage.removeItem('adminpw'); } catch {} showLogin(); });
$('#loginForm').addEventListener('submit', (e) => { e.preventDefault(); pw = $('#pw').value; $('#pw').value = ''; try { sessionStorage.setItem('adminpw', pw); } catch {} load(); });
if (pw) load(); else showLogin();
