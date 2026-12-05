// Tariflar. Faqat BILLING_ENABLED=1 bo'lgan saytda ishlaydi (Mono Mebel'da yoqilmaydi).
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { load, save, DATA_DIR, PERSISTENT } from './store.mjs';

export const ENABLED = process.env.BILLING_ENABLED === '1';
const START_DAY = process.env.BILLING_START || '2026-12-01';
export const START = Date.parse(`${START_DAY}T00:00:00+05:00`); // Toshkent vaqti
if (ENABLED && Number.isNaN(START)) throw new Error('BILLING_START noto\'g\'ri, YYYY-MM-DD bo\'lishi kerak');
const PERIOD = 30 * 864e5;
const BRAND = process.env.BRAND_NAME || 'Mono Mebel';
const MAX_RECEIPT = 8 * 1024 * 1024;

export const TARIFFS = [
  { id: 'standard', name: 'Standard', price: 150000, features: ['Hisobot', "Yoqilgan videolar ro'yxati", "Natijalar soni, xarajat va byudjet ko'rinmaydi"] },
  { id: 'pro', name: 'Pro', price: 250000, features: ["Standard'dagi hammasi", 'Natijalar soni: lid, perepiska, tashrif', "Kunlik va jami xarajat to'liq", "Har bir videoning natijasi va bahosi (yaxshi/o'rtacha/yomon)", "Excel, PowerPoint, PDF yuklab olish", "Videoni o'chirish (to'xtatish)"] },
  { id: 'max', name: 'Max', price: 300000, features: [
    "Pro'dagi hammasi",
    "📊 Davrlarni solishtirish: o'sish va tushish foizlari",
    "👥 Auditoriya: yosh, jins, viloyat (filtr bilan) va eng yaxshi soatlar",
    "🔁 Video charchashi: yangilash kerak bo'lgan videolar",
    "🎯 Oylik maqsad: har kuni qancha qolgani saytda va botda",
    "🎬 10 ta har xil video ssenariy (oshxona va gostiniy uchun 5 tadan), auditoriyangizga moslangan",
    "🔻 Sotuv voronkasi (TOF/MOF/BOF) va mahsulotlar bo'yicha foyda kalkulyatori",
    "📥 Bugungi lidlar: Facebook va sayt lidlari, sifatli/sifatsiz soni, Meta'ga yuborish holati",
    "🕵️ Raqobatchilar analitikasi: istalgan do'kon nomi bo'yicha reklamalari",
    "🤖 Telegram bot: har kuni 10:00 da rasmli hisobot; dushanba, chorshanba, juma 13:00 da 10 ta ssenariy",
    "📄 Haftalik va oylik PDF hisobot (Telegram orqali)",
    "🚨 Telegram ogohlantirishlar: rad etilgan video, kabinet muammosi, reklama to'xtagani, narx qimmatlagani, charchagan videolar",
    "📲 Botda tugmalar: hisobotni guruhga yoki o'zingizga bir bosishda yuborish",
    "▶️ Videoni o'chirish va qayta yoqish, yangi target yoqish",
    "👤 Xodimlar uchun alohida 'faqat ko'rish' paroli",
    "⏰ Tarif tugashidan 3 kun oldin eslatma",
  ] },
];
const tariff = (id) => TARIFFS.find((t) => t.id === id);

const NONE = { script: false, ai: false, spy: false, funnel: false, view: false, money: false, pause: false, activate: false, delete: false, launch: false, leads: false };
const ALL = { script: true, ai: true, spy: true, funnel: true, view: true, money: true, pause: true, activate: true, delete: true, launch: true, leads: true };
const PLAN = {
  standard: { ...NONE, view: true },
  pro: { ...NONE, view: true, money: true, pause: true },
  max: ALL,
};

export const started = (now = Date.now()) => ENABLED && now >= START;

export function activeSub(now = Date.now()) {
  const s = load().subscription;
  return s && s.from <= now && now < s.until ? s : null;
}
export function permsFor(role) {
  const p = role === 'admin' || !started() ? ALL : PLAN[activeSub()?.tariff] || NONE;
  // faqat ko'rish paroli: o'zgartiradigan amallar yopiq
  return role === 'viewer' ? { ...p, pause: false, activate: false, delete: false, launch: false } : p;
}

// Pul ma'lumoti serverda olib tashlanadi: brauzerga umuman yuborilmaydi
export function hideMoney(r) {
  return {
    ...r,
    totals: { ...r.totals, leads: null, chats: null, visits: null, regs: null, spend: null, perDay: {}, activeDailyBudget: null, inactive: 0, deleted: 0 },
    campaigns: r.campaigns.map((c) => ({ ...c, spend: null, dailyBudget: null, result: null, leads: null, chats: null, visits: null, regs: null })),
    ads: r.ads.filter((a) => a.status === 'active').map((a) => ({ ...a, spend: null, perDay: {}, dailyBudget: null, result: null })),
    note: r.note,
  };
}

export function publicInfo() {
  if (!ENABLED) return null;
  return { startDate: START_DAY, started: started(), tariffs: TARIFFS, contact: TG_ADMIN || null };
}
export function billingStatus(role) {
  if (!ENABLED) return null;
  const sub = load().subscription;
  const last = load().orders.at(-1);
  return {
    ...publicInfo(),
    subscription: sub && Date.now() < sub.until ? { tariff: sub.tariff, from: sub.from, until: sub.until, daysLeft: Math.ceil((sub.until - Date.now()) / 864e5) } : null,
    lastOrder: last ? { tariff: last.tariff, status: last.status, createdAt: last.createdAt, test: last.test } : null,
    cards: cards().filter((c) => c.active).map(({ number, name }) => ({ number, name })),
    canBuy: true, // 1-dekabrgacha ham oldindan to'lash mumkin: tarif 1-dekabrdan boshlanadi
  };
}

const fail = (msg, code = 400) => Object.assign(new Error(msg), { code });

// ---------- to'lov kartalari (admin paneldan boshqariladi) ----------
const pretty = (digits) => digits.replace(/(.{4})(?=.)/g, '$1 ');
export function cards() {
  const db = load();
  if (db.cards?.length) return db.cards;
  // birinchi ishga tushishda sozlamadagi karta olinadi
  const digits = (process.env.PAY_CARD || '').replace(/\s/g, '');
  return digits ? [{ id: 'env00000', number: pretty(digits), name: process.env.PAY_CARD_NAME || '', active: true }] : [];
}
function saveCards(list) { load().cards = list; save(); }
export function addCard({ number, name }) {
  if (!PERSISTENT) throw fail('Saqlash joyi (volume) ulanmagan', 503);
  const digits = String(number || '').replace(/\s/g, '');
  const owner = String(name || '').trim().slice(0, 60);
  if (!/^\d{16}$/.test(digits)) throw fail("Karta raqami 16 ta raqam bo'lishi kerak");
  if (!owner) throw fail('Karta egasining ismini kiriting');
  const list = cards();
  if (list.some((c) => c.number === pretty(digits))) throw fail("Bu karta allaqachon qo'shilgan", 409);
  saveCards([...list, { id: randomBytes(4).toString('hex'), number: pretty(digits), name: owner, active: true }]);
}
export function changeCard(id, action) {
  const list = cards();
  if (!list.some((c) => c.id === id)) throw fail('Karta topilmadi', 404);
  saveCards(action === 'delete' ? list.filter((c) => c.id !== id) : list.map((c) => (c.id === id ? { ...c, active: !c.active } : c)));
}

function imageType(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg';
  if (b.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'png';
  if (b.subarray(0, 4).toString('latin1') === '%PDF') return 'pdf';
  return null;
}
const MIME = { jpg: 'image/jpeg', png: 'image/png', pdf: 'application/pdf' };
export function receipt(id) {
  const o = load().orders.find((x) => x.id === id);
  if (!o) throw fail('Chek topilmadi', 404);
  return { bytes: readFileSync(join(DATA_DIR, 'receipts', `${o.id}.${o.ext}`)), type: MIME[o.ext] };
}

export async function createOrder({ tariffId, bytes, role }) {
  if (!ENABLED) throw fail('Topilmadi', 404);
  if (!PERSISTENT) throw fail("To'lov hali sozlanmagan (saqlash joyi ulanmagan). Administratorga yozing", 503);
  if (!tariff(tariffId)) throw fail('Tarif tanlanmagan');
  if (!bytes.length) throw fail('Chek rasmini yuklang');
  if (bytes.length > MAX_RECEIPT) throw fail('Fayl 8 MB dan katta', 413);
  const ext = imageType(bytes);
  if (!ext) throw fail('Faqat JPG yoki PNG rasm yuklang');
  const db = load();
  if (db.orders.some((o) => o.status === 'pending')) throw fail('Oldingi chekingiz hali tekshirilmoqda', 409);
  const o = { id: randomBytes(8).toString('hex'), tariff: tariffId, ext, status: 'pending', createdAt: Date.now(), test: role === 'admin', notified: false };
  mkdirSync(join(DATA_DIR, 'receipts'), { recursive: true });
  writeFileSync(join(DATA_DIR, 'receipts', `${o.id}.${ext}`), bytes);
  db.orders.push(o);
  save();
  await notify(o);
  return { status: o.status, notified: o.notified };
}

export function decide(id, approve) {
  const db = load();
  const o = db.orders.find((x) => x.id === id);
  if (!o) throw fail('Buyurtma topilmadi', 404);
  if (o.status !== 'pending') throw fail("Bu chek bo'yicha qaror qabul qilingan", 409);
  o.status = approve ? 'approved' : 'rejected';
  o.decidedAt = Date.now();
  if (approve) grant(o.tariff);
  save();
  return o;
}
// 30 kunlik muddat; billing boshlanishidan oldin tasdiqlansa, 1-kundan hisoblanadi
export function grant(tariffId) {
  if (!tariff(tariffId)) throw fail('Tarif topilmadi');
  const db = load();
  const now = Date.now();
  const cur = db.subscription;
  if (cur && cur.tariff === tariffId && cur.until > now) cur.until += PERIOD;
  else { const from = Math.max(now, START); db.subscription = { tariff: tariffId, from, until: from + PERIOD }; }
  save();
}
export function revoke() { load().subscription = null; save(); }

// ---------- Telegram ----------
const TG_TOKEN = process.env.TG_BOT_TOKEN || '';
const TG_ADMIN = (process.env.TG_ADMIN_USERNAME || '').replace(/^@/, '').toLowerCase();
const TG_BASE = process.env.TG_API_BASE || 'https://api.telegram.org'; // TG_API_BASE faqat sinov uchun

async function tg(method, body, signal) {
  const isForm = body instanceof FormData;
  let r;
  try {
    r = await fetch(`${TG_BASE}/bot${TG_TOKEN}/${method}`, {
      method: 'POST', body: isForm ? body : JSON.stringify(body), signal: signal || AbortSignal.timeout(20_000),
      ...(isForm ? {} : { headers: { 'Content-Type': 'application/json' } }),
    });
  } catch (e) { throw new Error('Telegramga ulanib bo\'lmadi: ' + e.name); } // URL (token) logga chiqmaydi
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error('Telegram: ' + (j.description || r.status));
  return j.result;
}

const money = (n) => n.toLocaleString('ru-RU').replace(/ /g, ' ') + " so'm";
export function orderText(o) {
  const t = tariff(o.tariff);
  return `${o.test ? 'SINOV. ' : ''}${BRAND} loyihasi "${t.name}" tarifini (${money(t.price)}, 30 kun) sotib olmoqchi. Chek ilova qilindi.\n\nPul kartangizga tushdimi? Tasdiqlaysizmi?`;
}
async function notify(o) {
  const { chatId } = load().tg;
  if (!TG_TOKEN || !chatId) return;
  try {
    const f = new FormData();
    f.append('chat_id', String(chatId));
    f.append('caption', orderText(o));
    f.append('reply_markup', JSON.stringify({ inline_keyboard: [[{ text: '✅ Ha, tasdiqlayman', callback_data: `ok:${o.id}` }], [{ text: "❌ Yo'q, tushmagan", callback_data: `no:${o.id}` }]] }));
    const r = receipt(o.id);
    f.append('photo', new Blob([r.bytes], { type: r.type }), `chek.${o.ext}`);
    try { await tg('sendPhoto', f); }
    catch {
      // rasm sifatida o'tmasa (o'lchami nomutanosib), fayl qilib yuboramiz
      f.delete('photo'); f.append('document', new Blob([r.bytes], { type: r.type }), `chek.${o.ext}`);
      await tg('sendDocument', f);
    }
    o.notified = true; save();
  } catch (e) { console.log('[telegram] xabar yuborilmadi:', e.message); }
}

export async function handleUpdate(u) {
  const db = load();
  const isOwner = (from) => Boolean(TG_ADMIN) && from?.username?.toLowerCase() === TG_ADMIN;
  const m = u.message;
  if (m && m.chat?.type === 'private' && /^\/start\b/.test(m.text || '') && isOwner(m.from)) {
    // ega TG_ADMIN_USERNAME orqali aniqlanadi (isOwner); yangi ega qayta ulanishi mumkin
    db.tg.chatId = m.chat.id; db.tg.userId = m.from.id; save();
    await tg('sendMessage', { chat_id: m.chat.id, text: `Ulandi. ${BRAND} to'lovlari shu yerga keladi.` });
    for (const o of db.orders.filter((x) => x.status === 'pending')) await notify(o);
    return false; // hisobot boti ham menyu tugmalarini ko'rsatadi
  }
  const q = u.callback_query;
  if (!q || String(q.data || '').startsWith('lq:')) return false; // lid sifati tugmalari: leads.mjs
  const answer = (text) => tg('answerCallbackQuery', { callback_query_id: q.id, text }).catch(() => {});
  if (!isOwner(q.from) || q.from.id !== db.tg.userId) return answer("Sizda ruxsat yo'q");
  const d = /^(ok|no):([0-9a-f]{16})$/.exec(q.data || '');
  if (!d) return answer("Noma'lum amal");
  let text;
  try {
    const o = decide(d[2], d[1] === 'ok');
    text = o.status === 'approved' ? `✅ Tasdiqlandi. ${BRAND}: ${tariff(o.tariff).name} tarifi yoqildi.` : `❌ Rad etildi. ${BRAND}: tarif yoqilmadi.`;
  } catch (e) { return answer(e.message); }
  await answer('Bajarildi');
  await tg('sendMessage', { chat_id: db.tg.chatId, text });
  if (q.message) await tg('editMessageReplyMarkup', { chat_id: q.message.chat.id, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(() => {});
}

// extra: hisobot boti (bir xil token: getUpdates faqat shu yerda o'qiladi)
export async function startBot(extra) {
  if (!TG_TOKEN) return console.log("[telegram] TG_BOT_TOKEN yo'q: bot o'chiq");
  if (!ENABLED || !TG_ADMIN) console.log("[telegram] TG_ADMIN_USERNAME yo'q: to'lov xabarlari yuborilmaydi");
  console.log('[telegram] bot tinglanmoqda');
  for (;;) {
    try {
      const list = await tg('getUpdates', { offset: load().tg.offset, timeout: 50, allowed_updates: ['message', 'callback_query', 'my_chat_member'] }, AbortSignal.timeout(65_000));
      for (const u of list) {
        load().tg.offset = u.update_id + 1; save();
        const done = ENABLED && TG_ADMIN ? await handleUpdate(u).catch((e) => console.log('[telegram]', e.message)) : false;
        if (!done && extra) extra(u);
      }
    } catch (e) {
      console.log('[telegram]', e.message);
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
}
export const tgStatus = () => ({ configured: Boolean(TG_TOKEN && TG_ADMIN), linked: Boolean(load().tg.chatId) });
