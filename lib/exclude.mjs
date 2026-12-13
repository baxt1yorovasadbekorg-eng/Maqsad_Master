// Hisobotdan chiqariladigan kampaniyalar (boshqa kompaniya ishlatgan reklama, xarajat va natijalar).
// CAMPAIGN_EXCLUDE berilsa, shu regex ishlatiladi. Aks holda: "mebelchi" doim chiqariladi,
// Uyum uchun esa nomsiz "interactions" va "New Awareness" ham.
const BRAND = process.env.BRAND_NAME || '';
const BASE = /uyum/i.test(BRAND) ? '^(interactions|new awareness)' : '';
const DEFAULT = ['mebelchi', BASE].filter(Boolean).join('|');
export const CAMP_FILTER = process.env.CAMPAIGN_EXCLUDE ?? DEFAULT;
export const CAMP_RX = CAMP_FILTER ? new RegExp(CAMP_FILTER, 'i') : null;
export const campOk = (name) => !CAMP_RX || !CAMP_RX.test(String(name || '').trim());
