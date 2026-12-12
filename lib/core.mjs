import { timingSafeEqual } from 'node:crypto';
import SNAPSHOT from '../data/snapshot.json' with { type: 'json' };
import { makeSpy } from './spy.mjs';
import { makeExtra } from './extra.mjs';
import { makeWeekly } from './weekly.mjs';
import { makeAlerts } from './alerts.mjs';
import { dailyScripts } from './scripts.mjs';
import { funnel as buildFunnel, libraryLink } from './insights.mjs';
import { load as dbLoad, save as dbSave, PERSISTENT, DATA_DIR } from './store.mjs';
import { readFileSync as rfs, writeFileSync as wfs, mkdirSync as mks } from 'node:fs';
import { makeLaunch, LAUNCH_ENABLED, MAX_VIDEO_BYTES } from './launch.mjs';
import * as B from './billing.mjs';
import { handleAdmin, HUB } from './admin.mjs';

const ACCOUNT = (process.env.META_AD_ACCOUNT_ID || '24993853063580329').replace(/^act_/, '');
const TOKEN = process.env.META_ACCESS_TOKEN || '';
const PASSWORD = process.env.SITE_PASSWORD || '';
const TZ = process.env.TZ_NAME || 'Asia/Tashkent';
const BRAND = process.env.BRAND_NAME || 'Mono Mebel';
// HIDE_FUNNEL=1: sotuv voronkasi va foyda bo'limi bu saytda ko'rinmaydi (masalan Comfort Mebel)
const HIDE_FUNNEL = process.env.HIDE_FUNNEL === '1';
const SNAPSHOT_ACCOUNT = '24993853063580329';
import * as LEADS from './leads.mjs';
import * as CRM from './crm.mjs';
import * as IG from './instagram.mjs';
const API = process.env.META_API_BASE || 'https://graph.facebook.com/v21.0'; // META_API_BASE faqat sinov uchun

const ALL_STATUSES = JSON.stringify([
  'ACTIVE', 'PAUSED', 'ARCHIVED', 'CAMPAIGN_PAUSED', 'ADSET_PAUSED',
  'IN_PROCESS', 'WITH_ISSUES', 'PENDING_REVIEW', 'DISAPPROVED', 'PENDING_BILLING_INFO',
]);

// ---------- Meta Graph API ----------
const AUTH = () => ({ Authorization: `Bearer ${TOKEN}` });

// Facebook har javobda kabinet yuklamasini (%) aytadi. 85% dan oshsa yoki limit xatosi kelsa,
// so'rovlar o'zi to'xtatiladi: blok uzaymasligi uchun Facebookni "urib" turmaymiz, saqlangan ma'lumot ko'rsatiladi
const RATE_RX = /too many calls|request limit|rate limit|#17|#4\b|#32|#613|#800\d\d|User request limit/i;
const META = { usage: 0, pauseUntil: 0, regainMin: 0 };
function readUsage(r) {
  let max = 0; let regain = 0;
  for (const h of ['x-business-use-case-usage', 'x-ad-account-usage', 'x-app-usage']) {
    const v = r.headers.get(h); if (!v) continue;
    try {
      const j = JSON.parse(v);
      const items = h === 'x-business-use-case-usage' ? Object.values(j).flat() : [j];
      for (const o of items) {
        max = Math.max(max, Number(o.call_count || 0), Number(o.total_cputime || 0), Number(o.total_time || 0), Number(o.acc_id_util_pct || 0));
        regain = Math.max(regain, Number(o.estimated_time_to_regain_access || 0), Number(o.reset_time_duration || 0) / 60);
      }
    } catch {}
  }
  META.usage = max; META.regainMin = regain;
  if (max >= 85) META.pauseUntil = Math.max(META.pauseUntil, Date.now() + Math.max(regain, 5) * 60_000);
}
async function graph(url, init = {}) {
  if (Date.now() < META.pauseUntil && !init.force) {
    throw new Error(`Facebook so'rovlar limitiga yetildi (#17). ${Math.ceil((META.pauseUntil - Date.now()) / 60000)} daqiqadan keyin o'zi tiklanadi`);
  }
  const r = await fetch(url, { ...init, headers: { ...(init.headers || {}), ...AUTH() } });
  readUsage(r);
  const j = await r.json().catch(() => ({}));
  if (j.error && RATE_RX.test(`${j.error.message} #${j.error.code}`)) {
    META.pauseUntil = Math.max(META.pauseUntil, Date.now() + Math.max(META.regainMin, 15) * 60_000);
    console.log('[meta] limit: so\'rovlar', Math.round((META.pauseUntil - Date.now()) / 60000), 'daqiqaga to\'xtatildi');
    throw new Error(`Facebook so'rovlar limitiga yetildi (#${j.error.code}). ${Math.ceil((META.pauseUntil - Date.now()) / 60000)} daqiqadan keyin o'zi tiklanadi`);
  }
  if (j.error?.code === 190) throw new Error("Facebook tokenining muddati tugagan. Yangi token olib, Railway'dagi META_ACCESS_TOKEN ga qo'ying");
  if (j.error) throw new Error(j.error.error_user_msg || j.error.message || 'Meta API xatosi');
  return j;
}

async function graphAll(path, params, maxPages = 60) {
  const u = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const out = [];
  let next = u.toString();
  for (let i = 0; next && i < maxPages; i++) {
    const j = await graph(next);
    out.push(...(j.data || []));
    next = j.paging?.next;
  }
  return out;
}

// ---------- video: sayt ichida o'ynatish ----------
// 1) to'g'ridan MP4; 2) sahifa tokeni bilan MP4; 3) reklamaning rasmiy ko'rinishi (iframe) — hammasi sayt ichida
const V24 = () => API.replace(/v\d+\.\d+$/, 'v24.0');
let pageTokens = null;
let adVideos = null;
async function getPageTokens() {
  if (pageTokens) return pageTokens;
  try { const j = await graph(`${API}/me/accounts?fields=id,access_token&limit=100`); pageTokens = (j.data || []).map((x) => x.access_token).filter(Boolean); }
  catch { pageTokens = []; }
  return pageTokens;
}
async function videoInfo(id, adId) {
  let src = null; let permalink = null;
  try {
    const v = await graph(`${V24()}/${id}?fields=source,permalink_url`);
    src = v.source || null; if (v.permalink_url) permalink = `https://www.facebook.com${v.permalink_url}`;
  } catch {}
  // reklama kabinetiga yuklangan videolar: kabinet orqali MP4 manbasi
  if (!src) {
    try {
      if (!adVideos || Date.now() - adVideos.t > 30 * 60e3) {
        const list = await graphAll(`act_${ACCOUNT}/advideos`, { fields: 'id,source', limit: '100' }, 10);
        adVideos = { t: Date.now(), map: new Map(list.map((x) => [String(x.id), x.source])) };
      }
      src = adVideos.map.get(String(id)) || null;
    } catch (e) { console.log('[video] advideos:', e.message); }
  }
  if (!src) {
    for (const t of await getPageTokens()) {
      try {
        const v = await (await fetch(`${V24()}/${id}?fields=source,permalink_url`, { headers: { Authorization: `Bearer ${t}` } })).json();
        if (v.source) { src = v.source; if (!permalink && v.permalink_url) permalink = `https://www.facebook.com${v.permalink_url}`; break; }
      } catch {}
    }
  }
  let iframe = null;
  if (!src && /^\d+$/.test(adId || '')) {
    try {
      const p = await graph(`${API}/${adId}/previews?ad_format=MOBILE_FEED_STANDARD`);
      const m = (p.data?.[0]?.body || '').match(/src="([^"]+)"/);
      if (m) iframe = m[1].replace(/&amp;/g, '&');
    } catch {}
  }
  if (!videoInfo.logged) { videoInfo.logged = true; console.log(`[video] ${id}: ${src ? 'MP4' : iframe ? 'reklama oynasi' : 'topilmadi'}`); }
  return { src, iframe, permalink };
}

async function graphPost(id, body) {
  const form = new URLSearchParams(body);
  return graph(`${API}/${id}`, { method: 'POST', body: form });
}

const L = makeLaunch({ graph, API, ACCOUNT });
// reklama kutubxonasi uchun alohida shaxsiy token (ADLIB_ACCESS_TOKEN): kutubxona API'si tizim foydalanuvchisi tokenini qabul qilmaydi
const ADLIB = process.env.ADLIB_ACCESS_TOKEN || '';
async function adlibAll(path, params, maxPages = 2) {
  if (!ADLIB) return graphAll(path, params, maxPages);
  const u = new URL(`${API}/${path}`);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  const out = []; let next = u.toString();
  for (let i = 0; next && i < maxPages; i++) {
    const r = await fetch(next, { headers: { Authorization: `Bearer ${ADLIB}` } });
    const j = await r.json().catch(() => ({}));
    if (j.error) throw new Error(j.error.error_user_msg || j.error.message || 'Meta API xatosi');
    out.push(...(j.data || [])); next = j.paging?.next;
  }
  return out;
}
// hisobotdan chiqariladigan kompaniyalar (Uyum: nomsiz "interactions" va "New Awareness"); qolgan hammasi hisoblanadi
const CAMP_FILTER = process.env.CAMPAIGN_EXCLUDE ?? (/uyum/i.test(BRAND) ? '^(interactions|new awareness)' : '');
const CAMP_RX = CAMP_FILTER ? new RegExp(CAMP_FILTER, 'i') : null;
const campOk = (name) => !CAMP_RX || !CAMP_RX.test(String(name || '').trim());
async function campIds() {
  if (!CAMP_RX) return null;
  const { campaigns } = await loadStructure();
  return campaigns.filter((c) => campOk(c.name)).map((c) => c.id);
}
const EXTRA = makeExtra({ graphAll, ACCOUNT, getReport: (r) => getReport(r), brand: BRAND, campIds, campOk });
const weeklyPdf = makeWeekly({ getReport: (r) => getReport(r), compare: (r) => EXTRA.compare(r), brand: BRAND, tz: TZ });
const ALERTS = makeAlerts({ graph, API, ACCOUNT, getReport: (r) => getReport(r), resolveRange: (...a) => resolveRange(...a), brand: BRAND, tz: TZ, fatigue: () => EXTRA.fatigue() });
const SPY = makeSpy({ graphAll: adlibAll, API, token: ADLIB || TOKEN });

// ---------- sana oralig'i ----------
const fmtDay = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(d);
const shift = (days) => fmtDay(new Date(Date.now() + days * 864e5));

function resolveRange(key, since, until) {
  const today = fmtDay(new Date());
  if (key === 'custom' && /^\d{4}-\d{2}-\d{2}$/.test(since) && /^\d{4}-\d{2}-\d{2}$/.test(until)) {
    const u = until > today ? today : until;
    return since <= u ? { key, since, until: u } : { key, since: u, until: since };
  }
  const map = {
    today: [today, today],
    yesterday: [shift(-1), shift(-1)],
    last_7d: [shift(-6), today],
    last_14d: [shift(-13), today],
    last_30d: [shift(-29), today],
    this_month: [today.slice(0, 8) + '01', today],
  };
  const [s, u] = map[key] || map.last_7d;
  return { key: map[key] ? key : 'last_7d', since: s, until: u };
}

function daysBetween(since, until) {
  const out = [];
  for (let d = new Date(since + 'T00:00:00Z'); d <= new Date(until + 'T00:00:00Z'); d = new Date(d.getTime() + 864e5)) {
    out.push(d.toISOString().slice(0, 10));
    if (out.length > 120) break;
  }
  return out;
}

// ---------- hisobot ----------
function mapStatus(raw) {
  if (raw === 'DELETED') return 'deleted';
  if (raw === 'ACTIVE') return 'active';
  return 'inactive';
}

let structHit = null; let structP = null;
async function loadStructure() {
  if (structHit && Date.now() - structHit.t < 15 * 60_000) return structHit.v;
  if (structP) return structP;
  structP = fetchStructure().then((v) => { structHit = { t: Date.now(), v }; return v; })
    .catch((e) => { if (structHit) return structHit.v; throw e; }).finally(() => { structP = null; });
  return structP;
}
async function fetchStructure() {
  const common = { effective_status: ALL_STATUSES, limit: '200' };
  const [campaigns, adsets, ads] = await Promise.all([
    graphAll(`act_${ACCOUNT}/campaigns`, { ...common, fields: 'id,name,effective_status,daily_budget' }),
    graphAll(`act_${ACCOUNT}/adsets`, { ...common, fields: 'id,name,campaign_id,effective_status,daily_budget' }),
    graphAll(`act_${ACCOUNT}/ads`, {
      ...common,
      fields: 'id,name,adset_id,campaign_id,effective_status,creative.thumbnail_width(400).thumbnail_height(700){thumbnail_url,video_id}',
    }),
  ]);
  return { campaigns, adsets, ads };
}

// ---------- natijalar: lid, perepiska, posesheniya ----------
const sumAct = (acts, pred) => (acts || []).filter((a) => pred(a.action_type)).reduce((t, a) => t + Number(a.value || 0), 0);
const isChat = (t) => t === 'onsite_conversion.messaging_conversation_started_7d';
const isLead = (t) => t === 'lead';
const isReg = (t) => t === 'complete_registration' || t === 'offsite_conversion.fb_pixel_complete_registration';
function resultLabel(ind = '') {
  if (/messaging_conversation_started/.test(ind)) return 'Perepiska';
  if (/profile_visit/.test(ind)) return 'Posesheniya';
  if (/complete_registration/.test(ind)) return "Ro'yxatdan o'tish";
  if (/lead/.test(ind)) return 'Lid';
  if (/link_click/.test(ind)) return 'Klik';
  if (/landing_page_view/.test(ind)) return "Sahifa ko'rish";
  if (/^reach$|actions:reach|reach/.test(ind)) return 'Qamrov';
  return ind ? ind.replace(/^actions:/, '').replace(/_/g, ' ') : 'Natija';
}
function firstResult(r) {
  const x = Array.isArray(r) ? r[0] : r;
  if (!x) return null;
  const v = Array.isArray(x.values) ? x.values[0]?.value : x.value;
  return v == null ? null : { indicator: x.indicator || '', value: Number(v) };
}
async function campaignResults(range) {
  const base = { level: 'campaign', limit: '200', time_range: JSON.stringify({ since: range.since, until: range.until }) };
  try {
    return await graphAll(`act_${ACCOUNT}/insights`, { ...base, fields: 'campaign_id,spend,actions,results,cost_per_result' });
  } catch {
    // eski API versiyasida results maydoni bo'lmasligi mumkin
    return graphAll(`act_${ACCOUNT}/insights`, { ...base, fields: 'campaign_id,spend,actions' }).catch(() => []);
  }
}

async function adResults(range) {
  const base = { level: 'ad', limit: '500', time_range: JSON.stringify({ since: range.since, until: range.until }) };
  try {
    return await graphAll(`act_${ACCOUNT}/insights`, { ...base, fields: 'ad_id,spend,actions,results' });
  } catch {
    return graphAll(`act_${ACCOUNT}/insights`, { ...base, fields: 'ad_id,spend,actions' }).catch(() => []);
  }
}

// Video natijasini kompaniya o'rtachasi bilan solishtiradi
function rateAd(cost, count, spend, avgCost) {
  if (!avgCost) return null;
  if (!count) return spend >= avgCost * 1.5 ? 'bad' : spend > 0 ? 'few' : null;
  if (cost <= avgCost * 0.85) return 'good';
  if (cost >= avgCost * 1.3) return 'bad';
  return 'ok';
}

async function buildReport(range) {
  const days = daysBetween(range.since, range.until);
  let [{ campaigns, adsets, ads }, campIns, adIns, insights] = await Promise.all([
    loadStructure(),
    campaignResults(range),
    adResults(range),
    graphAll(`act_${ACCOUNT}/insights`, {
      level: 'ad', fields: 'ad_id,ad_name,adset_id,adset_name,campaign_id,campaign_name,spend,impressions,clicks', time_increment: '1', limit: '500',
      time_range: JSON.stringify({ since: range.since, until: range.until }),
    }),
  ]);

  if (CAMP_RX) {
    campaigns = campaigns.filter((c) => campOk(c.name));
    const ok = new Set(campaigns.map((c) => c.id));
    adsets = adsets.filter((s) => ok.has(s.campaign_id));
    ads = ads.filter((a) => ok.has(a.campaign_id));
    campIns = campIns.filter((x) => ok.has(x.campaign_id));
    insights = insights.filter((x) => ok.has(x.campaign_id));
    const adOk = new Set([...ads.map((a) => a.id), ...insights.map((x) => x.ad_id)]);
    adIns = adIns.filter((x) => adOk.has(x.ad_id));
  }
  const campById = new Map(campaigns.map((c) => [c.id, c]));
  const setById = new Map(adsets.map((s) => [s.id, s]));
  const stat = new Map();
  for (const r of insights) {
    const s = stat.get(r.ad_id) || { spend: 0, impressions: 0, clicks: 0, perDay: {} };
    const sp = Number(r.spend || 0);
    s.spend += sp; s.impressions += Number(r.impressions || 0); s.clicks += Number(r.clicks || 0);
    s.perDay[r.date_start] = (s.perDay[r.date_start] || 0) + sp;
    stat.set(r.ad_id, s);
  }

  // Meta o'chirilgan reklamalarni ro'yxatda bermaydi: statistikada bor, ro'yxatda yo'q = o'chirilgan
  const known = new Set(ads.map((a) => a.id));
  const deletedRows = [];
  for (const r of insights) {
    if (known.has(r.ad_id)) continue;
    known.add(r.ad_id);
    deletedRows.push({
      id: r.ad_id, name: r.ad_name || r.ad_id, status: 'deleted', rawStatus: 'DELETED',
      campaignId: r.campaign_id, campaignName: r.campaign_name || '—',
      adsetId: r.adset_id, adsetName: r.adset_name || '—', dailyBudget: null,
      thumb: null, videoId: null, spend: null, impressions: null, clicks: null, perDay: {},
    });
  }

  const rows = ads.map((a) => {
    const set = setById.get(a.adset_id);
    const camp = campById.get(a.campaign_id);
    const deleted = [a.effective_status, set?.effective_status, camp?.effective_status].includes('DELETED');
    const status = deleted ? 'deleted' : mapStatus(a.effective_status);
    const st = !deleted && stat.get(a.id);
    const budget = set?.daily_budget ? Number(set.daily_budget) / 100 : null;
    return {
      id: a.id, name: a.name, status, rawStatus: a.effective_status,
      campaignId: a.campaign_id, campaignName: camp?.name || '—',
      adsetId: a.adset_id, adsetName: set?.name || '—', dailyBudget: budget,
      thumb: a.creative?.thumbnail_url || null, videoId: a.creative?.video_id || null,
      // o'chirilgan reklamalar statistikaga kirmaydi
      spend: deleted ? null : st ? st.spend : 0,
      impressions: deleted ? null : st ? st.impressions : 0,
      clicks: deleted ? null : st ? st.clicks : 0,
      perDay: deleted || !st ? {} : st.perDay,
    };
  }).concat(deletedRows);

  const live = rows.filter((r) => r.status !== 'deleted');
  const perDay = Object.fromEntries(days.map((d) => [d, 0]));
  for (const r of live) for (const [d, v] of Object.entries(r.perDay)) if (d in perDay) perDay[d] += v;

  // Faol kunlik budget: faqat ACTIVE kompaniyalar. Kompaniya budgeti bo'lsa (CBO) shuni olamiz,
  // bo'lmasa shu kompaniyaning ACTIVE guruhlari budgetini. To'xtatilgan yoki o'chirilgan narsa hisobga kirmaydi.
  let activeBudget = 0;
  for (const c of campaigns) {
    if (c.effective_status !== 'ACTIVE') continue;
    if (c.daily_budget) { activeBudget += Number(c.daily_budget) / 100; continue; }
    for (const s of adsets) {
      if (s.campaign_id === c.id && s.effective_status === 'ACTIVE' && s.daily_budget) activeBudget += Number(s.daily_budget) / 100;
    }
  }

  const insByCamp = new Map(campIns.map((x) => [x.campaign_id, x]));
  const res = { leads: 0, chats: 0, visits: 0, regs: 0 };
  const campOut = campaigns
    .filter((c) => c.effective_status !== 'DELETED')
    .map((c) => {
      const list = live.filter((r) => r.campaignId === c.id);
      const ci = insByCamp.get(c.id);
      const main = ci && firstResult(ci.results);
      const leads = ci ? sumAct(ci.actions, isLead) : 0;
      const chats = ci ? sumAct(ci.actions, isChat) : 0;
      // bir xil ro'yxatdan o'tish ikki nom bilan keladi: kattasini olamiz, qo'shmaymiz
      const regs = ci ? Math.max(sumAct(ci.actions, (t) => t === 'complete_registration'), sumAct(ci.actions, (t) => t === 'offsite_conversion.fb_pixel_complete_registration')) : 0;
      const visits = main && /profile_visit/.test(main.indicator) ? main.value : 0;
      res.leads += leads; res.chats += chats; res.visits += visits; res.regs += regs;
      const costPer = firstResult(ci?.cost_per_result);
      return {
        id: c.id, name: c.name, status: mapStatus(c.effective_status), rawStatus: c.effective_status,
        dailyBudget: c.daily_budget ? Number(c.daily_budget) / 100 : null,
        spend: list.reduce((s, r) => s + r.spend, 0),
        result: main ? { label: resultLabel(main.indicator), value: main.value,
          cost: costPer?.value ?? (main.value ? Number(ci.spend || 0) / main.value : null) } : null,
        leads, chats, visits, regs,
      };
    })
    // yoqilmagan va shu davrda pul sarflamagan kompaniya ko'rsatilmaydi
    .filter((c) => !CAMP_RX || c.status === 'active' || c.spend > 0);

  const adInsById = new Map(adIns.map((x) => [x.ad_id, x]));
  const campRes = new Map(campOut.map((cc) => [cc.id, cc]));
  for (const r of rows) {
    if (r.status === 'deleted') continue;
    const cc = campRes.get(r.campaignId);
    const ai = adInsById.get(r.id);
    if (!cc?.result || !ai) continue;
    const ind = (firstResult(campIns.find((x) => x.campaign_id === r.campaignId)?.results)?.indicator) || '';
    let count = null;
    const own = firstResult(ai.results);
    if (own && (!ind || own.indicator === ind)) count = own.value;
    else if (ind.startsWith('actions:')) count = sumAct(ai.actions, (t) => t === ind.slice(8));
    if (count == null) continue;
    const spend = Number(ai.spend || 0);
    r.result = { label: cc.result.label, value: count, cost: count ? spend / count : null, spend };
  }
  // baho: kompaniyadagi videolarning o'rtacha natija narxiga nisbatan
  const agg = new Map();
  for (const r of rows) if (r.result) {
    const g = agg.get(r.campaignId) || { s: 0, n: 0 };
    g.s += r.result.spend; g.n += r.result.value; agg.set(r.campaignId, g);
  }
  for (const r of rows) if (r.result) {
    const g = agg.get(r.campaignId);
    const avg = g.n ? g.s / g.n : campRes.get(r.campaignId)?.result?.cost;
    r.result.rating = rateAd(r.result.cost, r.result.value, r.result.spend, avg);
    delete r.result.spend;
  }

  return {
    brand: BRAND, mode: 'live', generatedAt: new Date().toISOString(), tz: TZ, currency: 'USD',
    range, days,
    totals: {
      spend: live.reduce((s, r) => s + r.spend, 0), perDay, activeDailyBudget: activeBudget, ...res,
      active: rows.filter((r) => r.status === 'active').length,
      inactive: rows.filter((r) => r.status === 'inactive').length,
      deleted: rows.filter((r) => r.status === 'deleted').length,
    },
    campaigns: campOut, ads: rows,
    canEdit: Boolean(PASSWORD),
  };
}

// Facebook so'rovlar limiti: hisobotlar 10 daqiqa keshlanadi, bir vaqtdagi bir xil so'rov bitta bo'ladi,
// limit tugasa oxirgi saqlangan hisobot ko'rsatiladi
const RFILE = () => `${DATA_DIR}/reports.json`;
const cache = new Map((() => { try { return Object.entries(JSON.parse(rfs(RFILE(), 'utf8'))); } catch { return []; } })());
const inflight = new Map();
const RATE = RATE_RX;
let saveT = null;
function persist() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    try {
      // faqat oxirgi 2 kunda ishlatilgan 40 ta hisobot
      const keep = [...cache.entries()].filter(([, x]) => Date.now() - x.t < 2 * 864e5).sort((a, b) => b[1].t - a[1].t).slice(0, 40);
      mks(DATA_DIR, { recursive: true }); wfs(RFILE(), JSON.stringify(Object.fromEntries(keep)));
    } catch (e) { console.log('[kesh] saqlanmadi:', e.message); }
  }, 5000);
}
async function getReport(range, fresh) {
  const key = CAMP_FILTER + JSON.stringify(range);
  const hit = cache.get(key);
  const ttl = fresh ? 60_000 : 10 * 60_000;
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  if (inflight.has(key)) return inflight.get(key);
  const p = buildReport(range).then((v) => { cache.set(key, { t: Date.now(), v }); persist(); return v; })
    .catch((e) => {
      const ago = hit && Math.round((Date.now() - hit.t) / 60000);
      if (hit && RATE.test(e.message)) return { ...hit.v, note: `Facebook so'rovlar limitiga yetildi: ${ago < 60 ? ago + ' daqiqa' : Math.round(ago / 60) + ' soat'} oldingi ma'lumot ko'rsatilmoqda` };
      if (RATE.test(e.message)) throw Object.assign(new Error(e.message), { code: 429 });
      throw e;
    })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}
// boshqa hisob-kitoblar (solishtirish, auditoriya, charchash) uchun umumiy kesh
const memo = new Map();
async function cached(key, ttl, fn) {
  const hit = memo.get(key);
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  try { const v = await fn(); memo.set(key, { t: Date.now(), v }); return v; }
  catch (e) { if (hit && RATE.test(e.message)) return hit.v; if (RATE.test(e.message)) throw Object.assign(new Error(e.message), { code: 429 }); throw e; }
}

function snapshot() {
  // namuna faqat Mono Mebel kabineti uchun: boshqa kabinet saytida begona ma'lumot chiqmasligi kerak
  if (ACCOUNT !== SNAPSHOT_ACCOUNT) {
    return { brand: BRAND, mode: 'snapshot', canEdit: false, generatedAt: new Date().toISOString(), tz: TZ, currency: 'USD',
      range: { key: 'today', since: '', until: '' }, days: [],
      totals: { spend: 0, perDay: {}, activeDailyBudget: null, active: 0, inactive: 0, deleted: 0 },
      campaigns: [], ads: [], note: `${BRAND}: Meta token ulanmagan. Railway'da META_ACCESS_TOKEN qo'shing.` };
  }
  return { ...SNAPSHOT, brand: BRAND, mode: 'snapshot', canEdit: false };
}

// ---------- yoqish / o'chirish ----------
const ACTIONS = { activate: 'ACTIVE', pause: 'PAUSED', delete: 'DELETED' };

async function changeAdStatus(adId, action) {
  const status = ACTIONS[action];
  if (!status) throw Object.assign(new Error("Noto'g'ri amal"), { code: 400 });
  if (!/^\d+$/.test(adId)) throw Object.assign(new Error("Noto'g'ri ID"), { code: 400 });
  // faqat shu reklama kabinetiga tegishli reklamalar o'zgartiriladi
  const info = await graph(`${API}/${adId}?fields=account_id,effective_status`);
  if (String(info.account_id) !== ACCOUNT) throw Object.assign(new Error('Bu reklama sizning kabinetingizga tegishli emas'), { code: 403 });
  if (info.effective_status === 'DELETED') throw Object.assign(new Error("Reklama allaqachon o'chirilgan"), { code: 409 });
  await graphPost(adId, { status });
  cache.clear();
}

// ---------- API (web Request -> Response) ----------
function same(given, secret) {
  const a = Buffer.from(given); const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}
// 'admin' | 'client' | null
function roleOf(req) {
  const given = req.headers.get('x-site-password') || '';
  const admin = (process.env.ADMIN_PASSWORD || '').trim(); // header chetidagi bo'sh joylar baribir kesiladi
  if (admin && same(given, admin)) return 'admin';
  if (HUB) return null; // admin saytga faqat admin kiradi
  if (!PASSWORD) return B.ENABLED ? null : 'client';
  // xodimlar uchun: faqat ko'rish (videoni o'chira/yoqa olmaydi, target yoqa olmaydi)
  const viewer = (process.env.VIEW_PASSWORD || '').trim();
  if (viewer && same(given, viewer)) return B.permsFor('client').funnel ? 'viewer' : null; // xodimlar paroli: Max tarifida
  return same(given, PASSWORD) ? 'client' : null;
}
// parol taxmin qilishga qarshi: bitta manzildan 10 daqiqada 30 ta xato
const fails = new Map();
const ipOf = (req) => req.headers.get('x-real-ip') || (req.headers.get('x-forwarded-for') || '').split(',').pop().trim() || 'local';
function blocked(ip) {
  const f = fails.get(ip);
  if (f && Date.now() - f.t > 600_000) fails.delete(ip);
  return (fails.get(ip)?.n || 0) >= 30;
}
function countFail(ip) { const f = fails.get(ip) || { n: 0, t: Date.now() }; f.n++; fails.set(ip, f); }

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
});

export async function handleApi(req) {
  const url = new URL(req.url);
  try {
    if (url.pathname === '/api/health') return json(200, { ok: true });
    if (url.pathname === '/api/leads/webhook') return LEADS.webhook(req);
    if (url.pathname === '/api/leads/site') return LEADS.siteLead(req);
    if (url.pathname === '/api/instagram/webhook' && req.method === 'GET') return IG.verify(req);
    if (url.pathname === '/api/instagram/webhook' && req.method === 'POST') return IG.receive(req);
    if (url.pathname === '/api/instagram/log' && req.method === 'GET') return IG.logView(req);
    if (url.pathname.startsWith('/api/crm/') && req.method === 'OPTIONS') return CRM.preflight();
    if (url.pathname === '/api/crm/events' && req.method === 'POST') return CRM.ingest(req);
    if (url.pathname === '/api/crm/status' && req.method === 'GET') return CRM.status(req);
    if (url.pathname === '/api/brand') return json(200, { brand: BRAND, launch: LAUNCH_ENABLED && Boolean(TOKEN), funnelOff: HIDE_FUNNEL, billing: B.publicInfo() });
    const ip = ipOf(req);
    if (blocked(ip)) return json(429, { error: "Ko'p marta xato parol kiritildi. 10 daqiqadan keyin urinib ko'ring" });
    const role = roleOf(req);
    if (!role) {
      if (req.headers.get('x-site-password')) countFail(ip);
      return json(401, { error: "Parol noto'g'ri", needLogin: true });
    }
    if (url.pathname.startsWith('/api/admin/')) {
      if (role !== 'admin') return json(403, { error: 'Faqat administrator uchun' });
      return await handleAdmin(req, url, json);
    }
    if (HUB) return json(404, { error: 'Topilmadi' });
    const perms = B.permsFor(role);
    if (url.pathname === '/api/me' && req.method === 'GET') return json(200, { role, perms, billing: B.billingStatus(role), funnel: Boolean(TOKEN) });
    if (url.pathname === '/api/leads/report' && req.method === 'GET') {
      if (!perms.leads) return json(403, { error: "Lidlar bo'limi Max tarifida ochiladi" });
      return json(200, await LEADS.report());
    }
    if (url.pathname === '/api/billing/order' && req.method === 'POST') {
      const bytes = Buffer.from(await req.arrayBuffer());
      return json(200, { ok: true, ...(await B.createOrder({ tariffId: url.searchParams.get('tariff'), bytes, role })) });
    }
    if (!perms.view) return json(402, { error: 'Tarif faol emas. Davom etish uchun tarif sotib oling', needTariff: true });
    const shown = (r) => (perms.money ? r : B.hideMoney(r));

    // sotuv voronkasi (jonli 30 kunlik ma'lumotdan): to'lov boshlangach faqat Max tarifida
    if (url.pathname === '/api/funnel' && req.method === 'GET') {
      if (HIDE_FUNNEL) return json(404, { error: 'Topilmadi' });
      if (!perms.funnel) return json(403, { error: 'Voronka Max tarifida ochiladi' });
      if (!TOKEN) return json(404, { error: 'Meta token ulanmagan' });
      return json(200, buildFunnel(await getReport(resolveRange('last_30d')), url.searchParams.get('budget')));
    }
    // davrlarni solishtirish, auditoriya va soatlar: Max
    if (url.pathname === '/api/fatigue' && req.method === 'GET') {
      if (!perms.funnel) return json(403, { error: 'Bu bo\'lim Max tarifida ochiladi' });
      if (!TOKEN) return json(404, { error: 'Meta token ulanmagan' });
      return json(200, await cached('fatigue', 3 * 3600e3, () => EXTRA.fatigue()));
    }
    if ((url.pathname === '/api/compare' || url.pathname === '/api/audience') && req.method === 'GET') {
      if (!perms.funnel) return json(403, { error: 'Bu bo\'lim Max tarifida ochiladi' });
      if (!TOKEN) return json(404, { error: 'Meta token ulanmagan' });
      const range = resolveRange(url.searchParams.get('range'), url.searchParams.get('since'), url.searchParams.get('until'));
      return json(200, await cached(url.pathname + JSON.stringify(range), 30 * 60_000, () => (url.pathname === '/api/compare' ? EXTRA.compare(range) : EXTRA.audience(range))));
    }
    // kunlik ssenariylar (oshxona va gostiniy, 5 tadan): Max
    if (url.pathname === '/api/scripts' && req.method === 'GET') {
      if (!perms.funnel) return json(403, { error: 'Kunlik ssenariylar Max tarifida ochiladi' });
      const best = {};
      if (TOKEN) {
        try {
          const ads = (await getReport(resolveRange('yesterday'))).ads.filter((a) => a.status === 'active' && a.result?.value)
            .sort((a, b) => ({ good: 0, ok: 1 }[a.result.rating] ?? 2) - ({ good: 0, ok: 1 }[b.result.rating] ?? 2) || b.result.value - a.result.value);
          const find = (re) => ads.find((a) => re.test(`${a.name} ${a.adsetName} ${a.campaignName}`));
          const o = find(/oshxona|kuxn|кухн/i) || ads[0]; const g = find(/gostin|mehmon|гостин/i) || ads[1] || ads[0];
          if (o) best.oshxona = { name: o.name, label: o.result.label, value: o.result.value, thumb: o.thumb };
          if (g) best.gostiniy = { name: g.name, label: g.result.label, value: g.result.value, thumb: g.thumb };
        } catch {}
      }
      const day = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
      return json(200, dailyScripts(day, BRAND, best, await audienceSummary()));
    }
    // oylik maqsad: Max
    if (url.pathname === '/api/goal') {
      if (!perms.funnel) return json(403, { error: 'Oylik maqsad Max tarifida ochiladi' });
      if (!TOKEN) return json(404, { error: 'Meta token ulanmagan' });
      if (req.method === 'POST') {
        if (!PASSWORD) return json(403, { error: "Saqlash uchun SITE_PASSWORD o'rnatilishi shart" });
        ALERTS.setGoal((await req.json().catch(() => ({}))).target);
      } else if (req.method !== 'GET') return json(405, { error: "Ruxsat yo'q" });
      return json(200, await ALERTS.goal(url.searchParams.get('month')));
    }
    // raqobatchilar analitikasi (Meta reklama kutubxonasi): Max
    if (url.pathname === '/api/spy/top' && req.method === 'GET') {
      if (!perms.spy) return json(403, { error: "Raqobatchilar bo'limi Max tarifida ochiladi" });
      return json(200, { list: await SPY.top() });
    }
    if (url.pathname === '/api/spy/analyze' && req.method === 'GET') {
      if (!perms.spy) return json(403, { error: "Raqobatchilar bo'limi Max tarifida ochiladi" });
      const pageId = (url.searchParams.get('page') || '').replace(/\D/g, '');
      const name = (url.searchParams.get('name') || '').trim().slice(0, 80);
      if (!pageId && !name) return json(400, { error: 'Raqobatchi tanlanmagan' });
      // kutubxona tokeni eskirsa ham bo'lim ishlaydi: kutubxonaga havola beriladi
      try { return json(200, await SPY.analyze({ pageId, name })); }
      catch (e) { console.log('[spy]', e.message); return json(200, { activeAds: 0, name, libraryLink: libraryLink({ pageId, name }) }); }
    }
    const sm = url.pathname.match(/^\/api\/spy\/media\/(\d+)$/);
    if (sm && req.method === 'GET') {
      if (!perms.spy) return json(403, { error: "Raqobatchilar bo'limi Max tarifida ochiladi" });
      return json(200, await SPY.media(sm[1]));
    }
    // raqobatchilar ro'yxati: Max
    if (url.pathname === '/api/competitors') {
      if (!perms.spy) return json(403, { error: 'Raqobatchilar bo\'limi Max tarifida ochiladi' });
      const db = dbLoad(); db.competitors ||= [];
      if (req.method === 'POST') {
        if (!PERSISTENT) return json(503, { error: 'Saqlash joyi (volume) ulanmagan' });
        const b = await req.json().catch(() => ({}));
        const name = String(b.name || '').trim().slice(0, 80);
        let pageId = String(b.page || '').trim();
        const m2 = pageId.match(/view_all_page_id=(\d+)/) || pageId.match(/^(\d{5,})$/);
        pageId = m2 ? m2[1] : '';
        if (!name) return json(400, { error: 'Raqobatchi nomini kiriting' });
        if (db.competitors.length >= 30) return json(400, { error: "Ko'pi bilan 30 ta raqobatchi" });
        db.competitors.push({ id: Date.now().toString(36), name, pageId, note: String(b.note || '').trim().slice(0, 200) });
        dbSave();
      } else if (req.method === 'DELETE') {
        db.competitors = db.competitors.filter((c) => c.id !== url.searchParams.get('id')); dbSave();
      } else if (req.method !== 'GET') return json(405, { error: 'Ruxsat yo\'q' });
      return json(200, { list: db.competitors.map((c) => ({ ...c, link: libraryLink(c) })) });
    }

    if (url.pathname === '/api/data' && req.method === 'GET') {
      if (!TOKEN) return json(200, shown(snapshot()));
      const range = resolveRange(url.searchParams.get('range'), url.searchParams.get('since'), url.searchParams.get('until'));
      const rep = shown(await getReport(range, url.searchParams.has('refresh')));
      return json(200, role === 'viewer' ? { ...rep, canEdit: false } : rep);
    }

    const m = url.pathname.match(/^\/api\/ads\/(\d+)\/(activate|pause|delete)$/);
    if (m && req.method === 'POST') {
      if (!TOKEN) return json(400, { error: 'META_ACCESS_TOKEN sozlanmagan (namuna rejimi)' });
      if (!PASSWORD) return json(403, { error: "Amallar uchun SITE_PASSWORD o'rnatilishi shart" });
      if (!perms[m[2]]) return json(403, { error: "Bu amal tarifingizga kirmaydi" });
      const body = await req.json().catch(() => ({}));
      if (body.confirm !== true) return json(400, { error: 'Tasdiqlash kerak' });
      await changeAdStatus(m[1], m[2]);
      return json(200, { ok: true });
    }
    // video kartochkada o'ynashi uchun MP4 manbasi
    const vm = url.pathname.match(/^\/api\/video\/(\d+)$/);
    if (vm && req.method === 'GET') {
      if (!TOKEN) return json(404, { error: "Namuna rejimida video yo'q" });
      return json(200, await videoInfo(vm[1], url.searchParams.get('ad')));
    }

    // eksport (PDF/PPTX) uchun rasmlar: faqat Facebook CDN manzillari
    if (url.pathname === '/api/img' && req.method === 'GET') {
      let u;
      try { u = new URL(url.searchParams.get('u') || ''); } catch { return json(400, { error: "Noto'g'ri manzil" }); }
      const okHost = u.protocol === 'https:' && /(^|\.)(fbcdn\.net|facebook\.com|cdninstagram\.com)$/.test(u.hostname);
      if (!okHost) return json(400, { error: 'Bu manzilga ruxsat yo\'q' });
      const r = await fetch(u);
      const type = r.headers.get('content-type') || '';
      if (!r.ok || !type.startsWith('image/')) return json(502, { error: 'Rasm olinmadi' });
      return new Response(await r.arrayBuffer(), { status: 200, headers: { 'Content-Type': type, 'Cache-Control': 'private, max-age=3600' } });
    }

    if (url.pathname.startsWith('/api/launch')) {
      if (!perms.launch) return json(403, { error: "Target yoqish tarifingizga kirmaydi" });
      if (!LAUNCH_ENABLED) return json(404, { error: "Target yoqish bu saytda o'chirilgan" });
      if (!TOKEN) return json(400, { error: 'META_ACCESS_TOKEN sozlanmagan' });
      if (!PASSWORD) return json(403, { error: "Target yoqish uchun SITE_PASSWORD o'rnatilishi shart" });
      if (url.pathname === '/api/launch/templates' && req.method === 'GET') return json(200, { templates: await L.templates() });
      if (url.pathname === '/api/launch/video' && req.method === 'POST') {
        const len = Number(req.headers.get('content-length') || 0);
        if (len > MAX_VIDEO_BYTES) return json(413, { error: 'Video 300 MB dan katta' });
        const name = decodeURIComponent(req.headers.get('x-file-name') || 'video.mp4').slice(0, 120);
        return json(200, { videoId: await L.uploadVideo(await req.arrayBuffer(), name) });
      }
      const v = url.pathname.match(/^\/api\/launch\/video\/(\d+)$/);
      if (v && req.method === 'GET') return json(200, await L.videoStatus(v[1]));
      if (url.pathname === '/api/launch' && req.method === 'POST') {
        const body = await req.json().catch(() => ({}));
        if (body.confirm !== true) return json(400, { error: 'Tasdiqlash kerak' });
        const r = await L.launch({ ...body, dryRun: body.dryRun === true });
        cache.clear();
        console.log(`[launch] "${r.campaign}": ${r.ads.length} guruhga video qo'shildi (${r.ads.map((a) => a.id).join(', ')}), byudjet ${r.oldBudget}$ -> ${r.newBudget}$`);
        return json(200, { ok: true, ...r });
      }
    }
    return json(404, { error: 'Topilmadi' });
  } catch (e) {
    console.error('Xato:', e.message);
    return json(e.code >= 400 && e.code < 600 ? e.code : 502, { error: e.message });
  }
}

// ---------- ishga tushishda token tekshiruvi (token logga yozilmaydi) ----------
export async function selfCheck() {
  if (HUB) return console.log(`[admin] alohida admin sayt rejimi${process.env.ADMIN_PASSWORD ? '' : ' | ADMIN_PASSWORD kiritilmagan, kirish yopiq'}`);
  if (!TOKEN) return console.log('[token] META_ACCESS_TOKEN yo\'q — namuna rejimi');
  const step = async (label, fn) => {
    try { console.log(`[token] ${label}: OK — ${await fn()}`); }
    catch (e) { console.log(`[token] ${label}: XATO — ${e.message}`); }
  };
  await step('token', async () => { const j = await graph(`${API}/me?fields=id,name`); return `${j.name || ''} (${j.id})`; });
  await step('ruxsatlar', async () => {
    const j = await graph(`${API}/me/permissions`);
    const granted = (j.data || []).filter((p) => p.status === 'granted').map((p) => p.permission);
    const miss = ['ads_read', 'ads_management'].filter((p) => !granted.includes(p));
    return granted.join(', ') + (miss.length ? `  | YETISHMAYDI: ${miss.join(', ')}` : '');
  });
  await step('kabinet', async () => {
    const j = await graph(`${API}/act_${ACCOUNT}?fields=name,account_status,currency`);
    return `${j.name} | status=${j.account_status} | ${j.currency}`;
  });
}

const alertsCheck = () => (TOKEN ? ALERTS.check() : Promise.resolve([]));
const goalStatus = () => (TOKEN ? ALERTS.goal() : Promise.resolve(null));
// ssenariylar uchun Uyum auditoriyasi (oxirgi 30 kun), 6 soat keshlanadi
let audCache = null;
async function audienceSummary() {
  if (!TOKEN) return null;
  if (audCache && Date.now() - audCache.t < 6 * 3600e3) return audCache.v;
  try {
    const a = await EXTRA.audience(resolveRange('last_30d'));
    const total = a.genders.reduce((s, x) => s + x.contacts, 0) || 1;
    const g = [...a.genders].sort((x, y) => y.contacts - x.contacts)[0];
    const ag = [...a.ages].filter((x) => x.label !== 'Unknown').sort((x, y) => y.contacts - x.contacts)[0];
    const hours = [...(a.hours || [])].sort((x, y) => y.contacts - x.contacts).slice(0, 3).map((h) => h.label).sort();
    const v = { gender: g?.label, genderPct: g ? Math.round((g.contacts / total) * 100) : null, age: ag?.label, region: a.regions[0]?.label, hours };
    audCache = { t: Date.now(), v }; return v;
  } catch (e) { console.log('[ssenariy] auditoriya:', e.message); return null; }
}

// bot uchun kunlik ssenariylar: faqat Max tarifi faol bo'lsa (yoki to'lov tizimi hali boshlanmagan bo'lsa)
async function scriptsForBot(force = false) {
  if (!force && !B.permsFor('client').funnel) return null;
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  return dailyScripts(day, BRAND, {}, await audienceSummary());
}
// Telegram imkoniyatlari faqat Max tarifida (to'lov tizimi boshlanmaguncha hammasi ochiq)
const isMax = () => Boolean(B.permsFor('client').funnel);
export { buildReport, resolveRange, BRAND, weeklyPdf, alertsCheck, goalStatus, scriptsForBot, isMax };
