// Raqobatchilar: Meta reklama kutubxonasidan (ads_archive) O'zbekistondagi faol reklamalar.
// Meta tijorat reklamalarining byudjetini oshkor qilmaydi: o'rniga faollik ko'rsatkichlari beriladi.

const FIELDS = 'id,page_id,page_name,ad_creative_bodies,ad_creative_link_titles,ad_delivery_start_time,ad_snapshot_url,publisher_platforms';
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

export function makeSpy({ graphAll, API, ownPageIds = [] }) {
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
          const p = pages.get(a.page_id) || { pageId: String(a.page_id), name: a.page_name, ids: new Set(), oldest: Infinity };
          p.ids.add(a.id);
          const st = Date.parse(a.ad_delivery_start_time);
          if (st < p.oldest) p.oldest = st;
          pages.set(a.page_id, p);
        }
      }
      return [...pages.values()]
        .map((p) => ({ pageId: p.pageId, name: p.name, activeAds: p.ids.size, runningDays: Number.isFinite(p.oldest) ? Math.round((Date.now() - p.oldest) / DAY) : null }))
        .sort((a, b) => b.activeAds - a.activeAds)
        .slice(0, 10);
    });
  }

  // bitta raqobatchining reklama analitikasi
  async function analyze({ pageId, name }) {
    const key = pageId ? 'p' + pageId : 'q' + name.toLowerCase();
    return cached(key, 3 * 3600e3, async () => {
      const ads = pageId ? await search({ search_page_ids: JSON.stringify([pageId]) })
        : (await search({ search_terms: name, search_type: 'KEYWORD_EXACT_PHRASE' }));
      const now = Date.now();
      const list = ads.map((a) => {
        const st = Date.parse(a.ad_delivery_start_time);
        const text = (a.ad_creative_bodies || [])[0] || (a.ad_creative_link_titles || [])[0] || '';
        return { id: a.id, page: a.page_name, text: text.slice(0, 400), start: a.ad_delivery_start_time?.slice(0, 10) || null,
          days: Number.isFinite(st) ? Math.max(0, Math.round((now - st) / DAY)) : null,
          platforms: a.publisher_platforms || [], link: a.ad_snapshot_url || `https://www.facebook.com/ads/library/?id=${a.id}` };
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
        ads: list.sort((a, b) => (b.days || 0) - (a.days || 0)).slice(0, 24),
        libraryLink: pageId ? `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=UZ&view_all_page_id=${pageId}&search_type=page`
          : `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=UZ&q=${encodeURIComponent(name)}&search_type=keyword_unordered`,
      };
    });
  }

  // kutubxona API ruxsati yo'q bo'lsa tushunarli xabar
  const wrap = (fn) => async (...a) => {
    try { return await fn(...a); } catch (e) {
      if (/ads\/library\/api|Application does not have permission|2332002|identity/i.test(e.message)) throw Object.assign(new Error("Reklama kutubxonasi ulanmagan: administrator ADLIB_ACCESS_TOKEN qo'shishi kerak"), { code: 503 });
      throw e;
    }
  };
  return { top: wrap(top), analyze: wrap(analyze) };
}
