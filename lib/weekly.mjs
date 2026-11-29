// Haftalik PDF hisobot: oxirgi 7 kun (kechagacha), oldingi hafta bilan solishtirish, kompaniyalar va eng ko'p ishlagan videolar.
import { Pdf, fit } from './pdf.mjs';

const BLUE = [0.15, 0.39, 0.92]; const INK = [0.04, 0.11, 0.23]; const MUTED = [0.36, 0.42, 0.53];
const OK = [0.07, 0.5, 0.29]; const BAD = [0.78, 0.12, 0.12]; const SOFT = [0.92, 0.95, 1]; const LINE = [0.88, 0.91, 0.96];
const usd = (v) => (v == null ? '-' : '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const int = (v) => Number(v || 0).toLocaleString('en-US');
const dmy = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
const RATE = { good: ['yaxshi', OK], ok: ["o'rtacha", [0.7, 0.45, 0.04]], bad: ['yomon', BAD], few: ["natija yo'q", MUTED] };

async function jpeg(url) {
  if (!url) return null;
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(15_000) });
    if (!r.ok) return null;
    const b = Buffer.from(await r.arrayBuffer());
    return b[0] === 0xff && b[1] === 0xd8 ? b : null;
  } catch { return null; }
}

export function makeWeekly({ getReport, compare, brand, tz }) {
  // kind: 'week' — oxirgi 7 kun (kechagacha), 'month' — o'tgan kalendar oy
  return async function weeklyPdf(kind = 'week') {
    const day = (off) => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date(Date.now() + off * 864e5));
    let range = { key: 'custom', since: day(-7), until: day(-1) };
    if (kind === 'month') {
      const t = day(0); const y = Number(t.slice(0, 4)); const m = Number(t.slice(5, 7));
      const py = m === 1 ? y - 1 : y; const pm = m === 1 ? 12 : m - 1;
      const last = new Date(Date.UTC(py, pm, 0)).getUTCDate();
      range = { key: 'custom', since: `${py}-${String(pm).padStart(2, '0')}-01`, until: `${py}-${String(pm).padStart(2, '0')}-${last}` };
    }
    const word = kind === 'month' ? 'oylik' : 'haftalik'; const prevWord = kind === 'month' ? "o'tgan oy" : 'oldingi hafta';
    const [rep, cmp] = await Promise.all([getReport(range), compare(range)]);
    const pdf = new Pdf();

    // ---------- 1-sahifa ----------
    pdf.rect(0, 742, 595, 100, BLUE);
    pdf.text(40, 800, `${brand} - ${word} reklama hisoboti`, { size: 20, bold: true, color: [1, 1, 1] });
    pdf.text(40, 776, `${dmy(range.since)} - ${dmy(range.until)}  |  ${prevWord} bilan solishtirish`, { size: 11, color: [0.86, 0.91, 1] });
    const K = [['spend', 'Xarajat', usd, true], ['contacts', 'Murojaatlar', int], ['chats', 'Perepiska', int], ['leads', 'Lid', int], ['visits', 'Profilga tashrif', int], ['costPerContact', 'Bitta murojaat narxi', usd, true]];
    K.forEach(([k, label, f, inverse], i) => {
      const x = 40 + (i % 3) * 175; const y = 640 - Math.floor(i / 3) * 86;
      pdf.rect(x, y, 163, 74, SOFT);
      pdf.text(x + 12, y + 54, label, { size: 9.5, color: MUTED });
      pdf.text(x + 12, y + 30, f(cmp.cur[k]), { size: 17, bold: true });
      const a = cmp.cur[k]; const b = cmp.prev[k];
      if (a != null && b) {
        const ch = ((a - b) / b) * 100; const good = Math.abs(ch) < 0.5 ? null : (ch > 0) !== Boolean(inverse);
        pdf.text(x + 12, y + 12, `${ch > 0 ? '+' : ''}${ch.toFixed(1)}%  (oldin ${f(b)})`, { size: 9, bold: true, color: good == null ? MUTED : good ? OK : BAD });
      } else pdf.text(x + 12, y + 12, `${prevWord} ma'lumoti yo'q`, { size: 9, color: MUTED });
    });

    // kompaniyalar jadvali
    let y = 520;
    pdf.text(40, y, 'Kompaniyalar', { size: 14, bold: true }); y -= 22;
    pdf.rect(40, y - 6, 515, 20, SOFT);
    [['Kompaniya', 48], ['Sarflandi', 300], ['Natija', 380], ['Soni', 455], ['Narxi', 505]].forEach(([t, x]) => pdf.text(x, y, t, { size: 9, bold: true, color: MUTED }));
    y -= 22;
    const camps = rep.campaigns.filter((c) => c.spend > 0).sort((a, b) => b.spend - a.spend).slice(0, 16);
    for (const c of camps) {
      pdf.text(48, y, fit(c.name, 9.5, 240), { size: 9.5 });
      pdf.text(300, y, usd(c.spend), { size: 9.5, bold: true });
      pdf.text(380, y, fit(c.result?.label || '-', 9, 70), { size: 9 });
      pdf.text(455, y, c.result ? int(c.result.value) : '-', { size: 9.5 });
      pdf.text(505, y, c.result?.cost != null ? usd(c.result.cost) : '-', { size: 9.5 });
      pdf.line(40, y - 7, 555, y - 7, LINE);
      y -= 21;
      if (y < 60) break;
    }
    if (!camps.length) pdf.text(48, y, "Bu davrda xarajat bo'lmadi", { size: 10, color: MUTED });

    // ---------- 2-sahifa: eng ko'p ishlagan videolar ----------
    const ads = rep.ads.filter((a) => a.status !== 'deleted' && (a.spend || 0) > 0).sort((a, b) => (b.spend || 0) - (a.spend || 0)).slice(0, 8);
    if (ads.length) {
      pdf.page();
      pdf.text(40, 800, "Eng ko'p ishlagan videolar", { size: 16, bold: true });
      pdf.text(40, 782, `${dmy(range.since)} - ${dmy(range.until)}, xarajat bo'yicha`, { size: 10, color: MUTED });
      const imgs = await Promise.all(ads.map((a) => jpeg(a.thumb)));
      ads.forEach((a, i) => {
        const col = i % 4; const row = Math.floor(i / 4);
        const x = 40 + col * 131; const top = 760 - row * 370; const W = 121; const H = 200;
        pdf.rect(x, top - H, W, H, LINE);
        if (!pdf.image(imgs[i], x, top - H, W, H)) pdf.text(x + 30, top - H / 2, 'rasm yo\'q', { size: 9, color: MUTED });
        let ty = top - H - 16;
        pdf.text(x, ty, fit(a.name, 9, W), { size: 9, bold: true }); ty -= 13;
        pdf.text(x, ty, fit(a.campaignName, 8, W), { size: 8, color: MUTED }); ty -= 15;
        pdf.text(x, ty, `Sarflandi: ${usd(a.spend)}`, { size: 9, color: BLUE, bold: true }); ty -= 13;
        pdf.text(x, ty, `Ko'rishlar: ${int(a.impressions)}`, { size: 8.5, color: MUTED }); ty -= 13;
        if (a.result) {
          pdf.text(x, ty, fit(`${a.result.label}: ${int(a.result.value)}${a.result.cost != null ? ` · ${usd(a.result.cost)}` : ''}`, 8.5, W), { size: 8.5 }); ty -= 13;
          const r = RATE[a.result.rating]; if (r) pdf.text(x, ty, `Baho: ${r[0]}`, { size: 8.5, bold: true, color: r[1] });
        }
      });
    }
    const buf = pdf.build();
    return { buf, filename: `${brand.replace(/\s+/g, '_')}_${word}_${range.since}_${range.until}.pdf`, caption: `📄 ${brand} - ${word} hisobot\n${dmy(range.since)} - ${dmy(range.until)}` };
  };
}
