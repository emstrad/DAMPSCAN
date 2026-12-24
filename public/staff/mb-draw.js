/* The money board's still parts: the four tiles, the month's days, the race with
   last month, the next survey, who has been paid and what has come in. Everything
   is drawn from one picture (lib/money-board.js); the moving parts are money-board.js. */
(function (global) {
  'use strict';
  var M = global.DSMB, node = M.node, pounds = M.pounds;
  var $ = function (id) { return document.getElementById(id); };
  var full = M.full = function (p) { var n = Number(p) || 0; return (n < 0 ? '-' : '') + '£' + (Math.abs(n) / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); };
  var nice = function (d, o) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', Object.assign({ timeZone: 'UTC' }, o)); };
  M.london = function () { var n = new Date(); return { day: n.toLocaleDateString('en-CA', { timeZone: 'Europe/London' }), time: n.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' }), week: n.toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'short' }) }; };

  function row(name, right, small, cls) {
    var r = node('div', 'mb-row' + (cls ? ' ' + cls : ''));
    r.appendChild(node('span', null, name)); r.appendChild(node('em', null, right)); r.appendChild(node('small', null, small));
    return r;
  }
  var said = function (into, before, bold, after) { into.textContent = ''; into.appendChild(document.createTextNode(before)); if (bold) into.appendChild(node('b', null, bold)); if (after) into.appendChild(document.createTextNode(after)); };
  var who = M.who = function (p) { return p.name + (p.area ? ', ' + p.area : ''); };

  M.clock = function () { var l = M.london(); $('clock').textContent = nice(l.day, { weekday: 'long', day: 'numeric', month: 'long' }) + ', ' + l.time; };

  /** Everything but the big number. `v` may be a moment on the way: today's and the month's money so far. */
  M.draw = function (d, v) {
    v = v || { today: d.today, month: d.month, stripe: d.stripe, tide: d.tide };
    var parts = $('parts'), month = nice(M.london().day, { month: 'long' }); parts.textContent = '';
    [[d.estimate ? 'Tide, estimated' : 'Tide', full(v.tide)], ['Stripe', v.stripe == null ? 'Not answering' : full(v.stripe)], ['Tax pot', full(d.taxPot)], ['Owed to the team', d.owed == null ? 'Hidden' : full(d.owed)]]
      .forEach(function (p) { var x = node('div'); x.appendChild(node('span', null, p[0])); x.appendChild(node('b', null, p[1])); parts.appendChild(x); });

    said($('month'), 'Money in, ' + month + ': ', pounds(v.month), d.streak > 1 ? ', ' + d.streak + ' days in a row' : '');
    var race = $('race'), gap = d.race ? v.month - d.race.then : 0;
    if (d.race) said(race, '', pounds(Math.abs(gap)), (gap >= 0 ? ' ahead of ' : ' behind ') + nice(d.race.month + '-01', { month: 'long' }));
    else said(race, d.best.day ? 'Best day: ' : '', d.best.day ? pounds(d.best.day.pence) : '', d.best.day ? ', ' + nice(d.best.day.on, { day: 'numeric', month: 'long' }) : '');

    /* Bars keep their place, so a new amount grows rather than redraws. */
    var bars = $('bars'), now = d.days.length - 1, days = d.days.slice(0, -1).concat(Math.max(0, v.today)), top = Math.max.apply(null, days.concat(1));
    /* Every day of the month has its place from the first, so the bars never change width. */
    var l = M.london(), size = new Date(Date.UTC(+l.day.slice(0, 4), +l.day.slice(5, 7), 0)).getUTCDate();
    while (days.length < size) days.push(0);
    while (bars.children.length > days.length) bars.lastChild.remove();
    days.forEach(function (p, i) {
      var b = bars.children[i];
      if (!b) { b = node('div'); b.appendChild(node('span')); b.appendChild(node('i')); b.appendChild(document.createTextNode(String(i + 1))); bars.appendChild(b); }
      b.className = i === now ? 'is-now' : i > now ? 'is-next' : '';
      b.firstChild.textContent = p ? pounds(p) : ''; b.children[1].style.height = 'max(3px, ' + (p / top * 72) + '%)';
    });

    var n = d.next;
    if (n) said($('next'), 'Next: ', (n.day === l.day ? 'today' : nice(n.day, { weekday: 'long' })) + ' ' + n.time, [n.who, n.area].filter(Boolean).map(function (x) { return ', ' + x; }).join('')); else said($('next'), 'Nothing booked next');
    said($('ahead'), 'Booked ahead: ', pounds(d.ahead.pence), ', ' + d.ahead.n + ' survey' + (d.ahead.n === 1 ? '' : 's'));
    var paid = $('paid'); paid.textContent = '';
    d.paid.forEach(function (p) { paid.appendChild(row(p.who, p.pence == null ? 'Paid' : full(p.pence), nice(p.day, { day: 'numeric', month: 'short' }))); });
  };

  /** The list on the right; `fresh` is the key of one that has just landed. */
  M.list = function (rows, fresh) {
    var l = M.london(), box = $('in-list'); box.textContent = '';
    rows.forEach(function (p) {
      var on = p.key === fresh ? 'just now' : p.day === l.day ? 'today ' + new Date(p.at).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' }) : nice(p.day, { day: 'numeric', month: 'short' });
      box.appendChild(row(who(p), full(p.pence), p.how + ', ' + on, p.key === fresh ? 'is-new' : ''));
    });
    if (!rows.length) box.appendChild(row('Nothing in yet', '', ''));
  };
  M.note = function (pill, words, gold) {
    var n = $('note'); n.textContent = ''; n.classList.remove('is-new'); void n.offsetWidth;
    if (pill) { n.appendChild(node('span', 'mb-pill' + (gold ? ' is-gold' : ''), pill)); n.classList.add('is-new'); }
    if (words) n.appendChild(node(pill ? 'b' : 'span', null, words));
  };
})(window);
