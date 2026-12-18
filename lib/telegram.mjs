// Telegram bot: har kuni va /hisobot buyrug'ida reklama hisobotini guruhga yuboradi.
// Sozlamalar (Railway Variables):
//   TG_BOT_TOKEN    — @BotFather bergan token
//   TG_CHAT_ID      — hisobot boradigan chat(lar) ID, vergul bilan. Bo'lmasa bot faqat chat ID'ni aytadi.
//   TG_REPORT_TIME  — kunlik yuborish vaqti (Toshkent), standart 10:00. "off" — o'chirilgan.
//   TG_ACTIVE_TIME  — hozirgi (joriy) hisobot vaqti (Toshkent), standart 13:00. "off" — o'chirilgan.

const TOKEN = process.env.TG_BOT_TOKEN || '';
const API = (process.env.TG_API_BASE || 'https://api.telegram.org') + `/bot${TOKEN}`;
const CHATS = (process.env.TG_CHAT_ID || '').split(',').map((s) => s.trim()).filter(Boolean);
const TIME = (process.env.TG_REPORT_TIME || '10:00').trim();
const ACTIVE_TIME = (process.env.TG_ACTIVE_TIME || '13:00').trim(); // hozirgi (joriy) hisobot, kuniga bir marta
const TZ = process.env.TZ_NAME || 'Asia/Tashkent';

const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const usd = (v) => (v == null ? '—' : `${Number(v).toFixed(Number(v) % 1 ? 2 : 0)}$`);
const num = (v) => Number(v || 0).toLocaleString('en-US');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function tg(method, body, signal) {
  const isForm = body instanceof FormData;
  const r = await fetch(`${API}/${method}`, {
    method: 'POST', signal,
    headers: isForm ? undefined : { 'Content-Type': 'application/json' },
    body: isForm ? body : JSON.stringify(body || {}),
  });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || r.status}`);
  return j.result;
}

const send = (chatId, text) => tg('sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true });

// Rasmlarni server o'zi yuklab, Telegram'ga fayl qilib yuboradi (havola ishlamay qolsa ham chiqadi)
async function sendAlbum(chatId, ads, caption) {
  // avval hamma rasmlar yuklanadi, keyin teng bo'laklarga bo'linadi (11 ta = 6 + 5, oxirida bitta rasm qolib ketmaydi)
  const pics = [];
  for (const a of ads.filter((x) => x.thumb)) {
    try {
      const r = await fetch(a.thumb);
      if (r.ok) pics.push(new Blob([await r.arrayBuffer()], { type: r.headers.get('content-type') || 'image/jpeg' }));
    } catch { /* rasm olinmasa o'tkazib yuboramiz */ }
  }
  if (!pics.length) return false;
  const groups = Math.ceil(pics.length / 10); const size = Math.ceil(pics.length / groups);
  let captionUsed = false;
  for (let i = 0; i < pics.length; i += size) {
    const part = pics.slice(i, i + size);
    const withCap = i === 0 && caption && caption.length <= 1024;
    if (part.length === 1) {
      const one = new FormData();
      one.append('chat_id', String(chatId)); one.append('photo', part[0], 'p0.jpg');
      if (withCap) { one.append('caption', caption); one.append('parse_mode', 'HTML'); captionUsed = true; }
      await tg('sendPhoto', one);
      continue;
    }
    const fd = new FormData();
    fd.append('chat_id', String(chatId));
    const media = part.map((blob, k) => {
      fd.append(`p${k}`, blob, `p${k}.jpg`);
      return { type: 'photo', media: `attach://p${k}`, ...(k === 0 && withCap ? { caption, parse_mode: 'HTML' } : {}) };
    });
    if (withCap) captionUsed = true;
    fd.append('media', JSON.stringify(media));
    await tg('sendMediaGroup', fd);
  }
  return captionUsed;
}

// Bitta kompaniyadagi noyob videolar: bir video bir nechta guruhda bo'lsa, bir marta olinadi
const normName = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();
function uniqueVideos(ads) {
  const map = new Map();
  for (const a of ads) {
    const k = a.videoId ? 'v:' + a.videoId : 'n:' + normName(a.name);
    const u = map.get(k);
    if (!u) map.set(k, { name: a.name, thumb: a.thumb || null, dailyBudget: a.dailyBudget || null });
    else if (!u.thumb) u.thumb = a.thumb || null;
  }
  return [...map.values()];
}
// Kompaniyaning umumiy faol kunlik budgeti: kompaniya budgeti (CBO) bo'lsa o'shani, bo'lmasa faol guruhlar yig'indisini
function companyBudget(c, ads) {
  if (c.dailyBudget) return c.dailyBudget;
  const sets = new Map();
  for (const a of ads) if (a.adsetId && a.dailyBudget) sets.set(a.adsetId, a.dailyBudget);
  return [...sets.values()].reduce((s, x) => s + x, 0) || null;
}
// Videolar 10 tadan albomga bo'linadi: avval birinchi 10 ta, keyin qolgani. Har albomda rasm va nomi.
async function sendVideoChunks(chatId, c, vids) {
  for (let i = 0; i < vids.length; i += 10) {
    const part = vids.slice(i, i + 10);
    const cap = [`<b>${esc(c.name)}</b> · ${i + 1}–${i + part.length} / ${vids.length}`, '', ...part.map((v, k) => `${i + k + 1}. ${esc(v.name)}${v.dailyBudget ? ` — ${usd(v.dailyBudget)}/kun` : ''}`)].join('\n');
    const used = await sendAlbum(chatId, part.map((v) => ({ thumb: v.thumb })), cap).catch((e) => { console.log('[telegram] rasm yuborilmadi:', e.message); return false; });
    if (!used) await send(chatId, cap);
    await sleep(700); // Telegram cheklovi
  }
}

function dayLabel(r) {
  const d = r.range?.since || '';
  return d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : '';
}

// Shablon: "Kompaniya: …  Guruh:  <guruh> - kunlik budged X$ …"
function templateText(c, ads) {
  const lines = [`Kompaniya: ${esc(c.name)}`, '', 'Guruh:', ''];
  const sets = new Map();
  for (const a of ads) if (!sets.has(a.adsetId)) sets.set(a.adsetId, a);
  for (const a of sets.values()) {
    lines.push(`${esc(a.adsetName)}${a.dailyBudget ? ` - kunlik budged ${usd(a.dailyBudget)}` : ''}`);
    lines.push('');
  }
  const budget = c.dailyBudget ?? ([...sets.values()].reduce((t, a) => t + (a.dailyBudget || 0), 0) || null);
  lines.push(`ummumiy kunlik budged ${usd(budget)}`);
  return lines.join('\n');
}

const MARK = { good: '✅', ok: '🟡', bad: '❌', few: '⚪️' };
const WORD = { good: 'yaxshi', ok: "o'rtacha", bad: 'yomon', few: 'natija yo\'q' };

// Har bir video qanday ishladi
function performanceText(c, ads, dayName) {
  const lines = [`📈 <b>${esc(c.name)}</b> — ${dayName.toLowerCase()}${c.budget ? ` · kunlik budget ${usd(c.budget)}` : ''}`, ''];
  // faqat ishlayotgan videolar (yaxshi va o'rtacha); yomonlari va natijasizlari chiqmaydi
  const order = { good: 0, ok: 1 };
  const list = [...ads]
    .filter((a) => a.result?.rating in order)
    .sort((x, y) => (order[x.result.rating]) - (order[y.result.rating]) || (y.spend || 0) - (x.spend || 0));
  for (const a of list) {
    const r = a.result;
    const res = r ? (r.value ? `${num(Math.round(r.value))} ${esc(r.label.toLowerCase())} (${usd(r.cost)} dan)` : '') : '';
    const bud = a.dailyBudget ? ` · kunlik budget ${usd(a.dailyBudget)}` : '';
    lines.push(`▶️ ${esc(a.name)} — ${usd(a.spend)} sarf${bud}${res ? ` · ${res}` : ''}`);
  }
  if (!list.length) lines.push('Bugun ishlayotgan video yo\'q');
  const sum = [`Sarflandi: ${usd(c.spend)}`];
  if (c.result) sum.push(`${esc(c.result.label)}: ${num(Math.round(c.result.value))}${c.result.cost != null ? ` (o'rtacha ${usd(c.result.cost)} dan)` : ''}`);
  if (c.leads && !/Lid/.test(c.result?.label || '')) sum.push(`Lidlar: ${num(c.leads)}`);
  lines.push('', `<i>${sum.join(' · ')}</i>`);
  return lines.join('\n');
}

export function startBot({ buildReport, resolveRange, brand, weekly = null }) {
  if (!TOKEN) return console.log('[telegram] TG_BOT_TOKEN yo\'q: bot o\'chiq');
  const allowed = (id) => CHATS.includes(String(id));

  async function sendReport(chatId, which = 'yesterday') {
    const r = await buildReport(resolveRange(which));
    const dayName = which === 'today' ? 'Bugun' : 'Kecha';
    const active = r.ads.filter((a) => a.status === 'active');
    const byCamp = new Map();
    for (const a of active) { if (!byCamp.has(a.campaignId)) byCamp.set(a.campaignId, []); byCamp.get(a.campaignId).push(a); }
    const camps = r.campaigns.filter((c) => byCamp.has(c.id)).sort((a, b) => (b.spend || 0) - (a.spend || 0));
    await send(chatId, `📊 <b>${esc(brand)} — reklama hisoboti</b>\n${dayName}: ${dayLabel(r)}`);
    await sendCompanyMedia(chatId, r, camps, byCamp);
    const t = r.totals;
    await send(chatId, [
      `<b>Umumiy (${dayName.toLowerCase()})</b>`,
      `Kunlik budget (faol): ${usd(t.activeDailyBudget)}`,
      `Sarflandi: ${usd(t.spend)}`,
      `Yoqilgan kompaniyalar: ${camps.length} · videolar: ${active.length}`,
      `Lid: ${num(t.leads)} · Perepiska: ${num(t.chats)} · Posesheniya: ${num(t.visits)}${t.regs ? ` · Ro'yxatdan o'tish: ${num(t.regs)}` : ''}`,
    ].join('\n'));
  }

  // Har bir kompaniya: videolar rasmlari bilan (10 tadan), oxirida kompaniyaning umumiy kunlik budgeti
  async function sendCompanyMedia(chatId, r, camps, byCamp) {
    for (const c of camps) {
      const ads = byCamp.get(c.id).sort((a, b) => (b.spend || 0) - (a.spend || 0));
      await sendVideoChunks(chatId, c, uniqueVideos(ads));
      await send(chatId, `<b>${esc(c.name)}</b>\n\nUmumiy kunlik budget: <b>${usd(companyBudget(c, ads))}</b>`);
      await sleep(700);
    }
  }

  // "Hozirgi hisobot" tugmasi: hozirgi faol reklamalar, rasmli, shu chatga
  async function sendActiveReport(chatId) {
    const r = await buildReport(resolveRange('today'));
    const active = r.ads.filter((a) => a.status === 'active');
    const byCamp = new Map();
    for (const a of active) { if (!byCamp.has(a.campaignId)) byCamp.set(a.campaignId, []); byCamp.get(a.campaignId).push(a); }
    const camps = r.campaigns.filter((c) => byCamp.has(c.id)).sort((a, b) => (b.spend || 0) - (a.spend || 0));
    await send(chatId, `📊 <b>${esc(brand)}</b> — hozirgi faol reklamalar\n${dayLabel(r)}`);
    await sendCompanyMedia(chatId, r, camps, byCamp);
    await send(chatId, `<b>Umumiy kunlik budget (faol): ${usd(r.totals.activeDailyBudget)}</b>`);
  }

  // egasi (TG_ADMIN_USERNAME) bot bilan shaxsiy chatda: "Hisobot yuborish" tugmasi hisobotni guruh(lar)ga jo'natadi
  const OWNER = (process.env.TG_ADMIN_USERNAME || '').replace(/^@/, '').toLowerCase();
  const BTN = '📊 Hisobot yuborish'; const BTN_ACTIVE = '📊 Hozirgi hisobot'; const BTN_TODAY = '📊 Bugungi hisobotni yuborish'; const BTN_WEEK = '📄 Haftalik PDF yuborish'; const BTN_ME = '📥 Hisobotni menga (shu yerga)';
  const keyboard = () => ({ keyboard: [[{ text: BTN_ACTIVE }], [{ text: BTN }], [{ text: BTN_TODAY }], [{ text: BTN_ME }], ...(weekly ? [[{ text: BTN_WEEK }]] : [])], resize_keyboard: true, is_persistent: true });
  const sendWeekly = async () => { throw new Error("Haftalik hisobot bu botda yo'q"); };
  async function ownerMessage(m) {
    const text = (m.text || '').trim();
    const chatId = m.chat.id;
    if (text === BTN_ACTIVE) {
      await send(chatId, '⏳ Hozirgi hisobot tayyorlanmoqda…');
      try { await sendActiveReport(chatId); } catch (e) { console.log('[telegram] hozirgi hisobot xatosi:', e.message); await send(chatId, `❌ Hisobot olinmadi: ${esc(e.message)}`); }
      return;
    }
    // /hisobot yoki "menga" tugmasi: hisobot shu shaxsiy chatning o'ziga keladi
    const own = text.toLowerCase().match(/^\/(hisobot|haftalik)(?:@\w+)?\s*(bugun)?/);
    if (text === BTN_ME || own) {
      await tg('sendMessage', { chat_id: chatId, text: '⏳ Hisobot tayyorlanmoqda…', reply_markup: keyboard() });
      try { if (own?.[1] === 'haftalik') await sendWeekly(chatId); else await sendReport(chatId, own?.[2] ? 'today' : 'yesterday'); }
      catch (e) { console.log('[telegram] shaxsiy hisobot xatosi:', e.message); await send(chatId, `❌ Hisobot olinmadi: ${esc(e.message)}`); }
      return;
    }
    if (![BTN, BTN_TODAY, BTN_WEEK].includes(text)) {
      return tg('sendMessage', { chat_id: chatId, parse_mode: 'HTML', reply_markup: keyboard(),
        text: `Salom! Men ${esc(brand)} hisobot botiman.\nPastdagi tugmani bosing: hisobot guruhga yuboriladi.${CHATS.length ? '' : '\n\n⚠️ Guruh hali ulanmagan (TG_CHAT_ID).'}` });
    }
    if (!CHATS.length) return send(chatId, "⚠️ Guruh ulanmagan: Railway'da TG_CHAT_ID qo'shing");
    await send(chatId, '⏳ Hisobot tayyorlanib, guruhga yuborilmoqda…');
    let ok = 0;
    for (const id of CHATS) {
      try { if (text === BTN_WEEK) await sendWeekly(id); else await sendReport(id, text === BTN_TODAY ? 'today' : 'yesterday'); ok++; }
      catch (e) { console.log('[telegram] tugma hisoboti xatosi:', e.message); await send(chatId, `❌ Yuborilmadi: ${esc(e.message)}`); }
    }
    if (ok) await send(chatId, `✅ Hisobot guruhga yuborildi (${ok} ta guruh)`);
  }

  async function onMessage(m) {
    if (m.chat?.type === 'private' && OWNER && m.from?.username?.toLowerCase() === OWNER) return ownerMessage(m);
    const text = (m.text || '').trim();
    const chatId = m.chat.id;
    const cmd = text.toLowerCase().match(/^\/?(hisobot|start|id|hozirgi)(?:@\w+)?\s*(bugun)?/);
    if (!cmd) return;
    if (!allowed(chatId)) {
      console.log(`[telegram] ruxsatsiz chat ${chatId} (${m.chat.title || m.chat.username || ''}) — TG_CHAT_ID ga qo'shilmagan`);
      return send(chatId, `Bu chat hali ulanmagan.\nChat ID: <code>${chatId}</code>\nRailway'da TG_CHAT_ID ga shu raqamni qo'shing.`);
    }
    if (cmd[1] === 'id') return send(chatId, `Chat ID: <code>${chatId}</code>`);
    if (cmd[1] === 'start') return send(chatId, `Salom! Men ${esc(brand)} hisobot botiman.\n/hisobot — kechagi hisobot\n/hisobot bugun — bugungi hisobot\n/hozirgi — hozirgi faol reklamalar`);
    if (cmd[1] === 'hozirgi') {
      await send(chatId, '⏳ Hozirgi hisobot tayyorlanmoqda…');
      try { await sendActiveReport(chatId); } catch (e) { console.log('[telegram] hozirgi hisobot xatosi:', e.message); await send(chatId, `❌ Hisobot olinmadi: ${esc(e.message)}`); }
      return;
    }
    await send(chatId, '⏳ Hisobot tayyorlanmoqda…');
    try { await sendReport(chatId, cmd[2] ? 'today' : 'yesterday'); }
    catch (e) { console.log('[telegram] hisobot xatosi:', e.message); await send(chatId, `❌ Hisobot olinmadi: ${esc(e.message)}`); }
  }

  async function poll() {
    let offset = 0;
    try {
      await tg('deleteWebhook', {});
      await tg('setMyCommands', { commands: [{ command: 'hisobot', description: 'Kechagi reklama hisoboti' }, { command: 'hozirgi', description: 'Hozirgi faol reklamalar' }] });
      const me = await tg('getMe', {});
      console.log(`[telegram] bot ishga tushdi: @${me.username} · chatlar: ${CHATS.join(', ') || 'yo\'q (TG_CHAT_ID kerak)'} · har kuni ${TIME}`);
    } catch (e) { console.log('[telegram] ulanish xatosi:', e.message); }
    for (;;) {
      try {
        const ups = await tg('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'my_chat_member'] }, AbortSignal.timeout(65_000));
        for (const u of ups) {
          offset = u.update_id + 1;
          if (u.message) onMessage(u.message).catch((e) => console.log('[telegram] xabar xatosi:', e.message));
          if (u.my_chat_member?.new_chat_member?.status === 'member' || u.my_chat_member?.new_chat_member?.status === 'administrator') {
            const c = u.my_chat_member.chat;
            console.log(`[telegram] bot qo'shildi: chat ${c.id} (${c.title || ''})`);
            send(c.id, allowed(c.id) ? `Salom! /hisobot buyrug'i bilan hisobot olasiz. Kechagi hisobot ${TIME} da, hozirgi hisobot ${ACTIVE_TIME} da o'zim yuboraman.`
              : `Salom! Hisobotni shu guruhga yuborishim uchun Railway'da TG_CHAT_ID ga quyidagini qo'shing:\n<code>${c.id}</code>`).catch(() => {});
          }
        }
      } catch (e) {
        if (!/abort|timeout/i.test(e.message)) console.log('[telegram] getUpdates:', e.message);
        await sleep(3000);
      }
    }
  }

  // kunlik avtomatik yuborish: TIME — kechagi hisobot, ACTIVE_TIME — hozirgi (joriy) faol reklamalar
  let lastSent = '';
  let lastActiveSent = '';
  if (TIME !== 'off' || ACTIVE_TIME !== 'off') {
    setInterval(async () => {
      const now = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
      if (TIME !== 'off' && now === TIME && lastSent !== today && CHATS.length) {
        lastSent = today;
        for (const id of CHATS) await sendReport(id).catch((e) => console.log('[telegram] kunlik hisobot xatosi:', e.message));
      }
      if (ACTIVE_TIME !== 'off' && now === ACTIVE_TIME && lastActiveSent !== today && CHATS.length) {
        lastActiveSent = today;
        for (const id of CHATS) await sendActiveReport(id).catch((e) => console.log('[telegram] hozirgi hisobot xatosi:', e.message));
      }
    }, 30_000);
  }

  // TG_SEND_ON_START=1: ishga tushganda bir marta sinov hisoboti (keyin o'zgaruvchi olib tashlanadi)
  if (process.env.TG_SEND_ON_START === '1' && CHATS.length) setTimeout(() => { for (const id of CHATS) sendReport(id).catch((e) => console.log('[telegram] sinov hisoboti xatosi:', e.message)); console.log('[telegram] sinov hisoboti yuborildi'); }, 8000);
  poll();
  return { sendReport };
}
