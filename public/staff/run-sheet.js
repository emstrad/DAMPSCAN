/* The Run sheet (the owner, 31 Dec 2026): every schedule in one place, what has run today and what it did, what is
   late, and what may act by itself. Figures from lib/run-sheet.js; asked again each minute while it is open. */
(function () {
  'use strict';
  var el = function (id) { return document.getElementById(id); };
  var TAG = { done: 'Done', due: 'To come', late: 'Late', problem: 'Problem', quiet: 'Not seen', off: 'Off', on: 'Running' };
  function node(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  async function get(url) {
    var r = await fetch(url, { headers: { accept: 'application/json' }, credentials: 'same-origin' });
    if (r.status === 401) { location.href = '/staff'; throw new Error('signed out'); }
    var d = await r.json();
    if (!r.ok) throw new Error(r.status === 403 ? 'The run sheet is for Scott and Tom.' : 'Could not load. Try again in a moment.');
    return d;
  }
  function what(name, sub) { var w = node('span', 'rs-what'); w.appendChild(node('b', null, name)); if (sub) w.appendChild(node('small', null, sub)); return w; }

  /* A run: tap for what it does. Whatever was open stays open when the page refreshes. */
  function row(r, timed, open) {
    var li = node('li'), d = node('details'), s = node('summary', 'rs-row');
    d.dataset.key = r.key + (r.time || ''); d.open = open.indexOf(d.dataset.key) !== -1;
    if (timed) s.appendChild(node('span', 'rs-clock', r.clock));
    s.appendChild(what(r.name, r.did || r.said || (timed ? r.by : r.cadence)));
    s.appendChild(node('span', 'rs-tag is-' + r.state, TAG[r.state]));
    d.appendChild(s);
    var m = node('div', 'rs-more'), ul = node('ul'); r.does.forEach(function (x) { ul.appendChild(node('li', null, x)); }); m.appendChild(ul);
    m.appendChild(node('p', null, r.by + ' runs it. ' + r.cadence + '.' + (r.last ? ' Last ' + (r.last.said ? r.last.when + ': ' + r.last.said : r.last.when) + '.' : '')));
    d.appendChild(m); li.appendChild(d);
    return li;
  }
  function fill(id, list, make, empty) { var box = el(id); box.textContent = ''; list.forEach(function (x) { box.appendChild(make(x)); }); if (!list.length) box.appendChild(node('li', 'rs-empty', empty)); }

  function draw(d) {
    var open = [].map.call(document.querySelectorAll('details[open][data-key]'), function (x) { return x.dataset.key; });
    el('day').textContent = new Date(d.today + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }) + ', ' + d.clock;
    var s = el('state'); s.className = 'rs-state ' + (d.bad ? 'is-bad' : 'is-good');
    s.textContent = d.bad ? 'Needs a look: ' + d.badNames.join(', ') : 'Everything is running';
    fill('today', d.day, function (r) { return row(r, true, open); }, 'Nothing today.');
    fill('always', d.always, function (r) { return row(r, false, open); }, '');
    fill('later', d.later, function (r) { return row(r, false, open); }, '');
    fill('switches', d.switches, function (w) {
      var li = node('li'), a = node(w.href ? 'a' : 'div', 'rs-row'); if (w.href) a.href = w.href;
      a.appendChild(what(w.name, w.said)); a.appendChild(node('span', 'rs-tag is-' + (w.on ? 'on' : 'wait'), w.on ? 'Yes' : 'Not yet')); li.appendChild(a); return li;
    }, '');
    fill('log', d.log, function (l) { var li = node('li'), r = node('div', 'rs-row'); r.appendChild(what(l.said || l.name, l.said ? l.name : null)); r.appendChild(node('span', 'rs-tag is-' + (l.ok ? '' : 'problem'), l.when)); li.appendChild(r); return li; }, 'Filling up from today.');
    el('main').hidden = false;
  }

  /* The Dots' rules as saved, headings and lines only. */
  el('rules').addEventListener('toggle', async function () {
    var box = el('rules-body');
    if (!el('rules').open || box.childNodes.length) return;
    try {
      var r = (await get('/api/admin/run-sheet?rules=1')).rules;
      if (!r) { box.appendChild(node('p', null, 'Not written yet.')); return; }
      r.body.split('\n').forEach(function (line) {
        var t = line.replace(/\*\*/g, '').trim(); if (!t) return;
        box.appendChild(/^#+ /.test(t) ? node('h3', null, t.replace(/^#+ /, '').replace(/^what-is-live$/, 'What is live')) : node('p', null, t));
      });
    } catch (e) { box.appendChild(node('p', null, e.message)); }
  });

  async function load() {
    try { draw(await get('/api/admin/run-sheet')); } catch (e) { var s = el('state'); s.className = 'rs-state is-bad'; s.textContent = e.message; }
  }
  load();
  setInterval(function () { if (!document.hidden) load(); }, 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
})();
