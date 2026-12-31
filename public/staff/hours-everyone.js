/* Diary, Hours (the owner, 31 Dec 2026): every surveyor's hours side by side for the next two weeks, a day to a row, so a
   gap in the cover is seen at a glance. Tap a name for their calendar beneath. Managers only (hours.js asks who you are). */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };
  var short = function (t) { var h = Number(t.slice(0, 2)), m = t.slice(3); return (h > 12 ? h - 12 : h) + (m === '00' ? '' : ':' + m); };
  var iso = function (n) { var d = new Date(); d.setUTCHours(12, 0, 0, 0); return new Date(d.getTime() + n * 86400000).toISOString().slice(0, 10); };

  async function draw(people, who, pick) {
    var box = document.getElementById('all-grid'), from = iso(0), d;
    try { d = await U.get('/api/admin/hours?surveyor=all&from=' + from + '&to=' + iso(13)); } catch (e) { return; }
    var t = node('table', 'hrs-grid'), head = node('tr'); box.textContent = '';
    head.appendChild(node('th', null, ''));
    people.forEach(function (s) {
      var th = node('th'), b = node('button', 'hrs-who', cap(s)); b.type = 'button'; b.setAttribute('aria-pressed', String(s === who)); b.addEventListener('click', function () { pick(s); }); th.appendChild(b); head.appendChild(th);
    });
    t.appendChild(head);
    for (var i = 0; i < 14; i += 1) (function (day) {
      var on = d.hours.filter(function (h) { return h.date === day; }), at = new Date(day + 'T12:00:00Z'), r = node('tr', on.length ? '' : 'is-none');
      r.appendChild(node('th', null, at.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', timeZone: 'UTC' })));
      people.forEach(function (s) {
        var mine = on.filter(function (h) { return h.surveyor === s; }), c = node('td', mine.length ? 'is-on' : ''); c.textContent = mine.length ? mine.map(function (h) { return short(h.start) + '-' + short(h.end); }).join(', ') : '\u2013';
        c.setAttribute('aria-label', cap(s) + ': ' + (mine.length ? mine.map(function (h) { return h.start + ' to ' + h.end; }).join(', ') : 'off')); r.appendChild(c);
      });
      t.appendChild(r);
    })(iso(i));
    box.appendChild(t); document.getElementById('everyone').hidden = false;
  }
  global.DSHOURSALL = { draw: draw };
})(window);
