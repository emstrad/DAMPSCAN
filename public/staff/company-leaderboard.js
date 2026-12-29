/* Company, Leaderboard (the owner, 29 Dec 2026): Scott against Tom, this
   month's surveys booked from the customers each took, side by side with a
   crown on whoever is ahead, then who booked whom and every month's winner.
   Figures from lib/leaderboard.js. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var CROWN = '<svg viewBox="0 0 32 24" width="34" height="26" aria-hidden="true"><path d="M3 20h26l2-14-8 6-7-10-7 10-8-6z" fill="currentColor"/></svg>';
  var name = function (ym, o) { return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-GB', Object.assign({ month: 'long', timeZone: 'UTC' }, o || {})); };
  var s = function (n, one) { return n + ' ' + one + (n === 1 ? '' : 's'); };

  (global.DSCOTABS = global.DSCOTABS || {}).leaderboard = load;

  function race(d) {
    var box = node('div', 'lb-race'), top = Math.max.apply(null, d.scores.map(function (x) { return x.booked; }).concat([1]));
    d.scores.forEach(function (x) {
      var ahead = d.leader === x.person;
      var c = node('div', 'lb-side' + (ahead ? ' is-ahead' : ''));
      var crown = node('span', 'lb-crown'); if (ahead) crown.innerHTML = CROWN; c.appendChild(crown);
      c.appendChild(node('b', 'lb-name', x.person));
      c.appendChild(node('strong', 'lb-n', String(x.booked)));
      c.appendChild(node('span', 'c-sub', 'booked from ' + x.taken + ' taken'));
      var bar = node('i', 'lb-bar'), fill = node('i'); fill.style.width = Math.round(x.booked / top * 100) + '%'; bar.appendChild(fill); c.appendChild(bar);
      c.appendChild(node('small', 'c-sub', x.wins ? s(x.wins, 'month') + ' won' : 'No months won yet'));
      box.appendChild(c);
    });
    return box;
  }

  /* One line on how it stands. */
  function words(d) {
    if (!d.leader) return 'All to play for';
    if (d.leader === 'Draw') return 'Neck and neck';
    var gap = d.scores[0].booked - (d.scores[1] ? d.scores[1].booked : 0);
    return d.leader + ' leads by ' + gap;
  }

  async function load() {
    var box = document.getElementById('tab-leaderboard'), d;
    try { d = await U.get('/api/admin/pay?view=leaderboard'); } catch (e) { box.textContent = 'Could not load the leaderboard.'; return; }
    box.textContent = '';
    var a = node('section', 'mn-sec'); a.appendChild(node('h2', null, name(d.month)));
    a.appendChild(node('p', 'lb-say', words(d) + ' \u00b7 ' + (d.daysLeft === 1 ? 'last day' : d.daysLeft + ' days left')));
    a.appendChild(race(d)); box.appendChild(a);

    var b = node('section', 'mn-sec'); b.appendChild(node('h2', null, 'Booked this month'));
    if (!d.bookings.length) b.appendChild(node('p', 'c-sub', 'None yet. Tap I\u2019ve got this, then book them in.'));
    var rows = node('div', 'c-rows');
    d.bookings.forEach(function (x) {
      var r = node('button', 'c-row'); r.type = 'button';
      var l = node('span', 'c-l'); l.appendChild(node('b', null, x.name + (x.district ? ', ' + x.district : '')));
      l.appendChild(node('small', null, new Date(x.at).toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short' })));
      var g = node('span', 'c-r'); g.appendChild(node('span', 'c-tag is-info', x.person)); g.appendChild(node('span', 'c-chev', '\u203a'));
      r.appendChild(l); r.appendChild(g);
      r.addEventListener('click', function () { global.DSPOP.open(x.jobId, { onChange: load }); });
      rows.appendChild(r);
    });
    if (d.bookings.length) b.appendChild(rows);
    box.appendChild(b);

    var w = node('section', 'mn-sec'); w.appendChild(node('h2', null, 'Employee of the month'));
    if (!d.past.length) w.appendChild(node('p', 'c-sub', 'The first winner is crowned at the end of ' + name(d.month) + '.'));
    var past = node('div', 'c-rows');
    d.past.forEach(function (x) {
      var r = node('div', 'c-row lb-past'), l = node('span', 'c-l');
      l.appendChild(node('b', null, name(x.month, { year: 'numeric' })));
      l.appendChild(node('small', null, x.scores.map(function (y) { return y.person + ' ' + y.booked; }).join(' \u00b7 ')));
      var g = node('span', 'c-r'); g.appendChild(node('span', 'c-tag ' + (x.winner === 'Draw' ? '' : 'is-good'), x.winner));
      r.appendChild(l); r.appendChild(g); past.appendChild(r);
    });
    if (d.past.length) w.appendChild(past);
    box.appendChild(w);
  }
})(window);
