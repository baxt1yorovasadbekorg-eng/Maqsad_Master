// Sayt ichidan target yoqish: video + matn + kunlik byudjet -> yangi kompaniya/guruh/reklama.
// Auditoriya, maqsad, sahifa va Instagram akkaunt tanlangan mavjud guruhdan (shablon) nusxalanadi.
// Faqat LAUNCH_ENABLED=1 bo'lgan saytda ishlaydi.

export const LAUNCH_ENABLED = process.env.LAUNCH_ENABLED === '1';
const MAX_BUDGET = Number(process.env.LAUNCH_MAX_BUDGET || 100); // USD, xatolikdan himoya
export const MAX_VIDEO_BYTES = 300 * 1024 * 1024;

const DEST_LABEL = {
  INSTAGRAM_DIRECT: 'Instagram Direct (yozishma)',
  MESSENGER: 'Messenger (yozishma)',
  WHATSAPP: 'WhatsApp (yozishma)',
  INSTAGRAM_PROFILE: "Instagram profilga o'tish",
  WEBSITE: 'Saytga o\'tish',
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const err = (msg, code = 400) => Object.assign(new Error(msg), { code });

export function makeLaunch({ graph, API: BASE, ACCOUNT }) {
  // instagram_user_id maydoni yangi API versiyalarida bor
  const API = BASE.replace(/v\d+\.\d+$/, 'v24.0');
  const post = (path, body) => graph(`${API}/${path}`, { method: 'POST', body: new URLSearchParams(
    Object.fromEntries(Object.entries(body).filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v) : String(v)])),
  ) });
  const get = (path, fields) => graph(`${API}/${path}?fields=${encodeURIComponent(fields)}`);

  // Shablon bo'la oladigan guruhlar: hozir yoqilgan guruhlar
  async function templates() {
    const j = await graph(`${API}/act_${ACCOUNT}/adsets?fields=id,name,destination_type,optimization_goal,campaign{id,name,objective,daily_budget}&effective_status=${encodeURIComponent('["ACTIVE"]')}&limit=100`);
    return (j.data || []).map((s) => ({
      id: s.id,
      label: `${s.campaign?.name || '—'} → ${s.name}`,
      destination: DEST_LABEL[s.destination_type] || s.destination_type || s.optimization_goal,
    }));
  }

  // 1) videoni Meta'ga yuklash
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

  // 2) video tayyorligi va muqova rasmi
  async function videoStatus(videoId) {
    const v = await get(videoId, 'status,picture');
    const st = v.status?.video_status || 'processing';
    let thumb = null;
    if (st === 'ready') {
      const t = await graph(`${API}/${videoId}/thumbnails`).catch(() => ({ data: [] }));
      thumb = (t.data || []).find((x) => x.is_preferred)?.uri || t.data?.[0]?.uri || v.picture || null;
    }
    return { status: st, thumb, error: st === 'error' ? (v.status?.processing_progress ?? 'Video qayta ishlanmadi') : null };
  }

  function buildSpec(tpl, videoId, message, thumb) {
    const cta = tpl.call_to_action_type;
    const oss = tpl.object_story_spec;
    const ctaObj = oss?.video_data?.call_to_action || oss?.link_data?.call_to_action
      || (cta === 'INSTAGRAM_MESSAGE' ? { type: cta, value: { app_destination: 'INSTAGRAM_DIRECT' } }
        : cta === 'MESSAGE_PAGE' ? { type: cta, value: { app_destination: 'MESSENGER' } }
          : cta === 'WHATSAPP_MESSAGE' ? { type: cta, value: { app_destination: 'WHATSAPP' } }
            : cta ? { type: cta } : undefined);
    const spec = {
      page_id: oss?.page_id || tpl.page_id || tpl.actor_id,
      video_data: { video_id: videoId, message, image_url: thumb, ...(ctaObj ? { call_to_action: ctaObj } : {}) },
    };
    const ig = oss?.instagram_user_id || tpl.instagram_user_id;
    if (ig) spec.instagram_user_id = ig;
    if (!spec.page_id) throw err('Shablon reklamadan Facebook sahifa topilmadi', 422);
    return spec;
  }

  // 3) kompaniya + guruh + kreativ + reklama
  async function launch({ templateAdsetId, videoId, text, title, dailyBudget }) {
    const budget = Number(dailyBudget);
    if (!/^\d+$/.test(String(templateAdsetId))) throw err('Shablon guruh tanlanmagan');
    if (!/^\d+$/.test(String(videoId))) throw err('Video yuklanmagan');
    if (!text || !String(text).trim()) throw err('Reklama matnini kiriting');
    if (!(budget >= 1)) throw err('Kunlik byudjet kamida 1$ bo\'lishi kerak');
    if (budget > MAX_BUDGET) throw err(`Kunlik byudjet ${MAX_BUDGET}$ dan oshmasin`);

    const tplSet = await get(templateAdsetId, 'account_id,name,campaign_id,optimization_goal,billing_event,destination_type,targeting,promoted_object,attribution_spec');
    if (String(tplSet.account_id) !== ACCOUNT) throw err('Shablon guruh bu kabinetga tegishli emas', 403);
    const tplCamp = await get(tplSet.campaign_id, 'objective,special_ad_categories,buying_type');
    const ads = await graph(`${API}/${templateAdsetId}/ads?fields=creative{id}&limit=5`);
    const tplCreativeId = ads.data?.[0]?.creative?.id;
    if (!tplCreativeId) throw err('Shablon guruhda reklama topilmadi', 422);
    const tplCreative = await get(tplCreativeId, 'object_story_spec,call_to_action_type,instagram_user_id,actor_id');

    const vs = await videoStatus(videoId);
    if (vs.status !== 'ready') throw err('Video hali tayyor emas, biroz kuting', 409);

    const date = new Date().toISOString().slice(0, 10);
    const name = `${(title || 'Hisobotchi').trim().slice(0, 60)} - ${date}`;
    const created = {};
    try {
      const camp = await post(`act_${ACCOUNT}/campaigns`, {
        name: `HISOBOTCHI - ${name}`,
        objective: tplCamp.objective,
        status: 'ACTIVE',
        special_ad_categories: tplCamp.special_ad_categories || [],
        daily_budget: Math.round(budget * 100),
        bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
      });
      created.campaignId = camp.id;

      const promoted = tplSet.promoted_object && Object.values(tplSet.promoted_object).some((v) => v) ? tplSet.promoted_object : undefined;
      const set = await post(`act_${ACCOUNT}/adsets`, {
        name: `${tplSet.name} - ${date}`,
        campaign_id: camp.id,
        status: 'ACTIVE',
        optimization_goal: tplSet.optimization_goal,
        billing_event: tplSet.billing_event,
        destination_type: tplSet.destination_type,
        targeting: tplSet.targeting,
        promoted_object: promoted,
        attribution_spec: tplSet.attribution_spec,
      });
      created.adsetId = set.id;

      const creative = await post(`act_${ACCOUNT}/adcreatives`, {
        name: `HISOBOTCHI - ${name}`,
        object_story_spec: buildSpec(tplCreative, videoId, String(text).trim(), vs.thumb),
      });
      created.creativeId = creative.id;

      const ad = await post(`act_${ACCOUNT}/ads`, {
        name,
        adset_id: set.id,
        creative: { creative_id: creative.id },
        status: 'ACTIVE',
      });
      created.adId = ad.id;
      return created;
    } catch (e) {
      // yarim yo'lda xato bo'lsa, ochilgan kompaniyani o'chiramiz: pul sarflanmasin
      if (created.campaignId) await post(created.campaignId, { status: 'DELETED' }).catch(() => {});
      throw err(`Facebook rad etdi: ${e.message}`, 422);
    }
  }

  return { templates, uploadVideo, videoStatus, launch };
}
