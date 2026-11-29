'use strict';
// Max tarifi: AI tavsiyalar va raqobatchilar. Ruxsat yo'q bo'lsa server ma'lumot bermaydi, bu yerda faqat qulf ko'rsatiladi.
(() => {
  const aiBox = document.getElementById('ai');
  const spyBox = document.getElementById('spy');
  const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const KIND = { stop: ['⛔', "O'chirish"], scale: ['🚀', 'Oshirish'], budget: ['💸', 'Byudjet'], watch: ['👀', 'Tekshirish'], idea: ['💡', "G'oya"] };
  const lock = (title, text) => `<div class="f-lock"><div><h2>🔒 ${title}</h2><p class="muted">${text}</p></div><a class="btn" href="#tariffs">Tariflarni ko'rish</a></div>`;
  let api = null; let me = null; let aiLoaded = false; let spyLoaded = false;

  window.showInsights = (m, a) => {
    me = m; api = a;
    if (!me) { aiBox.hidden = true; spyBox.hidden = true; return; }
    if (!me.perms.ai) { aiBox.innerHTML = lock('AI tavsiyalar', "Qaysi videoni o'chirish, qaysi biriga byudjet qo'shish kerakligini har kuni aytib turadi. Max tarifida."); aiBox.hidden = false; aiLoaded = false; }
    else if (!aiLoaded) loadAi();
    if (!me.perms.spy) { spyBox.innerHTML = lock('Raqobatchilar', "Raqobatchilarning hozir ishlayotgan reklamalarini bir bosishda ko'ring. Max tarifida."); spyBox.hidden = false; spyLoaded = false; }
    else if (!spyLoaded) loadSpy();
  };

  async function loadAi(fresh) {
    aiBox.hidden = false;
    aiBox.innerHTML = '<div class="f-head"><div><h2>AI tavsiyalar</h2><p class="muted sm">Tahlil qilinmoqda…</p></div></div>';
    try {
      const d = await api('/api/ai' + (fresh ? '?refresh=1' : ''));
      aiLoaded = true;
      aiBox.innerHTML = `<div class="f-head"><div><h2>AI tavsiyalar</h2><p class="muted sm">Oxirgi 7 kun · ${e(d.period?.since)} – ${e(d.period?.until)}</p></div>
        <div class="row-gap"><span class="pill">Max tarifi</span><button class="btn white sm" id="aiRefresh" type="button">Yangilash</button></div></div>
        <p class="ai-sum">${e(d.summary)}</p>
        ${d.items.length ? `<div class="ai-list">${d.items.map((x) => {
          const [ico, tag] = KIND[x.kind] || ['•', ''];
          return `<article class="ai-item k-${e(x.kind)}">
            ${x.thumb ? `<img src="${e(x.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<div class="ai-ico">${ico}</div>`}
            <div class="ai-body"><div class="ai-top"><span class="ai-tag">${ico} ${tag}</span><small class="muted">${e(x.campaign)}${x.group && x.group !== x.campaign ? ' · ' + e(x.group) : ''}</small></div>
              <b>${e(x.title)}</b><div class="ai-name">${e(x.name)}</div><p>${e(x.text)}</p>
              ${x.kind === 'stop' && x.adId && me.perms.pause ? `<button class="btn ghost sm" data-act="pause" data-id="${e(x.adId)}">Videoni o'chirish</button>` : ''}
            </div></article>`;
        }).join('')}</div>` : ''}
        <p class="muted sm">Tavsiyalar kabinetingizning haqiqiy raqamlaridan hisoblanadi. Facebookda hech narsa o'zi o'zgarmaydi: har bir amalni siz tasdiqlaysiz.</p>`;
    } catch (err) { aiBox.innerHTML = `<div class="f-head"><div><h2>AI tavsiyalar</h2><p class="muted sm">${e(err.message)}</p></div></div>`; }
  }

  async function loadSpy() {
    spyBox.hidden = false;
    try { draw((await api('/api/competitors')).list); spyLoaded = true; }
    catch (err) { spyBox.innerHTML = `<h2>Raqobatchilar</h2><p class="muted">${e(err.message)}</p>`; }
  }
  function draw(list) {
    spyBox.innerHTML = `<div class="f-head"><div><h2>Raqobatchilar</h2><p class="muted sm">Raqobatchilarning hozir ishlayotgan reklamalari Meta reklama kutubxonasida ochiladi (O'zbekiston bo'yicha).</p></div><span class="pill">Max tarifi</span></div>
      <form id="spyForm" class="spy-form">
        <input name="name" placeholder="Nomi, masalan: Mebel Lux" maxlength="80" required>
        <input name="page" placeholder="Kutubxona havolasi yoki sahifa ID (ixtiyoriy)">
        <input name="note" placeholder="Izoh (ixtiyoriy)" maxlength="200">
        <button class="btn" type="submit">Qo'shish</button>
      </form>
      ${list.length ? `<div class="spy-list">${list.map((c) => `<div class="spy-row">
        <div><b>${e(c.name)}</b>${c.note ? `<small class="muted">${e(c.note)}</small>` : ''}<small class="muted">${c.pageId ? 'Sahifa bo\'yicha' : "Nomi bo'yicha qidiruv"}</small></div>
        <div class="row-gap"><a class="btn sm" href="${e(c.link)}" target="_blank" rel="noopener">Reklamalarini ko'rish ↗</a><button class="btn ghost sm" data-spy-del="${e(c.id)}" type="button" aria-label="O'chirish">✕</button></div></div>`).join('')}</div>`
        : '<p class="muted">Hali raqobatchi qo\'shilmagan. Nomini yozing: keyin bir bosishda ularning barcha faol reklamalarini ko\'rasiz.</p>'}
      <p class="muted sm">Aniqroq natija uchun: kutubxonada raqobatchi sahifasini toping va manzil satridagi havolani "Kutubxona havolasi" maydoniga qo'ying.</p>`;
  }
  document.addEventListener('submit', async (ev) => {
    if (ev.target.id !== 'spyForm') return;
    ev.preventDefault();
    const f = new FormData(ev.target);
    try {
      const r = await api('/api/competitors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(Object.fromEntries(f)) });
      draw(r.list);
    } catch (err) { window.toast?.(err.message); }
  });
  document.addEventListener('click', async (ev) => {
    if (ev.target.id === 'aiRefresh') return loadAi(true);
    const del = ev.target.closest('[data-spy-del]');
    if (!del) return;
    try { draw((await api('/api/competitors?id=' + encodeURIComponent(del.dataset.spyDel), { method: 'DELETE' })).list); }
    catch (err) { window.toast?.(err.message); }
  });
})();
