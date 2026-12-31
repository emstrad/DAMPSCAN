/* The dashboard's look for every other page of the business (the owner, 31 Dec 2026): figures as same-size tiles, the
   first few big, and what is behind each one in a full pop-up. DSTILES.draw(mount, big, small) draws them; a tile is
   { key, label, figure, sub, tone, fill(box) } or { open() } or { href }. Drawn again after a save, an open pop-up
   fills itself again, so nothing closes under you. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node, all = {}, dlg = null, now = null, want = null;

  function pop(t, from) {
    if (!dlg) {
      dlg = node('dialog', 'cd-pop tl-pop'); dlg.id = 'tl-pop'; document.body.appendChild(dlg);
      dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
      dlg.addEventListener('close', function () { now = null; });
    }
    now = t.key; fill(t); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
    if (from) { var a = from.getBoundingClientRect(), b = dlg.getBoundingClientRect(); dlg.style.transformOrigin = Math.round(a.left + a.width / 2 - b.left) + 'px ' + Math.round(a.top + a.height / 2 - b.top) + 'px'; }
  }
  function fill(t) {
    var at = dlg.scrollTop; dlg.textContent = ''; dlg.setAttribute('aria-label', t.label);
    var top = node('div', 'cd-pop-top'), x = node('button', 'cd-pop-x', '\u00d7'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', function () { dlg.close(); });
    top.appendChild(node('h2', null, t.label)); top.appendChild(x); dlg.appendChild(top);
    var box = node('div', 'tl-body'); dlg.appendChild(box); t.fill(box); dlg.scrollTop = at;
  }
  function tile(t, big) {
    var taps = t.fill || t.open || t.href, b = node(t.href ? 'a' : taps ? 'button' : 'div', (big ? 'tl-hero' : 'tl-tile') + (t.tone ? ' is-' + t.tone : ''));
    if (t.href) b.href = t.href; else if (taps) { b.type = 'button'; b.addEventListener('click', function () { if (t.open) t.open(); else pop(all[t.key], b); }); }
    if (t.key) { all[t.key] = t; b.dataset.tile = t.key; }
    b.appendChild(node('span', 'tl-name', t.label)); b.appendChild(node('strong', null, t.figure)); b.appendChild(node('small', null, t.sub || ''));
    if (typeof t.bar === 'number') { var w = node('span', 'tl-bar'), i = node('i'); i.style.width = Math.max(1, Math.min(100, t.bar)) + '%'; w.appendChild(i); b.appendChild(w); }
    if (taps) b.appendChild(node('span', 'c-chev', '\u203a'));
    return b;
  }
  function draw(mount, big, small) {
    [[big, 'tl-heroes', true], [small, 'tl-tiles', false]].forEach(function (g) {
      if (!g[0] || !g[0].length) return;
      var r = node('div', g[1]); g[0].forEach(function (t) { r.appendChild(tile(t, g[2])); }); mount.appendChild(r);
    });
    if (want && all[want]) { var w = want; want = null; pop(all[w]); return; }
    if (now && dlg && dlg.open && all[now] && all[now].fill) fill(all[now]);
  }
  /* A sliding switch: list is [key, label], pick(key) on a tap. */
  function choose(list, at, pick, label) {
    var w = node('div', 'ranges'); w.setAttribute('role', 'group'); w.setAttribute('aria-label', label);
    list.forEach(function (r) { var b = node('button', 'pill', r[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(at === r[0])); b.addEventListener('click', function () { pick(r[0]); }); w.appendChild(b); });
    return w;
  }
  /* A titled panel, as the dashboard's three. */
  function panel(mount, title) { var p = node('section', 'tl-panel'); if (title) p.appendChild(node('h2', null, title)); mount.appendChild(p); return p; }
  /* A row with its figure at the right; tap (if any) does fn. */
  function row(label, sub, figure, fn, cls) {
    var b = node(fn ? 'button' : 'div', 'c-row' + (cls ? ' ' + cls : '')), l = node('span', 'c-l'), r = node('span', 'c-r'); if (fn) { b.type = 'button'; b.addEventListener('click', fn); }
    l.appendChild(node('b', null, label)); if (sub) l.appendChild(node('small', null, sub));
    if (figure != null) r.appendChild(node('span', 'c-amt', figure)); if (fn) r.appendChild(node('span', 'c-chev', '\u203a'));
    b.appendChild(l); b.appendChild(r); return b;
  }
  function rows(mount, list) { var w = node('div', 'c-rows'); list.forEach(function (x) { w.appendChild(x); }); mount.appendChild(w); return w; }
  global.DSTILES = { draw: draw, choose: choose, panel: panel, row: row, pop: function (t) { pop(t); }, rows: rows, open: function (key) { if (all[key]) pop(all[key]); else want = key; }, close: function () { if (dlg && dlg.open) dlg.close(); } };
})(window);
