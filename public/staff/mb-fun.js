/* The money board's rare moments (the owner, 24 Dec 2026): gold rain for every
   £5,000 taken in a month, a record broken, Friday's round-up of the week and
   the tumbleweed on a weekday with nothing in by three. Each has its switch. */
(function (global) {
  'use strict';
  var M = global.DSMB = global.DSMB || {};
  var $ = function (id) { return document.getElementById(id); };
  var wait = M.wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  var pounds = M.pounds = function (p) { return '£' + Math.round((Number(p) || 0) / 100).toLocaleString('en-GB'); };
  var node = M.node = function (tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  /* Coins fall and spin for five seconds. */
  M.rain = function () {
    var c = $('rain'), x = c.getContext('2d');
    if (M.calm || !x) return Promise.resolve();
    c.hidden = false; c.width = c.clientWidth; c.height = c.clientHeight;
    var R = c.width / 55, coins = Array.from({ length: 90 }, function () { return { x: Math.random() * c.width, y: -R - Math.random() * c.height * 1.1, v: 0.45 + Math.random() * 0.4, s: Math.random() * 6, w: 3 + Math.random() * 4, r: R * (0.7 + Math.random() * 0.6) }; });
    return new Promise(function (done) {
      var t0 = null, rung = 0;
      (function frame(now) {
        if (now == null) { global.requestAnimationFrame(frame); return; }
        if (t0 == null) t0 = now;
        var t = now - t0;
        x.clearRect(0, 0, c.width, c.height);
        coins.forEach(function (k) {
          var y = k.y + t * k.v * c.height / 1080, turn = Math.cos(k.s + t / 1000 * k.w), wide = Math.max(0.08, Math.abs(turn)) * k.r;
          x.beginPath(); x.ellipse(k.x, y, wide, k.r, 0, 0, 7); x.fillStyle = turn > 0 ? '#ffc73a' : '#d99a12'; x.fill();
          x.beginPath(); x.ellipse(k.x, y, wide * 0.72, k.r * 0.72, 0, 0, 7); x.lineWidth = k.r / 9; x.strokeStyle = '#a87708'; x.stroke();
        });
        if (t > 500 && t < 4200 && t - rung > 110) { rung = t; if (M.sound) M.sound.coin(); }
        if (t < 5600) global.requestAnimationFrame(frame); else { c.hidden = true; done(); }
      })();
    });
  };

  function over(fill) { var o = $('over'); o.textContent = ''; fill(o); o.hidden = false; return o; }
  M.shut = function () { $('over').hidden = true; };

  /** A record: what it was, what it is now. */
  M.record = async function (what, pence, was) {
    over(function (o) { o.appendChild(node('p', null, 'Best ' + what + ' ever')); o.appendChild(node('strong', null, pounds(pence))); o.appendChild(node('p', null, 'The old record was ' + pounds(was))); });
    if (M.sound) M.sound.record();
    await wait(6500); M.shut();
  };

  /** Friday, five o'clock: the week again, a day at a time, in twenty seconds. */
  M.roundup = async function (d) {
    var DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], top = Math.max.apply(null, d.weekDays.concat(1)), sum = 0, bars = [], total;
    over(function (o) {
      o.appendChild(node('p', null, 'This week')); total = o.appendChild(node('strong', null, '£0'));
      var row = o.appendChild(node('div', 'mb-bars'));
      DAYS.forEach(function (name) { var b = node('div'); b.appendChild(node('span')); var i = b.appendChild(node('i')); i.style.height = '3px'; b.appendChild(document.createTextNode(name)); row.appendChild(b); bars.push(b); });
    });
    await wait(1200);
    for (var i = 0; i < 5; i += 1) {
      sum += d.weekDays[i];
      bars[i].firstChild.textContent = d.weekDays[i] ? pounds(d.weekDays[i]) : 'Nothing';
      bars[i].children[1].style.height = Math.max(1, d.weekDays[i] / top * 78) + '%';
      total.textContent = pounds(sum);
      if (d.weekDays[i] && M.sound) M.sound.deposit();
      await wait(2300);
    }
    total.textContent = pounds(d.week);
    $('over').firstChild.textContent = d.weekCount + ' payment' + (d.weekCount === 1 ? '' : 's') + ' this week' + (d.best.week && d.week > d.best.week.pence ? ', the best week ever' : '');
    if (M.sound) M.sound.big();
    await wait(6500); M.shut();
  };

  /** Nothing in by mid-afternoon: it rolls across once, without a word. */
  M.tumbleweed = function () {
    if (M.calm) return Promise.resolve();
    var w = node('div', 'mb-weed'), p = '', i;
    for (i = 0; i < 26; i += 1) { var a = i * 2.4, r = 20 + (i * 37) % 26, z = a + 1.7; p += '<path d="M' + (50 + r * Math.cos(a)) + ' ' + (50 + r * Math.sin(a)) + ' Q' + (50 + 46 * Math.cos(a + 0.8)) + ' ' + (50 + 46 * Math.sin(a + 0.8)) + ' ' + (50 + r * 0.8 * Math.cos(z)) + ' ' + (50 + r * 0.8 * Math.sin(z)) + '"/>'; }
    w.innerHTML = '<svg viewBox="0 0 100 100" fill="none" stroke="#c99a55" stroke-width="1.7" stroke-linecap="round" aria-hidden="true">' + p + '</svg>';
    document.body.appendChild(w);
    var far = global.innerWidth + w.offsetWidth * 2, frames = [], hop;
    for (i = 0; i <= 12; i += 1) { hop = i % 2 ? -(40 + (i * 53) % 70) : 0; frames.push({ transform: 'translate(' + (-w.offsetWidth + far * i / 12) + 'px,' + hop + 'px) rotate(' + i * 130 + 'deg)', easing: i % 2 ? 'ease-in' : 'ease-out' }); }
    return w.animate(frames, { duration: 11000 }).finished.then(function () { w.remove(); }, function () { w.remove(); });
  };
})(window);
