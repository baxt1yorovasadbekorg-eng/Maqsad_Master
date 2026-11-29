// Max tarifi: AI tavsiyalar va jonli ma'lumotdan quriladigan sotuv voronkasi.
// Hammasi kabinetning haqiqiy raqamlaridan hisoblanadi, tashqi AI xizmatiga hech narsa yuborilmaydi.

const r2 = (n) => Math.round(n * 100) / 100;
const usd = (n) => '$' + (Math.round(n * 100) / 100).toLocaleString('en-US');
const int = (n) => Math.round(n).toLocaleString('en-US');

// ---------- AI tavsiyalar ----------
// report: oxirgi 7 kunlik hisobot (core.buildReport natijasi)
export function recommendations(report) {
  const out = [];
  const active = report.ads.filter((a) => a.status === 'active');
  const byCamp = new Map(report.campaigns.map((c) => [c.id, c]));

  for (const a of active) {
    const c = byCamp.get(a.campaignId);
    const r = a.result;
    const base = { adId: a.id, name: a.name, thumb: a.thumb, campaign: a.campaignName, group: a.adsetName };
    if (!a.impressions && !a.spend) {
      out.push({ ...base, kind: 'watch', score: 40, title: "Video ko'rsatilmayapti",
        text: "7 kunda bitta ham ko'rish yo'q. Facebook tekshiruvidan o'tmagan yoki guruh byudjeti yetmayapti. Ads Manager'da holatini tekshiring." });
      continue;
    }
    if (!r || !c?.result) continue;
    const avg = c.result.cost;
    if ((r.rating === 'bad' || r.rating === 'few') && !r.value && (a.spend || 0) >= (avg || 0)) {
      out.push({ ...base, kind: 'stop', score: 85 + Math.min(a.spend || 0, 50), title: "Natija yo'q",
        text: `${usd(a.spend || 0)} sarflandi, lekin bitta ham ${r.label.toLowerCase()} kelmadi (kompaniyada o'rtacha narx ${avg ? usd(avg) : '—'}). Videoni o'chiring yoki boshqasiga almashtiring.` });
    } else if (r.rating === 'bad') {
      out.push({ ...base, kind: 'stop', score: 90 + Math.min(a.spend || 0, 50), title: "O'chirish tavsiya qilinadi",
        text: `${r.label} narxi ${r.cost != null ? usd(r.cost) : "—"}, kompaniya o'rtachasi ${avg ? usd(avg) : '—'}. ${usd(a.spend || 0)} sarflandi. Bu pulni yaxshi ishlayotgan videolarga o'tkazing.` });
    } else if (r.rating === 'good' && r.value >= 3) {
      out.push({ ...base, kind: 'scale', score: 70 + Math.min(r.value, 15), title: 'Eng yaxshi video: byudjetni oshiring',
        text: `${r.label}: ${int(r.value)} ta, narxi ${usd(r.cost)} (o'rtacha ${avg ? usd(avg) : '—'}). Kompaniya byudjetini 20–30% ga oshirsangiz, shu videoga ko'proq pul ketadi.` });
    }
  }

  // guruh darajasida: bitta videoli guruh tez charchaydi
  const perSet = new Map();
  for (const a of active) perSet.set(a.adsetId, [...(perSet.get(a.adsetId) || []), a]);
  for (const list of perSet.values()) {
    if (list.length === 1) {
      const a = list[0];
      out.push({ adId: null, name: a.adsetName, thumb: a.thumb, campaign: a.campaignName, group: a.adsetName, kind: 'idea', score: 30,
        title: "Guruhda bitta video qolgan", text: "Guruhga yana 2–3 ta yangi video qo'shing: Facebook eng yaxshisini o'zi tanlaydi va natija narxi arzonlashadi." });
    }
  }

  // kompaniya darajasida: natija narxi qimmat kompaniya
  const priced = report.campaigns.filter((c) => c.status === 'active' && c.result?.cost && c.spend > 0);
  if (priced.length > 1) {
    const sameKind = new Map();
    for (const c of priced) sameKind.set(c.result.label, [...(sameKind.get(c.result.label) || []), c]);
    for (const [label, list] of sameKind) {
      if (list.length < 2) continue;
      const best = list.reduce((x, y) => (y.result.cost < x.result.cost ? y : x));
      for (const c of list) if (c !== best && c.result.cost > best.result.cost * 1.5) {
        out.push({ adId: null, name: c.name, thumb: null, campaign: c.name, group: '', kind: 'budget', score: 60,
          title: "Byudjetni ko'chiring",
          text: `"${c.name}" da ${label.toLowerCase()} narxi ${usd(c.result.cost)}, "${best.name}" da esa ${usd(best.result.cost)}. Byudjetning bir qismini arzonroq kompaniyaga o'tkazing.` });
      }
    }
  }

  const sorted = out.sort((a, b) => b.score - a.score).slice(0, 12);
  const stopSpend = active.filter((a) => sorted.some((x) => x.kind === 'stop' && x.adId === a.id)).reduce((s, a) => s + (a.spend || 0), 0);
  return {
    period: report.range,
    summary: sorted.length
      ? `${sorted.length} ta tavsiya. ${stopSpend ? `Yomon videolarga 7 kunda ${usd(stopSpend)} ketgan: ularni o'chirsangiz, shu pul yaxshi videolarga ishlaydi.` : 'Hozircha pul behuda ketayotgan video yo\'q.'}`
      : "Hammasi joyida: oxirgi 7 kunda alohida e'tibor talab qiladigan video topilmadi.",
    items: sorted.map(({ score, ...x }) => x),
  };
}

// ---------- sotuv voronkasi (TOF → MOF → BOF) ----------
// report: oxirgi 30 kunlik hisobot. budget: oylik reja, USD
export function funnel(report, budget = 1000) {
  const B = Math.min(Math.max(Number(budget) || 1000, 100), 100000);
  const live = report.ads.filter((a) => a.status !== 'deleted');
  const spend = live.reduce((s, a) => s + (a.spend || 0), 0);
  const imps = live.reduce((s, a) => s + (a.impressions || 0), 0);
  const cpm = imps ? (spend / imps) * 1000 : 2;
  const camps = report.campaigns.filter((c) => c.spend > 0 && c.result?.value);
  const costOf = (re) => {
    const list = camps.filter((c) => re.test(c.result.label));
    const s = list.reduce((t, c) => t + c.spend, 0); const n = list.reduce((t, c) => t + c.result.value, 0);
    return n ? s / n : null;
  };
  const cChat = costOf(/Perepiska/); const cLead = costOf(/Lid|Ro'yxat/); const cVisit = costOf(/Posesheniya/);

  const split = [0.2, 0.3, 0.5];
  const [tof, mof, bof] = split.map((p) => r2(B * p));
  const reach = (tof / cpm) * 1000;
  const visits = cVisit ? mof / cVisit : (mof / cpm) * 1000 * 0.01;

  // mahsulotlar = murojaat keltiradigan kompaniyalar
  let prods = camps.filter((c) => /Perepiska|Lid|Ro'yxat/.test(c.result.label));
  if (!prods.length) prods = [{ id: 'all', name: 'Umumiy', spend: 1, result: { label: 'Perepiska', cost: cChat || 5, value: 1 } }];
  const totalSp = prods.reduce((s, c) => s + c.spend, 0) || 1;
  const products = prods.map((c) => {
    const share = r2((bof * c.spend) / totalSp);
    const isChat = /Perepiska/.test(c.result.label);
    const cost = c.result.cost || (isChat ? cChat : cLead) || 5;
    const contacts = Math.floor(share / cost);
    const avg = isChat ? cChat : cLead;
    return {
      key: String(c.id), name: c.name, sizes: `${c.result.label} kompaniyasi`,
      perepiska: isChat ? share : 0, lid: isChat ? 0 : share,
      contacts: { perepiska: isChat ? contacts : 0, lid: isChat ? 0 : contacts },
      fact: [`30 kunda: ${usd(c.spend)} sarflandi`, `${c.result.label}: ${int(c.result.value)} ta`, `Bitta natija narxi: ${usd(cost)}`],
      verdict: avg && cost <= avg * 0.9 ? "Arzon natija beryapti: byudjetni shu yerga ko'proq bering."
        : avg && cost >= avg * 1.3 ? "Natija qimmat: videolarni yangilang yoki byudjetni kamaytiring."
          : "O'rtacha natija: eng yaxshi videolarni qoldirib, yomonlarini o'chiring.",
    };
  });
  const contactsAll = products.reduce((s, p) => s + p.contacts.perepiska + p.contacts.lid, 0);

  return {
    budget: B, updated: `${report.range.since} – ${report.range.until}`,
    // oxirgi 30 kunning haqiqiy raqamlari: sotuv kalkulyatori uchun
    fact: { spend: r2(spend), contacts: (report.totals.chats || 0) + (report.totals.leads || 0), chats: report.totals.chats || 0, leads: report.totals.leads || 0, forecastContacts: contactsAll },
    headline: [
      { label: 'Oylik byudjet', value: usd(B), note: '20% qamrov · 30% qiziqish · 50% murojaat' },
      { label: 'Qamrov', value: '≈' + int(reach), note: `1000 ko'rish narxi ${usd(cpm)}` },
      { label: 'Murojaatlar', value: '≈' + int(contactsAll), note: 'perepiska + lid' },
      { label: 'Bitta murojaat', value: contactsAll ? usd(bof / contactsAll) : '—', note: "faqat murojaat bosqichi bo'yicha" },
    ],
    stages: [
      { name: 'TOF · Qamrov', sub: 'Tanishuv: video ko\'rish', budget: tof, result: `≈${int(reach)} kishi ko'radi`,
        goal: "Brendni yangi odamlarga ko'rsatish, keyingi bosqich uchun auditoriya yig'ish.",
        items: ['Maqsad: Qamrov yoki Video ko\'rish', 'Keng auditoriya, 18–55 yosh', '3–5 ta qisqa video (15–30 soniya)'] },
      { name: 'MOF · Qiziqish', sub: 'Profilga tashrif (posesheniya)', budget: mof, result: `≈${int(visits)} tashrif`,
        goal: "Videoni ko'rganlarni Instagram profilga olib kelish va ishonch uyg'otish.",
        items: [cVisit ? `Hozirgi tashrif narxi: ${usd(cVisit)}` : 'Tashrif narxi hali yo\'q (prognoz CPM bo\'yicha)', "Video ko'rganlar va profil bilan ishlashganlarga qayta ko'rsatish", 'Mijoz fikrlari, ishlab chiqarish jarayoni videolari'] },
      { name: 'BOF · Murojaat', sub: 'Perepiska va lid', budget: bof, result: `≈${int(contactsAll)} murojaat`,
        goal: "Tayyor mijozdan yozuv yoki raqam olish: sotuv shu yerda bo'ladi.",
        items: [cChat ? `Perepiska narxi: ${usd(cChat)}` : 'Perepiska narxi hali yo\'q', cLead ? `Lid narxi: ${usd(cLead)}` : 'Lid narxi hali yo\'q', 'Narx, chegirma va yetkazib berish haqida aniq taklif'] },
    ],
    shared: r2(tof + mof),
    products,
    productNote: "Murojaat bosqichi byudjeti kompaniyalarga oxirgi 30 kundagi xarajatiga qarab bo'lindi. Prognoz shu davrdagi haqiqiy narxlardan olingan.",
    rules: [
      "Natija narxi kompaniya o'rtachasidan 30% qimmat video 3 kun ichida tuzalmasa, o'chiriladi.",
      "Eng arzon natija beradigan videoli kompaniyaning byudjeti har 3 kunda 20% dan ko'p oshirilmaydi.",
      "Har guruhda kamida 3 ta video turadi. Har hafta 1–2 ta yangi video qo'shiladi.",
      "Byudjet 7 kunda 50% dan ko'p o'zgartirilmaydi, aks holda Facebook o'qish rejimiga qaytadi.",
    ],
    disclaimer: "Prognoz o'tgan 30 kunlik raqamlarga asoslangan. Mavsum, raqobat va video sifatiga qarab natija farq qilishi mumkin.",
    source: `Meta Ads, ${report.range.since} – ${report.range.until}`,
  };
}

// ---------- raqobatchilar (Meta Reklama kutubxonasi) ----------
// Meta API O'zbekistondagi tijorat reklamalarini bermaydi, shuning uchun kutubxonadagi rasmiy sahifaga havola beriladi.
export function libraryLink(c) {
  const q = new URLSearchParams({ active_status: 'active', ad_type: 'all', country: 'UZ', media_type: 'all' });
  if (c.pageId) { q.set('view_all_page_id', c.pageId); q.set('search_type', 'page'); }
  else { q.set('q', c.name); q.set('search_type', 'keyword_unordered'); }
  return 'https://www.facebook.com/ads/library/?' + q.toString();
}
