/* Company, Accountant (the owner, 20 Nov 2026): what to put right first, every
   filing and payment date with the days left, the company year's figures, the
   year's records to download, and the questions to take to the accountant.
   Figures from lib/accountant.js; each check opens the tab where it is put right. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var money = function (p) { var n = Number(p) || 0; return (n < 0 ? '−' : '') + '£' + Math.round(Math.abs(n) / 100).toLocaleString('en-GB'); };
  var day = function (d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
  var loaded = false;

  (global.DSCOTABS = global.DSCOTABS || {}).accountant = function () { if (!loaded) load(); };

  var when = function (n) { return n < 0 ? Math.abs(n) + ' days ago' : n === 0 ? 'today' : n < 62 ? 'in ' + n + ' days' : 'in ' + Math.round(n / 30.44) + ' months'; };

  async function load() {
    var box = document.getElementById('tab-accountant'), d;
    try { d = await U.get('/api/admin/pay?view=accountant'); } catch (e) { box.textContent = 'This is for the owners.'; return; }
    loaded = true; box.textContent = '';
    var T = global.DSTILES, f = d.figures, ahead = d.dates.filter(function (x) { return x.days >= 0; }), next = ahead[0], late = d.dates.filter(function (x) { return x.days < 0; });
    var tile = function (into, label, value, sub) { var k = node('div', 'mn-tile'); k.appendChild(node('small', null, label)); k.appendChild(node('b', null, value)); if (sub) k.appendChild(node('span', null, sub)); into.appendChild(k); };
    T.draw(box, [
      { key: 'fix', label: 'Put right first', figure: String(d.checks.length), sub: d.checks.length ? d.checks[0].text : 'All in order', tone: d.checks.length ? 'todo' : 'good', fill: function (b) {
        if (!d.checks.length) { b.appendChild(node('p', 'mn-say tide-ok', 'All in order.')); return; }
        T.rows(b, d.checks.map(function (x) { return T.row(x.text, null, null, function () { if (x.who && global.DSCOPAY) { global.DSCOPAY.open(x.who); return; } T.close(); if (global.DSCOSHOW) global.DSCOSHOW(x.tab); if (x.tile) global.DSTILES.open(x.tile); }, x.bad ? 'is-bad' : ''); }));
      } },
      { key: 'dates', label: 'Next date', figure: next ? day(next.day) : 'None', sub: next ? next.what + ', ' + when(next.days) : '', tone: late.length || (next && next.days <= 60) ? 'todo' : '', fill: function (b) {
        T.rows(b, d.dates.map(function (x) { return T.row(x.what, when(x.days), day(x.day), null, x.days <= 60 ? 'is-bad' : ''); }));
      } },
      { key: 'year', label: 'Company year so far', figure: money(f.profit), sub: 'Profit, to ' + day(d.year.to), fill: function (b) {
        var t = node('div', 'mn-tiles'); b.appendChild(t);
        tile(t, 'Money in', money(f.in), f.surveys + ' surveys since ' + day(d.year.from));
        tile(t, 'Profit', money(f.profit), 'after ' + money(f.cost) + ' costs');
        tile(t, 'Corp tax estimate', money(f.tax));
        tile(t, 'Dividends paid', money(f.dividends), money(Math.max(0, f.afterTax - f.dividends)) + ' more available');
      } }
    ]);
    var p = T.panel(box, 'To send them'), links = node('div', 'acc-dl');
    var link = function (label, from, to) { var a = node('a', 'btn btn--ghost', label); a.href = '/api/admin/pay?view=accounts&from=' + from + (to ? '&to=' + to : ''); a.setAttribute('download', ''); links.appendChild(a); };
    link('Download the company year', d.year.from, '');
    var m0 = d.today.slice(0, 8) + '01', e = new Date(m0 + 'T12:00:00Z'); e.setUTCDate(0); var lastEnd = e.toISOString().slice(0, 10);
    if (lastEnd >= d.year.from) link('Download last month', lastEnd.slice(0, 8) + '01', lastEnd);
    p.appendChild(links);
    T.rows(T.panel(box, 'To ask them'), d.questions.map(function (q) { return T.row(q); }));
  }
})(window);
