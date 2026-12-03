// Admin panel: barcha loyihalarni bitta joydan kuzatish.
// Har loyiha o'z saytida, o'z tokeni bilan qoladi; admin faqat o'sha saytning hisobotini o'qiydi.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { load, save, PERSISTENT } from './store.mjs';
import * as B from './billing.mjs';

const fail = (msg, code = 400) => Object.assign(new Error(msg), { code });
const key = () => createHash('sha256').update('projects:' + process.env.ADMIN_PASSWORD).digest();
function seal(text) {
  const iv = randomBytes(12); const c = createCipheriv('aes-256-gcm', key(), iv);
  const enc = Buffer.concat([c.update(text, 'utf8'), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString('base64');
}
function open(s) {
  const b = Buffer.from(s, 'base64'); const d = createDecipheriv('aes-256-gcm', key(), b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
}

function cleanUrl(s) {
  let u; try { u = new URL(String(s).trim()); } catch { throw fail("Sayt manzili noto'g'ri"); }
  const test = process.env.ADMIN_ALLOW_HTTP === '1';
  if (!test && (u.protocol !== 'https:' || isIP(u.hostname) || !u.hostname.includes('.') || /\.(local|internal)$/.test(u.hostname))) throw fail('Faqat https:// bilan boshlanadigan ochiq sayt manzili');
  return u.origin;
}

function projects() {
  const db = load();
  db.projects ||= [];
  // boshlang'ich ro'yxat: "Nomi|https://manzil;..." — yo'q bo'lganlari qo'shiladi (parolni admin panelda kiritadi)
  let added = false;
  for (const x of (process.env.ADMIN_SEED_PROJECTS || '').split(';').filter(Boolean)) {
    const [name, url, pass, scope] = x.split('|');
    let clean; try { clean = cleanUrl(url); } catch { continue; }
    if ((db.removed || []).includes(clean)) continue;
    const sc = (scope || '').trim();
    const have = db.projects.find((p) => p.url === clean && (p.scope || '') === sc);
    // parol ham berilgan bo'lsa (Nomi|manzil|parol), parolsiz loyihaga qo'yiladi
    if (have) { if (pass && !have.secret) { have.secret = seal(pass.trim()); added = true; } continue; }
    db.projects.push({ id: randomBytes(6).toString('hex'), name: name.trim(), url: clean, scope: sc || undefined, secret: pass ? seal(pass.trim()) : null }); added = true;
  }
  if (added) save();
  return db.projects;
}
const view = (p) => ({ id: p.id, name: p.name, url: p.url, scope: p.scope || '', hasPassword: Boolean(p.secret) });
export const HUB = process.env.APP_MODE === 'admin'; // alohida admin sayt

// loyiha saytiga saqlangan parol bilan so'rov
async function callSite(p, path, body, pass0) {
  if (!p.secret && !pass0) throw fail('Bu loyiha paroli kiritilmagan');
  let pass = pass0; if (!pass) { try { pass = open(p.secret); } catch { throw fail("Admin paroli o'zgargan: loyiha parolini qayta kiriting"); } }
  const go = (pw) => fetch(p.url + path, {
    method: body === undefined ? 'GET' : 'POST',
    headers: { 'X-Site-Password': pw, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: 'error', signal: AbortSignal.timeout(30_000),
  });
  try {
    const r = await go(pass);
    // saqlangan parol mijozniki bo'lsa (yopiq javob), admin paroli bilan qayta urinamiz: admin hamma narsani ko'radi
    const adminPass = (process.env.ADMIN_PASSWORD || '').trim();
    if ((r.status === 402 || r.status === 403) && adminPass && adminPass !== pass && !pass0) return await go(adminPass);
    return r;
  } catch { throw fail("Loyiha saytiga ulanib bo'lmadi", 502); }
}
// admin saytdan boshqa saytda bajarish mumkin bo'lgan to'lov amallari
const REMOTE_GET = /^\/(overview|receipt\/[0-9a-f]{16})$/;
const REMOTE_POST = /^\/(orders\/[0-9a-f]{16}\/(approve|reject)|subscription|cards|cards\/[0-9a-z]{8}\/(toggle|delete))$/;

export async function handleAdmin(req, url, json) {
  const path = url.pathname.slice('/api/admin'.length);
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  if (path === '/overview' && req.method === 'GET') {
    const db = load();
    return json(200, {
      hub: HUB, brand: process.env.BRAND_NAME || 'Mono Mebel', persistent: PERSISTENT, projects: projects().map(view),
      billing: B.billingStatus('admin'), telegram: B.tgStatus(), cards: B.ENABLED ? B.cards() : [],
      orders: db.orders.slice(-30).reverse().map((o) => ({ id: o.id, tariff: o.tariff, status: o.status, createdAt: o.createdAt, test: o.test, notified: o.notified })),
    });
  }
  const rc = path.match(/^\/receipt\/([0-9a-f]{16})$/);
  if (rc && req.method === 'GET') {
    const r = B.receipt(rc[1]);
    return new Response(r.bytes, { headers: { 'Content-Type': r.type, 'Cache-Control': 'no-store' } });
  }
  const od = path.match(/^\/orders\/([0-9a-f]{16})\/(approve|reject)$/);
  if (od && req.method === 'POST') { B.decide(od[1], od[2] === 'approve'); return json(200, { ok: true }); }
  if (path === '/subscription' && req.method === 'POST') {
    if (!B.ENABLED) throw fail("Bu saytda to'lov tizimi yoqilmagan");
    if (body.tariff) B.grant(body.tariff); else B.revoke();
    return json(200, { ok: true });
  }
  if (path === '/cards' && req.method === 'POST') {
    if (!B.ENABLED) throw fail("Bu saytda to'lov tizimi yoqilmagan");
    B.addCard(body); return json(200, { ok: true });
  }
  const cm = path.match(/^\/cards\/([0-9a-z]{8})\/(toggle|delete)$/);
  if (cm && req.method === 'POST') { B.changeCard(cm[1], cm[2]); return json(200, { ok: true }); }
  const rm = path.match(/^\/projects\/([0-9a-f]{12})\/remote(\/.*)$/);
  if (rm) {
    const p = projects().find((x) => x.id === rm[1]);
    if (!p) throw fail('Loyiha topilmadi', 404);
    const post = req.method === 'POST';
    if (!(post ? REMOTE_POST : REMOTE_GET).test(rm[2])) throw fail('Topilmadi', 404);
    const r = await callSite(p, '/api/admin' + rm[2], post ? body : undefined);
    // mijoz paroli saqlangan bo'lsa (403) yoki eski saytda (404) to'lov boshqaruvi yo'q
    if (rm[2] === '/overview' && (r.status === 403 || r.status === 404)) return json(200, { manage: false, reason: r.status === 403 ? 'client' : 'none' });
    if (r.status === 401 || r.status === 403) throw fail("Loyihaning admin paroli noto'g'ri", 400);
    const type = r.headers.get('content-type') || '';
    if (r.ok && type.startsWith('image/')) return new Response(await r.arrayBuffer(), { headers: { 'Content-Type': type, 'Cache-Control': 'no-store' } });
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) throw fail(j?.error || "Loyiha javob bermadi", r.ok ? 502 : r.status);
    return json(200, rm[2] === '/overview' ? { manage: true, billing: j.billing, telegram: j.telegram, cards: j.cards, orders: j.orders, persistent: j.persistent } : j);
  }
  if (path === '/projects' && req.method === 'POST') {
    if (!PERSISTENT) throw fail('Saqlash joyi (volume) ulanmagan', 503);
    const name = String(body.name || '').trim().slice(0, 60);
    if (!name || !body.password) throw fail('Nomi, manzili va parolini kiriting');
    const siteUrl = cleanUrl(body.url);
    const list = projects();
    const old = list.find((p) => p.url === siteUrl);
    if (old) Object.assign(old, { name, secret: seal(String(body.password)) });
    else list.push({ id: randomBytes(6).toString('hex'), name, url: siteUrl, secret: seal(String(body.password)) });
    save();
    return json(200, { ok: true });
  }
  // boshqa loyiha videosini kartochkada o'ynatish
  const pv = path.match(/^\/projects\/([0-9a-f]{12})\/video\/(\d+)$/);
  if (pv && req.method === 'GET') {
    const p = projects().find((x) => x.id === pv[1]);
    if (!p) throw fail('Loyiha topilmadi', 404);
    const r = await callSite(p, '/api/video/' + pv[2]);
    const j = await r.json().catch(() => null);
    if (!r.ok || !j) throw fail(j?.error || 'Video olinmadi', 502);
    return json(200, j);
  }
  // kabinetni ochish: loyiha sayti admin brauzerida saqlangan parol bilan ochiladi
  const po = path.match(/^\/projects\/([0-9a-f]{12})\/(open|password)$/);
  if (po) {
    const p = projects().find((x) => x.id === po[1]);
    if (!p) throw fail('Loyiha topilmadi', 404);
    if (po[2] === 'open' && req.method === 'GET') {
      if (!p.secret) throw fail('Bu loyiha paroli kiritilmagan', 400);
      let pass; try { pass = open(p.secret); } catch { throw fail("Admin paroli o'zgargan: loyiha parolini qayta kiriting"); }
      return json(200, { url: p.url, pass, scope: p.scope || '' });
    }
    if (po[2] === 'password' && req.method === 'POST') {
      if (!PERSISTENT) throw fail('Saqlash joyi (volume) ulanmagan', 503);
      const pass = String(body.password || '');
      if (!pass) throw fail('Parolni kiriting');
      // parol to'g'riligini loyiha saytining o'zida tekshiramiz
      const r = await fetch(p.url + '/api/data?range=today', { headers: { 'X-Site-Password': pass }, redirect: 'error', signal: AbortSignal.timeout(30_000) }).catch(() => null);
      if (!r) throw fail("Loyiha saytiga ulanib bo'lmadi", 502);
      if (r.status === 401) throw fail("Bu parol loyiha saytiga to'g'ri kelmadi");
      if (body.name) p.name = String(body.name).trim().slice(0, 60) || p.name;
      p.secret = seal(pass); save();
      return json(200, { ok: true });
    }
  }
  const pr = path.match(/^\/projects\/([0-9a-f]{12})(\/data|\/delete)$/);
  if (pr) {
    const p = projects().find((x) => x.id === pr[1]);
    if (!p) throw fail('Loyiha topilmadi', 404);
    if (pr[2] === '/delete' && req.method === 'POST') { const db = load(); db.projects = projects().filter((x) => x !== p); db.removed = [...(db.removed || []), p.url]; save(); return json(200, { ok: true }); }
    if (pr[2] === '/data' && req.method === 'GET') {
      const q = new URLSearchParams({ range: url.searchParams.get('range') || 'last_7d' });
      if (p.scope) q.set('scope', p.scope);
      for (const k of ['since', 'until', 'refresh']) if (url.searchParams.has(k)) q.set(k, url.searchParams.get(k));
      const r = await callSite(p, '/api/data?' + q);
      const j = await r.json().catch(() => null);
      if (r.status === 401) throw fail("Loyiha paroli noto'g'ri", 400);
      if (!r.ok || !j?.totals) throw fail(j?.error || 'Loyiha hisoboti olinmadi', 502);
      return json(200, j);
    }
  }
  return json(404, { error: 'Topilmadi' });
}
