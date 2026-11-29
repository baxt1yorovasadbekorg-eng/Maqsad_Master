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
      <label class="f-budget">Oylik byudjet, $ <input id="fBudget" type="number" min="100" max="100000" step="50" inputmode="numeric" value="${d.budget}"><button type="button" class="btn sm" id="fApply">Hisoblash</button></label></div>${soon ? '<span class="pill plan-pill">1-dekabrdan Max tarifida</span>' : '<span class="pill plan-pill">Max tarifi</span>'}</div>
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
      <h3>Sotuv va foyda kalkulyatori</h3>
      <p class="muted sm">Facebook sotuvni ko'rmaydi. Oxirgi 30 kunda qaysi mahsulotdan nechta sotilganini va bittasidan qancha foyda qolishini yozing. Murojaatlar va reklama xarajati kabinetdan avtomatik olindi, xohlasangiz o'zgartiring.</p>
      <div class="sc-top">
        <label>Murojaatlar, 30 kun (perepiska + lid)<input type="number" min="0" step="1" data-g="contacts" value="${e(v.contacts ?? d.fact.contacts)}"></label>
        <label>Reklama xarajati, 30 kun, $<input type="number" min="0" step="1" data-g="spend" value="${e(v.spend ?? Math.round(d.fact.spend))}"></label>
      </div>
      <div class="sc-table"><div class="sc-row sc-h"><span>Mahsulot</span><span>Sotildi, dona</span><span>Bittasidan foyda, $</span><span></span></div>
        ${rows(v).map((r, i) => `<div class="sc-row" data-i="${i}"><input data-c="name" value="${e(r.name)}" placeholder="Mahsulot nomi" maxlength="40"><input type="number" min="0" step="1" data-c="sold" value="${e(r.sold)}" placeholder="0"><input type="number" min="0" step="1" data-c="profit" value="${e(r.profit)}" placeholder="0"><button type="button" class="btn ghost sm" data-del="${i}" aria-label="Olib tashlash">✕</button></div>`).join('')}
      </div>
      <button type="button" class="btn white sm" id="scAdd">+ Mahsulot qo'shish</button>
      <div id="scOut" class="sc-out"></div>
      <h3>Nazorat qoidalari</h3><ol class="f-rules">${d.rules.map((x) => `<li>${e(x)}</li>`).join('')}</ol>
      <p class="muted sm">${e(d.disclaimer)}</p><p class="muted sm">Manba: ${e(d.source)}</p>`;
    box.hidden = false;
    calc();
  }

  const DEF = [{ name: 'Oshxona mebeli', sold: '', profit: '' }, { name: 'Gostiniy (stol-stul)', sold: '', profit: '' }, { name: 'Yotoqxona', sold: '', profit: '' }, { name: 'Divan', sold: '', profit: '' }];
  const rows = (v) => (Array.isArray(v.rows) && v.rows.length ? v.rows : DEF);
  const n = (x) => Math.max(Number(x) || 0, 0);
  const pct = (x) => (Math.round(x * 100) / 100).toLocaleString('en-US') + '%';
  function read() {
    const v = { budget: saved().budget };
    for (const el of box.querySelectorAll('[data-g]')) v[el.dataset.g] = el.value;
    v.rows = [...box.querySelectorAll('.sc-row[data-i]')].map((r) => ({ name: r.querySelector('[data-c=name]').value, sold: r.querySelector('[data-c=sold]').value, profit: r.querySelector('[data-c=profit]').value }));
    return v;
  }
  function calc() {
    if (!data) return;
    const v = read();
    try { localStorage.setItem('funnelCalc', JSON.stringify(v)); } catch {}
    const out = box.querySelector('#scOut');
    const contacts = n(v.contacts); const spend = n(v.spend);
    const list = v.rows.filter((r) => n(r.sold) > 0);
    const sales = list.reduce((s, r) => s + n(r.sold), 0);
    if (!sales) { out.innerHTML = '<p class="muted">Kamida bitta mahsulotga nechta sotilganini yozing.</p>'; return; }
    const gross = list.reduce((s, r) => s + n(r.sold) * n(r.profit), 0);
    const net = gross - spend;
    const conv = contacts ? (sales / contacts) * 100 : 0;
    const perSale = spend / sales;
    const avgProfit = gross / sales;
    // prognoz: voronka byudjetida kutilgan murojaatlar × hozirgi konversiya
    // murojaat narxi siz kiritgan raqamlardan (xarajat / murojaat), bo'lmasa voronka prognozidan
    const fc = spend && contacts ? (contacts / spend) * data.budget : data.fact.forecastContacts;
    const fSales = (fc * conv) / 100; const fNet = fSales * avgProfit - data.budget;
    out.innerHTML = `<div class="sc-kpis">
        <div><small>Jami sotuv</small><b>${sales} ta</b></div>
        <div><small>Konversiya (murojaatdan sotuvga)</small><b>${pct(conv)}</b><em>${contacts ? `har ${Math.round(contacts / sales)} ta murojaatdan 1 ta sotuv` : ''}</em></div>
        <div><small>Bitta sotuvga reklama</small><b>$${perSale.toFixed(2)}</b></div>
        <div><small>Foyda (reklamasiz)</small><b>${usd(gross)}</b></div>
        <div><small>Reklamadan keyingi sof foyda</small><b class="${net >= 0 ? 'plus' : 'minus'}">${usd(net)}</b><em>${spend ? `har 1$ reklamaga ${(gross / spend).toFixed(1)}$ foyda` : ''}</em></div>
      </div>
      <div class="sc-bars">${list.sort((a, b) => n(b.sold) - n(a.sold)).map((r) => `<div><span>${e(r.name || 'Mahsulot')}</span><i style="width:${Math.max(6, (n(r.sold) / sales) * 100)}%"></i><b>${n(r.sold)} ta · ${usd(n(r.sold) * n(r.profit))}</b></div>`).join('')}</div>
      <p class="f-total">Prognoz: oyiga ${usd(data.budget)} byudjetda ≈${Math.round(fc)} murojaat → ≈<b>${Math.round(fSales)} ta sotuv</b> → sof foyda ≈<b class="${fNet >= 0 ? 'plus' : 'minus'}">${usd(fNet)}</b></p>`;
  }
  box.addEventListener('input', (ev) => { if (ev.target.id !== 'fBudget') calc(); });
  box.addEventListener('click', (ev) => {
    const d = ev.target.closest('[data-del]');
    if (ev.target.id !== 'scAdd' && !d) return;
    const v = read();
    if (d) v.rows.splice(Number(d.dataset.del), 1); else v.rows.push({ name: '', sold: '', profit: '' });
    if (!v.rows.length) v.rows.push({ name: '', sold: '', profit: '' });
    try { localStorage.setItem('funnelCalc', JSON.stringify(v)); } catch {}
    draw(window.__me);
  });
  box.addEventListener('click', async (ev) => {
    if (ev.target.id !== 'fApply') return;
    const b = Math.min(Math.max(Number(box.querySelector('#fBudget').value) || 1000, 100), 100000);
    try { const s = saved(); s.budget = b; localStorage.setItem('funnelCalc', JSON.stringify(s)); } catch {}
    ev.target.disabled = true;
    try { data = await window.__api('/api/funnel?budget=' + b); draw(window.__me); } catch (err) { window.toast?.(err.message); ev.target.disabled = false; }
  });
})();
