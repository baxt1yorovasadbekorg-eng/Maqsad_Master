// Kichik JSON ombor: tarif, cheklar, Telegram ulanishi, admin loyihalari.
// Railway'da volume ulanishi shart, aks holda har deployda ma'lumot o'chadi.
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const VOLUME = process.env.RAILWAY_VOLUME_MOUNT_PATH || '';
export const DATA_DIR = process.env.DATA_DIR || VOLUME || fileURLToPath(new URL('../var/', import.meta.url));
export const PERSISTENT = !process.env.RAILWAY_ENVIRONMENT || Boolean(VOLUME);
const FILE = () => join(DATA_DIR, 'db.json');
const EMPTY = () => ({ subscription: null, orders: [], tg: { chatId: null, userId: null, offset: 0 }, projects: null, competitors: [] });

let db = null;
export function load() {
  if (db) return db;
  try { db = { ...EMPTY(), ...JSON.parse(readFileSync(FILE(), 'utf8')) }; }
  catch (e) {
    // buzilgan faylni bo'sh ombor bilan ustidan yozib yubormaymiz
    if (e.code !== 'ENOENT') throw new Error("Ma'lumot fayli o'qilmadi: " + e.message);
    db = EMPTY();
  }
  return db;
}
export function save() {
  mkdirSync(DATA_DIR, { recursive: true });
  writeFileSync(FILE() + '.tmp', JSON.stringify(load()));
  renameSync(FILE() + '.tmp', FILE());
}
