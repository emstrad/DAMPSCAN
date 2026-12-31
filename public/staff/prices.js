/* Money, Prices (the owner, 31 Dec 2026: Money and rates retired, its earnings repeated Pay): what each survey costs,
   what its surveyor is paid and how long it takes, one tap to change. New bookings use it; surveys already booked keep
   what they were agreed at. The tax and the split are on Pay. */
(function (global) {
  'use strict';
  /* An old link to a job (jobs.html#job-7) opens that survey's card. */
  var job = /^#job-\d+$/.exec(global.location.hash);
  if (job) { global.location.replace('/staff/surveys.html' + global.location.search + job[0]); return; }
  var U = global.DSUI, node = U.node, T = global.DSTILES, el = function (id) { return document.getElementById(id); };
  var pounds = function (p) { return '\u00a3' + (p / 100).toLocaleString('en-GB', { minimumFractionDigits: p % 100 ? 2 : 0 }); };
  var time = function (m) { var h = Math.floor(m / 60), r = m % 60; return [h ? h + (h === 1 ? ' hour' : ' hours') : '', r ? r + ' min' : ''].filter(Boolean).join(' '); };
  var rates = [];

  async function load() {
    try { rates = (await U.get('/api/admin/rates')).rates; } catch (e) { el('state').hidden = false; el('state').textContent = 'Prices are for managers.'; return; }
    el('state').hidden = true; var box = el('prices'); box.textContent = '';
    var on = rates.filter(function (r) { return r.active; }), both = function (r) { return /^dt-/.test(r.key); };
    [['Damp survey', on.filter(function (r) { return !both(r); })], ['Damp and timber', on.filter(both)]].forEach(function (g) {
      if (!g[1].length) return;
      T.rows(T.panel(box, g[0]), g[1].map(function (r) {
        return T.row(r.label, 'Surveyor ' + pounds(r.surveyorFeePence) + ', ' + time(r.minutes || 60), pounds(r.pricePence), function () { T.pop({ key: 'rate-' + r.key, label: r.label, fill: function (b) { form(b, r); } }); });
      }));
    });
  }

  function form(box, r) {
    var f = node('form', 'pay-form'), msg = node('p', 'panel-note', 'For new bookings, at every survey company. Surveys already booked keep their price.');
    var field = function (label, v) { var l = node('label', 'pay-field'), i = node('input'); l.appendChild(node('span', null, label)); i.type = 'text'; if (label !== 'Name') i.inputMode = 'decimal'; i.value = v; l.appendChild(i); f.appendChild(l); return i; };
    var name = field('Name', r.label), price = field('Price, \u00a3', (r.pricePence / 100).toFixed(2)), fee = field('Surveyor, \u00a3', (r.surveyorFeePence / 100).toFixed(2)), mins = field('Minutes on site', String(r.minutes || 60));
    var go = node('button', 'btn btn--primary', 'Save'); go.type = 'submit'; f.appendChild(go); msg.setAttribute('role', 'status'); f.appendChild(msg);
    f.addEventListener('submit', async function (e) {
      e.preventDefault();
      var p = U.toPence(price.value), s = U.toPence(fee.value), m = Number(mins.value);
      if (p === null || s === null) { msg.textContent = 'The price and the fee must be numbers.'; return; }
      if (!(m >= 15 && m <= 480)) { msg.textContent = 'Minutes on site: 15 to 480.'; return; }
      go.disabled = true;
      var out = await U.send('/api/admin/rates', { rates: [{ key: r.key, label: name.value.trim() || r.label, pricePence: p, surveyorFeePence: s, position: r.position, minutes: m }] }).catch(function () { return { ok: false }; });
      go.disabled = false;
      if (!out.ok) { var er = (out.data && out.data.errors) || {}; msg.textContent = er[Object.keys(er)[0]] || 'Not saved. Try again.'; return; }
      T.close(); load();
    });
    box.appendChild(f);
  }
  el('refresh').addEventListener('click', load);
  el('logout').addEventListener('click', async function () { await fetch('/api/auth/logout', { method: 'POST' }); global.location.replace('/staff'); });
  load();
})(window);
