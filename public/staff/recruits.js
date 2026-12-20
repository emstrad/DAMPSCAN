/* The hiring business's Recruits page (the owner, 20 Dec 2026): surveyor applications from the jobs site,
   open ones first, each with Call and Email, its stage to move on and a note. lib/recruits.js. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var el = function (id) { return document.getElementById(id); };
  var data = null, show = 'open';
  var SHOW = [['open', 'Open'], ['hired', 'Hired'], ['closed', 'Not going ahead']];

  function when(iso) { return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); }
  function chip(text, href) { var a = node('a', 'btn btn--ghost btn--sm', text); a.href = href; return a; }

  async function save(body, box) {
    var out = await U.send('/api/admin/recruits', body);
    if (!out.ok) { box.textContent = (out.data && out.data.error) || 'That did not save. Try again.'; return; }
    data.recruits = out.data.recruits; data.areas = out.data.areas; draw();
  }

  function card(r) {
    var c = node('article', 'c-card rc-card');
    var top = node('div', 'c-l');
    top.appendChild(node('b', null, r.name + (r.district ? ', ' + r.district : '')));
    top.appendChild(node('small', null, [r.quals.length ? r.quals.join(', ') : 'No qualification ticked', r.capacity, r.region, 'applied ' + when(r.at)].filter(Boolean).join(' · ')));
    c.appendChild(top);
    var tag = node('span', 'c-tag' + (r.stage === 'hired' ? ' is-good' : r.stage === 'new' ? ' is-warn' : ''), r.stageName);
    c.appendChild(tag);
    var chips = node('div', 'ccard-chips');
    chips.appendChild(chip('Call', 'tel:' + r.phone));
    chips.appendChild(chip('Email', 'mailto:' + r.email));
    c.appendChild(chips);
    c.appendChild(node('small', 'c-sub', r.phone + ' · ' + r.email));
    var msg = node('p', 'mn-say');
    /* Move on: the next stages as one select, Not going ahead asking why first. */
    var form = node('form', 'rc-move');
    var sel = document.createElement('select'); sel.setAttribute('aria-label', 'Move to');
    data.stages.forEach(function (s) { var o = document.createElement('option'); o.value = s.key; o.textContent = s.name; if (s.key === r.stage) o.selected = true; sel.appendChild(o); });
    var why = document.createElement('input'); why.type = 'text'; why.placeholder = 'Why not going ahead'; why.hidden = true; why.setAttribute('aria-label', 'Why not going ahead');
    sel.addEventListener('change', function () { why.hidden = sel.value !== 'closed'; });
    var go = node('button', 'btn btn--ghost btn--sm', 'Move'); go.type = 'submit';
    form.appendChild(sel); form.appendChild(why); form.appendChild(go);
    form.addEventListener('submit', function (e) { e.preventDefault(); if (sel.value !== r.stage) save({ id: r.id, stage: sel.value, reason: why.value }, msg); });
    c.appendChild(form);
    var nf = node('form', 'rc-note');
    var note = document.createElement('input'); note.type = 'text'; note.placeholder = 'Add a note'; note.setAttribute('aria-label', 'Add a note');
    var add = node('button', 'btn btn--ghost btn--sm', 'Add'); add.type = 'submit';
    nf.appendChild(note); nf.appendChild(add);
    nf.addEventListener('submit', function (e) { e.preventDefault(); if (note.value.trim()) save({ id: r.id, note: note.value }, msg); });
    c.appendChild(nf);
    var hist = node('details', 'c-fold');
    hist.appendChild(node('summary', null, 'History'));
    r.history.slice().reverse().forEach(function (h) { hist.appendChild(node('p', 'c-sub', when(h.at) + ', ' + h.by + ': ' + h.note)); });
    c.appendChild(hist);
    c.appendChild(msg);
    return c;
  }

  function draw() {
    var seg = el('rc-show'); seg.textContent = '';
    SHOW.forEach(function (s) {
      var b = node('button', null, s[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(s[0] === show));
      b.addEventListener('click', function () { show = s[0]; draw(); });
      seg.appendChild(b);
    });
    areas();
    var list = el('rc-list'); list.textContent = '';
    var shown = data.recruits.filter(function (r) { return show === 'open' ? r.stage !== 'hired' && r.stage !== 'closed' : r.stage === show; });
    if (!shown.length) list.appendChild(node('p', 'mn-say', show === 'open' ? 'No applications waiting.' : 'None.'));
    shown.forEach(function (r) { list.appendChild(card(r)); });
  }

  /* Where interest is coming from: an area with no site yet and someone in it is a place to open. */
  function areas() {
    var box = el('rc-areas'); box.textContent = '';
    var list = data.areas || [];
    if (!list.length) { box.hidden = true; return; }
    box.hidden = false;
    var fold = node('details', 'pay-old'); fold.open = list.some(function (a) { return !a.covered; });
    var waiting = list.filter(function (a) { return !a.covered; }).length;
    fold.appendChild(node('summary', null, 'Where they are' + (waiting ? ': ' + waiting + ' area' + (waiting === 1 ? '' : 's') + ' with no site yet' : '')));
    var rows = node('div', 'c-rows');
    list.forEach(function (a) {
      var r = node('div', 'c-row');
      var l = node('span', 'c-l'); l.appendChild(node('b', null, a.area + (a.region ? ', ' + a.region : '')));
      l.appendChild(node('small', null, a.count + (a.count === 1 ? ' surveyor' : ' surveyors') + (a.hired ? ', ' + a.hired + ' hired' : '')));
      var right = node('span', 'c-r'); right.appendChild(node('span', 'c-tag' + (a.covered ? ' is-good' : ' is-warn'), a.covered ? 'Site open' : 'No site yet'));
      r.appendChild(l); r.appendChild(right); rows.appendChild(r);
    });
    fold.appendChild(rows); box.appendChild(fold);
  }

  (async function load() {
    try { data = await U.get('/api/admin/recruits'); } catch (e) { el('state').textContent = 'Recruits are for the owners.'; return; }
    el('state').hidden = true; el('content').hidden = false;
    draw();
  })();
})(window);
