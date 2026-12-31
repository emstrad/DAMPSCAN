/* What the assistants are limited to, on Settings and on Assistants, What they did (owners only; lib/dot-controls.js): outreach emails a day per audience and the switch that
   stops all outreach at once, and whether Dot asks customers for reviews. Customer replies are never limited. Only here can a pause be lifted or a limit raised. */
(function (global) {
  'use strict';
  var U = global.DSUI;

  function pick(label, name, options, value) {
    var lab = U.node('label', 'field');
    lab.appendChild(U.node('span', null, label));
    var sel = document.createElement('select'); sel.name = name;
    options.forEach(function (o) { var op = document.createElement('option'); op.value = o[0]; op.textContent = o[1]; sel.appendChild(op); });
    sel.value = value;
    lab.appendChild(sel);
    return lab;
  }

  function draw(f, d) {
    f.textContent = '';
    var lab = pick('Outreach', 'paused', [['no', 'Sending'], ['yes', 'Paused']], d.paused ? 'yes' : 'no');
    if (d.pausedWhy) lab.appendChild(U.node('small', null, d.pausedWhy));
    f.appendChild(lab);
    f.appendChild(pick('Asking customers for reviews', 'reviews', [['no', 'Off'], ['yes', 'On']], d.reviewAsks ? 'yes' : 'no'));
    d.audiences.forEach(function (a) {
      var l = U.node('label', 'field');
      l.appendChild(U.node('span', null, a.name + ', a day'));
      var inp = document.createElement('input'); inp.type = 'number'; inp.min = '0'; inp.max = '200'; inp.inputMode = 'numeric';
      inp.name = 'cap-' + a.key; inp.value = String(a.cap);
      l.appendChild(inp);
      f.appendChild(l);
    });
    var go = U.node('button', 'btn btn--primary btn--sm', 'Save'); go.type = 'submit';
    f.appendChild(go);
    f.appendChild(U.node('p', 'panel-note', ''));
  }

  async function save(ev) {
    ev.preventDefault();
    var f = ev.currentTarget, caps = {}, paused = false, reviews = false, r;
    Array.prototype.forEach.call(f.elements, function (x) {
      if (x.name === 'paused') paused = x.value === 'yes';
      else if (x.name === 'reviews') reviews = x.value === 'yes';
      else if (x.name && x.name.indexOf('cap-') === 0) caps[x.name.slice(4)] = Number(x.value);
    });
    try { r = await U.send('/api/admin/business', { op: 'dot', caps: caps, paused: paused, reviewAsks: reviews }); } catch (e) { r = { ok: false, data: null }; }
    if (r.ok) { draw(f, r.data); if (f.dotSaved) f.dotSaved(r.data); f.querySelector('.panel-note').textContent = 'Saved.'; return; }
    f.querySelector('.panel-note').textContent = (r.data && r.data.error) || 'Not saved. Try again.';
  }

  /* Draws the limits into a form; saved(d) hears each change. Refused to anyone but the owners. */
  function mount(f, saved) { f.dotSaved = saved; f.addEventListener('submit', save); return U.get('/api/admin/business?view=dot').then(function (d) { draw(f, d); if (saved) saved(d); }); }
  global.DSLIMITS = { mount: mount };
  var here = document.getElementById('dot-form'), sum = document.getElementById('dot-sum');
  if (here) mount(here, function (d) { document.getElementById('p-dot').hidden = false; sum.textContent = 'Assistants\u2019 limits' + (d.paused ? ': outreach paused' : ''); }).catch(function () { /* the owners' only */ });
})(window);
