// Telegram ogohlantirishlar va oylik maqsad.
// Har 30 daqiqada tekshiriladi; bir xil ogohlantirish qayta yuborilmaydi (holat ma'lumot diskida saqlanadi).
import { load, save } from './store.mjs';
import * as B from './billing.mjs';

const ACC_STATUS = { 2: "o'chirilgan (disabled)", 3: "to'lanmagan qarz bor (to'lov muammosi)", 7: 'tekshiruvda (risk review)', 8: "to'lov kutilmoqda", 9: "to'lov muhlati (grace period)", 100: 'yopilish arafasida', 101: 'yopilgan' };
const BAD_AD = { DISAPPROVED: 'Facebook rad etdi', WITH_ISSUES: 'xatolik bor', PENDING_BILLING_INFO: "to'lov ma'lumoti kerak" };
const r2 = (n) => Math.round(n * 100) / 100;
const usd = (n) => '$' + r2(n).toLocaleString('en-US');

export function makeAlerts({ graph, API, ACCOUNT, getReport, resolveRange, brand, tz, fatigue = null }) {
  const now = () => new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());

  async function check() {
    const db = load(); db.alerts ||= { ads: {}, account: 1, day: {} };
    const st = db.alerts; const out = [];
    const d = today(); if (st.day.date !== d) st.day = { date: d };

    // 1) reklama kabineti holati (to'lov muammosi, bloklanish)
    try {
      const a = await graph(`${API}/act_${ACCOUNT}?fields=account_status,disable_reason`);
      const s = Number(a.account_status);
      if (Number.isFinite(s) && s !== st.account) {
        if (s !== 1) out.push(`🚨 <b>${brand}: reklama kabineti muammosi</b>\nHolati: ${ACC_STATUS[s] || s}. Reklamalar ko'rsatilmasligi mumkin, Ads Manager'ni tekshiring.`);
        else if (st.account && st.account !== 1) out.push(`✅ <b>${brand}</b>: reklama kabineti yana faol.`);
        st.account = s;
      }
    } catch (e) { console.log('[alert] kabinet:', e.message); }

    // 2) rad etilgan yoki muammoli videolar, to'xtab qolgan reklama, qimmatlagan narx
    try {
      const rep = await getReport(resolveRange('today'));
      const first = !st.seeded; st.seeded = true; // birinchi tekshiruvda eski muammolar faqat eslab qolinadi
      for (const a of rep.ads) {
        const why = BAD_AD[a.rawStatus];
        if (why && !st.ads[a.id] && !first) out.push(`⚠️ <b>${brand}: video muammosi</b>\n"${a.name}" — ${why}.\nKompaniya: ${a.campaignName} · Guruh: ${a.adsetName}`);
        if (why) st.ads[a.id] = a.rawStatus; else delete st.ads[a.id];
      }
      const t = rep.totals; const hm = now();
      if (hm >= '12:00' && !st.day.noSpend && (t.activeDailyBudget || 0) > 0 && (t.spend || 0) === 0) {
        st.day.noSpend = true;
        out.push(`⛔️ <b>${brand}: bugun reklama pul sarflamayapti</b>\nSoat ${hm} bo'ldi, lekin xarajat $0. Faol kunlik budget ${usd(t.activeDailyBudget)}. Kabinet, karta yoki reklamalar holatini tekshiring.`);
      }
      const contacts = (t.chats || 0) + (t.leads || 0);
      if (hm >= '14:00' && !st.day.costUp && contacts >= 10) {
        const y = (await getReport(resolveRange('yesterday'))).totals; const yc = (y.chats || 0) + (y.leads || 0);
        const cost = t.spend / contacts; const yCost = yc ? y.spend / yc : null;
        if (yCost && cost > yCost * 1.3) {
          st.day.costUp = true;
          out.push(`📈 <b>${brand}: murojaat narxi qimmatladi</b>\nBugun 1 ta murojaat ${usd(cost)}, kecha ${usd(yCost)} (+${Math.round((cost / yCost - 1) * 100)}%). Yomon ishlayotgan videolarni tekshiring.`);
        }
      }
    } catch (e) { console.log('[alert] hisobot:', e.message); }
    // tarif tugashiga 3 kun yoki kamroq qolsa: bir marta eslatma
    try {
      const sub = B.ENABLED && B.started() ? B.activeSub() : null;
      if (sub) {
        const left = Math.ceil((sub.until - Date.now()) / 864e5);
        const key = `${sub.tariff}:${sub.until}`;
        if (left <= 3 && st.subWarn !== key) {
          st.subWarn = key;
          const t = B.TARIFFS.find((x) => x.id === sub.tariff);
          const until = new Date(sub.until).toLocaleDateString('en-GB', { timeZone: tz }).replaceAll('/', '.');
          const admin = (process.env.TG_ADMIN_USERNAME || '').replace(/^@/, '');
          out.push(`⏰ <b>${brand}: tarif tugashiga ${left} kun qoldi</b>\n${t?.name || sub.tariff} tarifi ${until} gacha amal qiladi. Hisobot va bot to'xtab qolmasligi uchun saytdagi "Tariflar" bo'limidan uzaytiring.${admin ? `\nSavollar: @${admin}` : ''}`);
        }
      }
    } catch (e) { console.log('[alert] tarif:', e.message); }

    // 3) charchagan videolar: kuniga bir marta, soat 11:00 dan keyin, har bir video bir marta
    try {
      if (fatigue && now() >= '11:00' && !st.day.fatigue) {
        st.day.fatigue = true; st.tired ||= {};
        const f = await fatigue();
        const fresh = f.list.filter((v) => !st.tired[v.id]);
        for (const v of f.list) st.tired[v.id] = d;
        if (fresh.length) out.push([`🔁 <b>${brand}: yangilash kerak bo'lgan videolar</b>`, "Odamlar bu videolarni ko'p ko'rdi, natijasi tushyapti. Yangi video qo'ying yoki shu videoni yangilang:", '',
          ...fresh.slice(0, 8).map((v, i) => `${i + 1}. ${v.name} — chastota ${v.frequency}, murojaat narxi ${v.cost != null ? usd(v.cost) : '—'} (oldin ${usd(v.prevCost)})`)].join('\n'));
      }
    } catch (e) { console.log('[alert] charchash:', e.message); }
    save();
    return out;
  }

  // ---------- oylik maqsad (perepiska + lid) ----------
  // oy maqsadi: tarixdan (db.goals), GOAL_SEED ("2026-11:5000,...") yoki joriy maqsad
  function monthTarget(month) {
    const hist = load().goals || {};
    if (hist[month]) return hist[month];
    for (const x of (process.env.GOAL_SEED || '').split(',').filter(Boolean)) {
      const [k, v] = x.trim().split(':'); if (k === month && +v > 0) return +v;
    }
    const g = load().goal;
    return g && g.month === month && g.target ? g.target : null;
  }
  async function goal(monthArg) {
    const d = today(); const cur = d.slice(0, 7);
    const month = /^\d{4}-\d{2}$/.test(monthArg || '') ? monthArg : cur;
    if (month !== cur) {
      // o'tgan oy: maqsad va yakuniy natija
      const target = monthTarget(month);
      const y = Number(month.slice(0, 4)); const m = Number(month.slice(5, 7));
      const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
      if (!target) return { month, target: null, past: true };
      const t = (await getReport(resolveRange('custom', `${month}-01`, `${month}-${String(last).padStart(2, '0')}`))).totals;
      const done = (t.chats || 0) + (t.leads || 0);
      return { month, past: true, target, done, pct: Math.min(Math.round((done / target) * 100), 999), spend: r2(t.spend || 0), costPer: done ? r2((t.spend || 0) / done) : null, leads: t.leads || 0, chats: t.chats || 0 };
    }
    const g = load().goal;
    if (!g || !g.target) return { month, target: null }; // maqsad keyingi oyga ham o'tadi, o'zgartirilmaguncha
    const t = (await getReport(resolveRange('this_month'))).totals;
    const done = (t.chats || 0) + (t.leads || 0);
    const y = Number(d.slice(0, 4)); const m = Number(d.slice(5, 7));
    const days = new Date(Date.UTC(y, m, 0)).getUTCDate(); const dayNo = Number(d.slice(8, 10));
    const left = Math.max(g.target - done, 0); const daysLeft = days - dayNo + 1;
    const expected = (g.target * (dayNo - 1)) / days; // kechagacha bo'lishi kerak edi
    return { month, target: g.target, done, pct: Math.min(Math.round((done / g.target) * 100), 999), left, daysLeft, perDay: Math.ceil(left / Math.max(daysLeft, 1)), onTrack: done >= expected, spend: r2(t.spend || 0) };
  }
  function setGoal(target) {
    const n = Math.round(Number(target));
    if (!Number.isFinite(n) || n < 0 || n > 1e6) throw Object.assign(new Error("Maqsad son bo'lishi kerak"), { code: 400 });
    const cur = today().slice(0, 7);
    const db = load(); db.goals = { ...(db.goals || {}), [cur]: n || null }; // oy tarixi saqlanadi
    db.goal = { month: cur, target: n || null }; save();
  }
  return { check, goal, setGoal };
}
