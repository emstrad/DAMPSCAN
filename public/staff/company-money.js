/* Company, Money (the owners' plan, 15 Nov 2026): money in, costs and profit
   for the period, as three big tiles and a tile for each other part (tiles.js), the company's own money only (from 10 Nov 2026); where the
   money went, who gets what, card payments and tax (company-money-parts.js);
   the VAT threshold; ways to lower this year's tax; and the expenses log with
   receipts. Figures from lib/company-money.js. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var el = function (id) { return document.getElementById(id); };
  var money = function (p) { var n = Number(p) || 0; return (n < 0 ? '−' : '') + '£' + (Math.abs(n) / 100).toLocaleString('en-GB', { minimumFractionDigits: Math.abs(n) % 100 ? 2 : 0, maximumFractionDigits: 2 }); };
  var month = function (d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }); };
  var day = function (d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
  var today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  var shift = function (months) { var d = new Date(today.slice(0, 8) + '01T12:00:00Z'); d.setUTCMonth(d.getUTCMonth() + months); return d.toISOString().slice(0, 10); };
  /* The company year: its first from incorporation (10 Nov 2026) to 30 Nov 2027, then December to November. */
  var yearStart = function () { if (today <= '2027-11-30') return '2026-11-10'; var y = Number(today.slice(0, 4)); return (Number(today.slice(5, 7)) === 12 ? y : y - 1) + '-12-01'; };
  var RANGES = [['month', 'This month', function () { return [shift(0), '']; }], ['last', 'Last month', function () { var e = new Date(shift(0) + 'T12:00:00Z'); e.setUTCDate(0); return [shift(-1), e.toISOString().slice(0, 10)]; }],
    ['year', 'Company year', function () { return [yearStart(), '']; }]];
  var state = { range: 'year', data: null, loaded: false };

  (global.DSCOTABS = global.DSCOTABS || {}).money = function () { if (!state.loaded) load(); };

  async function load() {
    var r = RANGES.filter(function (x) { return x[0] === state.range; })[0][2]();
    try { state.data = await U.get('/api/admin/pay?view=money&from=' + r[0] + (r[1] ? '&to=' + r[1] : '')); } catch (e) { el('tab-money').textContent = 'Money is for the owners.'; return; }
    state.loaded = true; draw();
  }

  function tile(label, value, sub, cls) { var t = node('div', 'mn-tile' + (cls ? ' ' + cls : '')); t.appendChild(node('small', null, label)); t.appendChild(node('b', null, value)); if (sub) t.appendChild(node('span', null, sub)); return t; }
  function sectionIn(box) { return function (title) { var s = node('section', 'mn-sec'); if (title) s.appendChild(node('h2', null, title)); box.appendChild(s); return s; }; }

  /* Three big figures, then a tile for each other part; what is behind each opens in a pop-up (the owner, 31 Dec 2026). */
  function draw() {
    var d = state.data, box = el('tab-money'), T = global.DSTILES, P = global.DSMONEYPARTS, p = d.period, x = d.tax, v = d.vat, m = d.moneyIn, c = d.cards;
    var pc = Math.min(100, Math.round(100 * v.rolling / v.limit)), saves = d.ideas.reduce(function (t, i) { return t + i.saves; }, 0);
    box.textContent = '';
    box.appendChild(T.choose(RANGES, state.range, function (k) { state.range = k; load(); }, 'Period'));
    var small = [];
    if (m) small.push({ key: 'payments', label: 'Payments, last ' + m.days + ' days', figure: money(m.rows.reduce(function (t, r) { return t + r.pence; }, 0)), sub: money(m.today) + ' today, ' + money(m.week) + ' this week', fill: function (b) { global.DSMONEYIN.draw(b, m, load); } });
    small.push({ key: 'tax', label: 'Tax', figure: money(x.estimate), sub: x.toMove > 0 ? money(x.toMove) + ' to move to tax savings' : x.gap < 0 ? money(-x.gap) + ' short of the tax due' : 'All set aside', tone: x.toMove > 0 || x.gap < 0 ? 'todo' : 'good', fill: function (b) { P.tax(d, sectionIn(b), tile, money, day); } });
    if (c) small.push({ key: 'cards', label: 'Card payments', figure: money(c.taken), sub: money(c.fees) + ' in Stripe fees', fill: function (b) { P.cards(d, sectionIn(b), tile, money); } });
    small.push({ key: 'vat', label: 'VAT threshold', figure: pc + '%', sub: v.over ? 'Over: register now' : v.crossOn ? 'Reached around ' + month(v.crossOn) : 'Not close yet', tone: v.over || pc >= 80 ? 'todo' : '', bar: pc, fill: function (b) { vat(b, v, pc, d.start); } });
    small.push({ key: 'ideas', label: 'Ways to lower the tax', figure: String(d.ideas.length), sub: 'Up to \u00a3' + Math.round(saves / 100).toLocaleString('en-GB') + ' to save', fill: function (b) { ideas(b, d.ideas); } });
    small.push({ label: 'Money board', figure: 'For the wall', sub: 'Live, with sound', href: '/staff/money-board.html' });
    T.draw(box, [
      { key: 'in', label: 'Money in', figure: money(p.in), sub: p.surveys + ' survey' + (p.surveys === 1 ? '' : 's') + ' paid in full', fill: function (b) { P.flow(d, sectionIn(b), money); P.who(d, sectionIn(b), money); } },
      { key: 'costs', label: 'Costs', figure: money(p.cost), sub: 'Open to add one', fill: function (b) { costs(b, d); } },
      { key: 'profit', label: 'Profit', figure: money(p.profit), sub: p.in ? Math.round(100 * p.profit / p.in) + '% of money in' : 'Since ' + day(d.start), tone: p.profit < 0 ? 'todo' : '', bar: p.in ? Math.max(0, 100 * p.profit / p.in) : 0 }
    ], small);
  }

  /* VAT: the company's rolling 12 months against the threshold. */
  function vat(box, v, pc, start) {
    var bar = node('div', 'mn-bar'), fill = node('i'); fill.style.width = pc + '%'; if (pc >= 80) bar.classList.add('is-near'); bar.appendChild(fill); box.appendChild(bar);
    box.appendChild(node('p', 'mn-say', money(v.rolling) + ' of ' + money(v.limit) + ' in the last 12 months (' + pc + '%), counted from ' + day(start) + '.'));
    box.appendChild(node('p', 'mn-say' + (pc >= 80 || v.over ? ' is-bad' : ''), v.over ? 'Over the threshold: register for VAT with your accountant now.' : v.crossOn ? 'At ' + money(v.perMonth) + ' a month you would reach it around ' + month(v.crossOn) + '.' : 'Not enough work yet to project.'));
  }

  /* Costs: add one, each kind biggest first, then every cost logged by hand. */
  function costs(box, d) {
    var p = d.period, max = Math.max.apply(null, p.costs.map(function (x) { return x.pence; }).concat([1]));
    expenseForm(box);
    if (!p.costs.length) box.appendChild(node('p', 'mn-say', 'None in this period.'));
    p.costs.slice().sort(function (a, b) { return b.pence - a.pence; }).forEach(function (x) {
      var r2 = node('div', 'mn-cost'); r2.appendChild(node('span', null, x.name)); r2.appendChild(node('b', null, money(x.pence)));
      var b2 = node('div', 'mn-bar mn-bar--thin'), f2 = node('i'); f2.style.width = Math.round(100 * x.pence / max) + '%'; b2.appendChild(f2); r2.appendChild(b2); box.appendChild(r2);
    });
    if (d.expenses.length) box.appendChild(node('h3', 'pay-h', 'Logged by hand'));
    d.expenses.forEach(function (e) {
      var r3 = node('div', 'pay-line is-out');
      var left = node('div'); left.appendChild(node('span', 'pay-line-what', e.category + (e.what ? ': ' + e.what : ''))); left.appendChild(node('small', null, day(e.day) + (e.by ? ', by ' + e.by : '')));
      var acts = node('span', 'mn-acts'); left.appendChild(acts);
      if (e.receipt) { var a = node('a', 'pay-rm', 'Receipt'); a.href = '/api/admin/attachment?path=' + encodeURIComponent(e.receipt); a.dataset.view = '1'; a.dataset.name = 'Receipt'; acts.appendChild(a); }
      var rm = node('button', 'pay-rm', 'Remove'); rm.type = 'button';
      rm.addEventListener('click', async function () { if (!global.confirm('Remove this expense of ' + money(e.pence) + '?')) return; await U.send('/api/admin/pay', { op: 'unexpense', id: e.id }); load(); });
      acts.appendChild(rm);
      r3.appendChild(left); var amt = node('div', 'pay-line-amt'); amt.appendChild(node('b', null, money(e.pence))); r3.appendChild(amt);
      box.appendChild(r3);
    });
  }

  /* Ways to lower this year's tax, each with what it would save at this year's rate. */
  function ideas(box, list) {
    list.forEach(function (i) {
      var k = node('details', 'mn-idea'); var s = node('summary'); s.appendChild(node('span', null, i.title)); s.appendChild(node('b', null, 'saves ' + money(i.saves) + ' on ' + money(i.example))); k.appendChild(s);
      k.appendChild(node('p', null, i.says)); box.appendChild(k);
    });
    box.appendChild(node('p', 'mn-say', 'Prompts to check with your accountant, not advice.'));
  }

  /* A cost with its receipt photo, straight to storage like the booking form's photos. */
  function expenseForm(into) {
    var f = node('form', 'pay-form');
    var amt = document.createElement('input'); amt.type = 'number'; amt.step = '0.01'; amt.min = '0.01'; amt.inputMode = 'decimal'; amt.placeholder = 'Amount, £'; amt.setAttribute('aria-label', 'Amount in pounds');
    var on = document.createElement('input'); on.type = 'date'; on.value = today; on.setAttribute('aria-label', 'Date');
    var cat = document.createElement('select'); cat.setAttribute('aria-label', 'What for');
    state.data.categories.forEach(function (x) { var o = document.createElement('option'); o.textContent = x; cat.appendChild(o); });
    var what = document.createElement('input'); what.type = 'text'; what.placeholder = 'What (optional)'; what.setAttribute('aria-label', 'What');
    var file = document.createElement('input'); file.type = 'file'; file.accept = 'image/*,application/pdf'; file.setAttribute('aria-label', 'Receipt');
    var go = node('button', 'btn btn--primary', 'Add cost'); go.type = 'submit';
    var msg = node('p', 'panel-note');
    [amt, on, cat, what, file, go, msg].forEach(function (x) { f.appendChild(x); });
    f.addEventListener('submit', async function (e) {
      e.preventDefault();
      var pence = Math.round(Number(amt.value) * 100);
      if (!(pence > 0)) { msg.textContent = 'Enter the amount.'; return; }
      go.disabled = true; msg.textContent = '';
      var receipt = null;
      try { if (file.files && file.files[0]) receipt = await upload(file.files[0]); } catch (er) { msg.textContent = 'The receipt did not upload. Saved without it.'; }
      var r = await U.send('/api/admin/pay', { op: 'expense', pence: pence, day: on.value, category: cat.value, what: what.value, receipt: receipt });
      go.disabled = false;
      if (!r.ok) { msg.textContent = (r.data && r.data.error) || 'Not saved.'; return; }
      load();
    });
    into.appendChild(f);
  }
  function upload(file) {
    return fetch('/api/upload?mode=presign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: file.name, type: file.type }) })
      .then(function (r) { return r.json(); }).then(function (s) {
        if (s.ok && s.url) return fetch(s.url, { method: 'PUT', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file }).then(function (r) { if (!r.ok) throw new Error(); return s.path; });
        return fetch('/api/upload?name=' + encodeURIComponent(file.name), { method: 'POST', headers: { 'Content-Type': file.type || 'application/octet-stream' }, body: file })
          .then(function (r) { return r.json(); }).then(function (x) { if (!x.ok || !x.path) throw new Error(); return x.path; });
      });
  }
})(window);
