// baxtiyorov.ai — loyiha targeti bo'yicha jonli AI yordamchi (Claude API).
// Kabinet ma'lumotini o'zi kerakli davr uchun so'rab oladi (tool use). Facebookda hech narsani o'zgartirmaydi.
import Anthropic from '@anthropic-ai/sdk';

const KEY = process.env.ANTHROPIC_API_KEY || '';
const MODEL = process.env.AI_MODEL || 'claude-opus-5-5';
export const AI_ENABLED = Boolean(KEY);
const client = KEY ? new Anthropic({ apiKey: KEY }) : null;

const PERIODS = ['today', 'yesterday', 'last_7d', 'last_14d', 'last_30d', 'this_month', 'custom'];
const TOOLS = [
  {
    name: 'get_report',
    description: "Reklama kabinetining hisobotini oladi: jami xarajat, natijalar (lid, perepiska, posesheniya), kompaniyalar va ularning natija narxi, yoqilgan videolar natijasi va bahosi. Raqam kerak bo'lgan har qanday savolda avval shuni chaqiring. Davr: today, yesterday, last_7d, last_14d, last_30d, this_month yoki custom (since/until YYYY-MM-DD).",
    input_schema: {
      type: 'object',
      properties: {
        period: { type: 'string', enum: PERIODS },
        since: { type: 'string', description: 'YYYY-MM-DD, faqat custom uchun' },
        until: { type: 'string', description: 'YYYY-MM-DD, faqat custom uchun' },
      },
      required: ['period'],
      additionalProperties: false,
    },
  },
  {
    name: 'get_daily_spend',
    description: "Tanlangan davrda har kuni qancha pul sarflanganini beradi (kunlik dinamika, o'sish yoki tushishni ko'rish uchun).",
    input_schema: { type: 'object', properties: { period: { type: 'string', enum: PERIODS }, since: { type: 'string' }, until: { type: 'string' } }, required: ['period'], additionalProperties: false },
  },
  {
    name: 'competitor_ads',
    description: "Raqobatchi kompaniyaning O'zbekistondagi hozir ishlayotgan reklamalarini Meta reklama kutubxonasidan oladi: nechta reklama, qaysi mahsulotlar, qanday maqsadda (perepiska, posesheniya, sayt), qancha vaqtdan beri ishlayapti, matnlari. Nomi bo'yicha qidiradi. Byudjetni Meta oshkor qilmaydi.",
    input_schema: { type: 'object', properties: { name: { type: 'string', description: 'Raqobatchi nomi, masalan "Comfort mebel"' } }, required: ['name'], additionalProperties: false },
  },
  {
    name: 'top_competitors',
    description: "Mebel sohasida O'zbekistonda hozir eng ko'p reklama berayotgan raqobatchilar ro'yxati.",
    input_schema: { type: 'object', properties: {}, additionalProperties: false },
  },
];

const r2 = (n) => (n == null ? null : Math.round(n * 100) / 100);
// modelga ixcham ko'rinish: kerakli raqamlar, ortiqcha maydonlarsiz
function compact(rep) {
  const ads = rep.ads.filter((a) => a.status === 'active').map((a) => ({
    video: a.name, kompaniya: a.campaignName, guruh: a.adsetName, sarflandi: r2(a.spend), korishlar: a.impressions, kliklar: a.clicks,
    natija: a.result ? { turi: a.result.label, soni: a.result.value, narxi: r2(a.result.cost), baho: a.result.rating } : null,
  })).sort((a, b) => (b.sarflandi || 0) - (a.sarflandi || 0));
  return {
    davr: rep.range, valyuta: 'USD',
    jami: { sarflandi: r2(rep.totals.spend), kunlik_byudjet_faol: r2(rep.totals.activeDailyBudget), lid: rep.totals.leads, perepiska: rep.totals.chats, posesheniya: rep.totals.visits, royxat: rep.totals.regs, yoqilgan_videolar: rep.totals.active },
    kompaniyalar: rep.campaigns.filter((c) => c.spend > 0 || c.status === 'active').map((c) => ({
      nomi: c.name, holati: c.status, kunlik_byudjet: c.dailyBudget, sarflandi: r2(c.spend),
      natija: c.result ? { turi: c.result.label, soni: c.result.value, narxi: r2(c.result.cost) } : null,
      lid: c.leads, perepiska: c.chats, posesheniya: c.visits,
    })),
    yoqilgan_videolar: ads.slice(0, 40),
  };
}

export function makeAgent({ getReport, resolveRange, spy, brand, tz }) {
  async function runTool(name, input) {
    try {
      if (name === 'get_report' || name === 'get_daily_spend') {
        const range = resolveRange(input.period, input.since, input.until);
        const rep = await getReport(range);
        if (name === 'get_daily_spend') return { davr: range, kunlik: Object.fromEntries(Object.entries(rep.totals.perDay).map(([d, v]) => [d, r2(v)])) };
        return compact(rep);
      }
      if (name === 'competitor_ads') {
        const a = await spy.analyze({ name: String(input.name || '').slice(0, 80) });
        return { ...a, ads: a.ads.slice(0, 15).map(({ link, ...x }) => x) };
      }
      if (name === 'top_competitors') return { raqobatchilar: await spy.top() };
      return { error: "Noma'lum vosita" };
    } catch (e) { return { error: e.message }; }
  }

  const system = () => `Siz baxtiyorov.ai — ${brand} kompaniyasining Facebook va Instagram reklamasi (target) bo'yicha shaxsiy AI yordamchisisiz.
Bugungi sana: ${new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date())} (${tz}). Valyuta: USD.

Qoidalar:
- Faqat o'zbek tilida (lotin yozuvida), sodda va aniq javob bering. Mijoz rus tilida yozsa, rus tilida javob bering.
- Raqam haqidagi har qanday savolda avval vositalar orqali haqiqiy ma'lumotni oling. Raqamni hech qachon o'ylab topmang. Ma'lumot bo'lmasa, shuni ochiq ayting.
- Natija turlari: Perepiska = yozishmalar (direct/telegram), Posesheniya = Instagram profilga tashrif, Lid = forma orqali raqam qoldirish.
- Video bahosi: good = kompaniya o'rtachasidan arzon natija, ok = o'rtacha, bad = qimmat, few = natija yo'q.
- Maslahat berganda aniq qadam ayting: qaysi video, qaysi kompaniya, qancha summa. Sababini raqam bilan ko'rsating.
- Siz Facebookda hech narsani o'zgartira olmaysiz: videoni o'chirish, yoqish yoki byudjetni o'zgartirishni mijoz saytdagi tugmalar orqali o'zi qiladi.
- Raqobatchilar byudjetini Meta oshkor qilmaydi: buni so'rashsa, faol reklamalar soni va ishlash muddatiga qarab faolligini tushuntiring.
- Javob qisqa bo'lsin: odatda 3–8 qator. Kerak bo'lsa ro'yxat ishlating. Markdown sarlavhalari ishlatmang.
- Mavzudan tashqari (reklama, marketing va savdoga aloqasi yo'q) savollarga muloyimlik bilan rad eting.`;

  // history: [{role:'user'|'assistant', content:string}] — brauzerdan keladi, faqat matn
  async function chat(history) {
    if (!client) throw Object.assign(new Error("AI hali ulanmagan: Railway'da ANTHROPIC_API_KEY qo'shilishi kerak"), { code: 503 });
    const messages = history.slice(-16).map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: String(m.content || '').slice(0, 4000) }))
      .filter((m) => m.content.trim());
    while (messages.length && messages[0].role !== 'user') messages.shift();
    if (!messages.length || messages.at(-1).role !== 'user') throw Object.assign(new Error('Savol yozing'), { code: 400 });

    for (let step = 0; step < 8; step++) {
      const res = await client.beta.messages.create({
        model: MODEL, max_tokens: 16000,
        betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
        output_config: { effort: 'medium' },
        system: [{ type: 'text', text: system() }],
        tools: TOOLS, messages,
      });
      if (res.stop_reason === 'refusal') return { text: "Kechirasiz, bu savolga javob bera olmayman. Reklama bo'yicha boshqa savol bering." };
      if (res.stop_reason === 'tool_use') {
        messages.push({ role: 'assistant', content: res.content });
        const calls = res.content.filter((b) => b.type === 'tool_use');
        const results = await Promise.all(calls.map(async (b) => ({ type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(await runTool(b.name, b.input || {})) })));
        messages.push({ role: 'user', content: results });
        continue;
      }
      const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('\n').trim();
      return { text: text || "Javob tayyorlanmadi, savolni boshqacha yozib ko'ring." };
    }
    return { text: "Savol juda murakkab bo'ldi. Iltimos, uni qisqaroq qilib bering." };
  }

  return { chat };
}
