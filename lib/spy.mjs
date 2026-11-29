// Raqobatchilar: Meta reklama kutubxonasidan (ads_archive) O'zbekistondagi faol reklamalar.
// Meta tijorat reklamalarining byudjetini oshkor qilmaydi: o'rniga faollik ko'rsatkichlari beriladi.

const FIELDS = 'id,page_id,page_name,ad_creative_bodies,ad_creative_link_titles,ad_creative_link_captions,ad_creative_link_descriptions,ad_delivery_start_time,ad_snapshot_url,publisher_platforms';
// soha bo'yicha qidiruv so'zlari (mebel)
const NICHE = ['mebel', 'мебель', 'divan', 'диван', 'shkaf', 'kuxnya', 'кухня', 'yotoqxona', 'spalniy', 'спальня'];
const PRODUCTS = [
  ['Yotoqxona', /yotoqxona|спальн|spaln|krovat|кроват|кровать/i],
  ['Divan va kreslo', /divan|диван|kreslo|кресл|yumshoq/i],
  ['Oshxona', /kuxn|кухн|oshxona/i],
  ['Shkaf', /shkaf|шкаф|garderob|шифоньер/i],
  ['Stol va stul', /stol|стол|stul|стул/i],
  ['Mehmonxona / zal', /mehmonxona|zal|гостин|stenka|стенк/i],
  ['Bolalar mebeli', /bolalar|детск/i],
  ['Ofis mebeli', /ofis|офис/i],
  ['Matras', /matras|матрас/i],
];
const DAY = 864e5;
// mebelga aloqador sahifa/reklama
const FURN = /mebel|мебел|furniture|divan|диван|shkaf|шкаф|kuxn|кухн|krovat|кроват|yotoqxona|спальн|garnitur|гарнитур|kreslo|кресл|stol|стол|stul|стул|matras|матрас|interyer|интерьер/i;
const norm = (t) => String(t || '').toLowerCase().replace(/[^a-zа-яё0-9]+/gi, ' ').trim();

// Reklama maqsadi: Meta kampaniya maqsadini kutubxonada ko'rsatmaydi, shuning uchun havola va matndan taxmin qilinadi
function purposeOf(a) {
  const link = [...(a.ad_creative_link_captions || []), ...(a.ad_creative_link_titles || []), ...(a.ad_creative_link_descriptions || [])].join(' ').toLowerCase();
  const body = ((a.ad_creative_bodies || [])[0] || '').toLowerCase();
  const all = link + ' ' + body;
  if (/t\.me|telegram/.test(all)) return { key: 'chat', label: "Telegram'ga yozish (perepiska)" };
  if (/wa\.me|whatsapp/.test(all)) return { key: 'chat', label: "WhatsApp'ga yozish (perepiska)" };
  if (/m\.me|messenger/.test(link)) return { key: 'chat', label: "Messenger'ga yozish (perepiska)" };
  if (/ig\.me|direct|директ|yozing|напишите/.test(all)) return { key: 'chat', label: 'Instagram direct (perepiska)' };
  if (/instagram\.com|profil/.test(all)) return { key: 'visit', label: "Instagram profilga o'tish (posesheniya)" };
  if (/forma|anketa|заявк|raqamingizni|номер/.test(all)) return { key: 'lead', label: 'Lid (forma orqali raqam)' };
  const dom = link.match(/([a-z0-9-]+\.)+(uz|com|ru|net|org|shop|store)\b/);
  if (dom) return { key: 'site', label: `Saytga o'tish: ${dom[0]}` };
  return { key: 'video', label: "Video ko'rish / qamrov" };
}

export function makeSpy({ graphAll, API, token = '', ownPageIds = [] }) {
  const cache = new Map();
  const cached = async (key, ttl, fn) => {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.t < ttl) return hit.v;
    const v = await fn();
    cache.set(key, { t: Date.now(), v });
    return v;
  };

  const search = (params, pages = 2) => graphAll('ads_archive', {
    ad_reached_countries: JSON.stringify(['UZ']), ad_active_status: 'ACTIVE', ad_type: 'ALL',
    fields: FIELDS, limit: '200', ...params,
  }, pages);

  // sohadagi eng faol reklama beruvchilar (faol reklamalari soni bo'yicha)
  async function top() {
    return cached('top', 6 * 3600e3, async () => {
      const pages = new Map();
      for (const q of NICHE) {
        let ads = [];
        try { ads = await search({ search_terms: q, search_type: 'KEYWORD_UNORDERED' }, 3); } catch (e) { if (q === NICHE[0]) throw e; }
        for (const a of ads) {
          if (!a.page_id || ownPageIds.includes(String(a.page_id))) continue;
          const p = pages.get(a.page_id) || { pageId: String(a.page_id), name: a.page_name, ids: new Set(), furn: new Set(), oldest: Infinity };
          p.ids.add(a.id);
          if (FURN.test(((a.ad_creative_bodies || [])[0] || '') + ' ' + (a.ad_creative_link_titles || []).join(' '))) p.furn.add(a.id);
          const st = Date.parse(a.ad_delivery_start_time);
          if (st < p.oldest) p.oldest = st;
          pages.set(a.page_id, p);
        }
      }
      return [...pages.values()]
        // faqat mebel sotuvchilar: nomida mebel bor yoki reklamalarining yarmidan ko'pi mebel haqida
        .filter((p) => FURN.test(p.name || '') || (p.ids.size >= 2 && p.furn.size / p.ids.size >= 0.6))
        .map((p) => ({ pageId: p.pageId, name: p.name, activeAds: p.ids.size, runningDays: Number.isFinite(p.oldest) ? Math.round((Date.now() - p.oldest) / DAY) : null }))
        .sort((a, b) => b.activeAds - a.activeAds)
        .slice(0, 10);
    });
  }

  // bitta raqobatchining reklama analitikasi
  async function analyze({ pageId, name }) {
    const key = pageId ? 'p' + pageId : 'q' + name.toLowerCase();
    return cached(key, 3 * 3600e3, async () => {
      let ads;
      if (pageId) ads = await search({ search_page_ids: JSON.stringify([pageId]) }, 5);
      else {
        // nom bo'yicha: avval shu nomdagi sahifalarni topamiz, keyin ularning hamma reklamalarini olamiz
        const words = norm(name).split(' ').filter((w) => w.length > 1);
        const found = await search({ search_terms: name, search_type: 'KEYWORD_UNORDERED' }, 3);
        const ids = [...new Set(found.filter((a) => { const pn = norm(a.page_name); return words.every((w) => pn.includes(w)); }).map((a) => String(a.page_id)))].slice(0, 10);
        ads = ids.length ? await search({ search_page_ids: JSON.stringify(ids) }, 5) : found;
      }
      const now = Date.now();
      const list = ads.map((a) => {
        const st = Date.parse(a.ad_delivery_start_time);
        const text = (a.ad_creative_bodies || [])[0] || (a.ad_creative_link_titles || [])[0] || '';
        return { id: a.id, page: a.page_name, text: text.slice(0, 400), start: a.ad_delivery_start_time?.slice(0, 10) || null,
          days: Number.isFinite(st) ? Math.max(0, Math.round((now - st) / DAY)) : null,
          platforms: a.publisher_platforms || [], purpose: purposeOf(a), link: `https://www.facebook.com/ads/library/?id=${a.id}` };
      });
      const products = PRODUCTS.map(([label, re]) => ({ label, count: list.filter((x) => re.test(x.text)).length }))
        .filter((p) => p.count).sort((a, b) => b.count - a.count);
      const plat = {};
      for (const x of list) for (const p of x.platforms) plat[p] = (plat[p] || 0) + 1;
      const fresh = list.filter((x) => x.days != null && x.days <= 7).length;
      const long = list.filter((x) => x.days != null && x.days >= 30);
      const words = {};
      for (const x of list) for (const w of (x.text.toLowerCase().match(/[a-zа-яёʻ'ʼ]{4,}/giu) || [])) words[w] = (words[w] || 0) + 1;
      const STOP = new Set(['bilan', 'uchun', 'sizga', 'barcha', 'faqat', 'hozir', 'bizda', 'mebel', 'мебель', 'yoki', 'qilib', 'это', 'для', 'ваш', 'наш']);
      const hooks = Object.entries(words).filter(([w, n]) => n > 1 && !STOP.has(w)).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([w]) => w);
      return {
        name: list[0]?.page || name, pageId: pageId || null,
        activeAds: list.length, newThisWeek: fresh, longRunning: long.length,
        oldestDays: list.reduce((m, x) => Math.max(m, x.days || 0), 0),
        products, platforms: plat, hooks,
        // eng uzoq ishlayotganlari birinchi: uzoq ishlayotgan reklama odatda natija beradi
        purposes: Object.values(list.reduce((m, x) => { const k = x.purpose.label; m[k] = m[k] || { label: k, count: 0 }; m[k].count++; return m; }, {})).sort((a, b) => b.count - a.count),
        pages: [...new Set(list.map((x) => x.page))].slice(0, 6),
        ads: list.sort((a, b) => (b.days || 0) - (a.days || 0)),
        libraryLink: pageId ? `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=UZ&view_all_page_id=${pageId}&search_type=page`
          : `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=UZ&q=${encodeURIComponent(name)}&search_type=keyword_unordered`,
      };
    });
  }

  // reklama rasmi/videosi: API'ning rasmiy ko'rinish sahifasidan (render_ad) olinadi
  async function media(id) {
    if (!/^\d+$/.test(id)) throw Object.assign(new Error("Noto'g'ri ID"), { code: 400 });
    return cached('m' + id, 12 * 3600e3, async () => {
      const r = await fetch(`https://www.facebook.com/ads/archive/render_ad/?id=${id}&access_token=${encodeURIComponent(token)}`, { headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'uz,ru;q=0.8' } });
      const html = await r.text();
      const un = (u) => u && u.replace(/\\\//g, '/').replace(/&amp;/g, '&').replace(/\\u0025/g, '%');
      const pick = (re) => { const m = html.match(re); return m ? un(m[1]) : null; };
      const image = pick(/"video_preview_image_url":"(https:[^"]+)"/) || pick(/"original_image_url":"(https:[^"]+)"/) || pick(/"resized_image_url":"(https:[^"]+)"/)
        || pick(/<video[^>]+poster="(https:[^"]+)"/) || pick(/<img[^>]+src="(https:\/\/scontent[^"]+)"/);
      const video = pick(/"video_hd_url":"(https:[^"]+)"/) || pick(/"video_sd_url":"(https:[^"]+)"/) || pick(/<video[^>]+src="(https:[^"]+)"/);
      return { image, video };
    });
  }

  // kutubxona API ruxsati yo'q bo'lsa tushunarli xabar
  const wrap = (fn) => async (...a) => {
    try { return await fn(...a); } catch (e) {
      if (/ads\/library\/api|Application does not have permission|2332002|identity/i.test(e.message)) throw Object.assign(new Error("Reklama kutubxonasi ulanmagan: administrator ADLIB_ACCESS_TOKEN qo'shishi kerak"), { code: 503 });
      throw e;
    }
  };
  return { top: wrap(top), analyze: wrap(analyze), media };
}
