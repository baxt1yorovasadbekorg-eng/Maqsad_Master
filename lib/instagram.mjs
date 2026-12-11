// Instagram direct xabarlari → username moslash (uyum_mebel akkaunti)
// Meta webhook: GET /api/instagram/webhook (tasdiqlash), POST /api/instagram/webhook (xabarlar)
// Railway Variables:
//   IG_VERIFY_TOKEN   — Meta webhook sozlamasida kiritiladigan so'z (o'zingiz tanlaysiz)
//   IG_ACCESS_TOKEN   — Instagram xabar va username olish uchun token (yangi). Bo'lmasa META_ACCESS_TOKEN ishlatiladi.
//                       Hisobotning eski META_ACCESS_TOKEN ini o'zgartirmang.
//   META_APP_SECRET   — ilova sirri; bo'lsa, har bir so'rov imzosi tekshiriladi (tavsiya etiladi)
// Jurnal: DATA_DIR/instagram.jsonl — faqat IGSID, username va xabar matni.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { appendFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from './store.mjs';

const GRAPH = 'https://graph.facebook.com/v21.0';
const LOG = () => join(DATA_DIR, 'instagram.jsonl');
const usernames = new Map(); // IGSID -> username (server qayta ishga tushguncha)

function track(rec) {
  try { mkdirSync(DATA_DIR, { recursive: true }); appendFileSync(LOG(), JSON.stringify({ ...rec, t: Date.now() }) + '\n'); }
  catch (e) { console.log('[instagram] jurnalga yozib bo\'lmadi:', e.message); }
}

// IGSID bo'yicha username olish (token kerak)
async function usernameOf(igsid) {
  if (usernames.has(igsid)) return usernames.get(igsid);
  const token = process.env.IG_ACCESS_TOKEN || process.env.META_ACCESS_TOKEN || '';
  if (!token) return null;
  try {
    const r = await fetch(`${GRAPH}/${igsid}?fields=username&access_token=${encodeURIComponent(token)}`);
    const j = await r.json();
    if (j.username) usernames.set(igsid, j.username);
    return j.username || null;
  } catch { return null; }
}

// Meta imzosi: X-Hub-Signature-256 = sha256=HMAC(app_secret, raw body)
function signatureOk(raw, header) {
  const secret = process.env.META_APP_SECRET || '';
  if (!secret) return true; // sirr yo'q bo'lsa tekshiruv o'tkazilmaydi (ogohlantirish logda)
  const want = 'sha256=' + createHmac('sha256', secret).update(raw).digest('hex');
  const got = header || '';
  return got.length === want.length && timingSafeEqual(Buffer.from(got), Buffer.from(want));
}

export function verify(req) {
  const u = new URL(req.url);
  if (u.searchParams.get('hub.mode') === 'subscribe' && u.searchParams.get('hub.verify_token') === process.env.IG_VERIFY_TOKEN && process.env.IG_VERIFY_TOKEN) {
    return new Response(u.searchParams.get('hub.challenge') || '', { status: 200 });
  }
  return new Response('forbidden', { status: 403 });
}

export async function receive(req) {
  const raw = await req.text();
  if (!signatureOk(raw, req.headers.get('x-hub-signature-256'))) return new Response('bad signature', { status: 401 });
  let body;
  try { body = JSON.parse(raw); } catch { return new Response('bad json', { status: 400 }); }
  for (const e of body.entry || []) {
    for (const m of e.messaging || []) {
      const igsid = m.sender?.id;
      if (!igsid || m.message?.is_echo) continue; // o'zimizning javoblarimizni o'tkazib yuboramiz
      const username = await usernameOf(igsid);
      track({ k: 'ig', igsid, username, dir: 'in', text: String(m.message?.text || '').slice(0, 500) });
    }
  }
  return new Response('EVENT_RECEIVED', { status: 200 });
}

// username bo'yicha IGSID'larni topish (hisobotchi moslash uchun)
export function findByUsername(username) {
  const want = String(username || '').replace(/^@/, '').toLowerCase();
  try {
    return [...new Set(readFileSync(LOG(), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l))
      .filter((r) => r.k === 'ig' && String(r.username || '').toLowerCase() === want).map((r) => r.igsid))];
  } catch { return []; }
}
