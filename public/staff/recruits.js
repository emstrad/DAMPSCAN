/* Recruits and team (the owner, 21 Dec 2026: "a Recruits tab that links to all businesses, so we can always see
   our recruits"): one page for every business, reached from the + menu, the Companies sheet and Settings' People.
   What needs you first (new applications, someone hired with no login, a team member with something missing),
   then Applicants or Team on a sliding switch. Applicants: open ones first, each with Call and Email, its stage
   to move on and a note; hired, their staff card (staff-card.js); already on the team, theirs. lib/recruits.js. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node, T = global.DSTEAM;
  var el = function (id) { return document.getElementById(id); };
  var data = null, show = 'open';
  var params = new URLSearchParams(global.location.search);
  var view = params.get('view') === 'team' ? 'team' : 'applicants';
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
    var tags = node('div', 'sc-chips');
    tags.appendChild(node('span', 'c-tag' + (r.stage === 'hired' ? ' is-good' : r.stage === 'new' ? ' is-warn' : ''), r.stageName));
    if (r.personId) tags.appendChild(node('span', 'c-tag is-info', 'On the team'));
    c.appendChild(tags);
    /* The one next step: their card when they are on the team, a login when hired without one. */
    if (r.personId || r.next) {
      var go = node('button', r.personId ? 'c-quiet' : 'c-ok', r.personId ? 'Open their card' : r.next); go.type = 'button';
      go.addEventListener('click', function () { if (r.personId) global.DSSTAFF.open(r.personId, reload); else global.DSSTAFF.applicant(r, reload); });
      c.appendChild(go);
    }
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
    var mv = node('button', 'btn btn--ghost btn--sm', 'Move'); mv.type = 'submit';
    form.appendChild(sel); form.appendChild(why); form.appendChild(mv);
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
    (r.history || []).slice().reverse().forEach(function (h) { hist.appendChild(node('p', 'c-sub', when(h.at) + ', ' + h.by + ': ' + h.note)); });
    c.appendChild(hist);
    c.appendChild(msg);
    return c;
  }

  function seg(box, list, current, pick) {
    box.textContent = '';
    list.forEach(function (s) {
      var b = node('button', null, s[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(s[0] === current));
      b.addEventListener('click', function () { pick(s[0]); });
      box.appendChild(b);
    });
  }

  /* Needs you now, across both views: each line switches to where it is put right. */
  function now() {
    var box = el('rc-now'); box.textContent = '';
    var fresh = data.recruits.filter(function (r) { return r.stage === 'new'; }).length;
    var login = data.recruits.filter(function (r) { return r.next; }).length;
    var team = (T.team() || []).filter(function (p) { return p.active && p.missing.length; }).length;
    var lines = [];
    if (fresh) lines.push([fresh + (fresh === 1 ? ' new application' : ' new applications'), 'applicants']);
    if (login) lines.push([login + ' hired with no login yet', 'applicants']);
    if (team) lines.push([team + (team === 1 ? ' on the team has' : ' on the team have') + ' something missing', 'team']);
    if (!lines.length) return;
    var panel = node('div', 'c-next');
    panel.appendChild(node('b', null, 'Needs you now'));
    lines.forEach(function (l) {
      var b = node('button', 'c-link', l[0]); b.type = 'button';
      b.addEventListener('click', function () { view = l[1]; if (l[1] === 'applicants') show = 'open'; if (login && /login/.test(l[0])) show = 'hired'; draw(); });
      panel.appendChild(b);
    });
    box.appendChild(panel);
  }

  function draw() {
    now();
    seg(el('rc-view'), [['applicants', 'Applicants'], ['team', 'Team']], view, function (v) { view = v; draw(); });
    el('v-applicants').hidden = view !== 'applicants';
    el('v-team').hidden = view !== 'team';
    try { params.set('view', view); params.delete('person'); global.history.replaceState(null, '', '?' + params); if (global.DSNAV) global.DSNAV.redraw(); } catch (e) { /* the address is a nicety */ }
    if (view === 'team') { T.draw(el('tm-list'), reload); return; }
    seg(el('rc-show'), SHOW, show, function (v) { show = v; draw(); });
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

  async function reload() {
    var got = await Promise.all([U.get('/api/admin/recruits'), T.load()]);
    data = got[0];
    data.recruits = data.recruits || []; data.stages = data.stages || [];
    draw();
  }

  (async function load() {
    try { await reload(); } catch (e) { el('state').textContent = 'Recruits are for whoever runs a business.'; return; }
    el('state').hidden = true; el('content').hidden = false;
    var person = Number(params.get('person'));
    if (person) global.DSSTAFF.open(person, reload);
  })();
})(window);
