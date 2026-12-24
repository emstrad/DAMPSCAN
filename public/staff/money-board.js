/* The money board, live (the owner, 24 Dec 2026). It asks the server every ten
   seconds from 8:15 to 9pm, London, and rests overnight (texts do the same, so
   the database sleeps); what came in meanwhile plays back when it wakes. One
   thing happens at a time: each payment drops into the list, flies to the big
   number and lands on the till's bell, then any record, gold rain or payday. */
(function (global) {
  'use strict';
  var M = global.DSMB, wait = M.wait, S = M.sound;
  var $ = function (id) { return document.getElementById(id); };
  var KEY = (global.location.hash.match(/k=([\w-]+)/) || [])[1] || null, POLL = 10000, big = M.flaps($('big'));
  var d = null, v = null, busy = Promise.resolve(), shown = 0, rows = [], hold = 0, dead = false;
  var store = { get: function (k) { try { return JSON.parse(global.localStorage.getItem('mb-' + k)); } catch (e) { return null; } }, put: function (k, x) { try { global.localStorage.setItem('mb-' + k, JSON.stringify(x)); } catch (e) { /* a private window keeps nothing */ } } };
  var on = function (k) { return !d || !d.options || d.options[k] !== false; };
  var night = function () { var t = M.london().time; return t >= '21:00' || t < '08:15'; };
  var then = function (fn) { busy = busy.then(fn).catch(function (e) { if (global.console) global.console.warn(e); }); return busy; };

  async function ask() {
    var r = await fetch('/api/admin/board' + (v ? '?v=' + encodeURIComponent(v) : ''), { headers: KEY ? { 'X-Board-Key': KEY } : {}, cache: 'no-store', credentials: 'same-origin' });
    if (r.status === 401 && !KEY) { global.location.replace('/staff/?next=' + encodeURIComponent('/staff/money-board.html')); return null; }
    if (r.status === 403) { dead = true; M.note(null, KEY ? 'This link has been switched off. Make a new one in Settings on the money board.' : 'The money board is for the owners.'); return null; }
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  }

  /* A payment that only changed how it was recorded (a tick, then its bank line) is not new money. */
  function fresh(was, now) {
    var had = new Set(was.map(function (p) { return p.key; })), left = new Set(now.map(function (p) { return p.key; }));
    var gone = was.filter(function (p) { return !left.has(p.key); });
    return now.filter(function (p) { return !had.has(p.key) && !gone.some(function (g) { return g.name === p.name && g.area === p.area && g.pence === p.pence; }) && (!was.length || p.at >= was[was.length - 1].at); }).reverse();
  }

  function fly(p) {
    var from = document.querySelector('#in-list .is-new'), to = $('big').getBoundingClientRect();
    if (!from || M.calm || document.hidden) return Promise.resolve();
    var a = from.getBoundingClientRect(), c = document.body.appendChild(M.node('div', 'mb-fly', M.full(p.pence))), w = c.offsetWidth, h = c.offsetHeight;
    var x = to.left + to.width * 0.55 - w / 2, y = to.top + to.height / 2 - h / 2;
    var at = function (l, t, s) { return 'translate(' + l + 'px,' + t + 'px) scale(' + s + ')'; };
    return c.animate([{ transform: at(a.right - w, a.top, 0.8) }, { transform: at((a.right - w + x) / 2, Math.min(a.top, y) - h, 1.3), offset: 0.5 }, { transform: at(x, y, 1.9), opacity: 1 }], { duration: S.BELL, easing: 'ease-in-out' }).finished.then(function () { c.remove(); }, function () { c.remove(); });
  }

  /* One payment landing. s is the picture before it; quick when several play back. */
  async function land(p, s, quick) {
    rows = [p].concat(rows.filter(function (r) { return r.key !== p.key; }));
    M.list(rows, p.key); slide.from = -$('in-list').firstChild.offsetHeight; slide.at = performance.now();
    hold = Infinity;
    if (p.full && Math.max(p.pence, p.price) >= 40000) S.big(); else if (p.full) S.paid(); else S.deposit();
    await fly(p);
    if (M.calm || document.hidden) await wait(300);
    s.now += p.net; if (p.day === M.london().day) s.today += p.pence;
    if (p.day.slice(0, 7) === M.london().day.slice(0, 7)) s.month += p.pence;
    if (p.how === 'Card') { if (s.stripe != null) s.stripe += p.net; } else s.tide += p.net;
    $('big').classList.add('is-live');
    M.note('+' + M.full(p.pence), M.who(p) + (p.full ? ', paid in full' : ', just paid'));
    M.draw(d, s); shown = s.now;
    await big.set(M.full(shown), { spin: quick ? 0 : 2 });
    await wait(quick ? 700 : 2600);
    if (!quick) { $('big').classList.remove('is-live'); await wait(2600); }
  }

  /* Records and gold rain, from the money before and after. */
  async function moments(before, after, b) {
    if (on('rain') && Math.floor(after.month / 500000) > Math.floor(Math.max(0, before.month) / 500000)) { M.note(M.pounds(Math.floor(after.month / 500000) * 500000), 'taken this month', true); await M.rain(); }
    if (!on('records')) return;
    var beat = [['month', 'month'], ['week', 'week'], ['today', 'day']].find(function (k) { var r = b[k[1]]; return r && before[k[0]] <= r.pence && after[k[0]] > r.pence; });
    if (beat) await M.record(beat[1], after[beat[0]], b[beat[1]].pence);
  }

  async function payday(p) {
    if (!on('payday')) return;
    M.note('Payday', p.who + (p.pence == null ? '' : ', ' + M.full(p.pence)), true);
    await big.set((p.who + ' paid' + (p.pence == null ? '' : ' ' + M.pounds(p.pence))).toUpperCase(), { show: true });
    await wait(5000);
  }

  /* The new picture: play what is new since the old one, then settle on it exactly. */
  function take(n, was, away) {
    return then(async function () {
      var news = was ? fresh(was.rows, n.in) : [], outs = was ? n.paid.filter(function (p) { return was.paid.indexOf(p.key) < 0 && p.day >= was.day; }).reverse() : [];
      d = n; S.set(on('sound') && !night(), n.options.volume == null ? 0.8 : n.options.volume);
      if (away && !on('replay')) news = [];
      var many = news.length > 12 ? news.splice(0, news.length - 12) : [];
      var sum = function (l, f) { return l.reduce(function (t, p) { return t + f(p); }, 0); }, l = M.london(), net = function (p) { return p.net; };
      var here = sum(news, function (p) { return p.day === l.day ? p.pence : 0; }), inMonth = sum(news, function (p) { return p.day.slice(0, 7) === l.day.slice(0, 7) ? p.pence : 0; });
      var card = sum(news.filter(function (p) { return p.how === 'Card'; }), net);
      var s = { now: n.total - sum(news, net), today: n.today - here, month: n.month - inMonth, tide: n.tide - (sum(news, net) - card), stripe: n.stripe == null ? null : n.stripe - card };
      var before = { today: s.today, month: s.month, week: n.week - sum(news, function (p) { return p.pence; }) };
      rows = n.in.filter(function (p) { return news.indexOf(p) < 0; });
      if (!was || news.length) { M.list(rows); M.draw(n, s); }
      if (news.length) {
        if (away) { M.note('While you were out', (news.length + many.length) + ' payment' + (news.length + many.length === 1 ? '' : 's'), true); }
        if (!big.words() || away) await big.set(M.full(s.now), { down: s.now < shown, quiet: true });
        if (away) await wait(2500);
        for (var i = 0; i < news.length; i += 1) await land(news[i], s, news.length > 1 && i < news.length - 1);
        await moments(before, { today: n.today, month: n.month, week: n.week }, n.best);
      }
      for (var j = 0; j < outs.length; j += 1) await payday(outs[j]);
      /* Pay, costs, fees and refunds bring it down (or put it right) quietly. */
      var words = M.full(n.total);
      if (big.words() !== words) await big.set(words, { down: n.total < shown, quiet: true });
      $('big').classList.remove('is-live');
      shown = n.total; rows = n.in; M.draw(n); M.list(rows, news.length ? news[news.length - 1].key : null); hold = performance.now() + 15000;
      M.note(null, n.estimate && n.owner ? 'Tide is estimated until you type in its balance in Settings' : 'Damp Surveying Limited');
      store.put('seen', { at: Date.now(), day: l.day, rows: n.in.map(function (p) { return { key: p.key, name: p.name, area: p.area, pence: p.pence, at: p.at }; }), paid: n.paid.map(function (p) { return p.key; }) });
    });
  }

  async function poll() {
    try {
      var n = await ask();
      if (!n || n.same) { offline(false); return; }
      /* A new version of the board: start again with it, once anything playing has finished. */
      if (v && v.split('|')[0] !== n.v.split('|')[0]) { then(function () { global.location.reload(); }); return; }
      var seen = store.get('seen'), was = seen && Array.isArray(seen.rows) && Array.isArray(seen.paid) ? seen : null;
      v = n.v; offline(false);
      if (M.owner && n.owner) M.owner(n);
      await take(n, was, Boolean(was && Date.now() - was.at > 20 * 60000));
    } catch (e) { offline(true); }
  }
  var misses = 0;
  function offline(bad) { misses = bad ? misses + 1 : 0; if (misses === 3) M.note(null, 'No connection: trying again'); else if (!bad && $('note').textContent.indexOf('No connection') === 0) M.note(null, 'Damp Surveying Limited'); }

  /* Friday's round-up and the tumbleweed, once each on their day. */
  function daily() {
    var l = M.london();
    if (!d || dead || night() || document.hidden) return;
    if (l.week === 'Fri' && l.time >= '17:00' && l.time < '17:15' && on('roundup') && store.get('week') !== l.day) { store.put('week', l.day); then(function () { return M.roundup(d); }); }
    if (['Sat', 'Sun'].indexOf(l.week) < 0 && l.time >= '15:00' && l.time < '16:00' && !d.today && on('tumbleweed') && store.get('weed') !== l.day) { store.put('weed', l.day); then(M.tumbleweed); }
  }

  /* The list creeps upwards when it is quiet, and a new row pushes the rest down. */
  var slide = { from: 0, at: 0, y: 0, last: 0 };
  function creep(now) {
    var box = $('in'), list = $('in-list'), gap = now - slide.last; slide.last = now;
    if (slide.from) {
      var x = Math.min(1, (now - slide.at) / 550), k = 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);
      slide.y = 0; list.style.transform = 'translateY(' + slide.from * (1 - k) + 'px)'; if (x >= 1) slide.from = 0;
    } else if (now > hold && !M.calm && global.innerWidth >= 900 && list.offsetHeight > box.offsetHeight) {
      slide.y += Math.min(gap, 50) * 0.022;
      if (slide.y > list.offsetHeight - box.offsetHeight * 0.8) { slide.y = 0; hold = now + 6000; }
      list.style.transform = 'translateY(' + -slide.y + 'px)';
    } else if (!slide.y) list.style.transform = '';
    global.requestAnimationFrame(creep);
  }

  /* Keep a wall screen awake; show the buttons only while someone is there. */
  var lock = null, idle;
  function awake() { if (navigator.wakeLock && !document.hidden) navigator.wakeLock.request('screen').then(function (l) { lock = l; }).catch(function () { lock = null; }); }
  function stir() { document.body.classList.add('is-awake'); clearTimeout(idle); idle = setTimeout(function () { document.body.classList.remove('is-awake'); }, 5000); }
  function sounds() { var b = S.blocked(); $('sound-on').hidden = !b; $('tools').classList.toggle('is-needed', b); }
  S.changed = sounds;
  ['pointermove', 'pointerdown', 'keydown'].forEach(function (k) { global.addEventListener(k, stir); });
  global.addEventListener('pointerdown', function () { S.wake().then(sounds); });
  $('full').addEventListener('click', function () { if (document.fullscreenElement) document.exitFullscreen(); else if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen(); });
  if (!document.documentElement.requestFullscreen) $('full').hidden = true;
  document.addEventListener('visibilitychange', function () { if (document.hidden) return; if (!lock || lock.released) awake(); poll(); });

  /* For the settings' Try it buttons: a made-up payment, said to be one, then the real picture again. */
  M.demo = function (kind) {
    return then(async function () {
      if (!d) return;
      var s = { now: shown, today: d.today, month: d.month, tide: d.tide, stripe: d.stripe }, keep = rows, l = M.london();
      var p = function (pence, price, whole) { return { key: 'demo', at: new Date().toISOString(), day: l.day, name: 'Trial run', area: null, pence: pence, net: pence, how: 'Card', full: whole, price: price }; };
      S.set(on('sound'), d.options.volume == null ? 0.8 : d.options.volume);
      if (kind === 'deposit') await land(p(10750, 21500, false), s); else if (kind === 'paid') await land(p(14750, 29500, true), s); else if (kind === 'big') await land(p(22250, 44500, true), s);
      else if (kind === 'record') await M.record('day', 210000, 194000); else if (kind === 'rain') await M.rain(); else if (kind === 'payday') await payday({ who: 'Trial', pence: 100000 });
      else if (kind === 'roundup') await M.roundup(d); else if (kind === 'tumbleweed') await M.tumbleweed();
      $('big').classList.remove('is-live'); rows = keep; shown = d.total;
      await big.set(M.full(d.total), { down: true, quiet: true }); M.draw(d); M.list(rows); M.note(null, 'Damp Surveying Limited');
      S.set(on('sound') && !night(), d.options.volume == null ? 0.8 : d.options.volume);
    });
  };
  M.again = function () { v = null; return poll(); };

  S.start(); setTimeout(sounds, 600); awake(); M.clock(); global.requestAnimationFrame(creep);
  var slept = false;
  (async function tick() {
    var n = night(); document.body.classList.toggle('is-night', n);
    if (!dead && !document.hidden && (!n || !d)) await poll();
    if (n !== slept) { slept = n; if (d) S.set(on('sound') && !n, d.options.volume == null ? 0.8 : d.options.volume); }
    setTimeout(tick, POLL);
  })();
  setInterval(function () { M.clock(); daily(); }, 5000);
})(window);
