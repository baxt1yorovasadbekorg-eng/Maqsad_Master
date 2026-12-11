// Telegram bot: har kuni va /hisobot buyrug'ida reklama hisobotini guruhga yuboradi.
// Sozlamalar (Railway Variables):
//   TG_BOT_TOKEN    — @BotFather bergan token
//   TG_CHAT_ID      — hisobot boradigan chat(lar) ID, vergul bilan. Bo'lmasa bot faqat chat ID'ni aytadi.
//   TG_REPORT_TIME  — kunlik yuborish vaqti (Toshkent), standart 10:00. "off" — o'chirilgan.

import * as leads from './leads.mjs';

const TOKEN = process.env.TG_BOT_TOKEN || '';
const API = (process.env.TG_API_BASE || 'https://api.telegram.org') + `/bot${TOKEN}`;
const CHATS = (process.env.TG_CHAT_ID || '').split(',').map((s) => s.trim()).filter(Boolean);
const TIME = (process.env.TG_REPORT_TIME || '10:00').trim();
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
  if (!list.length) lines.push("Bugun ishlayotgan video yo'q");
  const sum = [`Sarflandi: ${usd(c.spend)}`];
  if (c.result) sum.push(`${esc(c.result.label)}: ${num(Math.round(c.result.value))}${c.result.cost != null ? ` (o'rtacha ${usd(c.result.cost)} dan)` : ''}`);
  if (c.leads && !/Lid/.test(c.result?.label || '')) sum.push(`Lidlar: ${num(c.leads)}`);
  lines.push('', `<i>${sum.join(' · ')}</i>`);
  return lines.join('\n');
}

// external: getUpdates'ni boshqa modul (to'lov boti) o'qiydi, bu yerga faqat yangilanishlar uzatiladi
export function startBot({ buildReport, resolveRange, brand, external = false, weekly = null, alerts = null, goal = null, scripts = null, isMax = () => true }) {
  if (!TOKEN) return console.log('[telegram] TG_BOT_TOKEN yo\'q: bot o\'chiq');
  const allowed = (id) => CHATS.includes(String(id));

  // Uyum: avval qisqa xulosa (SMS, xarajat, budget), keyin eng yaxshi videolar rasmlari, keyin kompaniyalar bo'yicha natija
  async function sendReport(chatId, which = 'yesterday') {
    const r = await buildReport(resolveRange(which));
    const dayName = which === 'today' ? 'Bugun' : 'Kecha';
    const t = r.totals;
    const active = r.ads.filter((a) => a.status === 'active');
    const byCamp = new Map();
    for (const a of active) { if (!byCamp.has(a.campaignId)) byCamp.set(a.campaignId, []); byCamp.get(a.campaignId).push(a); }
    const camps = r.campaigns.filter((c) => byCamp.has(c.id)).sort((a, b) => (b.spend || 0) - (a.spend || 0));
    const gl = goal ? await goal().catch(() => null) : null;
    // bir xil video bir nechta guruhda bo'lsa, bir marta sanaladi
    const seenV = new Set(); let uniqCount = 0;
    for (const a of active) {
      // video kompaniyalar bo'yicha emas, butun hisobot bo'yicha bir marta sanaladi
      const keys = [a.videoId ? 'v:' + a.videoId : 'n:' + String(a.name || '').toLowerCase().trim()];
      if (!keys.some((k) => seenV.has(k))) uniqCount++;
      keys.forEach((k) => seenV.add(k));
    }
    await send(chatId, [
      `📊 <b>${esc(brand)} — reklama hisoboti</b>`,
      `${dayName}: ${dayLabel(r)}`,
      '',
      `💬 SMS (perepiska): <b>${num(t.chats)}</b> ta`,
      `📝 Lid: <b>${num(t.leads)}</b> ta`,
      `👤 Profilga tashrif: <b>${num(t.visits)}</b> ta`,
      '',
      `💵 Sarflandi: <b>${usd(t.spend)}</b>`,
      `📅 Kunlik umumiy budget (faol): <b>${usd(t.activeDailyBudget)}</b>`,
      `🎬 Yoqilgan videolar: ${uniqCount} ta · kompaniyalar: ${camps.length} ta`,
      t.chats + t.leads ? `💡 Bitta murojaat narxi: <b>${usd(t.spend / (t.chats + t.leads))}</b>` : '',
      gl?.target ? `🎯 Oylik maqsad: <b>${num(gl.done)} / ${num(gl.target)}</b> (${gl.pct}%) · qoldi ${num(gl.left)} ta, kuniga ${num(gl.perDay)} ta ${gl.onTrack ? '✅ rejada' : '⚠️ ortda'}` : '',
    ].filter((x) => x !== '').join('\n').replace(/\n\n\n/g, '\n\n'));
    await sendCompanyMedia(chatId, r, camps, byCamp);
  }

  // Har bir kompaniya: videolar rasmlari bilan (10 tadan), oxirida kompaniyaning umumiy kunlik budgeti
  async function sendCompanyMedia(chatId, r, camps, byCamp) {
    for (const c of camps) {
      const ads = byCamp.get(c.id);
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

  async function sendTodaySummary(chatId) { await send(chatId, await leads.todaySummary()); }

  // kunlik ssenariylar: har mahsulot uchun bitta xabar (5 ta ssenariy, qisqa reja)
  async function sendScripts(chatId, force = false) {
    const d = await scripts(force);
    if (!d) return false;
    const [y, m, day] = d.date.split('-');
    for (const key of ['oshxona', 'gostiniy']) {
      const p = d[key];
      const parts = [`🎬 <b>${key === 'oshxona' ? '🍽' : '🛋'} ${esc(p.title)} — bugungi 5 ta ssenariy</b> (${day}.${m}.${y})`];
      if (d.persona) parts.push(`👥 Auditoriya: ${esc(d.persona.who)}`, `🎭 ${esc(d.persona.presenter)}`, ...(d.persona.post ? [`⏰ ${esc(d.persona.post)}`] : []));
      for (const s of p.list) {
        parts.push('', `<b>${s.n}. ${esc(s.format)}</b> · ${esc(s.product)}`, `🪝 Xuk: <i>${esc(s.hook)}</i>`,
          ...s.scenes.map((c) => `▫️ ${esc(c.time)}: ${esc(c.shot)}${c.text && c.text !== '✨' ? ` — «${esc(c.text.replace(/\n/g, ' · '))}»` : ''}`));
      }
      parts.push('', "To'liq ssenariy (ovoz matni, caption, heshteglar) saytdagi «Kunlik ssenariylar» bo'limida.");
      let msg = parts.join('\n');
      if (msg.length > 4000) msg = msg.slice(0, msg.lastIndexOf('\n', 3900)) + "\n…\nDavomi saytda.";
      await send(chatId, msg);
      await sleep(500);
    }
    return true;
  }

  async function sendWeekly(chatId, kind = 'week') {
    const w = await weekly(kind);
    const f = new FormData();
    f.append('chat_id', String(chatId)); f.append('caption', w.caption);
    f.append('document', new Blob([w.buf], { type: 'application/pdf' }), w.filename);
    await tg('sendDocument', f);
  }

  // egasi (TG_ADMIN_USERNAME) bot bilan shaxsiy chatda: "Hisobot yuborish" tugmasi hisobotni guruh(lar)ga jo'natadi
  const OWNER = (process.env.TG_ADMIN_USERNAME || '').replace(/^@/, '').toLowerCase();
  const BTN = '📊 Hisobot yuborish'; const BTN_ACTIVE = '📊 Hozirgi hisobot'; const BTN_TODAY = '📊 Bugungi hisobot'; const BTN_YEST = '📅 Kechagi hisobot'; const BTN_WEEK = '📄 Haftalik PDF yuborish'; const BTN_ME = '📥 Hisobotni menga (shu yerga)'; const BTN_MONTH = '📄 Oylik PDF yuborish'; const BTN_SCR = '🎬 Ssenariylarni yuborish';
  const keyboard = () => ({ keyboard: [[{ text: BTN_ACTIVE }], [{ text: BTN }], [{ text: BTN_TODAY }, { text: BTN_YEST }], [{ text: BTN_ME }], ...(weekly ? [[{ text: BTN_WEEK }, { text: BTN_MONTH }]] : []), ...(scripts ? [[{ text: BTN_SCR }]] : [])], resize_keyboard: true, is_persistent: true });
  async function ownerMessage(m) {
    const text = (m.text || '').trim();
    const chatId = m.chat.id;
    if (text === BTN_ACTIVE || /^\/hozirgi(@\w+)?$/i.test(text)) {
      await send(chatId, '⏳ Hozirgi hisobot tayyorlanmoqda…');
      try { await sendActiveReport(chatId); } catch (e) { console.log('[telegram] hozirgi hisobot xatosi:', e.message); await send(chatId, `❌ Hisobot olinmadi: ${esc(e.message)}`); }
      return;
    }
    // /hisobot yoki "menga" tugmasi: hisobot shu shaxsiy chatning o'ziga keladi
    const own = text.toLowerCase().match(/^\/(hisobot|haftalik|oylik|ssenariy|senariy|senary)(?:@\w+)?\s*(bugun)?/);
    if (text === BTN_ME || own) {
      await tg('sendMessage', { chat_id: chatId, text: '⏳ Hisobot tayyorlanmoqda…', reply_markup: keyboard() });
      try { if (/s?senar/.test(own?.[1] || '')) await sendScripts(chatId, true); else if (own?.[1] === 'haftalik') await sendWeekly(chatId); else if (own?.[1] === 'oylik') await sendWeekly(chatId, 'month'); else if (own?.[2]) await sendTodaySummary(chatId); else await sendReport(chatId, 'yesterday'); }
      catch (e) { console.log('[telegram] shaxsiy hisobot xatosi:', e.message); await send(chatId, `❌ Hisobot olinmadi: ${esc(e.message)}`); }
      return;
    }
    if (![BTN, BTN_TODAY, BTN_YEST, BTN_WEEK, BTN_MONTH, BTN_SCR].includes(text)) {
      return tg('sendMessage', { chat_id: chatId, parse_mode: 'HTML', reply_markup: keyboard(),
        text: `Salom! Men ${esc(brand)} hisobot botiman.\nPastdagi tugmani bosing: hisobot guruhga yuboriladi.${CHATS.length ? '' : '\n\n⚠️ Guruh hali ulanmagan (TG_CHAT_ID).'}` });
    }
    if (!CHATS.length) return send(chatId, "⚠️ Guruh ulanmagan: Railway'da TG_CHAT_ID qo'shing");
    await send(chatId, '⏳ Hisobot tayyorlanib, guruhga yuborilmoqda…');
    let ok = 0;
    for (const id of CHATS) {
      try { if (text === BTN_SCR) { if (!(await sendScripts(id, true))) throw new Error("Ssenariylar o'chiq"); } else if (text === BTN_WEEK) await sendWeekly(id); else if (text === BTN_MONTH) await sendWeekly(id, 'month'); else if (text === BTN_TODAY) await sendTodaySummary(id); else await sendReport(id, 'yesterday'); ok++; }
      catch (e) { console.log('[telegram] tugma hisoboti xatosi:', e.message); await send(chatId, `❌ Yuborilmadi: ${esc(e.message)}`); }
    }
    if (ok) await send(chatId, `✅ Hisobot guruhga yuborildi (${ok} ta guruh)`);
  }

  async function onMessage(m) {
    if (m.chat?.type === 'private' && OWNER && m.from?.username?.toLowerCase() === OWNER) return ownerMessage(m);
    const text = (m.text || '').trim();
    const chatId = m.chat.id;
    if (m.reply_to_message && await leads.onReply(m).catch(() => false)) return;
    if (text === BTN_ACTIVE || /^\/hozirgi(@\w+)?$/i.test(text)) {
      if (!allowed(chatId)) return;
      await send(chatId, '⏳ Hozirgi hisobot tayyorlanmoqda…');
      return sendActiveReport(chatId).catch((e) => send(chatId, `❌ Hisobot olinmadi: ${esc(e.message)}`));
    }
    if (text === BTN_TODAY || text === BTN_YEST) {
      if (!allowed(chatId)) return;
      if (!isMax()) return send(chatId, "Telegram hisobotlar Max tarifida ishlaydi. Tarifni saytdagi «Tariflar» bo'limidan yangilang.");
      await send(chatId, '⏳ Hisobot tayyorlanmoqda…');
      return (text === BTN_TODAY ? sendTodaySummary(chatId) : sendReport(chatId, 'yesterday')).catch((e) => send(chatId, `❌ Hisobot olinmadi: ${esc(e.message)}`));
    }
    const cmd = text.toLowerCase().match(/^\/?(hisobot|haftalik|oylik|ssenariy|senariy|senary|start|id)(?:@\w+)?\s*(bugun)?/);
    if (!cmd) return;
    if (!allowed(chatId)) {
      console.log(`[telegram] ruxsatsiz chat ${chatId} (${m.chat.title || m.chat.username || ''}) — TG_CHAT_ID ga qo'shilmagan`);
      return send(chatId, `Bu chat hali ulanmagan.\nChat ID: <code>${chatId}</code>\nRailway'da TG_CHAT_ID ga shu raqamni qo'shing.`);
    }
    if (cmd[1] === 'id') return send(chatId, `Chat ID: <code>${chatId}</code>`);
    if (cmd[1] !== 'start' && !isMax()) return send(chatId, "Telegram hisobotlar Max tarifida ishlaydi. Tarifni saytdagi «Tariflar» bo'limidan yangilang.");
    if (cmd[1] === 'start') return tg('sendMessage', { chat_id: chatId, parse_mode: 'HTML', reply_markup: { keyboard: [[{ text: BTN_TODAY }, { text: BTN_YEST }]], resize_keyboard: true, is_persistent: true }, text: `Salom! Men ${esc(brand)} hisobot botiman.\n📊 Bugungi hisobot — xarajat, lidlar, sifatli/sifatsiz\n📅 Kechagi hisobot — reklama natijalari${weekly ? '\n/haftalik — haftalik PDF hisobot' : ''}` }).catch(() => {});
    if (['ssenariy', 'senariy', 'senary'].includes(cmd[1])) {
      if (!scripts) return send(chatId, "Ssenariylar bu botda yoqilmagan");
      return sendScripts(chatId).then((ok) => { if (!ok) send(chatId, 'Kunlik ssenariylar Max tarifida ochiladi'); }).catch((e) => send(chatId, `❌ ${esc(e.message)}`));
    }
    if (cmd[1] === 'haftalik' || cmd[1] === 'oylik') {
      if (!weekly) return send(chatId, "PDF hisobot bu botda yoqilmagan");
      await send(chatId, `⏳ ${cmd[1] === 'oylik' ? 'Oylik' : 'Haftalik'} PDF hisobot tayyorlanmoqda…`);
      return sendWeekly(chatId, cmd[1] === 'oylik' ? 'month' : 'week').catch(async (e) => { console.log('[telegram] haftalik xatosi:', e.message); await send(chatId, `❌ Haftalik hisobot olinmadi: ${esc(e.message)}`); });
    }
    await send(chatId, '⏳ Hisobot tayyorlanmoqda…');
    try { if (cmd[2]) await sendTodaySummary(chatId); else await sendReport(chatId, 'yesterday'); }
    catch (e) { console.log('[telegram] hisobot xatosi:', e.message); await send(chatId, `❌ Hisobot olinmadi: ${esc(e.message)}`); }
  }

  function onUpdate(u) {
    if (u.message) onMessage(u.message).catch((e) => console.log('[telegram] xabar xatosi:', e.message));
    if (u.callback_query?.data?.startsWith('lq:')) leads.onCallback(u.callback_query).catch((e) => console.log('[leads]', e.message));
    if (u.my_chat_member?.new_chat_member?.status === 'member' || u.my_chat_member?.new_chat_member?.status === 'administrator') {
      const c = u.my_chat_member.chat;
      console.log(`[telegram] bot qo'shildi: chat ${c.id} (${c.title || ''})`);
      send(c.id, allowed(c.id) ? `Salom! /hisobot buyrug'i bilan hisobot olasiz. Har kuni ${TIME} da o'zim yuboraman.`
        : `Salom! Hisobotni shu guruhga yuborishim uchun Railway'da TG_CHAT_ID ga quyidagini qo'shing:\n<code>${c.id}</code>`).catch(() => {});
    }
  }

  async function poll() {
    let offset = 0;
    leads.startSweep();
    try {
      await tg('deleteWebhook', {});
      await tg('setMyCommands', { commands: [{ command: 'hisobot', description: 'Kechagi reklama hisoboti' }, { command: 'hozirgi', description: 'Hozirgi faol reklamalar' }] });
      const me = await tg('getMe', {});
      console.log(`[telegram] bot ishga tushdi: @${me.username} · chatlar: ${CHATS.join(', ') || 'yo\'q (TG_CHAT_ID kerak)'} · har kuni ${TIME}`);
    } catch (e) { console.log('[telegram] ulanish xatosi:', e.message); }
    for (;;) {
      try {
        const ups = await tg('getUpdates', { offset, timeout: 50, allowed_updates: ['message', 'my_chat_member', 'callback_query'] }, AbortSignal.timeout(65_000));
        for (const u of ups) {
          offset = u.update_id + 1;
          onUpdate(u);
        }
      } catch (e) {
        if (!/abort|timeout/i.test(e.message)) console.log('[telegram] getUpdates:', e.message);
        await sleep(3000);
      }
    }
  }

  // kunlik avtomatik yuborish
  let lastSent = '';
  if (TIME !== 'off') {
    setInterval(async () => {
      const now = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
      if (now !== TIME || lastSent === today || !CHATS.length) return;
      lastSent = today;
      if (!isMax()) return console.log('[telegram] Max tarifi faol emas: kunlik hisobot yuborilmadi');
      for (const id of CHATS) await sendReport(id).catch((e) => console.log('[telegram] kunlik hisobot xatosi:', e.message));
      // dushanba: haftalik PDF ham
      const wd = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' }).format(new Date());
      if (weekly && wd === 'Mon') for (const id of CHATS) await sendWeekly(id).catch((e) => console.log('[telegram] haftalik xatosi:', e.message));
      // oyning 1-kuni: o'tgan oy uchun oylik PDF
      if (weekly && today.endsWith('-01')) for (const id of CHATS) await sendWeekly(id, 'month').catch((e) => console.log('[telegram] oylik xatosi:', e.message));
    }, 30_000);
  }

  // ssenariylar: dushanba, chorshanba, juma soat 13:00 da (TG_SCRIPTS_DAYS / TG_SCRIPTS_TIME bilan o'zgartirsa bo'ladi)
  const SCR_TIME = (process.env.TG_SCRIPTS_TIME || '13:00').trim();
  const SCR_DAYS = (process.env.TG_SCRIPTS_DAYS || 'Mon,Wed,Fri').split(',').map((s) => s.trim());
  let scrSent = '';
  if (scripts && CHATS.length && SCR_TIME !== 'off') {
    setInterval(async () => {
      const now = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
      const today = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
      const wd = new Intl.DateTimeFormat('en-US', { timeZone: TZ, weekday: 'short' }).format(new Date());
      if (now !== SCR_TIME || scrSent === today || !SCR_DAYS.includes(wd)) return;
      scrSent = today;
      if (!isMax()) return;
      for (const id of CHATS) await sendScripts(id).catch((e) => console.log('[telegram] ssenariy xatosi:', e.message));
    }, 30_000);
    console.log(`[telegram] ssenariylar: ${SCR_DAYS.join(', ')} · soat ${SCR_TIME}`);
  }

  // ogohlantirishlar: har 15 daqiqada (rad etilgan video, kabinet muammosi, xarajat to'xtagani, narx qimmatlagani)
  if (alerts && CHATS.length) {
    const run = async () => {
      try { for (const msg of (await alerts()).filter((m) => isMax() || m.startsWith('⏰'))) for (const id of CHATS) await send(id, msg).catch((e) => console.log('[telegram] ogohlantirish xatosi:', e.message)); }
      catch (e) { console.log('[telegram] ogohlantirish tekshiruvi:', e.message); }
    };
    setTimeout(run, 5 * 60_000); setInterval(run, 30 * 60_000);
  }

  // TG_SEND_ON_START=1: ishga tushganda bir marta sinov hisoboti (keyin o'zgaruvchi olib tashlanadi)
  if (process.env.TG_SEND_ON_START === 'scripts' && CHATS.length && scripts) setTimeout(() => { for (const id of CHATS) sendScripts(id, true).catch((e) => console.log('[telegram] sinov ssenariy xatosi:', e.message)); console.log('[telegram] sinov ssenariylar yuborildi'); }, 8000);
  if (process.env.TG_SEND_ON_START === '1' && CHATS.length) setTimeout(() => { for (const id of CHATS) sendReport(id).then(() => (scripts ? sendScripts(id) : null)).catch((e) => console.log('[telegram] sinov hisoboti xatosi:', e.message)); console.log('[telegram] sinov hisoboti yuborildi'); }, 8000);
  leads.startSweep(); // lid eslatmalari har doim ishlaydi (external rejimda ham)
  if (external) {
    tg('setMyCommands', { commands: [{ command: 'hisobot', description: 'Kechagi reklama hisoboti' }, { command: 'hozirgi', description: 'Hozirgi faol reklamalar' }, ...(weekly ? [{ command: 'haftalik', description: 'Haftalik PDF hisobot' }, { command: 'oylik', description: 'Otgan oy PDF hisoboti' }] : []), ...(scripts ? [{ command: 'senariy', description: 'Bugungi 10 ta video ssenariy' }] : [])] }).catch(() => {});
    console.log(`[telegram] hisobot: chatlar ${CHATS.join(', ') || "yo'q (TG_CHAT_ID kerak)"} · har kuni ${TIME}`);
  } else poll();
  return { sendReport, onUpdate };
}
