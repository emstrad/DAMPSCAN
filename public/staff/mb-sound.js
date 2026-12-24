/* The money board's sounds: a till (CC0, freesound 209578 by Zott820) for a
   survey paid in full, twice for a big one, a small bell (CC0, freesound 878619
   by Qvantor) for a deposit, a run of bells for a record, coins for gold rain.
   A browser blocks sound until the page is tapped once, unless the wall screen
   is started with sound allowed (docs/money-board.md); the board says so. */
(function (global) {
  'use strict';
  var M = global.DSMB = global.DSMB || {}, ctx = null, out = null, bufs = {}, level = 0.8, on = true;
  var FILES = { till: '/assets/sounds/till.mp3', ching: '/assets/sounds/ching.mp3' };

  function start() {
    var AC = global.AudioContext || global.webkitAudioContext;
    if (ctx || !AC) return;
    ctx = new AC(); out = ctx.createGain(); out.gain.value = on ? level : 0; out.connect(ctx.destination);
    Object.keys(FILES).forEach(function (k) {
      fetch(FILES[k]).then(function (r) { return r.arrayBuffer(); }).then(function (b) { return ctx.decodeAudioData(b); }).then(function (b) { bufs[k] = b; }).catch(function () { /* silent without it */ });
    });
    ctx.onstatechange = function () { if (M.sound.changed) M.sound.changed(); };
  }
  function play(k, when, rate, gain) {
    if (!ctx || !bufs[k] || ctx.state !== 'running') return;
    var s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = bufs[k]; s.playbackRate.value = rate || 1; g.gain.value = gain == null ? 1 : gain;
    s.connect(g); g.connect(out); s.start(ctx.currentTime + (when || 0));
  }
  M.sound = {
    start: start,
    wake: function () { start(); return ctx ? ctx.resume().catch(function () { return null; }) : Promise.resolve(); },
    blocked: function () { return Boolean(on && ctx && ctx.state !== 'running'); },
    set: function (isOn, volume) { on = isOn; level = volume; if (out) out.gain.value = on ? level : 0; },
    /* The bell rings 0.42s in: the board lands the money on it. */
    BELL: 420,
    deposit: function () { play('ching', 0.36); },
    paid: function () { play('till'); },
    big: function () { play('till'); play('till', 0.55, 1.06); play('ching', 1.4, 1.12, 0.6); },
    record: function () { play('till'); [1, 1.122, 1.26, 1.498, 2].forEach(function (r, i) { play('ching', 0.7 + i * 0.16, r, 0.8); }); play('till', 1.7, 1); },
    coin: function () { play('ching', 0, 1.5 + Math.random() * 0.9, 0.12); },
    click: function () {
      if (!ctx || ctx.state !== 'running') return;
      var n = 900, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0), i;
      for (i = 0; i < n; i += 1) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / 150);
      var s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
      s.buffer = b; f.type = 'bandpass'; f.frequency.value = 2400; g.gain.value = 0.16;
      s.connect(f); f.connect(g); g.connect(out); s.start();
    }
  };
})(window);
