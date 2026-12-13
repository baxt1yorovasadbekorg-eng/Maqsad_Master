// Hisobotdan chiqariladigan kampaniyalar (boshqa kompaniya ishlatgan reklama, xarajat va natijalar).
// CAMPAIGN_EXCLUDE — kampaniya nomi bo'yicha regex. Berilmasa, Uyum uchun standart qiymat ishlatiladi.
const BRAND = process.env.BRAND_NAME || '';
const DEFAULT = /uyum/i.test(BRAND) ? '^(interactions|new awareness)|mebelchi' : '';
export const CAMP_FILTER = process.env.CAMPAIGN_EXCLUDE ?? DEFAULT;
export const CAMP_RX = CAMP_FILTER ? new RegExp(CAMP_FILTER, 'i') : null;
export const campOk = (name) => !CAMP_RX || !CAMP_RX.test(String(name || '').trim());
