// Facebook Lead Ads → Telegram (Sifatli / Sifatsiz) → Meta Conversions API (CAPI)
// Railway Variables (web xizmati):
//   LEAD_VERIFY_TOKEN   — Facebook webhook tekshiruvi uchun o'zingiz o'ylagan so'z
//   LEAD_PAGE_TOKEN     — lidni o'qish uchun token (leads_retrieval ruxsati). Bo'lmasa META_ACCESS_TOKEN
//   META_CAPI_TOKEN     — Conversions API tokeni (Datasets bo'limidan)
//   META_DATASET_ID     — Dataset ID (Datasets bo'limi)
//   LEAD_TG_CHAT_ID     — lidlar boradigan Telegram guruh ID (bo'lmasa TG_CHAT_ID dagi birinchi)
//   LEAD_GOOD_EVENT     — sifatli hodisa nomi (standart: QualifiedLead)
//   LEAD_BAD_EVENT      — sifatsiz hodisa nomi (standart: UnqualifiedLead)
//   TG_BOT_TOKEN        — mavjud bot tokeni

const GRAPH = 'https://graph.facebook.com/v21.0';
const TG_TOKEN = process.env.TG_BOT_TOKEN || '';
const TG_API = `https://api.telegram.org/bot${TG_TOKEN}`;
const GOOD_EVENT = process.env.LEAD_GOOD_EVENT || 'QualifiedLead';
const BAD_EVENT = process.env.LEAD_BAD_EVENT || 'UnqualifiedLead';
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const done = new Set(); // bir lid ikki marta yuborilmasin (server qayta ishga tushguncha)

function leadChat() {
  return process.env.LEAD_TG_CHAT_ID || (process.env.TG_CHAT_ID || '').split(',')[0].trim();
}

async function tg(method, body) {
  const r = await fetch(`${TG_API}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(`Telegram ${method}: ${j.description || r.status}`);
  return j.result;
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
      notifyLead(c.value.leadgen_id).catch((err) => console.log('[leads]', err.message));
    }
  }
  return new Response('ok', { status: 200 });
}

async function fetchLead(id) {
  const token = process.env.LEAD_PAGE_TOKEN || process.env.META_ACCESS_TOKEN || '';
  const r = await fetch(`${GRAPH}/${id}?fields=created_time,field_data,campaign_name,ad_name,form_id&access_token=${encodeURIComponent(token)}`);
  const j = await r.json();
  if (j.error) throw new Error(`Lid o'qilmadi: ${j.error.message}`);
  return j;
}

async function notifyLead(id) {
  if (done.has(String(id))) return;
  const chat = leadChat();
  if (!TG_TOKEN || !chat) return console.log('[leads] TG_BOT_TOKEN yoki chat ID yo\'q');
  const lead = await fetchLead(id);
  const fields = (lead.field_data || []).map((f) => `• ${esc(f.name)}: <b>${esc((f.values || []).join(', '))}</b>`).join('\n');
  const text = `🆕 <b>Yangi lid</b>\n` +
    `📣 ${esc(lead.campaign_name || '—')}\n` +
    `🎬 ${esc(lead.ad_name || '—')}\n` +
    `🕒 ${esc(lead.created_time || '')}\n\n${fields}`;
  await tg('sendMessage', {
    chat_id: chat, text, parse_mode: 'HTML', disable_web_page_preview: true,
    reply_markup: { inline_keyboard: [[
      { text: '✅ Sifatli', callback_data: `lq:g:${id}` },
      { text: '❌ Sifatsiz', callback_data: `lq:b:${id}` },
    ]] },
  });
  done.add(String(id));
}

// Telegram tugma bosilganda: Meta'ga sifat signali yuboriladi
export async function onCallback(q) {
  const m = /^lq:([gb]):(\d+)$/.exec(q.data || '');
  if (!m) return false;
  const good = m[1] === 'g';
  const leadId = m[2];
  const answer = (text) => tg('answerCallbackQuery', { callback_query_id: q.id, text }).catch(() => {});
  try {
    await sendCapi(good ? GOOD_EVENT : BAD_EVENT, leadId);
  } catch (e) {
    await answer(`Xato: ${e.message}`.slice(0, 190));
    return true;
  }
  await answer(good ? 'Sifatli — Meta\'ga yuborildi' : 'Sifatsiz — Meta\'ga yuborildi');
  if (q.message) {
    await tg('editMessageReplyMarkup', {
      chat_id: q.message.chat.id, message_id: q.message.message_id,
      reply_markup: { inline_keyboard: [[{ text: good ? '✅ Sifatli yuborildi' : '❌ Sifatsiz yuborildi', callback_data: 'lq:x' }]] },
    }).catch(() => {});
  }
  return true;
}

async function sendCapi(eventName, leadId) {
  const dataset = process.env.META_DATASET_ID;
  const token = process.env.META_CAPI_TOKEN;
  if (!dataset || !token) throw new Error("META_DATASET_ID yoki META_CAPI_TOKEN yo'q");
  const payload = {
    data: [{
      event_name: eventName,
      event_time: Math.floor(Date.now() / 1000),
      action_source: 'system_generated',
      user_data: { lead_id: Number(leadId) },
      custom_data: { lead_event_source: 'Uyum CRM', event_source: 'crm' },
    }],
  };
  const r = await fetch(`${GRAPH}/${dataset}/events?access_token=${encodeURIComponent(token)}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
  });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j;
}
