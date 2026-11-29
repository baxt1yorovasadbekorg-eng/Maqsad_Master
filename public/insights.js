'use strict';
// Max tarifi: baxtiyorov.ai (jonli AI yordamchi) va raqobatchilar analitikasi.
(() => {
  const aiBox = document.getElementById('ai');
  const spyBox = document.getElementById('spy');
  const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const lock = (title, text) => `<div class="f-lock"><div><h2>🔒 ${title}</h2><p class="muted">${text}</p></div><a class="btn" href="#tariffs">Tariflarni ko'rish</a></div>`;
  const PLAT = { facebook: 'Facebook', instagram: 'Instagram', messenger: 'Messenger', audience_network: 'Audience Network', threads: 'Threads' };
  let api = null; let me = null; let chatReady = false; let spyReady = false;
  let history = [];
  try { history = JSON.parse(sessionStorage.getItem('aiChat')) || []; } catch {}
  const keep = () => { try { sessionStorage.setItem('aiChat', JSON.stringify(history.slice(-30))); } catch {} };

  window.showInsights = (m, a) => {
    me = m; api = a;
    if (!me) { aiBox.hidden = true; spyBox.hidden = true; return; }
    aiBox.hidden = true; // AI yordamchi hozircha o'chirilgan
    if (false) { aiBox.innerHTML = lock('baxtiyorov.ai', 'Reklamangiz bo\'yicha istalgan savolga jonli javob beradigan AI yordamchi. Max tarifida.'); aiBox.hidden = false; chatReady = false; }
    else if (!chatReady) drawChat();
    if (!me.perms.spy) { spyBox.innerHTML = lock('Raqobatchilar analitikasi', "Mebel sohasidagi eng katta raqobatchilar: qaysi mahsulotga, qanday reklama berayapti. Max tarifida."); spyBox.hidden = false; spyReady = false; }
    else if (!spyReady) loadSpy();
  };

  // ---------- baxtiyorov.ai ----------
  const SUGGEST = ['Kecha reklama qanday ishladi?', "Qaysi video eng yaxshi natija beryapti?", "Perepiska narxini qanday arzonlashtirsam bo'ladi?", 'Comfort mebel qanday reklama berayapti?'];
  const fmt = (t) => e(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>');
  function drawChat() {
    chatReady = true; aiBox.hidden = false;
    aiBox.innerHTML = `<div class="f-head"><div class="ai-brand"><span class="ai-logo">b.ai</span><div><h2>baxtiyorov.ai</h2><p class="muted sm">Reklamangiz bo'yicha istalgan savol bering: javob kabinetingizning jonli ma'lumotidan.</p></div></div>
      <div class="row-gap"><span class="pill">Max tarifi</span><button class="btn white sm" id="aiClear" type="button">Yangi suhbat</button></div></div>
      <div class="chat" id="chatLog" aria-live="polite"></div>
      <div class="chips" id="chatChips">${SUGGEST.map((s) => `<button type="button" class="chip">${e(s)}</button>`).join('')}</div>
      <form class="chat-form" id="chatForm"><textarea id="chatIn" rows="1" maxlength="2000" placeholder="Savolingizni yozing…" required></textarea><button class="btn" type="submit" id="chatSend">Yuborish</button></form>
      <p class="muted sm">baxtiyorov.ai Facebookda hech narsani o'zgartirmaydi. U faqat maslahat beradi, amallarni o'zingiz bajarasiz.</p>`;
    renderLog();
  }
  function renderLog(pending) {
    const log = aiBox.querySelector('#chatLog');
    if (!log) return;
    log.innerHTML = (history.length ? history : [{ role: 'assistant', content: "Salom! Men baxtiyorov.ai. Reklama natijalari, videolar, byudjet yoki raqobatchilar haqida so'rang." }])
      .map((m) => `<div class="msg ${m.role === 'user' ? 'me' : 'bot'}">${fmt(m.content)}</div>`).join('')
      + (pending ? '<div class="msg bot typing"><i></i><i></i><i></i></div>' : '');
    log.scrollTop = log.scrollHeight;
    aiBox.querySelector('#chatChips').hidden = history.length > 0;
  }
  async function ask(q) {
    q = q.trim(); if (!q) return;
    history.push({ role: 'user', content: q }); keep(); renderLog(true);
    const btn = aiBox.querySelector('#chatSend'); btn.disabled = true;
    try {
      const r = await api('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: history }) });
      history.push({ role: 'assistant', content: r.text });
    } catch (err) { history.push({ role: 'assistant', content: '⚠️ ' + err.message }); }
    keep(); renderLog(); btn.disabled = false;
  }

  // ---------- raqobatchilar ----------
  async function loadSpy() {
    spyReady = true; spyBox.hidden = false;
    spyBox.innerHTML = `<div class="f-head"><div><h2>Raqobatchilar analitikasi</h2><p class="muted sm">Mebel sohasida O'zbekistonda hozir eng ko'p reklama berayotganlar (Meta reklama kutubxonasidan).</p></div><span class="pill">Max tarifi</span></div>
      <form class="spy-search" id="spySearch"><input name="name" placeholder="Raqobatchi nomi, masalan: Comfort mebel" maxlength="80" required><button class="btn" type="submit">Analitika</button></form>
      <div id="spyTop" class="spy-grid"><p class="muted">Raqobatchilar qidirilmoqda…</p></div>`;
    try {
      const { list } = await api('/api/spy/top');
      spyBox.querySelector('#spyTop').innerHTML = list.length ? list.map((c, i) => `<article class="spy-card">
        <div class="spy-rank">${i + 1}</div><div class="spy-main"><b>${e(c.name)}</b>
        <small class="muted">${c.activeAds} ta faol reklama${c.runningDays != null ? ` · ${c.runningDays} kundan beri` : ''}</small></div>
        <button class="btn sm" type="button" data-spy-page="${e(c.pageId)}" data-spy-name="${e(c.name)}">Reklama analitikasi</button></article>`).join('')
        : '<p class="muted">Hozircha faol raqobatchi topilmadi.</p>';
    } catch (err) { spyBox.querySelector('#spyTop').innerHTML = `<p class="muted">${e(err.message)}</p>`; }
  }

  const dlg = document.createElement('dialog');
  dlg.className = 'spy-dlg';
  document.body.appendChild(dlg);
  let current = []; let shown = 0;
  const STEP = 24;
  function adCard(a) {
    return `<article class="spy-ad"><div class="spy-thumb" data-media="${e(a.id)}"><span class="muted sm">Rasm yuklanmoqda…</span></div>
      <div class="spy-ad-top"><span class="pill">${a.days != null ? a.days + ' kun' : '—'}</span><span class="pill p-${e(a.purpose.key)}">${e(a.purpose.label)}</span></div>
      <small class="muted">${e(a.page)} · ${e(a.start || '')}${a.platforms.length ? ' · ' + a.platforms.map((p) => PLAT[p] || p).join(', ') : ''}</small>
      <p>${a.text ? e(a.text) : '<span class="muted">Matnsiz (faqat video yoki rasm)</span>'}</p>
      <a class="btn white sm" href="${e(a.link)}" target="_blank" rel="noopener">Kutubxonada ko'rish ↗</a></article>`;
  }
  function more() {
    const box = dlg.querySelector('#spyAds'); if (!box) return;
    const part = current.slice(shown, shown + STEP); shown += part.length;
    box.insertAdjacentHTML('beforeend', part.map(adCard).join('') || (shown ? '' : '<p class="muted">Faol reklama topilmadi.</p>'));
    dlg.querySelector('#spyMore').hidden = shown >= current.length;
    loadMedia(part.map((a) => a.id));
  }
  // rasmlar ketma-ket, 4 tadan yuklanadi
  async function loadMedia(ids) {
    for (let i = 0; i < ids.length; i += 4) {
      await Promise.all(ids.slice(i, i + 4).map(async (id) => {
        const el = dlg.querySelector(`[data-media="${id}"]`); if (!el) return;
        try {
          const m = await api('/api/spy/media/' + id);
          if (m.image) {
            el.innerHTML = `<img src="/api/img?u=${encodeURIComponent(m.image)}" alt="" loading="lazy">${m.video ? '<span class="play"></span>' : ''}`;
            if (m.video) { el.dataset.video = m.video; el.classList.add('has-video'); el.setAttribute('role', 'button'); el.setAttribute('aria-label', "Videoni ko'rish"); }
          } else el.innerHTML = '<span class="muted sm">Rasm topilmadi</span>';
        } catch { el.innerHTML = '<span class="muted sm">Rasm olinmadi</span>'; }
      }));
    }
  }
  async function openSpy(page, name) {
    dlg.innerHTML = `<div class="spy-dlg-head"><h2>${e(name)}</h2><button class="btn ghost sm" type="button" data-close>✕</button></div><p class="muted">Reklamalar yuklanmoqda…</p>`;
    dlg.showModal();
    try {
      const d = await api('/api/spy/analyze?' + new URLSearchParams(page ? { page } : { name }));
      const plats = Object.entries(d.platforms).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${PLAT[k] || k} ${v}`).join(' · ');
      dlg.innerHTML = `<div class="spy-dlg-head"><div><h2>${e(d.name)}</h2><p class="muted sm">Reklama analitikasi · O'zbekiston · faol reklamalar</p></div><button class="btn ghost sm" type="button" data-close>✕</button></div>
        <div class="spy-kpis">
          <div><small>Faol reklamalar</small><b>${d.activeAds}</b></div>
          <div><small>Shu hafta yangi</small><b>${d.newThisWeek}</b></div>
          <div><small>30 kundan ko'p ishlayotgan</small><b>${d.longRunning}</b></div>
          <div><small>Eng uzoq ishlayotgani</small><b>${d.oldestDays} kun</b></div>
        </div>
        ${d.products.length ? `<h3>Qaysi mahsulotga reklama berayapti</h3><div class="spy-bars">${d.products.map((p) => `<div><span>${e(p.label)}</span><i style="width:${Math.max(8, (p.count / d.products[0].count) * 100)}%"></i><b>${p.count}</b></div>`).join('')}</div>` : ''}
        ${plats ? `<p class="sm"><b>Platformalar:</b> ${e(plats)}</p>` : ''}
        ${d.hooks.length ? `<p class="sm"><b>Ko'p ishlatadigan so'zlari:</b> ${d.hooks.map(e).join(', ')}</p>` : ''}
        <p class="note sm">Byudjet: Meta tijorat reklamalarining byudjetini hech kimga ko'rsatmaydi. Faollikni reklamalar soni va ishlash muddatidan baholang: 30 kundan ko'p ishlayotgan reklama odatda natija beradi, shuning uchun uni to'xtatishmaydi.</p>
        ${d.purposes.length ? `<h3>Reklama maqsadi</h3><div class="spy-bars">${d.purposes.map((p) => `<div><span>${e(p.label)}</span><i style="width:${Math.max(8, (p.count / d.purposes[0].count) * 100)}%"></i><b>${p.count}</b></div>`).join('')}</div>
          <p class="muted sm">Meta kampaniya maqsadini kutubxonada ko'rsatmaydi: maqsad reklamadagi havola va matndan aniqlanadi.</p>` : ''}
        <h3>Reklamalari: ${d.ads.length} ta (eng uzoq ishlayotgani birinchi)</h3>
        <div class="spy-ads" id="spyAds"></div>
        <p class="row-gap"><button class="btn white" type="button" id="spyMore" hidden>Yana ko'rsatish</button><a class="btn" href="${e(d.libraryLink)}" target="_blank" rel="noopener">Kutubxonada ochish ↗</a></p>`;
      shown = 0; current = d.ads; more();
    } catch (err) { dlg.querySelector('p').textContent = err.message; }
  }

  document.addEventListener('submit', (ev) => {
    if (ev.target.id === 'chatForm') { ev.preventDefault(); const i = aiBox.querySelector('#chatIn'); const q = i.value; i.value = ''; ask(q); }
    if (ev.target.id === 'spySearch') { ev.preventDefault(); const n = new FormData(ev.target).get('name'); if (String(n).trim()) openSpy('', String(n).trim()); }
  });
  document.addEventListener('keydown', (ev) => {
    if (ev.target.id === 'chatIn' && ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); aiBox.querySelector('#chatForm').requestSubmit(); }
  });
  document.addEventListener('click', (ev) => {
    const chip = ev.target.closest('.chip');
    if (chip && aiBox.contains(chip)) return ask(chip.textContent);
    if (ev.target.id === 'aiClear') { history = []; keep(); return renderLog(); }
    const s = ev.target.closest('[data-spy-page]');
    if (s) return openSpy(s.dataset.spyPage, s.dataset.spyName);
    if (ev.target.id === 'spyMore') return more();
    const v = ev.target.closest('.spy-thumb.has-video');
    if (v && !v.querySelector('video')) { v.innerHTML = `<video src="${e(v.dataset.video)}" controls autoplay playsinline referrerpolicy="no-referrer"></video>`; return; }
    if (ev.target.closest('[data-close]') || ev.target === dlg) dlg.close();
  });
})();
