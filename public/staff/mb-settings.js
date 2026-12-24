/* The money board's settings, for Scott and Tom signed in (never on the wall
   link): what Tide holds now, the wall screen's link, the switches and a go at
   each moment. Saved for every screen at once. */
(function (global) {
  'use strict';
  var M = global.DSMB, node = M.node, now = null;
  var $ = function (id) { return document.getElementById(id); };
  var SW = [['sound', 'Sound'], ['records', 'Record breakers'], ['rain', 'Gold rain every £5,000'], ['payday', 'Payday tiles'], ['replay', 'While you were out'], ['roundup', 'Friday round-up at 5pm'], ['tumbleweed', 'Tumbleweed'], ['pay', 'Show what everyone is paid']];
  var TRY = [['deposit', 'Deposit'], ['paid', 'Paid in full'], ['big', 'Big one'], ['record', 'Record'], ['rain', 'Gold rain'], ['payday', 'Payday'], ['roundup', 'Round-up'], ['tumbleweed', 'Tumbleweed']];
  async function send(body) {
    var r = await fetch('/api/admin/board', { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body) });
    var data = await r.json().catch(function () { return {}; });
    if (!r.ok) throw new Error(data.message || data.error || 'Not saved.');
    return data;
  }
  var when = function (at) { return new Date(at).toLocaleString('en-GB', { timeZone: 'Europe/London', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); };
  function button(words, fn, main) { var b = node('button', main ? 'is-main' : '', words); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }

  function draw() {
    var s = $('set'); s.textContent = '';
    s.appendChild(node('h2', null, 'What Tide shows now'));
    var f = node('form'), i = document.createElement('input'); i.type = 'text'; i.inputMode = 'decimal'; i.placeholder = '£'; i.setAttribute('aria-label', 'Tide balance in pounds, with any savings');
    var go = button('Save', null, true); go.type = 'submit'; f.appendChild(i); f.appendChild(go); s.appendChild(f);
    var said = node('small', null, now.tideAt ? 'Last set by ' + now.tideBy + ', ' + when(now.tideAt) + '. Now worked out as ' + M.full(now.tide) + '.' : 'Count any Tide savings in it. Until then it is estimated at ' + M.full(now.tide) + '.'); s.appendChild(said);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var n = Number(i.value.replace(/[£,\s]/g, ''));
      if (!i.value.trim() || !Number.isFinite(n)) { said.textContent = 'Type the amount, like 4097.73.'; return; }
      go.disabled = true;
      try { await send({ op: 'tide', pence: Math.round(n * 100) }); s.close(); M.again(); } catch (e) { said.textContent = e.message; }
      go.disabled = false;
    });

    s.appendChild(node('h2', null, 'Wall screen'));
    var link = node('div', 'mb-try'), about = node('small', null, now.link && now.link.on ? 'Link on since ' + when(now.link.at) + (now.link.seen ? ', last used ' + when(now.link.seen) : ', not used yet') : 'No link yet. It opens this board and nothing else.');
    link.appendChild(button(now.link && now.link.on ? 'Make a new link' : 'Make a link', async function () {
      if (now.link && now.link.on && !global.confirm('The old link stops working. Make a new one?')) return;
      try {
        var out = await send({ op: 'link' }), url = global.location.origin + out.path;
        now.link = { on: true, at: new Date().toISOString() }; link.textContent = '';
        var box = document.createElement('input'); box.type = 'text'; box.readOnly = true; box.value = url; box.setAttribute('aria-label', 'Wall screen link'); link.appendChild(box);
        link.appendChild(button('Copy', function (ev) { box.select(); if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { ev.target.textContent = 'Copied'; }); }, true));
        about.textContent = 'Shown once: copy it now and open it on the wall screen.';
      } catch (e) { about.textContent = e.message; }
    }));
    if (now.link && now.link.on) link.appendChild(button('Switch it off', async function () { try { await send({ op: 'unlink' }); now.link = { on: false }; draw(); } catch (e) { about.textContent = e.message; } }));
    s.appendChild(link); s.appendChild(about);

    s.appendChild(node('h2', null, 'On the board'));
    var o = now.options;
    SW.forEach(function (x) {
      var l = node('label', 'mb-sw', x[1]), c = document.createElement('input'); c.type = 'checkbox'; c.checked = o[x[0]] !== false; l.appendChild(c); s.appendChild(l);
      c.addEventListener('change', async function () { var b = {}; b[x[0]] = c.checked; try { await send({ op: 'options', options: b }); o[x[0]] = c.checked; M.again(); } catch (e) { c.checked = !c.checked; } });
    });
    s.appendChild(node('small', null, 'Volume'));
    var v = document.createElement('input'); v.type = 'range'; v.min = 0; v.max = 1; v.step = 0.05; v.value = o.volume == null ? 0.8 : o.volume; v.setAttribute('aria-label', 'Volume'); s.appendChild(v);
    v.addEventListener('change', function () { o.volume = Number(v.value); M.sound.set(o.sound !== false, o.volume); M.sound.deposit(); send({ op: 'options', options: { volume: o.volume } }).catch(function () { return null; }); });

    s.appendChild(node('h2', null, 'Try it'));
    var t = node('div', 'mb-try'); TRY.forEach(function (x) { t.appendChild(button(x[1], function () { s.close(); M.demo(x[0]); })); }); s.appendChild(t);
    s.appendChild(button('Close', function () { s.close(); }, true));
  }
  M.owner = function (d) { now = d; $('gear').hidden = false; };
  $('gear').addEventListener('click', function () { if (!now) return; draw(); $('set').showModal(); });
})(window);
