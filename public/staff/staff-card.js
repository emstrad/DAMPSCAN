/* The staff card (the owner, 21 Dec 2026: "a staff card, similar to the client card, where we cover everything
   on that staff member, and it lives in Recruits"). One pop-up per person, inside the visible screen: their name,
   role and businesses with Call, Text and Email, the one next step in blue (a login, their patch, their home, their
   hours, Stripe), then each part folded in its own outline (staff-card-parts.js). A passcode made here shows once,
   with Copy, and is never kept on the page after it closes. An applicant hired with no login opens the same card
   on Give them a login. Server: /api/admin/team, lib/staff-view.js. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node, P = global.DSSTAFFPARTS;
  var dlg = null, card = null, done = null, links = {}, shown = null;

  function dialog() {
    if (dlg) return dlg;
    dlg = node('dialog', 'sheet sc');
    dlg.setAttribute('aria-label', 'Staff card');
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    /* Nothing of a passcode outlives the card. */
    dlg.addEventListener('close', function () { shown = null; links = {}; dlg.textContent = ''; if (done) done(); });
    document.body.appendChild(dlg);
    return dlg;
  }

  function head(name, sub, tags, c) {
    var d = dialog(); d.textContent = '';
    var h = node('header', 'sheet-head'), top = node('div', 'sheet-top');
    top.appendChild(node('h2', null, name));
    top.appendChild(P.btn('Close', 'btn btn--ghost btn--sm', function () { d.close(); }));
    h.appendChild(top);
    var line = node('div', 'sheet-sub');
    tags.forEach(function (t) { line.appendChild(node('span', 'c-tag' + (t[1] || ''), t[0])); });
    if (sub) line.appendChild(node('span', null, sub));
    h.appendChild(line);
    var chips = node('div', 'sc-chips');
    var tel = String(c.phone || '').replace(/[^\d+]/g, '');
    if (tel) { var a = node('a', 'btn btn--ghost btn--sm', 'Call'); a.href = 'tel:' + tel; chips.appendChild(a); var t = node('a', 'btn btn--ghost btn--sm', 'Text'); t.href = 'sms:' + tel; chips.appendChild(t); }
    if (c.email) { var e = node('a', 'btn btn--ghost btn--sm', 'Email'); e.href = 'mailto:' + c.email; chips.appendChild(e); }
    if (chips.children.length) h.appendChild(chips);
    d.appendChild(h);
    var body = node('div', 'sheet-body');
    d.appendChild(body);
    return body;
  }

  function say(body, text, bad) { var m = node('p', 'sc-msg' + (bad ? ' is-bad' : ''), text); m.setAttribute('role', 'status'); body.insertBefore(m, body.firstChild); return m; }

  /* A passcode, once: big, with Copy; gone when the card closes or anything is redrawn after it. */
  function passcode(body, code, name) {
    var box = node('div', 'c-next is-info sc-pass');
    box.appendChild(node('b', null, 'Passcode for ' + name));
    box.appendChild(node('span', 'sc-code', code));
    box.appendChild(node('small', 'c-sub', 'It shows once. Give it to them now.'));
    var copy = P.btn('Copy passcode', 'c-ok', function () { if (navigator.clipboard) navigator.clipboard.writeText(code).then(function () { copy.textContent = 'Copied'; }); });
    box.appendChild(copy);
    body.insertBefore(box, body.firstChild);
  }

  async function send(body) {
    var out = await U.send('/api/admin/team', body);
    var d = out.data || {};
    if (!out.ok) {
      draw(); var b = dlg.querySelector('.sheet-body');
      if (d.needsForce) offAnyway(b, d);
      say(b, d.error || 'That did not save. Try again.', true);
      return;
    }
    if (d.url) links[body.business || (card && card.pay[0] && card.pay[0].business)] = d.url;
    if (d.card) card = d.card;
    shown = d.passcode ? { code: d.passcode, name: card ? card.name : '' } : null;
    draw();
    if (d.said) say(dlg.querySelector('.sheet-body'), d.said);
  }

  /* Still booked or held for them: the list, then the owner's say so. */
  function offAnyway(body, d) {
    var box = node('div', 'c-next');
    box.appendChild(node('b', null, 'Still to come for ' + card.name));
    (d.ahead || []).forEach(function (a) { box.appendChild(node('span', 'c-sub', (a.kind === 'hold' ? 'Hold ' : 'Survey ') + a.date + (a.time ? ' ' + a.time : '') + ', ' + a.who)); });
    box.appendChild(P.btn('Turn it off anyway', 'c-quiet', function () { send({ op: 'off', id: card.id, force: true }); }));
    body.insertBefore(box, body.firstChild);
  }

  function nextStep(body, c) {
    if (!c.next) return;
    var box = node('div', 'c-next');
    box.appendChild(node('b', null, c.next.label));
    if (c.next.key === 'hours') {
      if (c.may.work) { var a = node('a', 'c-ok sc-a', 'Open their hours'); a.href = '/staff/hours.html?area=' + areaOf(c) + '&surveyor=' + encodeURIComponent(c.key); box.appendChild(a); }
    } else if (c.next.key === 'stripe') {
      var b = c.pay[0];
      if (b && b.stripe) box.appendChild(P.btn(b.account === 'started' ? 'Fresh set-up link' : 'Make their set-up link', 'c-ok', function () { send({ op: 'stripe', id: c.id, business: b.business }); }));
      else box.appendChild(node('small', 'c-sub', b ? 'Card payments are not switched on yet.' : 'For the business\'s owners.'));
    } else if (c.next.key === 'vetting') {
      /* Checks are recorded through ChatGPT (vetting_status, record_check); never offered until done. */
      box.appendChild(node('small', 'c-sub', 'Recorded through ChatGPT. Not offered times until done.'));
    } else if (c.may.work) {
      box.appendChild(P.btn(c.next.label, 'c-ok', function () {
        var part = dlg.querySelector('[data-part="where"]'); if (!part) return;
        part.open = true; var f = c.next.key === 'home' ? part.querySelector('#sc-home') : part.querySelector('input[type=checkbox]');
        if (f) { f.focus(); f.scrollIntoView({ block: 'center' }); }
      }));
    }
    body.appendChild(box);
  }

  function areaOf(c) { var s = (c.grants || []).map(function (g) { return global.DSSURVEY.of(g.slug); }).filter(Boolean); return s[0] || 'damp'; }

  function draw() {
    var c = card;
    var body = head(c.name, c.businesses.join(', '), [[c.role, c.role === 'Owner' ? ' is-info' : ''], c.active ? null : ['Turned off', ' is-warn']].filter(Boolean), c);
    nextStep(body, c);
    var ctx = { send: send };
    body.appendChild(P.access(c, ctx));
    var where = P.where(c, ctx, c.next && (c.next.key === 'patch' || c.next.key === 'home')); where.setAttribute('data-part', 'where');
    body.appendChild(where);
    body.appendChild(P.hours(c, areaOf(c)));
    body.appendChild(P.pay(c, ctx, links));
    if (c.application) body.appendChild(P.application(c.application));
    body.appendChild(P.history(c, ctx));
    if (shown) passcode(body, shown.code, shown.name);
    if (!dlg.open) dlg.showModal();
  }

  async function open(id, after) {
    done = after || null;
    var got;
    try { got = await U.get('/api/admin/team?id=' + encodeURIComponent(id)); } catch (e) { global.alert('That card is not yours to open.'); return; }
    card = got.card; links = {}; shown = null;
    draw();
  }

  /* A hired applicant with no login: the card opens on Give them a login (their key, the businesses, work level). */
  function applicant(r, after) {
    done = after || null; card = null;
    var meta = (global.DSTEAM && global.DSTEAM.meta()) || {};
    var body = head(r.name, r.district, [['Hired', ' is-good']], r);
    var box = node('div', 'c-next');
    box.appendChild(node('b', null, 'Give them a login'));
    box.appendChild(node('span', 'c-label', 'On the diary as'));
    var key = P.field('text', 'Their key', String(r.name || '').trim().split(/\s+/)[0].toLowerCase()); key.setAttribute('autocapitalize', 'none');
    box.appendChild(key);
    var checks = node('div', 'sc-checks');
    var ticks = (meta.grantable || []).map(function (b) {
      var l = node('label'); var t = document.createElement('input'); t.type = 'checkbox'; t.value = b.slug; t.checked = (meta.hiring || []).indexOf(b.slug) !== -1;
      l.appendChild(t); l.appendChild(node('span', null, b.name)); checks.appendChild(l); return t;
    });
    box.appendChild(node('span', 'c-label', 'Works for'));
    box.appendChild(checks);
    box.appendChild(P.btn('Give them a login', 'c-ok', async function () {
      var out = await U.send('/api/admin/team', { op: 'login', recruitId: r.id, key: key.value, businesses: ticks.filter(function (t) { return t.checked; }).map(function (t) { return t.value; }) });
      var d = out.data || {};
      if (!out.ok) { if (d.personId) { open(d.personId, after); return; } say(body, d.error || 'That did not work.', true); return; }
      card = d.card; shown = { code: d.passcode, name: card.name }; draw(); say(dlg.querySelector('.sheet-body'), d.said);
    }));
    body.appendChild(box);
    if (!dlg.open) dlg.showModal();
  }

  global.DSSTAFF = { open: open, applicant: applicant };
})(window);
