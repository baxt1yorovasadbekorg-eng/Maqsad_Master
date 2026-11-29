// Davrlarni solishtirish, auditoriya tahlili va ssenariy/kontent yozuvchi (Google Gemini, bepul kalit).

const DAY = 864e5;
const REG = { tashkent: 'Toshkent', 'tashkent city': 'Toshkent shahri', 'tashkent region': 'Toshkent viloyati', fergana: "Farg'ona", samarqand: 'Samarqand', samarkand: 'Samarqand', bukhara: 'Buxoro', karakalpakstan: "Qoraqalpog'iston", qashqadaryo: 'Qashqadaryo', kashkadarya: 'Qashqadaryo', xorazm: 'Xorazm', khorezm: 'Xorazm', sirdaryo: 'Sirdaryo', jizzakh: 'Jizzax', namangan: 'Namangan', andijan: 'Andijon', navoiy: 'Navoiy', navoi: 'Navoiy', surxondaryo: 'Surxondaryo', surkhandarya: 'Surxondaryo', unknown: "Noma'lum" };
const dayStr = (t) => new Date(t).toISOString().slice(0, 10);
const r2 = (n) => Math.round(n * 100) / 100;
const sumAct = (acts, pred) => (acts || []).filter((a) => pred(a.action_type)).reduce((t, a) => t + Number(a.value || 0), 0);
const isChat = (t) => t === 'onsite_conversion.messaging_conversation_started_7d';
const isLead = (t) => t === 'lead';

export function makeExtra({ graphAll, ACCOUNT, getReport, brand }) {
  // ---------- solishtirish: tanlangan davr va undan oldingi xuddi shunday uzunlikdagi davr ----------
  async function compare(range) {
    const s = Date.parse(range.since + 'T00:00:00Z'); const u = Date.parse(range.until + 'T00:00:00Z');
    const len = Math.round((u - s) / DAY) + 1;
    const prev = { key: 'custom', since: dayStr(s - len * DAY), until: dayStr(s - DAY) };
    const [a, b] = await Promise.all([getReport(range), getReport(prev)]);
    const pick = (r) => {
      const t = r.totals; const contacts = (t.chats || 0) + (t.leads || 0);
      return { spend: r2(t.spend || 0), leads: t.leads || 0, chats: t.chats || 0, visits: t.visits || 0, contacts, costPerContact: contacts ? r2(t.spend / contacts) : null };
    };
    return { days: len, cur: { range, ...pick(a) }, prev: { range: prev, ...pick(b) } };
  }

  // ---------- auditoriya: yosh, jins, viloyat ----------
  async function audience(range) {
    const base = { level: 'account', fields: 'spend,impressions,actions', limit: '500', time_range: JSON.stringify({ since: range.since, until: range.until }) };
    const [ag, rg] = await Promise.all([
      graphAll(`act_${ACCOUNT}/insights`, { ...base, breakdowns: 'age,gender' }, 5),
      graphAll(`act_${ACCOUNT}/insights`, { ...base, breakdowns: 'region' }, 5),
    ]);
    const row = (x) => {
      const spend = Number(x.spend || 0); const chats = sumAct(x.actions, isChat); const leads = sumAct(x.actions, isLead);
      const contacts = chats + leads;
      return { spend: r2(spend), impressions: Number(x.impressions || 0), chats, leads, contacts, cost: contacts ? r2(spend / contacts) : null };
    };
    const GENDER = { male: 'Erkak', female: 'Ayol', unknown: "Noma'lum" };
    const ages = {}; const genders = {};
    for (const x of ag) {
      const r = row(x);
      for (const [map, k] of [[ages, x.age], [genders, GENDER[x.gender] || x.gender]]) {
        const m = map[k] || { label: k, spend: 0, impressions: 0, chats: 0, leads: 0, contacts: 0 };
        m.spend += r.spend; m.impressions += r.impressions; m.chats += r.chats; m.leads += r.leads; m.contacts += r.contacts; map[k] = m;
      }
    }
    const fin = (m) => ({ ...m, spend: r2(m.spend), cost: m.contacts ? r2(m.spend / m.contacts) : null });
    const regions = rg.map((x) => ({ label: ((r) => REG[r.toLowerCase()] || r)((x.region || 'Unknown').replace(/ (Region|Viloyati|Province)$/i, '')), ...row(x) }))
      .filter((x) => x.spend > 0).sort((a, b) => b.contacts - a.contacts || b.spend - a.spend).slice(0, 14);
    const all = [...Object.values(ages)].map(fin);
    const best = all.filter((x) => x.contacts >= 10 && x.cost).sort((a, b) => a.cost - b.cost)[0];
    return {
      range, ages: Object.values(ages).map(fin).sort((a, b) => a.label.localeCompare(b.label)),
      genders: Object.values(genders).map(fin).sort((a, b) => b.contacts - a.contacts),
      regions, best: best ? `${best.label} yoshdagilardan murojaat eng arzon: ${best.cost}$` : null,
    };
  }

  return { compare, audience };
}
