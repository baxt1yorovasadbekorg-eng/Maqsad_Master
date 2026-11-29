'use strict';
// Sotuv voronkasi. Raqamlar serverdan keladi: ruxsati yo'q foydalanuvchiga umuman yuborilmaydi.
(() => {
  const box = document.getElementById('funnel');
  const e = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const usd = (n) => (n < 0 ? '−$' : '$') + Math.abs(Math.round(n)).toLocaleString('en-US');
  const saved = () => { try { return JSON.parse(localStorage.getItem('funnelCalc')) || {}; } catch { return {}; } };
  let data = null;

  window.showFunnel = async (me, api) => {
    window.__api = api; window.__me = me;
    if (!me?.funnel) { box.hidden = true; return; }
    if (!me.perms.funnel) {
      data = null;
      box.innerHTML = '<div class="f-lock"><div><h2>🔒 Sotuv voronkasi</h2><p class="muted">$1000 byudjet rejasi, qamrov va narx prognozi Max tarifida ochiladi.</p></div><a class="btn" href="#tariffs">Tariflarni ko\'rish</a></div>';
      box.hidden = false;
      return;
    }
    if (data) { box.hidden = false; return; }
    try { data = await api('/api/funnel?budget=' + (saved().budget || 1000)); } catch { box.hidden = true; return; }
    draw(me);
  };

  function draw(me) {
    const d = data; const v = saved();
    const soon = me.billing && !me.billing.started;
    box.innerHTML = `<div class="f-head"><div><h2>Sotuv voronkasi</h2><p class="muted sm">Oxirgi 30 kunlik haqiqiy natijalar asosida · ${e(d.updated)}</p>
      <label class="f-budget">Oylik byudjet, $ <input id="fBudget" type="number" min="100" max="100000" step="50" inputmode="numeric" value="${d.budget}"><button type="button" class="btn sm" id="fApply">Hisoblash</button></label></div>${soon ? '<span class="pill">1-dekabrdan Max tarifida</span>' : '<span class="pill">Max tarifi</span>'}</div>
      <div class="f-top">${d.headline.map((h) => `<div class="f-stat"><small>${e(h.label)}</small><b>${e(h.value)}</b><em>${e(h.note)}</em></div>`).join('')}</div>
      <ol class="f-steps">${d.stages.map((s, i) => `<li class="f-step s${i}">
        <div class="f-shape-wrap"><div class="f-shape"><b>${e(s.name)}</b><span>${usd(s.budget)} · ${Math.round((s.budget / d.budget) * 100)}%</span></div></div>
        <div class="f-info"><small>${e(s.sub)}</small><strong>${e(s.result)}</strong><p>${e(s.goal)}</p><ul>${s.items.map((x) => `<li>${e(x)}</li>`).join('')}</ul></div></li>`).join('')}</ol>
      <h3>Byudjet qaysi mahsulotga ketadi</h3>
      <p class="muted sm">Murojaat bosqichidagi ${usd(d.stages[2].budget)} mahsulotlarga bo'linadi. Qolgan ${usd(d.shared)} ikkalasi uchun umumiy.</p>
      <div class="f-products">${d.products.map((p) => `<article class="f-product"><div class="f-p-head"><div><h4>${e(p.name)}</h4><small class="muted">${e(p.sizes)}</small></div><b>${usd(p.perepiska + p.lid)}</b></div>
        <div class="f-split"><span>Perepiska <b>${usd(p.perepiska)}</b></span><span>Lid <b>${usd(p.lid)}</b></span></div>
        <p>Prognoz: <b>≈${p.contacts.perepiska} perepiska + ≈${p.contacts.lid} lid</b></p>
        <ul>${p.fact.map((x) => `<li>${e(x)}</li>`).join('')}</ul><p class="f-verdict">${e(p.verdict)}</p></article>`).join('')}</div>
      <p class="note">${e(d.productNote)}</p>
      <h3>Foyda kalkulyatori</h3>
      <p class="muted sm">Facebook sotuvni ko'rsatmaydi. O'z raqamlaringizni kiriting.</p>
      <div class="f-calc">${d.products.map((p) => `<div class="f-calc-box" data-p="${e(p.key)}"><h4>${e(p.name)}</h4>
        <label>Murojaatlarning necha foizi sotib oladi, %<input type="number" min="0" max="100" step="0.1" inputmode="decimal" data-f="rate" value="${e(v[p.key]?.rate)}" placeholder="foiz"></label>
        <label>Bitta sotuvdan foyda (reklamasiz), $<input type="number" min="0" step="1" inputmode="decimal" data-f="margin" value="${e(v[p.key]?.margin)}" placeholder="summa"></label>
        <output></output></div>`).join('')}</div>
      <p id="fTotal" class="f-total" hidden></p>
      <h3>Nazorat qoidalari</h3><ol class="f-rules">${d.rules.map((x) => `<li>${e(x)}</li>`).join('')}</ol>
      <p class="muted sm">${e(d.disclaimer)}</p><p class="muted sm">Manba: ${e(d.source)}</p>`;
    box.hidden = false;
    calc();
  }

  function calc() {
    if (!data) return;
    const keep = { budget: saved().budget }; let total = 0; let filled = 0;
    for (const p of data.products) {
      const el = box.querySelector(`[data-p="${p.key}"]`);
      const rate = el.querySelector('[data-f=rate]').value; const margin = el.querySelector('[data-f=margin]').value;
      keep[p.key] = { rate, margin };
      const out = el.querySelector('output');
      if (rate === '' || margin === '') { out.textContent = "Ikkala raqamni kiriting."; continue; }
      const sales = Math.floor(((p.contacts.perepiska + p.contacts.lid) * Math.min(Math.max(Number(rate), 0), 100)) / 100);
      const ad = p.perepiska + p.lid + data.shared / data.products.length;
      const net = sales * Number(margin) - ad;
      total += net; filled++;
      out.innerHTML = `≈<b>${sales}</b> sotuv · reklama ${usd(ad)} · reklamadan keyin <b class="${net >= 0 ? 'plus' : 'minus'}">${usd(net)}</b>`;
    }
    const t = box.querySelector('#fTotal');
    t.hidden = filled !== data.products.length;
    t.innerHTML = `Oylik jami, reklama xarajati ayirilgandan keyin: <b>${usd(total)}</b>`;
    try { localStorage.setItem('funnelCalc', JSON.stringify(keep)); } catch {}
  }
  box.addEventListener('input', (ev) => { if (ev.target.id !== 'fBudget') calc(); });
  box.addEventListener('click', async (ev) => {
    if (ev.target.id !== 'fApply') return;
    const b = Math.min(Math.max(Number(box.querySelector('#fBudget').value) || 1000, 100), 100000);
    try { const s = saved(); s.budget = b; localStorage.setItem('funnelCalc', JSON.stringify(s)); } catch {}
    ev.target.disabled = true;
    try { data = await window.__api('/api/funnel?budget=' + b); draw(window.__me); } catch (err) { window.toast?.(err.message); ev.target.disabled = false; }
  });
})();
