// Kunlik ssenariylar: Oshxona va Gostiniy uchun har kuni 5 tadan. AI'siz — tayyor formatlar kutubxonasidan
// sanaga qarab tanlanadi (har kuni boshqacha, bir kun ichida o'zgarmaydi). Narx va manzil o'ylab topilmaydi: [narx] kabi bo'sh joy qoladi.

const PRODUCTS = {
  oshxona: {
    title: 'Oshxona mebeli',
    items: ["6 kishilik stol-stul to'plami", 'oshxona garnituri (kuxnya)', 'yumaloq oshxona stoli', '4 kishilik ixcham stol-stul', "burchakli oshxona to'plami"],
    pluses: ["namlikka chidamli material", "dog' qolmaydigan, oson tozalanadigan stoleshnitsa", "oshxona o'lchamiga moslab yasaladi", "yumshoq va mustahkam stullar", "zamonaviy ranglar", "ishlab chiqaruvchidan to'g'ridan-to'g'ri narx", "bepul yetkazib berish va o'rnatish"],
    pain: ["kichkina oshxonaga stol sig'maydi", "eski stol tebranib, qirralari ko'chib ketgan", "stullar tez sinib, mato kirlanib qoladi", "oshxona eskirgan, mehmon chaqirishga uyalasiz"],
    place: 'oshxona', tags: ['#oshxona', '#oshxonamebeli', '#kuxnya', '#stolstul', '#mebel'],
  },
  gostiniy: {
    title: 'Gostiniy (mehmonxona stol-stul)',
    items: ["8 kishilik mehmonxona stoli va stullari", "mramor ko'rinishli katta stol", "10 kishilik stol-stul to'plami", "yumshoq stullar bilan mehmonxona to'plami", "ochiladigan (raskladnoy) stol"],
    pluses: ["mehmonlar uchun keng va hashamatli", "mustahkam karkas, uzoq xizmat qiladi", "stullar yumshoq, uzoq o'tirsa ham charchatmaydi", "mramor ko'rinishli, chiziladigan emas", "xonangiz o'lchamiga moslab yasaladi", "ishlab chiqaruvchidan to'g'ridan-to'g'ri narx", "bepul yetkazib berish va o'rnatish"],
    pain: ["mehmon kelganda hammaga joy yetmaydi", "eski stol uyingiz ko'rinishini buzyapti", "chiroyli stol topsangiz, narxi juda qimmat", "stullar noqulay, mehmonlar tez charchaydi"],
    place: 'mehmonxona', tags: ['#gostiniy', '#mehmonxona', '#stolstul', '#mebel', '#uyjihozlari'],
  },
};

// formatlar: har biri kadrlar ro'yxatini qaytaradi
const FORMATS = [
  { id: 'problem', name: 'Muammo → yechim', make: (p, it, pl) => ({
    hook: pick([`${cap(pick(p.pain))}? Mana yechim 👇`, `${cap(pick(p.pain))}… Tanish holatmi? 🤔`, `Bu muammoni 1 kunda hal qilamiz: ${pick(p.pain)}`]),
    scenes: [
      ['0–3 s', `Eski, noqulay ${p.place}: tebranayotgan stol yoki tor joy`, `${cap(pick(p.pain))}?`, `Sizda ham shunday muammo bormi?`],
      ['3–10 s', `Xuddi shu joyga yangi ${it} qo'yilgan (o'tish effekti)`, 'Endi bunday emas ✅', `Bizning ${it} bilan ${p.place}ngiz butunlay o'zgaradi.`],
      ['10–20 s', 'Yaqin kadrlar: stoleshnitsa, stul, mato, qirralar', pl.slice(0, 2).join(' · '), `${cap(pl[0])}, ${pl[1]}.`],
      ['20–27 s', 'Oila stol atrofida o\'tiribdi, kulib suhbatlashmoqda', 'Narxi: [narx]', `Narxi atigi [narx]. ${cap(pl[2])}.`],
      ['27–30 s', 'Logotip va telefon raqam', "Direct'ga yozing", "Batafsil ma'lumot uchun direct'ga yozing!"],
    ] }) },
  { id: 'before_after', name: 'Oldin / keyin', make: (p, it, pl) => ({
    hook: pick([`${cap(p.place)} 1 kunda qanday o'zgardi? 😮`, `Oldin va keyin: ${p.place}ni tanib bo'lmaydi ✨`, `Mijozimizning ${p.place}i: oldin/keyin 👀`]),
    scenes: [
      ['0–3 s', `"OLDIN" yozuvi: eski ${p.place}, eski stol`, 'OLDIN', `Bu mijozimizning ${p.place}si edi.`],
      ['3–6 s', 'Usta yangi mebelni olib kiryapti, tez montaj (timelapse)', "O'rnatish: 1 soat", `Biz ${it}ni olib kelib, o'zimiz o'rnatdik.`],
      ['6–18 s', `"KEYIN" yozuvi: yangi ${it} turli burchaklardan`, 'KEYIN ✨', `Mana natija! ${cap(pl[0])}.`],
      ['18–26 s', 'Mijoz stulga o\'tirib, qo\'li bilan stolni silab ko\'rsatyapti', `"Juda mamnunmiz!"`, `Mijozimiz: "Kutganimizdan ham chiroyli chiqdi!"`],
      ['26–30 s', 'Logotip, aksiya yozuvi', "Sizga ham shunday? Direct'ga yozing", "Sizning uyingizni ham o'zgartiramiz. Direct'ga yozing!"],
    ] }) },
  { id: 'three_reasons', name: '3 ta sabab', make: (p, it, pl) => ({
    hook: pick([`${cap(it)}ni nega aynan bizdan olishadi? 3 ta sabab`, `${cap(it)} olishdan oldin buni bilib oling: 3 ta sabab`, `3 ta sababki, ${it} uchun bizga kelishadi`]),
    scenes: [
      ['0–3 s', 'Sotuvchi kameraga qarab, mebel yonida turibdi', '3 TA SABAB', `${cap(it)}ni nega aynan bizdan olishadi? 3 ta sabab.`],
      ['3–10 s', 'Barmoq bilan "1" ko\'rsatadi, mebelning yaqin kadri', `1. ${cap(pl[0])}`, `Birinchi: ${pl[0]}.`],
      ['10–17 s', '"2", boshqa burchakdan kadr', `2. ${cap(pl[1])}`, `Ikkinchi: ${pl[1]}.`],
      ['17–24 s', '"3", yetkazib berish mashinasi yoki ishlab chiqarish sexi', `3. ${cap(pl[2])}`, `Uchinchi: ${pl[2]}.`],
      ['24–30 s', 'Sotuvchi kulib, qo\'l bilan taklif qiladi', 'Narx: [narx] · Direct', "Narxi va ranglarini bilish uchun direct'ga yozing!"],
    ] }) },
  { id: 'review', name: 'Mijoz fikri (otziv)', make: (p, it, pl) => ({
    hook: pick([`"Shunday ${it} topganimizdan xursandmiz" — mijozimiz`, `Mijozimiz ${it} haqida nima deydi? ⭐`, `[oy] oy ishlatgandan keyin ${it}: haqqoniy fikr`]),
    scenes: [
      ['0–4 s', `Mijoz o'z ${p.place}sida, yangi mebel yonida`, '⭐⭐⭐⭐⭐', `Biz bu ${it}ni [oy] oldin olgan edik.`],
      ['4–14 s', 'Mijoz gapiradi, oraliqda mebel kadrlari', `"${cap(pl[0])}"`, `Eng yoqqani — ${pl[0]}. Bolalar bilan ham hech narsa bo'lmayapti.`],
      ['14–22 s', 'Stol atrofida oila yoki mehmonlar', `"${cap(pl[1])}"`, `Mehmon kelganda hamma maqtaydi, ${pl[1]}.`],
      ['22–27 s', 'Mijoz kameraga tavsiya qiladi', 'Tavsiya qilaman 👍', "Hammaga tavsiya qilaman!"],
      ['27–30 s', 'Logotip, telefon', "Direct'ga yozing", "Siz ham buyurtma bering: direct'ga yozing!"],
    ] }) },
  { id: 'factory', name: 'Ishlab chiqarish jarayoni', make: (p, it, pl) => ({
    hook: pick([`${cap(it)} qanday yasaladi? Sexdan ko'rsatamiz 🔨`, `Sexdan sizgacha: ${it} yo'li 🏭`, `Ustalarimiz ${it}ni qanday yasashini ko'ring 👷`]),
    scenes: [
      ['0–3 s', 'Sex: arra, material taxtalari, ustalar', 'SEXDAN KO\'RSATAMIZ', `${cap(it)} qanday yasalishini ko'rsatamiz.`],
      ['3–12 s', 'Kesish, silliqlash, qirra yopish (tez montaj)', 'Har bir detal qo\'lda tekshiriladi', `Har bir detalni ustalarimiz qo'lda tekshiradi.`],
      ['12–20 s', 'Stullarga mato qoplash, yig\'ish', cap(pl[0]), `Shuning uchun ${pl[0]}.`],
      ['20–26 s', `Tayyor ${it} showroomda`, 'Tayyor! ✨', `Mana tayyor mahsulot. ${cap(pl.find((x) => /narx/.test(x)) || pl[1])}.`],
      ['26–30 s', 'Logotip', "Buyurtma: direct'da", "O'lchamingizga moslab yasaymiz. Direct'ga yozing!"],
    ] }) },
  { id: 'mistakes', name: 'Tanlashda 3 ta xato', make: (p, it, pl) => ({
    hook: pick([`${cap(p.place)}ga stol-stul tanlashda 3 ta xato ❌`, `Stol-stul olishdan oldin shu 3 xatoni qilmang ❌`, `90% odam ${p.place} mebelini tanlashda shu xatoni qiladi`]),
    scenes: [
      ['0–3 s', 'Sotuvchi kameraga, qo\'lida "X" belgisi', '3 TA XATO ❌', `${cap(p.place)}ga mebel tanlashda ko'pchilik shu 3 xatoni qiladi.`],
      ['3–10 s', 'Lenta o\'lchov bilan xonani o\'lchash', '1. O\'lchamaslik', "Birinchi xato: xonani o'lchamasdan olish. Keyin sig'maydi."],
      ['10–17 s', 'Arzon stulning mo\'rt oyog\'i va bizning mustahkam stul', '2. Faqat narxga qarash', `Ikkinchi xato: faqat arzoniga qarash. Bizda ${pl[0]}.`],
      ['17–24 s', 'Dog\' tushgan stol va tozalanayotgan bizning stol', '3. Materialga qaramaslik', `Uchinchi xato: materialga qaramaslik. Bizniki ${pl[1]}.`],
      ['24–30 s', 'Sotuvchi tabassum bilan', "Bepul maslahat: direct", "To'g'ri tanlashga bepul yordam beramiz. Direct'ga yozing!"],
    ] }) },
  { id: 'showroom', name: 'Showroom sayohati', make: (p, it, pl) => ({
    hook: pick([`Showroomimizdagi eng ko'p so'raladigan ${p.place} mebellari 👀`, `Showroomga birga kiramiz: ${p.place} uchun TOP-3 👀`, `${cap(p.place)} uchun eng ko'p sotilayotgan 3 ta to'plam`]),
    scenes: [
      ['0–3 s', 'Kirish eshigidan showroomga kirish (POV)', "SHOWROOMGA SAYOHAT", "Kelinglar, showroomimizni ko'rsataman!"],
      ['3–12 s', `1-to'plam: ${p.items[0]}`, `${cap(p.items[0])} · [narx]`, `Bu ${p.items[0]}, narxi [narx].`],
      ['12–20 s', `2-to'plam: ${p.items[1]}`, `${cap(p.items[1])} · [narx]`, `Bu esa ${p.items[1]}, ${pl[0]}.`],
      ['20–26 s', `3-to'plam: ${p.items[2]}`, `${cap(p.items[2])} · [narx]`, `Va eng ko'p so'raladigani — ${p.items[2]}.`],
      ['26–30 s', 'Manzil yozuvi, xarita', '📍 [manzil]', "Showroomga keling yoki direct'ga yozing!"],
    ] }) },
  { id: 'guests', name: 'Mehmon kelganda', make: (p, it, pl) => ({
    hook: pick(['Mehmon kelishiga 1 soat qoldi… 😅', "Bayramda hamma bizga yig'iladi… joy yetarmikan? 😅", 'Qaynona mehmonga kelmoqda… 😅']),
    scenes: [
      ['0–3 s', 'Uy egasi soatga qarab hayajonlanmoqda', "Mehmonga 1 soat qoldi", "Mehmon kelishiga bir soat qoldi…"],
      ['3–8 s', 'Eski stol atrofida joy yetmayapti', cap(pick(p.pain)), "Hammaga joy yetmaydi-ku!"],
      ['8–20 s', `Yangi ${it}: dasturxon tuzalgan, hamma joyiga o'tirgan`, "Endi hammasi joyida ✅", `${cap(it)} bilan bunday muammo yo'q: ${pl[0]}.`],
      ['20–27 s', 'Mehmonlar maqtab, stolni silab ko\'rmoqda', '"Qayerdan oldingiz?"', '"Voy, qayerdan oldingiz?" — eng ko\'p beriladigan savol 😄'],
      ['27–30 s', 'Logotip', "Javob: direct'da", "Javobi — direct'da! Yozing."],
    ] }) },
  { id: 'offer', name: 'Aksiya / chegirma', make: (p, it, pl) => ({
    hook: pick([`${cap(it)}ga maxsus narx! Faqat [muddat]gacha 🔥`, `Diqqat, aksiya! ${cap(it)} [narx] dan 🔥`, `${cap(it)}: bu narx faqat [muddat]gacha ⏳`]),
    scenes: [
      ['0–3 s', 'Katta "AKSIYA" yozuvi, mebelning eng chiroyli kadri', '🔥 AKSIYA', `${cap(it)}ga maxsus taklif!`],
      ['3–12 s', 'Mebel turli burchaklardan, narx yozuvi', 'Eski narx: [eski narx] → Yangi: [narx]', "Odatdagi narxi [eski narx], hozir esa atigi [narx]!"],
      ['12–20 s', 'Afzalliklar ketma-ket chiqadi', pl.slice(0, 3).join('\n'), `${cap(pl[0])}, ${pl[1]}, ${pl[2]}.`],
      ['20–27 s', 'Taymer yoki kalendar', 'Faqat [muddat]gacha ⏳', "Aksiya faqat [muddat]gacha davom etadi."],
      ['27–30 s', 'Logotip, telefon', "Joyni band qiling: direct", "Hoziroq direct'ga yozing va joyni band qiling!"],
    ] }) },
  { id: 'compare', name: 'Arzon vs sifatli', make: (p, it, pl) => ({
    hook: pick(['Arzon stol-stul va sifatli stol-stul farqi 👇', "Arzonini olsangiz nima bo'ladi? Ko'rsatamiz 👇", 'Farqini ko\'ring: arzon va sifatli stul 🪑']),
    scenes: [
      ['0–3 s', 'Ikki stul yonma-yon: chap "ARZON", o\'ng "BIZDA"', 'ARZON vs BIZDA', "Arzon va sifatli stul farqini ko'rsataman."],
      ['3–12 s', 'Ikkala stulga og\'irlik qo\'yish, arzoni qiyshayadi', "Mustahkamlik", `Bizning stullarda ${pl.find((x) => /mustahkam/.test(x)) || pl[0]}.`],
      ['12–20 s', 'Stolga kofe to\'kib, salfetka bilan artish', "Tozalash", `Stoleshnitsa ${pl.find((x) => /dog'|tozal/.test(x)) || pl[1]}.`],
      ['20–26 s', 'Narx yozuvlari solishtiriladi', "Farqi kichik, sifati katta", "Narx farqi kichik, lekin xizmat muddati bir necha barobar ko'p."],
      ['26–30 s', 'Logotip', "Direct'ga yozing", "Sifatlisini tanlang: direct'ga yozing!"],
    ] }) },
  { id: 'qa', name: 'Savol-javob', make: (p, it, pl) => ({
    hook: pick([`${cap(it)} haqida eng ko'p beriladigan 3 ta savol ❓`, `Siz so'radingiz, biz javob beramiz: ${it} ❓`, `${cap(it)}: narx, rang, yetkazib berish — hammasi bitta videoda`]),
    scenes: [
      ['0–3 s', 'Sotuvchi qo\'lida telefon, savollarni o\'qiydi', '❓ SAVOL-JAVOB', "Sizlar eng ko'p beradigan savollarga javob beraman."],
      ['3–11 s', 'Savol ekranda, javob paytida mebel kadri', '"Yetkazib berish bormi?"', `Ha, ${pl.find((x) => /yetkaz/.test(x)) || 'yetkazib beramiz'}.`],
      ['11–19 s', 'Ranglar namunasi', '"Boshqa rang bormi?"', "Ha, [ranglar soni] xil rangda bor, xohlaganingizni tanlaysiz."],
      ['19–26 s', 'Lenta o\'lchov', '"O\'lchamga yasaysizmi?"', `Ha, ${pl.find((x) => /o'lcham/.test(x)) || "o'lchamingizga moslab yasaymiz"}.`],
      ['26–30 s', 'Sotuvchi', "Savolingiz bormi? Direct", "Boshqa savollar bo'lsa, direct'ga yozing!"],
    ] }) },
  { id: 'pov', name: 'POV (mijoz ko\'zi bilan)', make: (p, it, pl) => ({
    hook: pick([`POV: ${p.place}ngizga yangi ${it} keltirildi 🥹`, `POV: orzuingizdagi ${p.place} 🥹`, `POV: yangi ${it} bilan birinchi oilaviy kechki ovqat 🥹`]),
    scenes: [
      ['0–3 s', 'Eshik ochiladi, qutilar olib kirilmoqda (birinchi shaxs kamerasi)', `POV: yangi ${it}`, ''],
      ['3–12 s', "Qutilar ochiladi, qo'llar materialni ushlab ko'radi", cap(pl[0]), ''],
      ['12–22 s', `Tayyor ${p.place}: kamera sekin aylanib ko'rsatadi, tabiiy yorug'lik`, '✨', ''],
      ['22–27 s', 'Choy quyilib, stol atrofiga o\'tiriladi', `Orzu qilgan ${p.place}m`, ''],
      ['27–30 s', 'Logotip', "Sizniki ham shunday bo'lsin: direct", ''],
    ], music: "Tinch, iliq musiqa (trenddagi lo-fi). Gapirilmaydi, faqat musiqa va yozuvlar." }) },
];

const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
let rnd = Math.random; // pick() uchun (kun bo'yicha o'rnatiladi)
const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
function seeded(seed) { // mulberry32
  let a = 0; for (const ch of seed) a = (a * 31 + ch.charCodeAt(0)) >>> 0;
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function shuffle(arr, r) { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

// date: YYYY-MM-DD; best: kecha eng yaxshi ishlagan video nomi (ixtiyoriy)
// aud: Uyum auditoriyasi (oxirgi 30 kun): { gender, genderPct, age, agePct, region, hours[] }
function personaOf(aud) {
  if (!aud) return null;
  const female = /ayol/i.test(aud.gender || '');
  const older = /^(35|45|55|65)/.test(aud.age || '');
  return {
    who: `${aud.age || ''} yoshli ${female ? 'ayollar' : 'erkaklar'}${aud.region ? `, asosan ${aud.region}` : ''}`.trim(),
    presenter: female ? `Video qahramoni — ayol (murojaatlarning ${aud.genderPct}% ayollardan). Uy bekasi yoki dizayner obrazida.` : `Video qahramoni — erkak (murojaatlarning ${aud.genderPct}% erkaklardan). Oila boshlig'i yoki usta obrazida.`,
    tone: older ? "Ishonch va sifatga urg'u bering: kafolat, mustahkamlik, oilaviy dasturxon. Juda tez montaj va slengdan saqlaning." : "Zamonaviy va tezkor uslub: trend musiqa, tez montaj, qisqa yozuvlar.",
    hook: female ? (older ? 'Oilangiz uchun' : 'Uyingizni yangilang:') : (older ? 'Oila boshliqlari uchun:' : 'Uyingiz uchun:'),
    post: aud.hours?.length ? `Joylash vaqti: ${aud.hours.join(', ')} — shu soatlarda murojaat eng ko'p keladi.` : null,
  };
}

export function dailyScripts(date, brand, best = {}, aud = null) {
  const persona = personaOf(aud);
  const out = {};
  // kunning 10 ta formati takrorlanmaydi: 5 tasi oshxonaga, qolgan 5 tasi gostiniyga
  const dayFormats = shuffle(FORMATS, seeded(`${date}:formats`)).slice(0, 10);
  let k = 0;
  for (const [key, p] of Object.entries(PRODUCTS)) {
    const r = seeded(`${date}:${key}`); rnd = r;
    const formats = dayFormats.slice(k * 5, k * 5 + 5); k++;
    const items = shuffle(p.items, r);
    out[key] = { title: p.title, list: formats.map((f, i) => {
      const it = items[i % items.length]; const pl = shuffle(p.pluses, r);
      const s = f.make(p, it, pl);
      const caption = `${s.hook}\n\n${cap(pl[0])}, ${pl[1]}.\n💰 Narxi: [narx]\n📍 [manzil]\n📩 Buyurtma va savollar uchun direct'ga yozing!`;
      return { n: i + 1, format: f.name, product: it, hook: s.hook, duration: '30 soniya', platform: 'Instagram Reels',
        scenes: s.scenes.map(([time, shot, text, voice]) => ({ time, shot, text, voice })),
        music: s.music || 'Trenddagi energik musiqa, ovoz bilan birga past balandlikda.',
        tips: [...(persona ? [persona.presenter, persona.tone, ...(persona.post ? [persona.post] : [])] : []),
          "Telefonni vertikal ushlang, tabiiy yorug'likda (deraza yonida) suratga oling", "Birinchi 3 soniyada mebelning eng chiroyli kadri bo'lsin", "Ekrandagi yozuvlar katta va 1–2 qatordan oshmasin"],
        audience: persona ? persona.who : null,
        caption, hashtags: [...p.tags, `#${brand.toLowerCase().replace(/\s+/g, '')}`, '#toshkent'].join(' ') };
    }), best: best[key] || null };
  }
  rnd = Math.random;
  return { date, persona, ...out };
}
