// Sotuv CRM → Uyum hisobot → Meta Conversions API (CAPI)
// Sotuvchi CRM (hozir Google Sheets, keyin to'g'ridan-to'g'ri ulanish) POST /api/crm/events ga hodisa yuboradi.
// Bosqichlar (alohida hodisa): inquiry (narx so'radi) → conversation (sifatli suhbat) → meeting (uchrashuv) → purchase (sotib oldi).
// unqualified — sifatsiz, Meta shunga o'xshaganlarga reklama ko'rsatmasligi uchun alohida yuboriladi.
// Sotuv qiymati yuborilmaydi.
// Har bir hodisa kamida bittasi bilan: ig (Instagram username) yoki phone (telefon). Ikkalasi ham bo'lishi mumkin.
//
// Railway Variables (web xizmati):
//   CRM_SECRET           — so'rovni tekshirish kaliti (Authorization: Bearer ...). Qiymatini kodga yozmang
//   CRM_CAPI_LIVE        — "1" bo'lsa Meta'ga HAQIQIY yuboradi. Bo'lmasa DRY-RUN (faqat jurnal, Meta'ga hech narsa ketmaydi)
//   META_DATASET_ID      — Dataset (pixel) ID — leads.mjs bilan bir xil
//   META_CAPI_TOKEN      — Conversions API tokeni — leads.mjs bilan bir xil
//   CRM_TEST_EVENT_CODE  — Events Manager'dagi test kodi (faqat sinov vaqtida; bo'lmasa bo'sh qoldiring)
//   CRM_INQUIRY_EVENT, CRM_CONVERSATION_EVENT, CRM_MEETING_EVENT, CRM_PURCHASE_EVENT, CRM_UNQUALIFIED_EVENT
//                        — hodisa nomlari (standart: PriceInquiry, QualifiedConversation, MeetingBooked, Purchase, UnqualifiedLead)
//   CRM_SHEET_ID         — Google Sheets ID (hozircha ishlatilmaydi; sotuvchi CRM ulanganda)

import { createHash, timingSafeEqual } from 'node:crypto';
import { appendFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from './store.mjs';

const GRAPH = 'https://graph.facebook.com/v21.0';
// 5 ta bosqich, har biri Meta'ga alohida hodisa sifatida ketadi.
// Optimallashtirish: uchrashuv (meeting) asosiy, sotuv (purchase) ikkinchi. Bu Ads Manager'dagi sozlamada qo'yiladi.
const EVENT_NAME = {
  inquiry: process.env.CRM_INQUIRY_EVENT || 'PriceInquiry',           // narx so'radi
  conversation: process.env.CRM_CONVERSATION_EVENT || 'QualifiedConversation', // telefon ko'tarildi, suhbat bo'ldi
  meeting: process.env.CRM_MEETING_EVENT || 'MeetingBooked',          // uchrashuv belgilandi (asosiy)
  purchase: process.env.CRM_PURCHASE_EVENT || 'Purchase',             // sotib oldi (ikkinchi)
  unqualified: process.env.CRM_UNQUALIFIED_EVENT || 'UnqualifiedLead', // sifatsiz: Meta shunga o'xshaganlarga ko'rsatmasin
};
const MAX_EVENTS = 200;
const JSON_H = { 'Content-Type': 'application/json; charset=utf-8' };
const LOG = () => join(DATA_DIR, 'crm.jsonl');

const sha = (s) => createHash('sha256').update(String(s)).digest('hex');
// Sotuvchi CRM (brauzer) shu endpointga to'g'ridan-to'g'ri yuboradi. Himoya — Bearer kalit, cookie yo'q, shuning uchun * ruxsat xavfsiz.
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-CRM-Secret' };
const reply = (status, obj) => new Response(JSON.stringify(obj), { status, headers: { ...JSON_H, ...CORS } });
export function preflight() { return new Response(null, { status: 204, headers: CORS }); }
const normIg = (s) => String(s || '').trim().replace(/^@/, '').toLowerCase();
// telefon: faqat raqamlar; 9 xonali bo'lsa O'zbekiston kodi (998) qo'shiladi
function normPhone(s) {
  let d = String(s || '').replace(/\D/g, '');
  if (d.length === 9) d = '998' + d;
  return d.length >= 9 ? d : '';
}

function authorized(req) {
  const secret = process.env.CRM_SECRET || '';
  if (!secret) return 'not_configured';
  const h = req.headers.get('authorization') || '';
  const got = h.startsWith('Bearer ') ? h.slice(7) : req.headers.get('x-crm-secret') || '';
  return timingSafeEqual(createHash('sha256').update(got).digest(), createHash('sha256').update(secret).digest());
}

// jurnal: faqat hashlangan/texnik ma'lumot saqlanadi (ig va telefon xom holda yozilmaydi)
function readLog() {
  try { return readFileSync(LOG(), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); }
  catch { return []; }
}
function track(rec) {
  try { mkdirSync(DATA_DIR, { recursive: true }); appendFileSync(LOG(), JSON.stringify({ ...rec, k: 'crm', t: Date.now() }) + '\n'); }
  catch (e) { console.log('[crm] jurnalga yozib bo\'lmadi:', e.message); }
}

function normalize(e) {
  const type = String(e?.type || '').toLowerCase();
  if (!EVENT_NAME[type]) return { error: "type: inquiry, conversation, meeting, purchase yoki unqualified bo'lishi kerak" };
  const ig = normIg(e.ig);
  const phone = normPhone(e.phone);
  if (!ig && !phone) return { error: 'ig yoki phone kamida bittasi kerak' };
  const time = e.date ? Math.floor(Date.parse(e.date) / 1000) : Math.floor(Date.now() / 1000);
  if (!Number.isFinite(time)) return { error: "date noto'g'ri (ISO format kutiladi)" };
  // id berilmasa, bir xil hodisa ikki marta yuborilganda ham bir xil bo'lsin
  const id = String(e.id || sha([type, ig, phone, e.date || ''].join('|')).slice(0, 32));
  return { type, ig, phone, time, id, eventId: `${type}-${id}`, seller: String(e.seller || '').slice(0, 80), product: String(e.product || '').slice(0, 120) };
}

// Meta CAPI hodisasi: identifikatorlar SHA-256 bilan hashlanadi
function metaEvent(n) {
  const user_data = {};
  if (n.phone) user_data.ph = [sha(n.phone)];
  if (n.ig) user_data.external_id = [sha(n.ig)];
  return {
    event_name: EVENT_NAME[n.type],
    event_time: n.time,
    event_id: n.eventId,
    action_source: 'system_generated',
    user_data,
    custom_data: { lead_event_source: 'Uyum CRM' },
  };
}

async function sendToMeta(events) {
  const dataset = process.env.META_DATASET_ID;
  const token = process.env.META_CAPI_TOKEN;
  if (!dataset || !token) throw new Error("META_DATASET_ID yoki META_CAPI_TOKEN yo'q");
  const body = { data: events, ...(process.env.CRM_TEST_EVENT_CODE ? { test_event_code: process.env.CRM_TEST_EVENT_CODE } : {}) };
  const r = await fetch(`${GRAPH}/${dataset}/events?access_token=${encodeURIComponent(token)}`, {
    method: 'POST', headers: JSON_H, body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (j.error) throw new Error(j.error.message);
  return j;
}

// POST /api/crm/events — { events: [{type, id?, date?, ig?, phone?, seller?, product?}] } yoki bitta obyekt
export async function ingest(req) {
  const auth = authorized(req);
  if (auth === 'not_configured') return reply(503, { error: 'CRM_SECRET sozlanmagan' });
  if (auth !== true) return reply(401, { error: "Ruxsat yo'q" });

  const body = await req.json().catch(() => null);
  const list = Array.isArray(body?.events) ? body.events : body ? [body] : [];
  if (!list.length) return reply(400, { error: "events bo'sh" });
  if (list.length > MAX_EVENTS) return reply(413, { error: `Bir so'rovda ko'pi bilan ${MAX_EVENTS} ta hodisa` });

  const sent = new Set(readLog().filter((r) => r.status === 'sent' || r.status === 'dry_run').map((r) => r.eventId));
  const live = process.env.CRM_CAPI_LIVE === '1';
  const out = { mode: live ? 'live' : 'dry_run', accepted: 0, duplicate: 0, rejected: [] };
  const fresh = [];
  for (const raw of list) {
    const n = normalize(raw);
    if (n.error) { out.rejected.push({ id: raw?.id ?? null, error: n.error }); continue; }
    if (sent.has(n.eventId)) { out.duplicate++; continue; }
    sent.add(n.eventId);
    fresh.push(n);
  }
  if (!fresh.length) return reply(200, out);

  if (!live) {
    for (const n of fresh) track({ eventId: n.eventId, type: n.type, status: 'dry_run', seller: n.seller, product: n.product });
    out.accepted = fresh.length;
    out.preview = fresh.slice(0, 3).map(metaEvent); // faqat hashlangan ko'rinish
    return reply(200, out);
  }

  try {
    await sendToMeta(fresh.map(metaEvent));
  } catch (e) {
    for (const n of fresh) track({ eventId: n.eventId, type: n.type, status: 'failed', err: e.message, seller: n.seller, product: n.product });
    return reply(502, { error: e.message, mode: 'live' });
  }
  for (const n of fresh) track({ eventId: n.eventId, type: n.type, status: 'sent', seller: n.seller, product: n.product });
  out.accepted = fresh.length;
  return reply(200, out);
}

// GET /api/crm/status — jurnal bo'yicha sanoq (kalit kerak)
export async function status(req) {
  const auth = authorized(req);
  if (auth === 'not_configured') return reply(503, { error: 'CRM_SECRET sozlanmagan' });
  if (auth !== true) return reply(401, { error: "Ruxsat yo'q" });
  const counts = {};
  for (const r of readLog().filter((x) => x.k === 'crm')) {
    const key = `${r.type}:${r.status}`;
    counts[key] = (counts[key] || 0) + 1;
  }
  return reply(200, { mode: process.env.CRM_CAPI_LIVE === '1' ? 'live' : 'dry_run', counts });
}
