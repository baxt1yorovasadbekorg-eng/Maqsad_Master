// Davrlarni solishtirish, auditoriya tahlili va ssenariy/kontent yozuvchi (Google Gemini, bepul kalit).

const DAY = 864e5;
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
    const regions = rg.map((x) => ({ label: (x.region || "Noma'lum").replace(/ (Region|Viloyati|Province)$/i, ''), ...row(x) }))
      .filter((x) => x.spend > 0).sort((a, b) => b.contacts - a.contacts || b.spend - a.spend).slice(0, 14);
    const all = [...Object.values(ages)].map(fin);
    const best = all.filter((x) => x.contacts >= 10 && x.cost).sort((a, b) => a.cost - b.cost)[0];
    return {
      range, ages: Object.values(ages).map(fin).sort((a, b) => a.label.localeCompare(b.label)),
      genders: Object.values(genders).map(fin).sort((a, b) => b.contacts - a.contacts),
      regions, best: best ? `${best.label} yoshdagilardan murojaat eng arzon: ${best.cost}$` : null,
    };
  }

  // ---------- ssenariy va kontent (Gemini) ----------
  const KEY = process.env.GEMINI_API_KEY || '';
  const MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  const KINDS = {
    script: "Qisqa vertikal reklama videosi (Instagram Reels / TikTok) uchun TAYYOR SSENARIY yozing. Tuzilishi: 1) Video g'oyasi (1 gap). 2) Xuk: birinchi 3 soniyada nima ko'rinadi va nima deyiladi. 3) Kadrlar jadvali: har bir kadr uchun — vaqt (masalan 0–3 s), kadrda nima ko'rinadi (kamera burchagi, joy, mahsulot), ekrandagi yozuv, ovoz/aytiladigan matn. 4) Yakun va chaqiriq (CTA): direct'ga yozish yoki profilga o'tish. 5) Suratga olish bo'yicha 3–5 ta amaliy maslahat (yorug'lik, joy, kim gapiradi). 6) Video ostiga matn (caption) va 5–8 ta heshteg.",
    content: "Reklama va Instagram uchun KONTENT tayyorlang: 1) 5 ta kuchli xuk (birinchi gap) varianti. 2) 3 ta reklama matni varianti (qisqa, o'rta, uzun), har biri chaqiriq (CTA) bilan. 3) Stories uchun 3 ta g'oya. 4) 1 haftalik kontent reja: 7 kun, har kuni mavzu va format (reels, post, stories). 5) 8–10 ta heshteg.",
  };
  async function write({ kind, topic, product, duration, platform, brief, audio, mime, context }) {
    if (!KEY) throw Object.assign(new Error("AI ulanmagan: Railway'da GEMINI_API_KEY qo'shilishi kerak"), { code: 503 });
    if (!KINDS[kind]) throw Object.assign(new Error("Noto'g'ri bo'lim"), { code: 400 });
    if (!String(brief || '').trim() && !audio) throw Object.assign(new Error("Nima kerakligini yozing yoki ovozli xabar yuboring"), { code: 400 });
    const sys = `Siz ${brand} mebel kompaniyasining tajribali kontent-meykeri va reklama ssenaristisiz. O'zbekiston bozori uchun yozasiz.
Faqat o'zbek tilida (lotin yozuvida) yozing, agar mijoz boshqa til so'ramasa. Sodda, jonli, sotuvchi uslubda yozing.
Narx, chegirma yoki faktni o'zingizdan to'qimang: mijoz aytmagan bo'lsa, [narx], [manzil] kabi bo'sh joy qoldiring.
Javobni aniq bo'limlar bilan, raqamlangan ro'yxat va qisqa qatorlarda bering. Markdown'da faqat **qalin** va ro'yxatlardan foydalaning.

Loyiha haqida (Meta reklama kabinetidan, oxirgi 30 kun):
${context}`;
    const parts = [{ text: `${KINDS[kind]}

Mavzu: ${topic || 'mijoz aytganidek'}
Mahsulot: ${product || 'mijoz aytganidek'}
${kind === 'script' ? `Davomiylik: ${duration || 30} soniya\nPlatforma: ${platform || 'Instagram Reels'}\n` : ''}Mijozning so'rovi: ${String(brief || '').trim() || '(ovozli xabarda)'}${audio ? "\n\nMijozning ovozli xabari ilova qilingan: avval uni diqqat bilan tinglang va undagi talablarni bajaring." : ''}` }];
    if (audio) parts.push({ inline_data: { mime_type: mime || 'audio/webm', data: audio } });
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts }], generationConfig: { temperature: 0.9, maxOutputTokens: 8192 } }),
      signal: AbortSignal.timeout(120_000),
    }).catch(() => null);
    if (!r) throw Object.assign(new Error("AI xizmatiga ulanib bo'lmadi"), { code: 502 });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      const msg = j.error?.message || `Xato ${r.status}`;
      if (r.status === 429) throw Object.assign(new Error("Bepul limit tugadi, birozdan keyin urinib ko'ring"), { code: 429 });
      throw Object.assign(new Error('AI xatosi: ' + msg), { code: 502 });
    }
    const text = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('').trim();
    if (!text) throw Object.assign(new Error("AI javob bermadi, so'rovni boshqacha yozib ko'ring"), { code: 502 });
    return { text };
  }

  // ovozli xabarni matnga aylantirish (Aisha bot kabi)
  async function transcribe({ audio, mime }) {
    if (!KEY) throw Object.assign(new Error("AI ulanmagan: Railway'da GEMINI_API_KEY qo'shilishi kerak"), { code: 503 });
    if (!audio) throw Object.assign(new Error('Ovoz yozilmadi'), { code: 400 });
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(MODEL)}:generateContent`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': KEY },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [
          { text: "Bu ovozli xabarni so'zma-so'z matnga aylantiring. Til: o'zbek (lotin yozuvida); rus yoki ingliz so'zlari bo'lsa, o'z holicha qoldiring. Tinish belgilarini to'g'ri qo'ying. Faqat matnni qaytaring, izoh yozmang." },
          { inline_data: { mime_type: mime || 'audio/webm', data: audio } },
        ] }],
        generationConfig: { temperature: 0 },
      }),
      signal: AbortSignal.timeout(120_000),
    }).catch(() => null);
    if (!r) throw Object.assign(new Error("AI xizmatiga ulanib bo'lmadi"), { code: 502 });
    const j = await r.json().catch(() => ({}));
    if (r.status === 429) throw Object.assign(new Error("Bepul limit tugadi, birozdan keyin urinib ko'ring"), { code: 429 });
    if (!r.ok) throw Object.assign(new Error('AI xatosi: ' + (j.error?.message || r.status)), { code: 502 });
    const text = (j.candidates?.[0]?.content?.parts || []).map((x) => x.text || '').join('').trim();
    if (!text) throw Object.assign(new Error("Ovozdan matn chiqmadi, aniqroq gapirib qayta yozing"), { code: 422 });
    return { text };
  }

  return { compare, audience, write, transcribe, aiReady: Boolean(KEY) };
}

// loyiha haqida qisqa ma'lumot (AI uchun)
export function projectContext(rep) {
  const t = rep.totals;
  const camps = rep.campaigns.filter((c) => c.spend > 0).sort((a, b) => b.spend - a.spend).slice(0, 8)
    .map((c) => `- ${c.name}: ${r2(c.spend)}$ sarflandi${c.result ? `, ${c.result.label}: ${c.result.value} ta, narxi ${r2(c.result.cost || 0)}$` : ''}`);
  const best = rep.ads.filter((a) => a.status === 'active' && a.result?.rating === 'good').slice(0, 6).map((a) => `- ${a.name} (${a.result.label}: ${a.result.value} ta)`);
  return [`Jami: ${r2(t.spend || 0)}$ sarflandi, lid ${t.leads || 0}, perepiska ${t.chats || 0}, profilga tashrif ${t.visits || 0}.`,
    'Kompaniyalar:', ...camps, best.length ? 'Eng yaxshi ishlayotgan videolar:' : '', ...best].filter(Boolean).join('\n');
}
