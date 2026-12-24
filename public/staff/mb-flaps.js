/* The money board's split-flap tiles: each tile turns through the digits (or a
   few letters) to its new one, like an airport board. DSMB.flaps(el).set(words)
   resolves when the last tile has landed. Numbers going down turn the other way. */
(function (global) {
  'use strict';
  var M = global.DSMB = global.DSMB || {};
  M.calm = Boolean(global.matchMedia && global.matchMedia('(prefers-reduced-motion:reduce)').matches);
  var LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ', STEP = 75;

  /* The faces one tile shows on its way: a digit counts, a letter shuffles. */
  M.path = function (from, to, down, extra) {
    if (from === to && !extra) return [to];
    var out = [from], i;
    if (/\d/.test(from) && /\d/.test(to)) {
      var n = down ? (+from - +to + 10) % 10 : (+to - +from + 10) % 10;
      n += 10 * (extra || 0);
      for (i = 1; i <= n; i += 1) out.push(String((+from + (down ? -i : i) + 1000) % 10));
      return out;
    }
    if (/[.,]/.test(to) && /[.,]/.test(from)) return [from, to];
    for (i = 0; i < 4; i += 1) out.push(/\d/.test(to) ? String((+to + 6 + i) % 10) : LETTERS[(LETTERS.indexOf(to) + 22 + i) % 26] || ' ');
    out.push(to);
    return out;
  };

  M.flaps = function (el) {
    var tiles = [], words = '', run = 0;
    function tile() {
      var t = document.createElement('div'); t.className = 'fl'; t.setAttribute('aria-hidden', 'true');
      t.parts = 'abcd'.split('').map(function (k) { var i = document.createElement('i'), s = document.createElement('span'); i.className = k; i.appendChild(s); t.appendChild(i); return i; });
      t.parts[2].hidden = t.parts[3].hidden = true;
      return t;
    }
    var put = function (p, c) { if (p.face !== c) { p.face = c; p.firstChild.textContent = c; } };
    /* One tile at a moment: k whole turns done, f of the next. */
    function face(t, path, p) {
      var k = Math.min(path.length - 1, Math.floor(p)), f = k === path.length - 1 ? 0 : p - k, now = path[k], next = path[Math.min(k + 1, path.length - 1)], x = t.parts;
      put(x[0], f ? next : now); put(x[1], now);
      x[2].hidden = !(f && f < 0.5); x[3].hidden = !(f >= 0.5);
      if (!x[2].hidden) { put(x[2], now); x[2].style.transform = 'rotateX(' + (-180 * f) + 'deg)'; }
      if (!x[3].hidden) { put(x[3], next); x[3].style.transform = 'rotateX(' + (180 * (1 - f)) + 'deg)'; }
      return k;
    }
    function set(to, opt) {
      opt = opt || {};
      var me = run += 1, from = words, blank = !from, same = from.length === to.length && [].every.call(to, function (c, i) { return /[.,]/.test(c) === /[.,]/.test(from[i]); });
      words = to; el.setAttribute('aria-label', to);
      if (!same) {
        el.textContent = ''; tiles = [].map.call(to, tile);
        tiles.forEach(function (t, i) { if (/[.,]/.test(to[i])) t.classList.add('is-dot'); el.appendChild(t); });
        el.style.setProperty('--n', [].reduce.call(to, function (n, c) { return n + (/[.,]/.test(c) ? 0.39 : 1); }, 0));
      }
      var last = to.length - 1;
      var paths = [].map.call(to, function (c, i) { return M.path(same ? from[i] : /\d/.test(c) ? '0' : ' ', c, opt.down, opt.spin && /\d/.test(c) && to[i] !== (same ? from[i] : '') ? Math.max(0, opt.spin - Math.floor((last - i) / 2)) : 0); });
      if (blank && !opt.show || M.calm || document.hidden) { tiles.forEach(function (t, i) { face(t, [to[i]], 0); }); return Promise.resolve(); }
      return new Promise(function (done) {
        var start = null, clicks = 0, most = Math.max.apply(null, paths.map(function (p) { return p.length - 1; }));
        (function frame(now) {
          /* A newer number took over: let it finish instead. */
          if (me !== run) { done(); return; }
          if (now == null) { global.requestAnimationFrame(frame); return; }
          if (start == null) start = now;
          var p = (now - start) / STEP, k = 0;
          tiles.forEach(function (t, i) { k = Math.max(k, face(t, paths[i], p)); });
          if (k > clicks) { clicks = k; if (M.sound && !opt.quiet) M.sound.click(); }
          if (p >= most) { tiles.forEach(function (t, i) { face(t, [to[i]], 0); }); done(); return; }
          global.requestAnimationFrame(frame);
        })();
      });
    }
    return { set: set, words: function () { return words; } };
  };
})(window);
