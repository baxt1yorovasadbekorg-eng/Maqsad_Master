// Lidlar → Telegram (Sifatli / Sifatsiz) → Meta Conversions API (CAPI)
// Manbalar: 1) Facebook Lead Ads (webhook)  2) Sayt formasi (landing page, POST /api/leads/site)
// Railway Variables (web xizmati):
//   LEAD_VERIFY_TOKEN   — Facebook webhook tekshiruvi uchun o'zingiz o'ylagan so'z
//   LEAD_PAGE_TOKEN     — lidni o'qish uchun token (leads_retrieval). Bo'lmasa META_ACCESS_TOKEN
//   META_CAPI_TOKEN     — Conversions API tokeni (Datasets bo'limidan)
//   META_DATASET_ID     — Dataset ID (Datasets bo'limi)
//   LEAD_TG_CHAT_ID     — lidlar boradigan Telegram guruh ID (bo'lmasa TG_CHAT_ID dagi birinchi)
//   LEAD_GOOD_EVENT     — sifatli hodisa nomi (standart: QualifiedLead)
//   LEAD_BAD_EVENT      — sifatsiz hodisa nomi (standart: UnqualifiedLead)
//   TG_BOT_TOKEN        — mavjud bot tokeni

import { campOk } from './exclude.mjs';
import { createHash, randomBytes } from 'node:crypto';
import { appendFileSync, readFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DATA_DIR } from './store.mjs';

const GRAPH = 'https://graph.facebook.com/v21.0';
const TG_TOKEN = process.env.TG_BOT_TOKEN || '';
const TG_API = `https://api.telegram.org/bot${TG_TOKEN}`;
const GOOD_EVENT = process.env.LEAD_GOOD_EVENT || 'QualifiedLead';
const BAD_EVENT = process.env.LEAD_BAD_EVENT || 'UnqualifiedLead';
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const sha = (s) => createHash('sha256').update(String(s).trim().toLowerCase()).digest('hex');
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type' };
const done = new Set();          // bir lid ikki marta yuborilmasin (server qayta ishga tushguncha)
const siteLeads = new Map();     // sayt lidlari: key -> { phoneHash, emailHash } (server qayta ishga tushguncha)

function leadChat() {
  return process.env.LEAD_TG_CHAT_ID || (process.env.TG_CHAT_ID || '').split(',')[0].trim();
}

async function tg(method, body) {
  const r = await fetch(`${TG_API}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || r.status}`);
  return j.result;
}

function keyboard(key) {
  return { inline_keyboard: [
    [
      { text: '✅ Sifatli', callback_data: `lq:g:${key}` },
      { text: '❌ Sifatsiz', callback_data: `lq:b:${key}` },
    ],
    [{ text: '📞 Aloqaga chiqildi', callback_data: `lq:c:${key}` }],
  ] };
}

// Facebook webhook: GET — tasdiqlash, POST — yangi lid
export async function webhook(req) {
  if (req.method === 'GET') {
    const u = new URL(req.url);
    if (u.searchParams.get('hub.mode') === 'subscribe' && u.searchParams.get('hub.verify_token') === process.env.LEAD_VERIFY_TOKEN) {
      return new Response(u.searchParams.get('hub.challenge') || '', { status: 200 });
    }
    return new Response('forbidden', { status: 403 });
  }
  const body = await req.json().catch(() => ({}));
  for (const e of body.entry || []) {
    for (const c of e.changes || []) {
      if (c.field !== 'leadgen' || !c.value?.leadgen_id) continue;
      notifyFbLead(c.value.leadgen_id).catch((err) => console.log('[leads]', err.message));
    }
  }
  return new Response('ok', { status: 200 });
}

async function fetchFbLead(id) {
  const token = process.env.LEAD_PAGE_TOKEN || process.env.META_ACCESS_TOKEN || '';
  const r = await fetch(`${GRAPH}/${id}?fields=created_time,field_data,campaign_name,ad_name,form_id&access_token=${encodeURIComponent(token)}`);
  const j = await r.json();
  if (j.error) throw new Error(`Lid o'qilmadi: ${j.error.message}`);
  return j;
}

async function notifyFbLead(id) {
  if (done.has(String(id))) return;
  const chat = leadChat();
  if (!TG_TOKEN || !chat) return console.log("[leads] TG_BOT_TOKEN yoki chat ID yo'q");
  const lead = await fetchFbLead(id);
  const fields = (lead.field_data || []).map((f) => `• ${esc(f.name)}: <b>${esc((f.values || []).join(', '))}</b>`).join('\n');
  const text = `🆕 <b>Yangi lid (Facebook)</b>\n📣 ${esc(lead.campaign_name || '—')}\n🎬 ${esc(lead.ad_name || '—')}\n🕒 ${esc(lead.created_time || '')}\n\n${fields}`;
  const sentFb = await tg('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: keyboard(id) });
  if (sentFb?.message_id) rememberLeadMsg(String(id), sentFb.message_id);
  done.add(String(id));
  const person = (lead.field_data || []).filter((f) => /name|phone|telefon|ism/i.test(f.name || '')).map((f) => (f.values || []).join(' ')).join(' · ');
  trackLead(String(id), 'fb', person || lead.campaign_name || '');
}

// Formadagi qo'shimcha maydonlar (masalan: yashash joyi, qo'ng'iroq vaqti, odamlar soni) Telegram'ga chiqadi
function extraFields(b) {
  const shown = new Set(['website', 'name', 'phone', 'city', 'product']);
  return Object.entries(b)
    .filter(([k, v]) => !shown.has(k) && ['string', 'number', 'boolean'].includes(typeof v) && String(v).trim() !== '')
    .slice(0, 15)
    .map(([k, v]) => `\n• ${esc(k)}: ${esc(String(v).slice(0, 200))}`)
    .join('');
}

// Sayt formasi: POST /api/leads/site  { name, phone, city, product, website (honeypot) }
export async function siteLead(req) {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const h = { ...CORS, 'Content-Type': 'application/json' };
  const b = await req.json().catch(() => null);
  if (!b) return new Response(JSON.stringify({ error: "Ma'lumot noto'g'ri" }), { status: 400, headers: h });
  if (b.website) return new Response(JSON.stringify({ ok: true }), { status: 200, headers: h }); // bot-spam: jim qaytariladi
  // Forma maydon nomlari turlicha bo'lishi mumkin (name/ism, phone/telefon) — shularning birinchisini olamiz
  const pick = (...vals) => vals.find((v) => v != null && String(v).trim() !== '');
  const name = String(pick(b.name, b.ism, b.fio, b.fullname, b.full_name, b.first_name) ?? '').trim().slice(0, 100);
  const phone = String(pick(b.phone, b.telefon, b.tel, b.phone_number, b.raqam) ?? '').replace(/\D/g, '');
  if (phone.length < 9 || name.length < 2) {
    // Faqat maydon nomlari va uzunliklari loglanadi (qiymatlar emas)
    console.log('[leads] sayt forma rad etildi; maydonlar:', Object.keys(b).join(','), `ism=${name.length} tel=${phone.length}`);
    return new Response(JSON.stringify({ error: "Ism va telefon raqamini to'g'ri kiriting" }), { status: 400, headers: h });
  }
  const chat = leadChat();
  if (!TG_TOKEN || !chat) return new Response(JSON.stringify({ error: 'Server sozlanmagan' }), { status: 500, headers: h });
  const key = 's' + randomBytes(6).toString('hex');
  siteLeads.set(key, { phoneHash: sha(phone) });
  trackLead(key, 'site', `${name} · +${phone}`);
  const text = `🆕 <b>Yangi lid (sayt)</b>\n👤 ${esc(name)}\n📞 +${esc(phone)}\n🏙 ${esc(String(b.city || '—').slice(0, 80))}\n🛋 ${esc(String(b.product || '—').slice(0, 120))}${extraFields(b)}`;
  const sentSite = await tg('sendMessage', { chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: keyboard(key) })
    .catch((e) => { console.log('[leads]', e.message); return null; });
  if (sentSite?.message_id) rememberLeadMsg(key, sentSite.message_id);
  return new Response(JSON.stringify({ ok: true }), { status: 200, headers: h });
}

// Telegram tugma bosilganda: Meta'ga sifat signali yuboriladi
export async function onCallback(q) {
  const m = /^lq:([gbc]):([A-Za-z0-9_]+)$/.exec(q.data || '');
  if (!m) return false;
  const answer = (text) => tg('answerCallbackQuery', { callback_query_id: q.id, text }).catch(() => {});
  if (m[1] === 'c') {
    trackContact(m[2]);
    await answer('Aloqaga chiqildi — qayd etildi ✅');
    return true;
  }
  const good = m[1] === 'g';
  const key = m[2];
  track({ k: 'q', key, good });
  try {
    await sendCapi(good ? GOOD_EVENT : BAD_EVENT, key);
  } catch (e) {
    track({ k: 'capi', ok: false, err: e.message });
    await answer(`Xato: ${e.message}`.slice(0, 190));
    return true;
  }
  await answer(good ? "Sifatli — Meta'ga yuborildi" : "Sifatsiz — Meta'ga yuborildi");
  if (q.message) {
    await tg('editMessageReplyMarkup', {
      chat_id: q.message.chat.id, message_id: q.message.message_id,
      reply_markup: { inline_keyboard: [[{ text: good ? '✅ Sifatli yuborildi' : '❌ Sifatsiz yuborildi', callback_data: 'lq:x:0' }]] },
    }).catch(() => {});
  }
  return true;
}

async function sendCapi(eventName, key) {
  const dataset = process.env.META_DATASET_ID;
  const token = process.env.META_CAPI_TOKEN;
  if (!dataset || !token) throw new Error("META_DATASET_ID yoki META_CAPI_TOKEN yo'q");
  let user;
  if (key.startsWith('s')) {
    const s = siteLeads.get(key);
    if (!s) throw new Error("Lid topilmadi (server qayta ishga tushgan bo'lishi mumkin)");
    user = { ph: [s.phoneHash] };
  } else {
    user = { lead_id: Number(key) };
  }
  const payload = {
    data: [{
      event_name: eventName,
      event_time: Math.floor(Date.now() / 1000),
      action_source: key.startsWith('s') ? 'website' : 'system_generated',
      user_data: user,
      custom_data: { lead_event_source: 'Uyum CRM' },
    }],
  };
  const r = await fetch(`${GRAPH}/${dataset}/events?access_token=${encodeURIComponent(token)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const j = await r.json();
  if (j.error) { track({ k: 'capi', ok: false, err: j.error.message }); throw new Error(j.error.message); }
  track({ k: 'capi', ok: true, good: eventName === GOOD_EVENT });
  return j;
}

// ---------- hisobot: lidlar jurnali (DATA_DIR/leads.jsonl) ----------
const LOG = () => join(DATA_DIR, 'leads.jsonl');
function track(rec) {
  try { mkdirSync(DATA_DIR, { recursive: true }); appendFileSync(LOG(), JSON.stringify({ ...rec, t: Date.now() }) + '\n'); }
  catch (e) { console.log('[leads] jurnalga yozib bo\'lmadi:', e.message); }
}
function readLog() {
  try { return readFileSync(LOG(), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); }
  catch { return []; }
}
// bugungi kun boshi: Toshkent vaqti (UTC+5)
function dayStartTashkent() {
  const d = new Date(Date.now() + 5 * 3600e3);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - 5 * 3600e3;
}

// Meta'dagi bugungi lidlar soni (Facebook reklama natijasi), 5 daqiqa keshlanadi
let fbCache = { at: 0, val: null };
async function fbToday() {
  if (Date.now() - fbCache.at < 5 * 60e3 && fbCache.val) return fbCache.val;
  const token = process.env.META_ACCESS_TOKEN || '';
  const acc = (process.env.META_AD_ACCOUNT_ID || '').replace(/^act_/, '');
  if (!token || !acc) return { error: 'Meta sozlanmagan' };
  let val;
  try {
    // kampaniya darajasida o'qiymiz, chunki begona kompaniya kampaniyalari (exclude.mjs) chiqarib tashlanadi
    const r = await fetch(`${GRAPH}/act_${acc}/insights?level=campaign&fields=campaign_name,actions,spend&date_preset=today&limit=500&access_token=${encodeURIComponent(token)}`);
    const j = await r.json();
    if (j.error) throw new Error(j.error.message);
    const rows = (j.data || []).filter((x) => campOk(x.campaign_name));
    let spend = 0; let count = 0;
    for (const x of rows) {
      spend += Number(x.spend || 0);
      const hit = (x.actions || []).find((a) => a.action_type === 'lead' || a.action_type === 'onsite_conversion.lead_grouped');
      count += Number(hit?.value || 0);
    }
    val = { count, spend };
  } catch (e) { val = { error: e.message }; }
  fbCache = { at: Date.now(), val };
  return val;
}

export async function report() {
  const all = readLog();
  const start = dayStartTashkent();
  const todayLeads = all.filter((e) => e.k === 'lead' && e.t >= start);
  const qByKey = new Map();
  for (const e of all) if (e.k === 'q') qByKey.set(e.key, e.good);
  let good = 0, bad = 0, pending = 0;
  for (const key of new Set(todayLeads.map((e) => e.key))) {
    const q = qByKey.get(key);
    if (q === true) good++; else if (q === false) bad++; else pending++;
  }
  const lastOf = (k) => all.filter((e) => e.k === k).pop();
  const lastCapi = lastOf('capi');
  return {
    fb: await fbToday(),
    fbLog: todayLeads.filter((e) => e.src === 'fb').length,
    site: todayLeads.filter((e) => e.src === 'site').length,
    good, bad, pending,
    lastLeadAt: lastOf('lead')?.t || null,
    capi: lastCapi ? { ok: lastCapi.ok, at: lastCapi.t, err: lastCapi.err || null } : null,
  };
}

// ---------- lidga aloqa nazorati: 30 daqiqa, 1 soat, keyin har soat eslatma ----------
const MIN = 60e3;
const state = new Map();   // key -> { t, who, contacted, reason, step }
const remMsg = new Map();  // eslatma xabari message_id -> key
const leadMsg = new Map(); // lid xabari (Sifatli/Sifatsiz tugmali) message_id -> key
let rebuilt = false;
function rebuild() {
  if (rebuilt) return;
  rebuilt = true;
  for (const e of readLog()) {
    if (e.k === 'lead') state.set(e.key, { t: e.t, who: e.who || '', contacted: false, reason: null, step: 0 });
    else if (e.k === 'contact' && state.has(e.key)) state.get(e.key).contacted = true;
    else if (e.k === 'reason' && state.has(e.key)) state.get(e.key).reason = e.text;
    else if (e.k === 'rem' && state.has(e.key)) { state.get(e.key).step = e.step; remMsg.set(e.mid, e.key); }
    else if (e.k === 'leadmsg') leadMsg.set(e.mid, e.key);
  }
}
function trackLead(key, src, who) {
  rebuild();
  track({ k: 'lead', src, key, who });
  state.set(key, { t: Date.now(), who, contacted: false, reason: null, step: 0 });
}
function rememberLeadMsg(key, mid) {
  leadMsg.set(mid, key);
  track({ k: 'leadmsg', key, mid });
}
function trackContact(key) {
  rebuild();
  track({ k: 'contact', key });
  if (state.has(key)) state.get(key).contacted = true;
}

async function sweep() {
  rebuild();
  const chat = leadChat();
  if (!TG_TOKEN || !chat) return;
  const now = Date.now();
  for (const [key, s] of state) {
    if (s.contacted || now - s.t > 24 * 60 * MIN) continue;
    const age = now - s.t;
    const due = s.step === 0 ? 30 * MIN : 60 * MIN * s.step;
    if (age < due) continue;
    const hrs = Math.floor(age / (60 * MIN));
    const mins = Math.floor((age % (60 * MIN)) / MIN);
    const pad = (n) => String(n).padStart(2, '0');
    const d = new Date(s.t + 5 * 3600e3);
    const arrived = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())} ${pad(d.getUTCDate())}.${pad(d.getUTCMonth() + 1)}`;
    const who = s.who ? `👤 <b>${esc(s.who)}</b>` : "👤 Lid ma'lumoti saqlanmagan (eski yozuv) — vaqtiga qarab toping";
    const lines = [
      `⏰ Bu lid bo'yicha <b>${hrs} soat ${mins} daqiqa</b> o'tdi, hali aloqaga chiqilmadi.`,
      who,
      `🕒 Tushgan vaqt: ${arrived}`,
      `🆔 ${esc(key)}`,
    ];
    if (s.step === 1) lines.push("❓ Nimaga aloqaga chiqilmadi? Sababini shu xabarga javob (reply) qilib yozing.");
    else if (s.step >= 2) lines.push(`📝 Sabab: ${s.reason ? esc(s.reason) : "hali yozilmagan — shu xabarga javob (reply) qilib yozing"}`);
    const text = lines.join('\n');
    try {
      const r = await tg('sendMessage', {
        chat_id: chat, parse_mode: 'HTML', disable_web_page_preview: true,
        text: `${text}\n🔔 @${esc(ALERT_USER)}`,
        reply_markup: { inline_keyboard: [[{ text: '📞 Aloqaga chiqildi', callback_data: `lq:c:${key}` }]] },
      });
      s.step += 1;
      remMsg.set(r.message_id, key);
      track({ k: 'rem', key, step: s.step, mid: r.message_id });
    } catch (e) { console.log('[leads] eslatma yuborilmadi:', e.message); }
  }
}

// Eslatma xabariga javob (reply) — sabab sifatida yoziladi
export async function onReply(m) {
  rebuild();
  const mid = m.reply_to_message?.message_id;
  const key = remMsg.get(mid) || leadMsg.get(mid);
  if (!key || String(m.chat?.id) !== String(leadChat())) return false;
  const text = String(m.text || '').trim();
  if (!text || !state.has(key)) return false;
  const s = state.get(key);
  if (/aloqaga chiqdim|gaplashdim|qo'ng'iroq qildim|bog'landim|aloqaga chiqildi/i.test(text)) {
    trackContact(key);
    await tg('sendMessage', { chat_id: m.chat.id, reply_to_message_id: m.message_id, parse_mode: 'HTML',
      text: '✅ Aloqaga chiqildi — qayd etildi. Eslatmalar to\'xtatildi.' }).catch(() => {});
    return true;
  }
  s.reason = text.slice(0, 300);
  track({ k: 'reason', key, text: s.reason });
  await tg('sendMessage', { chat_id: m.chat.id, reply_to_message_id: m.message_id, parse_mode: 'HTML',
    text: `✅ Sabab qabul qilindi: «${esc(s.reason)}»\nTezroq aloqaga chiqing.` }).catch(() => {});
  return true;
}

// Bugungi qisqa hisobot (videolarsiz): xarajat, lidlar, sifatli/sifatsiz/red, Meta'ga yuborilganlar
export async function todaySummary() {
  rebuild();
  const start = dayStartTashkent();
  const all = readLog();
  const today = all.filter((e) => e.t >= start);
  const leadsToday = today.filter((e) => e.k === 'lead');
  const keys = [...new Set(leadsToday.map((e) => e.key))];
  const qs = new Map();
  for (const e of all) if (e.k === 'q') qs.set(e.key, e.good);
  const contactedKeys = new Set(all.filter((e) => e.k === 'contact').map((e) => e.key));
  let good = 0, bad = 0, none = 0, contacted = 0;
  for (const k of keys) {
    const q = qs.get(k);
    if (q === true) good++; else if (q === false) bad++; else none++;
    if (contactedKeys.has(k)) contacted++;
  }
  const capi = today.filter((e) => e.k === 'capi');
  const sentGood = capi.filter((e) => e.ok && e.good === true).length;
  const sentBad = capi.filter((e) => e.ok && e.good === false).length;
  const capiFail = capi.filter((e) => !e.ok).length;
  const fb = await fbToday();
  const spend = fb.error || fb.spend == null ? '—' : `$${fb.spend.toFixed(2)}`;
  const fbN = leadsToday.filter((e) => e.src === 'fb').length;
  const siteN = leadsToday.filter((e) => e.src === 'site').length;
  const d = new Date(Date.now() + 5 * 3600e3);
  const dateStr = `${String(d.getUTCDate()).padStart(2, '0')}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${d.getUTCFullYear()}`;
  return [
    `📊 <b>Bugungi hisobot — ${dateStr}</b>`,
    '',
    `💸 Kunlik xarajat: <b>${spend}</b>`,
    `📝 Jami lid: <b>${keys.length}</b> (Facebook ${fbN}, sayt ${siteN})`,
    '',
    `✅ Sifatli: <b>${good}</b>`,
    `❌ Red (sifatsiz): <b>${bad}</b>`,
    `⏳ Belgilanmagan: <b>${none}</b>`,
    '',
    `📤 Meta'ga yuborildi: sifatli ${sentGood}, sifatsiz ${sentBad}${capiFail ? `\n⚠️ Yuborilmadi: ${capiFail} ta` : ''}`,
    '',
    `📞 Aloqaga chiqildi: <b>${contacted}</b>`,
    `⏰ Aloqaga chiqilmadi: <b>${keys.length - contacted}</b>`,
  ].join('\n');
}

const ALERT_USER = (process.env.LEAD_ALERT_USERNAME || 'uyum_optom').replace(/^@/, '');
let sweepTimer = null;
export function startSweep() {
  if (sweepTimer) return;
  sweepTimer = setInterval(() => sweep().catch((e) => console.log('[leads] eslatma xatosi:', e.message)), MIN);
}
