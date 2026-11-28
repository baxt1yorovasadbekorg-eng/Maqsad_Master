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
  if (!db.projects) {
    // boshlang'ich ro'yxat: "Nomi|https://manzil;..." (parolni admin panelda kiritadi)
    db.projects = (process.env.ADMIN_SEED_PROJECTS || '').split(';').filter(Boolean).map((x) => {
      const [name, url] = x.split('|');
      return { id: randomBytes(6).toString('hex'), name, url: cleanUrl(url), secret: null };
    });
    save();
  }
  return db.projects;
}
const view = (p) => ({ id: p.id, name: p.name, url: p.url, hasPassword: Boolean(p.secret) });

export async function handleAdmin(req, url, json) {
  const path = url.pathname.slice('/api/admin'.length);
  const body = req.method === 'POST' ? await req.json().catch(() => ({})) : {};
  if (path === '/overview' && req.method === 'GET') {
    const db = load();
    return json(200, {
      brand: process.env.BRAND_NAME || 'Mono Mebel', persistent: PERSISTENT, projects: projects().map(view),
      billing: B.billingStatus('admin'), telegram: B.tgStatus(),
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
  const pr = path.match(/^\/projects\/([0-9a-f]{12})(\/data|\/delete)$/);
  if (pr) {
    const p = projects().find((x) => x.id === pr[1]);
    if (!p) throw fail('Loyiha topilmadi', 404);
    if (pr[2] === '/delete' && req.method === 'POST') { load().projects = projects().filter((x) => x !== p); save(); return json(200, { ok: true }); }
    if (pr[2] === '/data' && req.method === 'GET') {
      if (!p.secret) throw fail('Bu loyiha paroli kiritilmagan');
      let pass; try { pass = open(p.secret); } catch { throw fail('Admin paroli o\'zgargan: loyiha parolini qayta kiriting'); }
      let r;
      try {
        r = await fetch(`${p.url}/api/data?range=${encodeURIComponent(url.searchParams.get('range') || 'last_7d')}`, {
          headers: { 'X-Site-Password': pass },
          redirect: 'error', signal: AbortSignal.timeout(30_000),
        });
      } catch { throw fail('Loyiha saytiga ulanib bo\'lmadi', 502); }
      const j = await r.json().catch(() => null);
      if (r.status === 401) throw fail("Loyiha paroli noto'g'ri", 400);
      if (!r.ok || !j?.totals) throw fail(j?.error || 'Loyiha hisoboti olinmadi', 502);
      return json(200, j);
    }
  }
  return json(404, { error: 'Topilmadi' });
}
