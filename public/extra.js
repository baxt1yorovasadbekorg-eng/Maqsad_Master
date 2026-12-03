'use strict';
// Davrlarni solishtirish va auditoriya tahlili (yosh, jins, viloyat).
(() => {
  const cmpBox = document.getElementById('compare');
  const audBox = document.getElementById('audience');
  const goalBox = document.getElementById('goal');
  const fatBox = document.getElementById('fatigue');
  const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = (v) => (v == null ? '—' : '$' + Number(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
  const int = (v) => Number(v || 0).toLocaleString('en-US');
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0);
  const dm = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
  const lock = (title, text) => `<div class="f-lock"><div><h2>🔒 ${title}</h2><p class="muted">${text}</p></div><a class="btn" href="#tariffs">Max tarifi</a></div>`;
  const AGE = { Unknown: "Noma'lum", unknown: "Noma'lum" };
  let api = null; let lastKey = ''; let aud = null; let tab = 'age'; let region = '';

  window.showExtra = (me, a, data) => {
    api = a;
    if (!data || data.mode !== 'live') { cmpBox.hidden = audBox.hidden = true; return; }
    if (me && !me.perms.funnel) {
      cmpBox.innerHTML = lock('Davrlarni solishtirish', "Tanlangan davr oldingi davrga nisbatan qanchaga o'sgani yoki tushgani."); cmpBox.hidden = false;
      audBox.innerHTML = lock('Auditoriya tahlili', 'Qaysi yosh, jins, viloyat va soatlarda murojaat ko\'p va arzon kelyapti.'); audBox.hidden = false;
      fatBox.innerHTML = lock('Video charchashi', "Odamlar ko'p ko'rib, natijasi tushayotgan videolar: qaysi birini yangilash kerak."); fatBox.hidden = false;
      lastKey = ''; return;
    }
    const q = new URLSearchParams({ range: data.range.key });
    if (data.range.key === 'custom') { q.set('since', data.range.since); q.set('until', data.range.until); }
    const key = q.toString();
    if (key === lastKey) return;
    lastKey = key; loadCompare(key); loadAudience(key); loadFatigue();
    if (!me || me.perms.funnel) loadGoal(data.canEdit); else goalBox.hidden = true;
  };

  // ---------- oylik maqsad ----------
  const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
  let canEditGoal = false;
  async function loadGoal(canEdit) {
    canEditGoal = canEdit;
    try { drawGoal(await api('/api/goal')); } catch (err) { goalBox.hidden = true; }
    try { drawPrevGoal(await api('/api/goal?month=' + prevMonth())); } catch (err) { /* o'tgan oy ixtiyoriy */ }
  }
  function prevMonth() {
    const n = new Date(); const d = new Date(Date.UTC(n.getFullYear(), n.getMonth() - 1, 1));
    return d.getUTCFullYear() + '-' + String(d.getUTCMonth() + 1).padStart(2, '0');
  }
  function drawPrevGoal(g) {
    if (!g || !g.target) return;
    const mName = MONTHS[Number(g.month.slice(5, 7)) - 1];
    const box = document.getElementById('prevGoal') || goalBox.parentNode.insertBefore(Object.assign(document.createElement('section'), { id: 'prevGoal', className: 'card goal' }), goalBox.nextSibling);
    box.innerHTML = `<div class="sec-h"><h2>📅 O'tgan oy · ${mName}</h2><span class="pill ${g.pct >= 100 ? 'ok' : 'warn'}">${g.pct >= 100 ? '✅ Bajarildi' : '⚠️ Bajarilmadi'}</span></div>
      <div class="goal-top"><b>${int(g.done)}</b><span>/ ${int(g.target)} murojaat</span><em>${g.pct}%</em></div>
      <div class="goal-bar"><i style="width:${Math.min(g.pct, 100)}%"></i></div>
      <div class="goal-grid">
        <div><small>Perepiska</small><b>${int(g.chats)}</b></div>
        <div><small>Lid</small><b>${int(g.leads)}</b></div>
        <div><small>Jami sarflandi</small><b>${usd(g.spend)}</b></div>
        <div><small>1 murojaat narxi</small><b>${g.costPer != null ? usd(g.costPer) : '—'}</b></div>
      </div>`;
  }
  function drawGoal(g) {
    goalBox.hidden = false;
    const mName = MONTHS[Number(g.month.slice(5, 7)) - 1];
    const form = canEditGoal ? `<form id="goalForm" class="goal-form"><input name="target" type="number" min="0" step="10" inputmode="numeric" placeholder="masalan 1500" value="${g.target || ''}"><button class="btn sm" type="submit">${g.target ? "O'zgartirish" : 'Saqlash'}</button></form>` : '';
    if (!g.target) {
      goalBox.innerHTML = `<div class="sec-h"><h2>🎯 Oylik maqsad</h2></div><p class="muted">${mName} oyi uchun nechta murojaat (perepiska + lid) kerakligini yozing: sayt va Telegram hisobot har kuni qancha qolganini ko'rsatadi.</p>${form}`;
      return;
    }
    goalBox.innerHTML = `<div class="sec-h"><h2>🎯 Oylik maqsad · ${mName}</h2><span class="pill ${g.onTrack ? 'ok' : 'warn'}">${g.onTrack ? '✅ Rejada' : '⚠️ Rejadan ortda'}</span></div>
      <div class="goal-top"><b>${int(g.done)}</b><span>/ ${int(g.target)} murojaat</span><em>${g.pct}%</em></div>
      <div class="goal-bar"><i style="width:${Math.min(g.pct, 100)}%"></i></div>
      <div class="goal-grid">
        <div><small>Qoldi</small><b>${int(g.left)} ta</b></div>
        <div><small>Oy tugashiga</small><b>${g.daysLeft} kun</b></div>
        <div><small>Kuniga kerak</small><b>${int(g.perDay)} ta</b></div>
        <div><small>Shu oy sarflandi</small><b>${usd(g.spend)}</b></div>
      </div>${form}`;
  }
  document.addEventListener('submit', async (ev) => {
    if (ev.target.id !== 'goalForm') return;
    ev.preventDefault();
    const target = new FormData(ev.target).get('target');
    try { drawGoal(await api('/api/goal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ target }) })); window.toast?.('Maqsad saqlandi'); }
    catch (err) { window.toast?.(err.message); }
  });

  // ---------- solishtirish ----------
  async function loadCompare(q) {
    cmpBox.hidden = false; cmpBox.innerHTML = '<div class="sec-h"><h2>Davrlarni solishtirish</h2></div><p class="muted">Hisoblanmoqda…</p>';
    try {
      const d = await api('/api/compare?' + q);
      // xarajat va narxda o'sish yomon, natijalarda yaxshi
      const M = [['spend', 'Xarajat', usd, true], ['contacts', 'Murojaatlar', int], ['chats', 'Perepiska', int], ['leads', 'Lid', int], ['visits', 'Profilga tashrif', int], ['costPerContact', 'Bitta murojaat narxi', usd, true]];
      cmpBox.innerHTML = `<div class="sec-h"><h2>Davrlarni solishtirish</h2><span class="pill">${dm(d.cur.range.since)}–${dm(d.cur.range.until)} · oldingi ${d.days} kun bilan</span></div>
        <div class="cmp-grid">${M.map(([k, label, f, inverse]) => {
          const a = d.cur[k]; const b = d.prev[k];
          const ch = a != null && b ? ((a - b) / b) * 100 : null;
          const cls = ch == null || Math.abs(ch) < 0.5 ? 'flat' : (ch > 0) !== Boolean(inverse) ? 'up' : 'down';
          return `<div class="cmp"><small>${label}</small><b>${f(a)}</b><span class="chg ${cls}">${ch == null ? 'oldingi davr yo\'q' : `${ch > 0 ? '▲' : ch < 0 ? '▼' : '•'} ${Math.abs(ch).toFixed(1)}%`}</span><em>oldin ${f(b)}</em></div>`;
        }).join('')}</div>`;
    } catch (err) { cmpBox.innerHTML = `<div class="sec-h"><h2>Davrlarni solishtirish</h2></div><p class="muted">${e(err.message)}</p>`; }
  }

  // ---------- auditoriya ----------
  async function loadAudience(q) {
    audBox.hidden = false; audBox.innerHTML = '<div class="sec-h"><h2>Auditoriya tahlili</h2></div><p class="muted">Hisoblanmoqda…</p>';
    try { aud = await api('/api/audience?' + q); region = ''; drawAudience(); }
    catch (err) { audBox.innerHTML = `<div class="sec-h"><h2>Auditoriya tahlili</h2></div><p class="muted">${e(err.message)}</p>`; }
  }

  function segTable(list) {
    const rows = list.filter((x) => x.contacts || x.spend);
    const total = rows.reduce((s, x) => s + x.contacts, 0);
    const max = Math.max(...rows.map((x) => x.contacts), 1);
    const best = rows.filter((x) => x.cost && x.contacts >= Math.max(5, total * 0.05)).sort((a, b) => a.cost - b.cost)[0];
    return `<table class="aud-t"><thead><tr><th>Guruh</th><th class="w">Murojaatlar</th><th>Ulushi</th><th>1 murojaat narxi</th><th>Xarajat</th></tr></thead><tbody>
      ${rows.map((x) => `<tr${x === best ? ' class="best"' : ''}><td><b>${e(AGE[x.label] || x.label)}</b>${x === best ? '<span class="tag">eng arzon</span>' : ''}</td>
        <td class="w"><div class="abar"><i style="width:${Math.max(2, (x.contacts / max) * 100)}%"></i><span>${int(x.contacts)}</span></div></td>
        <td>${pct(x.contacts, total)}%</td><td>${usd(x.cost)}</td><td>${usd(x.spend)}</td></tr>`).join('')}
      </tbody></table>`;
  }

  function regionView() {
    const list = aud.regions;
    const spend = list.reduce((s, x) => s + x.spend, 0); const imps = list.reduce((s, x) => s + x.impressions, 0);
    const opts = `<option value="">Barcha viloyatlar</option>${list.map((x) => `<option ${region === x.label ? 'selected' : ''}>${e(x.label)}</option>`).join('')}`;
    const head = `<div class="reg-filter"><label for="regSel">Viloyat</label><select id="regSel">${opts}</select></div>`;
    const sel = list.find((x) => x.label === region);
    if (sel) {
      const rank = list.indexOf(sel) + 1;
      return `${head}<div class="reg-card">
        <div><small>Xarajat</small><b>${usd(sel.spend)}</b><em>umumiyning ${pct(sel.spend, spend)}%</em></div>
        <div><small>Ko'rishlar</small><b>${int(sel.impressions)}</b><em>umumiyning ${pct(sel.impressions, imps)}%</em></div>
        <div><small>1000 ko'rish narxi</small><b>${usd(sel.impressions ? (sel.spend / sel.impressions) * 1000 : null)}</b><em>o'rtacha ${usd(imps ? (spend / imps) * 1000 : null)}</em></div>
        <div><small>O'rni</small><b>${rank} / ${list.length}</b><em>xarajat bo'yicha</em></div>
        ${sel.contacts ? `<div><small>Murojaatlar</small><b>${int(sel.contacts)}</b><em>narxi ${usd(sel.cost)}</em></div>` : ''}
      </div>`;
    }
    const max = Math.max(...list.map((x) => x.spend), 1);
    return `${head}<table class="aud-t"><thead><tr><th>Viloyat</th><th class="w">Xarajat</th><th>Ulushi</th><th>Ko'rishlar</th><th>1000 ko'rish narxi</th></tr></thead><tbody>
      ${list.map((x) => `<tr data-reg="${e(x.label)}"><td><b>${e(AGE[x.label] || x.label)}</b></td>
        <td class="w"><div class="abar"><i style="width:${Math.max(2, (x.spend / max) * 100)}%"></i><span>${usd(x.spend)}</span></div></td>
        <td>${pct(x.spend, spend)}%</td><td>${int(x.impressions)}</td><td>${usd(x.impressions ? (x.spend / x.impressions) * 1000 : null)}</td></tr>`).join('')}
      </tbody></table>
      ${list.some((x) => x.contacts) ? '' : '<p class="muted sm">Meta viloyatlar bo\'yicha perepiska sonini bermaydi: viloyatlar xarajat va ko\'rishlar bo\'yicha solishtiriladi.</p>'}`;
  }

  // kun soatlari: murojaatlar ustunlari va eng yaxshi soatlar
  function hourView() {
    const hs = aud.hours || [];
    const total = hs.reduce((s, h) => s + h.contacts, 0);
    if (!total) return '<p class="muted">Bu davrda soatlar bo\'yicha murojaat ma\'lumoti yo\'q.</p>';
    const max = Math.max(...hs.map((h) => h.contacts), 1);
    const min = Math.max(3, total * 0.02);
    const cheap = hs.filter((h) => h.cost && h.contacts >= min).sort((a, b) => a.cost - b.cost).slice(0, 3);
    const busy = [...hs].sort((a, b) => b.contacts - a.contacts).slice(0, 3);
    const ch = new Set(cheap.map((h) => h.hour));
    return `<div class="aud-sum">
        <div><small>Eng ko'p murojaat</small><b>${busy.map((h) => h.label.slice(0, 2)).join(', ')} soatlar</b><em>${pct(busy.reduce((s, h) => s + h.contacts, 0), total)}% murojaat shu 3 soatda</em></div>
        <div><small>Eng arzon murojaat</small><b>${cheap.map((h) => h.label.slice(0, 2)).join(', ')} soatlar</b><em>${cheap.map((h) => usd(h.cost)).join(' · ')}</em></div>
      </div>
      <div class="hours">${hs.map((h) => `<div class="hcol${ch.has(h.hour) ? ' cheap' : ''}" title="${h.label}: ${int(h.contacts)} murojaat, ${h.cost != null ? usd(h.cost) : '—'}">
        <span class="hv">${h.contacts ? int(h.contacts) : ''}</span><i style="height:${Math.max(2, (h.contacts / max) * 100)}%"></i><span class="hl">${h.label.slice(0, 2)}</span></div>`).join('')}</div>
      <p class="muted sm">Yashil ustunlar: murojaat eng arzon bo'lgan soatlar. Vaqt reklama kabineti soat mintaqasida.</p>`;
  }

  // ---------- video charchashi ----------
  async function loadFatigue() {
    fatBox.hidden = false; fatBox.innerHTML = '<div class="sec-h"><h2>🔁 Video charchashi</h2></div><p class="muted">Tekshirilmoqda…</p>';
    try {
      const f = await api('/api/fatigue');
      fatBox.innerHTML = `<div class="sec-h"><h2>🔁 Video charchashi</h2><span class="pill">${dm(f.cur.since)}–${dm(f.cur.until)} va oldingi 7 kun</span></div>
        <p class="muted sm">Odamlar ko'p ko'rgan (chastota 2.5+) va murojaat narxi oshgan yoki bosishlar kamaygan videolar. Ularni yangi video bilan almashtiring.</p>
        ${f.list.length ? `<table class="aud-t"><thead><tr><th>Video</th><th>Chastota</th><th>Murojaat narxi</th><th>O'zgarish</th><th>CTR</th></tr></thead><tbody>
          ${f.list.map((v) => `<tr><td><b>${e(v.name)}</b><br><small class="muted">${e(v.campaign)}</small></td><td>${v.frequency}</td>
            <td>${v.cost != null ? usd(v.cost) : '—'} <small class="muted">(oldin ${usd(v.prevCost)})</small></td>
            <td><span class="chg down">▲ ${v.costUp}%</span></td><td>${v.ctr}% <small class="muted">(oldin ${v.prevCtr}%)</small></td></tr>`).join('')}
          </tbody></table>` : '<div class="fat-ok">✅ Hozircha charchagan video yo\'q: hamma videolar natija beryapti.</div>'}`;
    } catch (err) { fatBox.innerHTML = `<div class="sec-h"><h2>🔁 Video charchashi</h2></div><p class="muted">${e(err.message)}</p>`; }
  }

  function drawAudience() {
    const ages = aud.ages.filter((x) => x.contacts || x.spend); const gs = aud.genders.filter((x) => x.contacts || x.spend);
    const total = ages.reduce((s, x) => s + x.contacts, 0);
    const topAge = [...ages].sort((a, b) => b.contacts - a.contacts)[0];
    const topG = [...gs].sort((a, b) => b.contacts - a.contacts)[0];
    const topR = aud.regions[0];
    const regSpend = aud.regions.reduce((s, x) => s + x.spend, 0);
    audBox.innerHTML = `<div class="sec-h"><h2>Auditoriya tahlili</h2><span class="pill">${dm(aud.range.since)}–${dm(aud.range.until)}</span></div>
      <div class="aud-sum">
        ${topAge ? `<div><small>Eng faol yosh</small><b>${e(AGE[topAge.label] || topAge.label)}</b><em>${int(topAge.contacts)} murojaat · ${pct(topAge.contacts, total)}%</em></div>` : ''}
        ${topG ? `<div><small>Asosiy auditoriya</small><b>${e(topG.label)}</b><em>${pct(topG.contacts, total)}% murojaat · narxi ${usd(topG.cost)}</em></div>` : ''}
        ${topR ? `<div><small>Asosiy viloyat</small><b>${e(topR.label)}</b><em>xarajatning ${pct(topR.spend, regSpend)}%</em></div>` : ''}
      </div>
      <div class="aud-tabs" role="tablist">
        <button type="button" role="tab" class="tabb ${tab === 'age' ? 'on' : ''}" data-tab="age">Yosh</button>
        <button type="button" role="tab" class="tabb ${tab === 'gender' ? 'on' : ''}" data-tab="gender">Jins</button>
        <button type="button" role="tab" class="tabb ${tab === 'region' ? 'on' : ''}" data-tab="region">Viloyat</button>
        <button type="button" role="tab" class="tabb ${tab === 'hour' ? 'on' : ''}" data-tab="hour">Soatlar</button>
      </div>
      <div class="aud-body">${tab === 'age' ? segTable(aud.ages) : tab === 'gender' ? segTable(aud.genders) : tab === 'hour' ? hourView() : regionView()}</div>`;
  }

  audBox.addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; drawAudience(); return; }
    const r = ev.target.closest('[data-reg]'); if (r) { region = r.dataset.reg; drawAudience(); }
  });
  audBox.addEventListener('change', (ev) => { if (ev.target.id === 'regSel') { region = ev.target.value; drawAudience(); } });
})();
