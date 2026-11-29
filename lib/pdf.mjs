// Kichik PDF yaratuvchi: matn (Helvetica), to'rtburchaklar va JPEG rasmlar. Tashqi kutubxonasiz.

const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm', н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i', ь: '', э: 'e', ю: 'yu', я: 'ya', ў: "o'", қ: 'q', ғ: "g'", ҳ: 'h' };
// WinAnsi'ga sig'maydigan harflarni lotinga o'giramiz
export function latin(s) {
  return String(s ?? '').replace(/[Ѐ-ӿ]/g, (c) => {
    const low = c.toLowerCase(); const t = CYR[low] ?? '';
    return c === low ? t : t.charAt(0).toUpperCase() + t.slice(1);
  }).replace(/[ʻʼ‘’`]/g, "'").replace(/[“”«»]/g, '"').replace(/[—–]/g, '-').replace(/[^\x20-\x7E -ÿ]/g, '');
}
const esc = (s) => latin(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
// taxminiy kenglik: katta harflar kengroq
const width = (s, size) => [...latin(s)].reduce((w, ch) => w + (/[A-Z0-9MW]/.test(ch) ? 0.68 : /[il.,' ]/.test(ch) ? 0.3 : 0.52), 0) * size;
export function fit(s, size, max) {
  let t = latin(s);
  if (width(t, size) <= max) return t;
  while (t.length > 1 && width(t + '...', size) > max) t = t.slice(0, -1);
  return t + '...';
}

function jpegSize(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let i = 2;
  while (i < b.length) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1]; const len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7), comps: b[i + 9] };
    i += 2 + len;
  }
  return null;
}

export class Pdf {
  constructor() { this.pages = []; this.images = []; this.page(); }
  page() { this.cur = []; this.pages.push(this.cur); return this; }
  // ranglar: [r,g,b] 0..1
  text(x, y, s, { size = 11, bold = false, color = [0.04, 0.11, 0.23] } = {}) {
    this.cur.push(`BT ${color.join(' ')} rg /${bold ? 'F2' : 'F1'} ${size} Tf ${x.toFixed(1)} ${y.toFixed(1)} Td (${esc(s)}) Tj ET`); return this;
  }
  rect(x, y, w, h, color, radiusless = true) { this.cur.push(`${color.join(' ')} rg ${x.toFixed(1)} ${y.toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f`); return this; }
  line(x1, y1, x2, y2, color = [0.88, 0.91, 0.96]) { this.cur.push(`${color.join(' ')} RG 0.8 w ${x1} ${y1} m ${x2} ${y2} l S`); return this; }
  // JPEG rasm: kesmasdan, berilgan to'rtburchakni to'ldiradigan qilib markazdan kesiladi
  image(buf, x, y, w, h) {
    const s = buf && jpegSize(buf);
    if (!s) return false;
    const id = this.images.length + 1;
    this.images.push({ buf, ...s });
    const scale = Math.max(w / s.w, h / s.h); const dw = s.w * scale; const dh = s.h * scale;
    this.cur.push(`q ${x} ${y} ${w} ${h} re W n ${dw.toFixed(1)} 0 0 ${dh.toFixed(1)} ${(x - (dw - w) / 2).toFixed(1)} ${(y - (dh - h) / 2).toFixed(1)} cm /Im${id} Do Q`);
    return true;
  }
  build() {
    const objs = []; const add = (s) => { objs.push(s); return objs.length; };
    const catalog = add(null); const pagesId = add(null);
    const f1 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
    const f2 = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');
    const imgIds = this.images.map((im) => add({ head: `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace ${im.comps === 1 ? '/DeviceGray' : im.comps === 4 ? '/DeviceCMYK' : '/DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${im.buf.length} >>`, data: im.buf }));
    const xo = imgIds.map((id, i) => `/Im${i + 1} ${id} 0 R`).join(' ');
    const pageIds = this.pages.map((ops) => {
      const content = Buffer.from(ops.join('\n'), 'latin1');
      const cid = add({ head: `<< /Length ${content.length} >>`, data: content });
      return add(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${f1} 0 R /F2 ${f2} 0 R >> /XObject << ${xo} >> >> /Contents ${cid} 0 R >>`);
    });
    objs[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
    objs[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((i) => `${i} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;
    const parts = [Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1')];
    const offsets = []; let pos = parts[0].length;
    objs.forEach((o, i) => {
      offsets.push(pos);
      const chunk = typeof o === 'string' ? Buffer.from(`${i + 1} 0 obj\n${o}\nendobj\n`, 'latin1')
        : Buffer.concat([Buffer.from(`${i + 1} 0 obj\n${o.head}\nstream\n`, 'latin1'), o.data, Buffer.from('\nendstream\nendobj\n', 'latin1')]);
      parts.push(chunk); pos += chunk.length;
    });
    const xref = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offsets.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${pos}\n%%EOF\n`;
    parts.push(Buffer.from(xref, 'latin1'));
    return Buffer.concat(parts);
  }
}
