/* "What we've found" on an area page: the counts and causes from our own survey
   reports in this area (lib/area-findings.js, through /api/quote?doc=findings),
   shown only once the owners have approved it and three surveys sit here. Never
   a name, a street or a price. Stays hidden otherwise, so nothing empty shows. */
(function () {
  'use strict';
  var box = document.getElementById('area-findings');
  if (!box || !window.fetch) return;
  var PLURAL = { 'living room': 'living rooms', wc: 'WCs', stairs: 'stairs', utility: 'utility rooms', 'dining room': 'dining rooms' };
  var many = function (r) { return PLURAL[r] || r + 's'; };
  var list = function (xs) { return xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1]; };
  var el = function (tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
  fetch('/api/quote?doc=findings&area=' + encodeURIComponent(box.getAttribute('data-area')))
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (d) {
      var s = d && d.section;
      if (!s) return;
      var st = el('style', null, '.af-bars{list-style:none;margin:0 0 16px;padding:0;display:grid;gap:10px}.af-bar{display:grid;gap:4px}.af-bar span{display:flex;justify-content:space-between;gap:8px}.af-track{height:8px;border-radius:8px;background:var(--line)}.af-fill{display:block;height:100%;border-radius:8px;background:var(--accent)}');
      box.appendChild(st);
      box.appendChild(el('h2', null, 'What we’ve found in ' + s.name));
      var when = s.updated ? new Date(s.updated + '-01T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : null;
      box.appendChild(el('p', null, 'From the ' + s.count + ' homes we have surveyed in ' + s.name + ', taken from our own written reports' + (when ? ', up to ' + when : '') + '. The main cause we found:'));
      var ul = el('ul', 'af-bars');
      s.causes.forEach(function (c) {
        var li = el('li', 'af-bar'), row = el('span');
        row.appendChild(el('b', null, c.label.charAt(0).toUpperCase() + c.label.slice(1)));
        row.appendChild(el('span', null, c.n + (c.n === 1 ? ' home' : ' homes')));
        var track = el('i', 'af-track'), fill = el('i', 'af-fill'); fill.style.width = c.pct + '%'; track.appendChild(fill);
        li.appendChild(row); li.appendChild(track); ul.appendChild(li);
      });
      box.appendChild(ul);
      if (s.rooms && s.rooms.length) box.appendChild(el('p', null, 'Where damp showed up most: ' + list(s.rooms.map(many)) + '.'));
      box.hidden = false;
    })
    .catch(function () { /* nothing shown is the safe failure */ });
})();
