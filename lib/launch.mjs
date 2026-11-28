// Sayt ichidan target yoqish (Uyum uslubi):
// maqsad (perepiska / posesheniya) -> shu maqsaddagi yoqilgan kompaniya ->
// video uning hozir yoqilgan BARCHA guruhlariga yangi reklama bo'lib qo'shiladi ->
// kompaniyaning kunlik byudjeti (CBO) kiritilgan summaga oshiriladi.
// Yangi kompaniya yoki guruh ochilmaydi. Faqat LAUNCH_ENABLED=1 bo'lgan saytda ishlaydi.

export const LAUNCH_ENABLED = process.env.LAUNCH_ENABLED === '1';
const MAX_ADD = Number(process.env.LAUNCH_MAX_BUDGET || 100); // bir martada qo'shiladigan eng ko'p summa, USD
export const MAX_VIDEO_BYTES = 300 * 1024 * 1024;

const MESSAGING = new Set(['INSTAGRAM_DIRECT', 'MESSENGER', 'WHATSAPP', 'MESSAGING_INSTAGRAM_DIRECT_MESSENGER', 'MESSAGING_MESSENGER_WHATSAPP', 'MESSAGING_INSTAGRAM_DIRECT_WHATSAPP', 'MESSAGING_INSTAGRAM_DIRECT_MESSENGER_WHATSAPP']);
const goalOf = (s) => (MESSAGING.has(s.destination_type) || /CONVERSATION|REPLIES/.test(s.optimization_goal || '') ? 'perepiska' : 'posesheniya');

const err = (msg, code = 400) => Object.assign(new Error(msg), { code });

export function makeLaunch({ graph, API: BASE, ACCOUNT }) {
  // instagram_user_id maydoni yangi API versiyalarida bor
  const API = BASE.replace(/v\d+\.\d+$/, 'v24.0');
  const post = (path, body) => graph(`${API}/${path}`, { method: 'POST', body: new URLSearchParams(
    Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)])),
  ) });
  const get = (path, fields) => graph(`${API}/${path}?fields=${encodeURIComponent(fields)}`);
  const ACTIVE = encodeURIComponent('["ACTIVE"]');

  // Maqsadlar: har biri uchun hozir yoqilgan CBO kompaniyalar va ularning yoqilgan guruhlari
  async function templates() {
    const j = await graph(`${API}/act_${ACCOUNT}/adsets?fields=id,name,destination_type,optimization_goal,campaign{id,name,daily_budget,effective_status}&effective_status=${ACTIVE}&limit=200`);
    const camps = new Map();
    for (const s of j.data || []) {
      const c = s.campaign; if (!c || c.effective_status !== 'ACTIVE') continue;
      if (!camps.has(c.id)) camps.set(c.id, { id: c.id, name: c.name, dailyBudget: c.daily_budget ? Number(c.daily_budget) / 100 : null, goal: goalOf(s), adsets: [] });
      camps.get(c.id).adsets.push({ id: s.id, name: s.name });
    }
    const list = [...camps.values()];
    return {
      perepiska: list.filter((c) => c.goal === 'perepiska'),
      posesheniya: list.filter((c) => c.goal === 'posesheniya'),
    };
  }

  async function uploadVideo(bytes, fileName) {
    if (!bytes.byteLength) throw err('Video fayl bo\'sh');
    if (bytes.byteLength > MAX_VIDEO_BYTES) throw err('Video 300 MB dan katta');
    const fd = new FormData();
    fd.append('source', new Blob([bytes]), fileName || 'video.mp4');
    fd.append('name', fileName || 'Hisobotchi video');
    const j = await graph(`${API}/act_${ACCOUNT}/advideos`, { method: 'POST', body: fd });
    if (!j.id) throw err('Video yuklanmadi', 502);
    return j.id;
  }

  async function videoStatus(videoId) {
    const v = await get(videoId, 'status,picture');
    const st = v.status?.video_status || 'processing';
    let thumb = null;
    if (st === 'ready') {
      const t = await graph(`${API}/${videoId}/thumbnails`).catch(() => ({ data: [] }));
      thumb = (t.data || []).find((x) => x.is_preferred)?.uri || t.data?.[0]?.uri || v.picture || null;
    }
    return { status: st, thumb };
  }

  // "Profilga o'tish" tugmasi Instagram profil manzilini talab qiladi
  async function instagramUrl(igId) {
    if (process.env.INSTAGRAM_PROFILE_URL) return process.env.INSTAGRAM_PROFILE_URL;
    if (igId) {
      const r = await graph(`${API}/${igId}?fields=username`).catch(() => null);
      if (r?.username) return `https://www.instagram.com/${r.username}/`;
    }
    throw err("Instagram profil manzili topilmadi. Railway'da INSTAGRAM_PROFILE_URL o'zgaruvchisini qo'shing (masalan https://www.instagram.com/uyum_mebel/)", 422);
  }

  async function buildSpec(tpl, videoId, message, thumb) {
    const cta = tpl.call_to_action_type;
    const oss = tpl.object_story_spec;
    const igId = oss?.instagram_user_id || tpl.instagram_user_id;
    let ctaObj = oss?.video_data?.call_to_action || oss?.link_data?.call_to_action;
    if (!ctaObj && cta) {
      if (cta === 'INSTAGRAM_MESSAGE') ctaObj = { type: cta, value: { app_destination: 'INSTAGRAM_DIRECT' } };
      else if (cta === 'MESSAGE_PAGE') ctaObj = { type: cta, value: { app_destination: 'MESSENGER' } };
      else if (cta === 'WHATSAPP_MESSAGE') ctaObj = { type: cta, value: { app_destination: 'WHATSAPP' } };
      else if (cta === 'VIEW_INSTAGRAM_PROFILE') ctaObj = { type: cta, value: { link: await instagramUrl(igId) } };
      else ctaObj = { type: cta };
    }
    const spec = {
      page_id: oss?.page_id || tpl.page_id || tpl.actor_id,
      video_data: { video_id: videoId, message, image_url: thumb, ...(ctaObj ? { call_to_action: ctaObj } : {}) },
    };
    const ig = oss?.instagram_user_id || tpl.instagram_user_id;
    if (ig) spec.instagram_user_id = ig;
    if (!spec.page_id) throw err('Mavjud reklamadan Facebook sahifa topilmadi', 422);
    return spec;
  }

  // dryRun: reklama PAUZADA yaratiladi va darhol o'chiriladi, byudjetga tegilmaydi (pul sarflanmaydi)
  async function launch({ campaignId, videoId, text, title, addBudget, dryRun = false }) {
    const add = Number(addBudget);
    if (!/^\d+$/.test(String(campaignId))) throw err('Kompaniya tanlanmagan');
    if (!/^\d+$/.test(String(videoId))) throw err('Video yuklanmagan');
    if (!text || !String(text).trim()) throw err('Reklama matnini kiriting');
    if (!(add >= 0)) throw err("Byudjet summasi noto'g'ri");
    if (add > MAX_ADD) throw err(`Bir martada ${MAX_ADD}$ dan ko'p qo'shib bo'lmaydi`);

    const camp = await get(campaignId, 'account_id,name,daily_budget,effective_status');
    if (String(camp.account_id) !== ACCOUNT) throw err('Kompaniya bu kabinetga tegishli emas', 403);
    if (camp.effective_status !== 'ACTIVE') throw err('Kompaniya hozir yoqilmagan', 409);
    if (add > 0 && !camp.daily_budget) throw err("Bu kompaniyada kunlik byudjet kompaniya darajasida emas (CBO emas)", 422);

    const sets = (await graph(`${API}/${campaignId}/adsets?fields=id,name&effective_status=${ACTIVE}&limit=50`)).data || [];
    if (!sets.length) throw err('Kompaniyada yoqilgan guruh yo\'q', 409);

    // kreativ shabloni: shu kompaniyaning yoqilgan reklamasi (sahifa, Instagram, tugma)
    const ads = await graph(`${API}/${campaignId}/ads?fields=creative{id}&effective_status=${ACTIVE}&limit=5`);
    const tplCreativeId = ads.data?.[0]?.creative?.id;
    if (!tplCreativeId) throw err('Kompaniyada namuna reklama topilmadi', 422);
    const tpl = await get(tplCreativeId, 'object_story_spec,call_to_action_type,instagram_user_id,actor_id');

    const vs = await videoStatus(videoId);
    if (vs.status !== 'ready') throw err('Video hali tayyor emas, biroz kuting', 409);

    const date = new Date().toISOString().slice(0, 10);
    const name = (title || '').trim().slice(0, 80) || `Hisobotchi video ${date}`;
    const createdAds = [];
    try {
      const creative = await post(`act_${ACCOUNT}/adcreatives`, {
        name: `HISOBOTCHI - ${name}`,
        object_story_spec: await buildSpec(tpl, videoId, String(text).trim(), vs.thumb),
      });
      for (const s of sets) {
        const ad = await post(`act_${ACCOUNT}/ads`, { name: dryRun ? `SINOV - ${name}` : name, adset_id: s.id, creative: { creative_id: creative.id }, status: dryRun ? 'PAUSED' : 'ACTIVE' });
        createdAds.push({ id: ad.id, adsetName: s.name });
      }
      const oldBudget = Number(camp.daily_budget || 0) / 100;
      if (dryRun) {
        for (const a of createdAds) await post(a.id, { status: 'DELETED' }).catch(() => {});
        return { campaign: camp.name, ads: createdAds, oldBudget, newBudget: oldBudget, dryRun: true };
      }
      let newBudget = oldBudget;
      if (add > 0) {
        newBudget = oldBudget + add;
        await post(campaignId, { daily_budget: Math.round(newBudget * 100) });
      }
      return { campaign: camp.name, ads: createdAds, oldBudget, newBudget };
    } catch (e) {
      // yarim yo'lda xato: qo'shilgan reklamalarni o'chiramiz, byudjet o'zgarmaydi
      for (const a of createdAds) await post(a.id, { status: 'DELETED' }).catch(() => {});
      throw err(`Facebook rad etdi: ${e.message}`, 422);
    }
  }

  return { templates, uploadVideo, videoStatus, launch };
}
