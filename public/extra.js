'use strict';
// Davrlarni solishtirish, auditoriya tahlili, ssenariy va kontent yozuvchi.
(() => {
  const cmpBox = document.getElementById('compare');
  const audBox = document.getElementById('audience');
  const wrBox = document.getElementById('writer');
  const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = (v) => (v == null ? '—' : '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const int = (v) => Number(v || 0).toLocaleString('en-US');
  const dmy = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
  const lock = (title, text, plan) => `<div class="f-lock"><div><h2>🔒 ${title}</h2><p class="muted">${text}</p></div><a class="btn" href="#tariffs">${plan} tarifi</a></div>`;
  let api = null; let me = null; let lastKey = '';

  window.showExtra = (m, a, data) => {
    me = m; api = a;
    if (!data || data.mode !== 'live') { cmpBox.hidden = audBox.hidden = true; } else {
      const can = !me || me.perms.money;
      const q = new URLSearchParams({ range: data.range.key });
      if (data.range.key === 'custom') { q.set('since', data.range.since); q.set('until', data.range.until); }
      const key = q.toString();
      if (!can) {
        cmpBox.innerHTML = lock('Davrlarni solishtirish', "Tanlangan davr oldingi davrga nisbatan qanchaga o'sgani yoki tushgani.", 'Pro'); cmpBox.hidden = false;
        audBox.innerHTML = lock('Auditoriya tahlili', "Qaysi yosh, jins va viloyatdan murojaat arzon kelyapti.", 'Pro'); audBox.hidden = false;
      } else if (key !== lastKey) { lastKey = key; loadCompare(key); loadAudience(key); }
    }
    if (!wrReady) drawWriter();
  };

  // ---------- solishtirish ----------
  async function loadCompare(q) {
    cmpBox.hidden = false; cmpBox.innerHTML = '<h2>Davrlarni solishtirish</h2><p class="muted">Hisoblanmoqda…</p>';
    try {
      const d = await api('/api/compare?' + q);
      // xarajat va narxda o'sish yomon, natijalarda yaxshi
      const M = [['spend', 'Xarajat', usd, true], ['contacts', 'Murojaatlar (perepiska + lid)', int], ['chats', 'Perepiska', int], ['leads', 'Lid', int], ['visits', 'Profilga tashrif', int], ['costPerContact', 'Bitta murojaat narxi', usd, true]];
      cmpBox.innerHTML = `<div class="f-head"><div><h2>Davrlarni solishtirish</h2><p class="muted sm">${dmy(d.cur.range.since)}–${dmy(d.cur.range.until)} va oldingi ${d.days} kun (${dmy(d.prev.range.since)}–${dmy(d.prev.range.until)})</p></div></div>
        <div class="cmp-grid">${M.map(([k, label, f, inverse]) => {
          const a = d.cur[k]; const b = d.prev[k];
          const ch = a != null && b ? ((a - b) / b) * 100 : null;
          const good = ch == null || Math.abs(ch) < 0.5 ? 'flat' : (ch > 0) !== Boolean(inverse) ? 'up' : 'down';
          return `<div class="cmp"><small>${label}</small><b>${f(a)}</b><span class="chg ${good}">${ch == null ? 'oldin yo\'q' : `${ch > 0 ? '↑' : ch < 0 ? '↓' : '→'} ${Math.abs(ch).toFixed(1)}%`}</span><em>oldin: ${f(b)}</em></div>`;
        }).join('')}</div>`;
    } catch (err) { cmpBox.innerHTML = `<h2>Davrlarni solishtirish</h2><p class="muted">${e(err.message)}</p>`; }
  }

  // ---------- auditoriya ----------
  async function loadAudience(q) {
    audBox.hidden = false; audBox.innerHTML = '<h2>Auditoriya tahlili</h2><p class="muted">Hisoblanmoqda…</p>';
    try {
      const d = await api('/api/audience?' + q);
      const bars = (list) => {
        const max = Math.max(...list.map((x) => x.contacts), 1);
        return list.map((x) => `<div class="aud-row"><span>${e(x.label)}</span><i style="width:${Math.max(3, (x.contacts / max) * 100)}%"></i><b>${int(x.contacts)}</b><em>${x.cost != null ? usd(x.cost) : '—'}</em></div>`).join('') || '<p class="muted sm">Ma\'lumot yo\'q</p>';
      };
      const spendBars = (list) => {
        const max = Math.max(...list.map((x) => x.spend), 1);
        return list.map((x) => `<div class="aud-row"><span>${e(x.label)}</span><i style="width:${Math.max(3, (x.spend / max) * 100)}%"></i><b>${usd(x.spend)}</b><em>${int(x.impressions)}</em></div>`).join('');
      };
      audBox.innerHTML = `<div class="f-head"><div><h2>Auditoriya tahlili</h2><p class="muted sm">Murojaatlar soni (perepiska + lid) va bitta murojaat narxi</p></div></div>
        ${d.best ? `<p class="note">💡 ${e(d.best)}</p>` : ''}
        <div class="aud-grid">
          <div><h3>Yosh</h3><div class="aud-h"><span></span><span></span><b>Murojaat</b><em>Narxi</em></div>${bars(d.ages)}</div>
          <div><h3>Jins</h3><div class="aud-h"><span></span><span></span><b>Murojaat</b><em>Narxi</em></div>${bars(d.genders)}</div>
          ${d.regions.some((x) => x.contacts) ? `<div><h3>Viloyat</h3><div class="aud-h"><span></span><span></span><b>Murojaat</b><em>Narxi</em></div>${bars(d.regions)}</div>`
            : `<div><h3>Viloyat</h3><div class="aud-h"><span></span><span></span><b>Xarajat</b><em>Ko'rish</em></div>${spendBars(d.regions)}<p class="muted sm">Meta viloyat bo'yicha perepiska sonini bermaydi, shuning uchun xarajat ko'rsatildi.</p></div>`}
        </div>`;
    } catch (err) { audBox.innerHTML = `<h2>Auditoriya tahlili</h2><p class="muted">${e(err.message)}</p>`; }
  }

  // ---------- ssenariy va kontent ----------
  let wrReady = false; let kind = 'script'; let rec = null; let chunks = []; let audio = null; let audioMime = ''; let timer = null;
  const TOPICS = ['Mahsulot reklamasi', 'Aksiya / chegirma', 'Mijoz fikri (otziv)', 'Ishlab chiqarish jarayoni', "Ekspert maslahati (qanday tanlash)", 'Yangi kolleksiya', "Do'kon / showroom sayohati"];
  function drawWriter() {
    if (!me) { wrBox.hidden = true; return; }
    wrReady = true; wrBox.hidden = false;
    if (!me.perms.script) { wrBox.innerHTML = lock('Ssenariy va kontent', "Matn yoki ovoz bilan nima kerakligini ayting: tayyor video ssenariy, reklama matnlari va kontent reja chiqadi.", 'Max'); return; }
    wrBox.innerHTML = `<div class="f-head"><div><h2>Ssenariy va kontent</h2><p class="muted sm">Nima kerakligini yozing yoki ovozli ayting: loyihangiz ma'lumotlari asosida tayyor ssenariy yoki kontent chiqadi.</p></div><span class="pill">Max tarifi</span></div>
      <div class="wr-tabs" role="tablist"><button type="button" class="chipb on" data-kind="script" role="tab">🎬 Ssenariy maker</button><button type="button" class="chipb" data-kind="content" role="tab">✍️ Kontent maker</button></div>
      <form id="wrForm" class="wr-form">
        <div class="wr-row"><label>Video mavzusi<select name="topic">${TOPICS.map((t) => `<option>${e(t)}</option>`).join('')}</select></label>
          <label>Mahsulot<input name="product" placeholder="Masalan: oshxona mebeli, 6 kishilik stol-stul" maxlength="120"></label></div>
        <div class="wr-row wr-script"><label>Davomiyligi<select name="duration"><option value="15">15 soniya</option><option value="30" selected>30 soniya</option><option value="60">60 soniya</option></select></label>
          <label>Platforma<select name="platform"><option>Instagram Reels</option><option>Instagram Stories</option><option>TikTok</option><option>YouTube Shorts</option></select></label></div>
        <label>Nima kerak? Batafsil yozing<textarea name="brief" rows="4" maxlength="3000" placeholder="Masalan: yangi Orex oshxona to'plamini ko'rsatadigan video kerak. Sotuvchi o'zi gapiradi, 30 foiz chegirma bor, dekabr oxirigacha."></textarea></label>
        <div class="wr-voice"><button type="button" class="btn white" id="wrMic">🎤 Ovozli yozish</button><span id="wrRec" class="muted sm"></span><audio id="wrAudio" controls hidden></audio><button type="button" class="btn ghost sm" id="wrDrop" hidden>Ovozni o'chirish</button></div>
        <button class="btn" type="submit" id="wrGo">Tayyorlash</button>
      </form>
      <div id="wrOut" class="wr-out" hidden></div>
      ${brandWriter() ? '' : '<p class="note sm">AI hali ulanmagan: administrator Railway\'da GEMINI_API_KEY qo\'shishi kerak.</p>'}`;
    setKind(kind);
  }
  const brandWriter = () => window.__brandInfo?.writer !== false;
  function setKind(k) {
    kind = k;
    wrBox.querySelectorAll('[data-kind]').forEach((b) => b.classList.toggle('on', b.dataset.kind === k));
    wrBox.querySelectorAll('.wr-script').forEach((x) => { x.hidden = k !== 'script'; });
    const go = wrBox.querySelector('#wrGo'); if (go) go.textContent = k === 'script' ? 'Ssenariy tayyorlash' : 'Kontent tayyorlash';
  }
  const fmt = (t) => e(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/^#{1,4}\s*(.+)$/gm, '<b>$1</b>').replace(/\n/g, '<br>');

  async function startRec() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return window.toast?.("Brauzeringiz ovoz yozishni qo'llamaydi");
    let stream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch { return window.toast?.('Mikrofonga ruxsat berilmadi'); }
    chunks = []; audio = null;
    const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
    rec = new MediaRecorder(stream, type ? { mimeType: type } : {});
    rec.ondataavailable = (ev) => { if (ev.data.size) chunks.push(ev.data); };
    rec.onstop = async () => {
      stream.getTracks().forEach((t) => t.stop()); clearInterval(timer);
      const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
      audioMime = (rec.mimeType || 'audio/webm').split(';')[0];
      const el = wrBox.querySelector('#wrAudio'); el.src = URL.createObjectURL(blob); el.hidden = false;
      wrBox.querySelector('#wrDrop').hidden = false;
      wrBox.querySelector('#wrMic').textContent = '🎤 Qayta yozish';
      const b64 = await new Promise((res) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1]); r.readAsDataURL(blob); });
      rec = null;
      // ovoz -> matn: natija so'rov maydoniga yoziladi, mijoz tekshirib tuzatadi
      const st = wrBox.querySelector('#wrRec'); st.textContent = '⏳ Ovoz matnga aylantirilmoqda…';
      const mic = wrBox.querySelector('#wrMic'); mic.disabled = true;
      try {
        const t = await api('/api/transcribe', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ audio: b64, mime: audioMime }) });
        const ta = wrBox.querySelector('textarea[name=brief]');
        ta.value = (ta.value.trim() ? ta.value.trim() + '\n\n' : '') + t.text;
        ta.focus(); st.textContent = '✅ Matn tayyor: tekshirib, kerak bo\'lsa tuzating';
        audio = null; // matn yuboriladi, ovoz emas
      } catch (err) {
        audio = b64; // matnga aylanmasa, ovozning o'zi ssenariy so'roviga qo'shiladi
        st.textContent = '⚠️ ' + err.message;
      } finally { mic.disabled = false; }
    };
    rec.start();
    const t0 = Date.now();
    wrBox.querySelector('#wrMic').textContent = '⏹ To\'xtatish';
    timer = setInterval(() => {
      const s = Math.round((Date.now() - t0) / 1000);
      wrBox.querySelector('#wrRec').textContent = `● Yozilmoqda ${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      if (s >= 180) rec?.stop();
    }, 500);
  }

  document.addEventListener('click', (ev) => {
    const k = ev.target.closest('[data-kind]'); if (k && wrBox.contains(k)) return setKind(k.dataset.kind);
    if (ev.target.id === 'wrMic') { if (rec) rec.stop(); else startRec(); return; }
    if (ev.target.id === 'wrDrop') { audio = null; const el = wrBox.querySelector('#wrAudio'); el.hidden = true; el.removeAttribute('src'); ev.target.hidden = true; wrBox.querySelector('#wrMic').textContent = '🎤 Ovozli yozish'; return; }
    if (ev.target.id === 'wrCopy') { navigator.clipboard?.writeText(wrBox.querySelector('#wrText').innerText).then(() => window.toast?.('Nusxa olindi')); }
  });
  document.addEventListener('submit', async (ev) => {
    if (ev.target.id !== 'wrForm') return;
    ev.preventDefault();
    if (rec) return window.toast?.("Avval ovoz yozishni to'xtating");
    const f = Object.fromEntries(new FormData(ev.target));
    if (!f.brief.trim() && !audio) return window.toast?.("Nima kerakligini yozing yoki ovozli ayting");
    const go = wrBox.querySelector('#wrGo'); go.disabled = true; const label = go.textContent; go.textContent = 'Tayyorlanmoqda… (30 soniyagacha)';
    const out = wrBox.querySelector('#wrOut');
    try {
      const r = await api('/api/write', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ kind, ...f, audio, mime: audioMime }) });
      out.hidden = false;
      out.innerHTML = `<div class="wr-out-head"><b>${kind === 'script' ? '🎬 Tayyor ssenariy' : '✍️ Tayyor kontent'}</b><button type="button" class="btn white sm" id="wrCopy">Nusxa olish</button></div><div id="wrText" class="wr-text">${fmt(r.text)}</div>`;
      out.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) { window.toast?.(err.message); }
    finally { go.disabled = false; go.textContent = label; }
  });
})();
