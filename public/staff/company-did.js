/* Assistants, What they did (the owner, 31 Dec 2026): Charvis and Jarvis, a tile each with what they did today and the week
   behind it, whether every run went, what may act by itself, and their limits. lib/assistants-did.js. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node, T = global.DSTILES;
  var day = function (d, today) { return d === today ? 'Today' : new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short', timeZone: 'UTC' }); };
  var cap = function (s) { return s.charAt(0).toUpperCase() + s.slice(1); };

  function list(box, w, today) {
    if (!w.items.length) { box.appendChild(node('p', 'mn-say', 'Nothing this week.')); return; }
    var at = null, rows = null;
    w.items.forEach(function (i) {
      if (i.day !== at) { at = i.day; box.appendChild(node('h3', 'pay-h', day(at, today))); rows = T.rows(box, []); }
      rows.appendChild(T.row(cap(i.what), i.business, new Date(i.at).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' })));
    });
  }

  (global.DSCOTABS = global.DSCOTABS || {}).did = async function () {
    var box = document.getElementById('tab-did'), d;
    try { d = await U.get('/api/admin/run-sheet?view=did'); } catch (e) { box.textContent = 'This is for the owners.'; return; }
    box.textContent = '';
    var big = d.people.map(function (w) { return { key: 'did-' + w.name, label: w.name + (w.owner ? ', ' + w.owner + '\u2019s' : ''), figure: w.today ? w.today + (w.today === 1 ? ' thing' : ' things') : 'Nothing yet', sub: 'Today, ' + w.items.length + ' this week', fill: function (b) { list(b, w, d.today); } }; });
    big.push({ label: 'What runs by itself', figure: d.runs.bad ? d.runs.bad + ' to look at' : 'All ran', sub: d.runs.bad ? d.runs.names.slice(0, 2).join(', ') + (d.runs.bad > 2 ? ' and ' + (d.runs.bad - 2) + ' more' : '') : 'Open the run sheet', tone: d.runs.bad ? 'todo' : 'good', href: '/staff/run-sheet.html' });
    T.draw(box, big, [{ key: 'limits', label: 'Their limits', figure: 'Outreach and reviews', sub: 'Pause it, or set how many a day', fill: function (b) { var f = node('form', 'co-form'); b.appendChild(f); global.DSLIMITS.mount(f).catch(function () { f.textContent = 'Could not load. Try again.'; }); } }]);
    T.rows(T.panel(box, 'Allowed to act by itself?'), d.switches.map(function (s) { var r = T.row(s.name, s.said); r.querySelector('.c-r').appendChild(node('span', 'c-tag ' + (s.on ? 'is-good' : ''), s.on ? 'On' : 'Off')); return r; }));
  };
})(window);
