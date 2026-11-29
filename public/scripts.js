'use strict';
// Kunlik ssenariylar: Oshxona va Gostiniy uchun har kuni 5 tadan (Max tarifi).
(() => {
  const box = document.getElementById('scripts');
  const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
  let api = null; let data = null; let tab = 'oshxona'; let loadedDay = '';

  window.showScripts = (me, a) => {
    api = a;
    if (me && !me.perms.funnel) {
      box.innerHTML = `<div class="f-lock"><div><h2>🔒 Kunlik ssenariylar</h2><p class="muted">Har kuni oshxona va gostiniy uchun 5 tadan tayyor video ssenariy. Max tarifida.</p></div><a class="btn" href="#tariffs">Max tarifi</a></div>`;
      box.hidden = false; return;
    }
    const today = new Date().toISOString().slice(0, 10);
    if (loadedDay !== today) { loadedDay = today; load(); }
  };

  async function load() {
    box.hidden = false; box.innerHTML = '<div class="sec-h"><h2>🎬 Kunlik ssenariylar</h2></div><p class="muted">Tayyorlanmoqda…</p>';
    try { data = await api('/api/scripts'); draw(); }
    catch (err) { box.innerHTML = `<div class="sec-h"><h2>🎬 Kunlik ssenariylar</h2></div><p class="muted">${e(err.message)}</p>`; }
  }

  const textOf = (s) => [`🎬 ${s.format} — ${s.product}`, `Davomiyligi: ${s.duration} · ${s.platform}`, ...(s.audience ? [`Auditoriya: ${s.audience}`] : []), '', `XUK (birinchi 3 soniya): ${s.hook}`, '',
    ...s.scenes.map((c) => `${c.time}\nKadr: ${c.shot}\nEkranda: ${c.text}${c.voice ? `\nOvoz: ${c.voice}` : ''}`), '', `Musiqa: ${s.music}`, '',
    'Suratga olish:', ...s.tips.map((t) => `• ${t}`), '', 'Caption:', s.caption, '', s.hashtags].join('\n');

  function draw() {
    const d = data[tab];
    const [y, m, dd] = data.date.split('-');
    box.innerHTML = `<div class="sec-h"><h2>🎬 Kunlik ssenariylar</h2><span class="pill">${Number(dd)}-${MONTHS[Number(m) - 1]} · har kuni yangilanadi</span></div>
      <p class="muted sm">Har kuni oshxona va gostiniy uchun 5 tadan tayyor video ssenariy. [narx], [manzil] kabi joylarni o'zingiz to'ldirasiz.</p>
      <div class="aud-tabs" role="tablist">
        <button type="button" role="tab" class="tabb ${tab === 'oshxona' ? 'on' : ''}" data-stab="oshxona">🍽 Oshxona · 5 ta</button>
        <button type="button" role="tab" class="tabb ${tab === 'gostiniy' ? 'on' : ''}" data-stab="gostiniy">🛋 Gostiniy · 5 ta</button>
      </div>
      ${data.persona ? `<div class="sc-aud"><b>👥 Auditoriyangiz bo'yicha:</b> ${e(data.persona.who)}.${data.persona.post ? ` ${e(data.persona.post)}` : ''}</div>` : ''}
      ${d.best ? `<div class="sc-best">${d.best.thumb ? `<img src="${e(d.best.thumb)}" alt="" referrerpolicy="no-referrer">` : ''}<div><small>Kecha eng yaxshi ishlagan video</small><b>${e(d.best.name)}</b><em>${e(d.best.label)}: ${d.best.value} ta — shunga o'xshash videolar yaxshi ishlaydi</em></div></div>` : ''}
      <div class="scr-list">${d.list.map((s, i) => `<details class="scr"${i === 0 ? ' open' : ''}>
        <summary><span class="scr-n">${s.n}</span><span class="scr-h"><small>${e(s.format)} · ${e(s.product)}</small><b>${e(s.hook)}</b></span></summary>
        <div class="scr-body">
          <div class="scr-meta"><span class="pill">⏱ ${e(s.duration)}</span><span class="pill">📱 ${e(s.platform)}</span></div>
          <ol class="scr-scenes">${s.scenes.map((c) => `<li><span class="scr-t">${e(c.time)}</span><div><p><b>Kadr:</b> ${e(c.shot)}</p><p><b>Ekranda:</b> ${e(c.text).replace(/\n/g, '<br>')}</p>${c.voice ? `<p><b>Ovoz:</b> ${e(c.voice)}</p>` : ''}</div></li>`).join('')}</ol>
          <p class="sm"><b>🎵 Musiqa:</b> ${e(s.music)}</p>
          <ul class="scr-tips">${s.tips.map((t) => `<li>${e(t)}</li>`).join('')}</ul>
          <div class="scr-cap"><b>Caption:</b><pre>${e(s.caption)}\n\n${e(s.hashtags)}</pre></div>
          <button class="btn white sm" type="button" data-copy="${i}">📋 Ssenariyni nusxalash</button>
        </div></details>`).join('')}</div>`;
  }

  box.addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-stab]'); if (t) { tab = t.dataset.stab; draw(); return; }
    const c = ev.target.closest('[data-copy]');
    if (c) navigator.clipboard?.writeText(textOf(data[tab].list[Number(c.dataset.copy)])).then(() => window.toast?.('Ssenariy nusxalandi'), () => window.toast?.("Nusxalab bo'lmadi"));
  });
})();
