// Bir martalik: to'lov eslatmasi (rasm + tarif matni) TG_CHAT_ID guruhiga yuboriladi.
// Ishlatish (Railway web servisida): node scripts/send-tariff.mjs
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const token = process.env.TG_BOT_TOKEN;
const chatId = process.env.TG_CHAT_ID;
if (!token || !chatId) { console.error('TG_BOT_TOKEN yoki TG_CHAT_ID yo\'q'); process.exit(1); }

const here = dirname(fileURLToPath(import.meta.url));
const photo = await readFile(join(here, 'assets', 'tarif-eslatma.png'));
const caption = "To'lov sanasi keldi. Davom etish uchun tarifni tanlang va saytda to'lang:\n\n"
  + "• Standard — 150 000 so'm (30 kun)\n"
  + "• Pro — 250 000 so'm (30 kun)\n"
  + "• Max — 300 000 so'm (30 kun)\n\n"
  + "Tarif tanlash va to'lov: https://web-production-8f49d13b.up.railway.app";

const f = new FormData();
f.append('chat_id', String(chatId));
f.append('caption', caption);
f.append('photo', new Blob([photo], { type: 'image/png' }), 'tarif.png');

const r = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: f });
const j = await r.json().catch(() => ({}));
if (!r.ok || !j.ok) { console.error('Xato:', j.description || r.status); process.exit(1); }
console.log('Yuborildi, message_id:', j.result.message_id);
