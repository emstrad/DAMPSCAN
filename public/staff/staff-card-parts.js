/* The staff card's parts (staff-card.js draws the card around them, the owner, 21 Dec 2026): Login and access,
   Where they work, Hours, Pay, Their application and History, each its own outlined fold saying what it holds.
   A part offers a change only to whoever may make it (the server checks again, lib/staff-rights.js). */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var money = function (p) { return '£' + (Number(p || 0) / 100).toFixed(2).replace(/\.00$/, ''); };
  var day = function (iso) { return iso ? new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : ''; };
  var LEVELS = [['', 'None'], ['work', 'Work'], ['manage', 'Manage']];

  function part(title, sub, open) {
    var d = node('details', 'sc-part'); if (open) d.open = true;
    var s = node('summary'); s.appendChild(node('span', null, title));
    var r = node('span', 'sc-sum'); if (sub) r.appendChild(node('small', null, sub)); r.appendChild(node('span', 'c-chev', '›')); s.appendChild(r);
    d.appendChild(s);
    var body = node('div', 'sc-body'); d.appendChild(body);
    return { el: d, body: body };
  }
  function btn(text, cls, fn) { var b = node('button', cls || 'c-quiet', text); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function field(type, label, value) { var i = document.createElement('input'); i.type = type; i.value = value || ''; i.setAttribute('aria-label', label); i.placeholder = label; return i; }
  function linkChips(url, c) {
    var row = node('div', 'sc-chips');
    var copy = btn('Copy link', 'btn btn--ghost btn--sm', function () { if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { copy.textContent = 'Copied'; }); });
    row.appendChild(copy);
    var words = 'Set up how you get paid: ' + url;
    if (c.phone) { var t = node('a', 'btn btn--ghost btn--sm', 'Text'); t.href = 'sms:' + c.phone + '?&body=' + encodeURIComponent(words); row.appendChild(t); }
    if (c.email) { var e = node('a', 'btn btn--ghost btn--sm', 'Email'); e.href = 'mailto:' + c.email + '?subject=' + encodeURIComponent('Getting paid') + '&body=' + encodeURIComponent(words); row.appendChild(e); }
    return row;
  }

  /* Login and access: each business they hold and its level; a new passcode; off and on. */
  function access(c, ctx) {
    var p = part('Login and access', c.active ? c.grants.length + (c.grants.length === 1 ? ' business' : ' businesses') : 'Turned off');
    p.body.appendChild(node('small', 'c-sub', 'On the diary as "' + c.key + '"' + (c.lastLoginAt ? ' · last signed in ' + day(c.lastLoginAt) : ' · not signed in yet')));
    if (!c.may.access) {
      c.grants.forEach(function (g) { p.body.appendChild(node('p', 'sc-line', g.name + ': ' + (g.level === 'manage' ? 'Manage' : 'Work'))); });
      return p.el;
    }
    var held = {}; c.grants.forEach(function (g) { held[g.slug] = g.level; });
    var sels = {};
    c.grantable.forEach(function (b) {
      var line = node('label', 'sc-grant'); line.appendChild(node('span', null, b.name));
      var s = document.createElement('select'); s.setAttribute('aria-label', b.name);
      LEVELS.forEach(function (l) { var o = document.createElement('option'); o.value = l[0]; o.textContent = l[1]; if ((held[b.slug] || '') === l[0]) o.selected = true; s.appendChild(o); });
      sels[b.slug] = s; line.appendChild(s); p.body.appendChild(line);
    });
    p.body.appendChild(btn('Save access', 'c-quiet', function () {
      var grants = {};
      Object.keys(sels).forEach(function (k) { var v = sels[k].value || null; if (v !== (held[k] || null)) grants[k] = v; });
      ctx.send({ op: 'access', id: c.id, grants: grants });
    }));
    var name = field('text', 'Their name', c.name);
    var nf = node('div', 'sc-form'); nf.appendChild(name); nf.appendChild(btn('Rename', 'c-quiet', function () { ctx.send({ op: 'name', id: c.id, name: name.value }); }));
    p.body.appendChild(nf);
    var row = node('div', 'sc-chips');
    if (c.active) {
      row.appendChild(btn('New passcode', 'c-quiet', function () { if (global.confirm('Give ' + c.name + ' a new passcode? Their old one stops working now.')) ctx.send({ op: 'reset', id: c.id }); }));
      row.appendChild(btn('Turn their login off', 'c-quiet', function () { if (global.confirm('Turn off ' + c.name + '\'s login? Nothing is deleted.')) ctx.send({ op: 'off', id: c.id }); }));
    } else row.appendChild(btn('Turn their login back on', 'c-quiet', function () { ctx.send({ op: 'on', id: c.id }); }));
    p.body.appendChild(row);
    return p.el;
  }

  /* Where they work: the patches they cover (any of the registry's) and their home area. */
  function where(c, ctx, open) {
    var names = c.patchOptions.filter(function (o) { return c.patches.indexOf(o.key) !== -1; }).map(function (o) { return o.name; });
    var p = part('Where they work', [names.join(' and ') || 'No patch', c.home ? c.home.area : 'No home'].join(' · '), open);
    if (!c.may.work) { p.body.appendChild(node('p', 'sc-line', c.home ? 'Home: ' + [c.home.district, c.home.area].filter(Boolean).join(', ') : 'No home set')); return p.el; }
    var box = node('div', 'sc-checks');
    var ticks = c.patchOptions.map(function (o) {
      var l = node('label'); var t = document.createElement('input'); t.type = 'checkbox'; t.value = o.key; t.checked = c.patches.indexOf(o.key) !== -1;
      l.appendChild(t); l.appendChild(node('span', null, o.name)); box.appendChild(l); return t;
    });
    p.body.appendChild(node('span', 'c-label', 'Patch'));
    p.body.appendChild(box);
    p.body.appendChild(btn('Save patch', 'c-quiet', function () { ctx.send({ op: 'patches', id: c.id, patches: ticks.filter(function (t) { return t.checked; }).map(function (t) { return t.value; }) }); }));
    p.body.appendChild(node('span', 'c-label', 'Home postcode'));
    var pc = field('text', 'Home postcode', c.home && c.home.postcode); pc.setAttribute('autocomplete', 'off'); pc.id = 'sc-home';
    var hf = node('div', 'sc-form'); hf.appendChild(pc); hf.appendChild(btn('Save home', 'c-quiet', function () { ctx.send({ op: 'home', id: c.id, postcode: pc.value }); }));
    p.body.appendChild(hf);
    if (c.home) p.body.appendChild(node('small', 'c-sub', 'Shown as ' + [c.home.district, c.home.area].filter(Boolean).join(', ')));
    var ph = field('tel', 'Phone', c.phone), em = field('email', 'Email', c.email);
    var cf = node('div', 'sc-form'); cf.appendChild(ph); cf.appendChild(em); cf.appendChild(btn('Save contact', 'c-quiet', function () { ctx.send({ op: 'contact', id: c.id, phone: ph.value, email: em.value }); }));
    p.body.appendChild(cf);
    return p.el;
  }

  /* Hours: the next fortnight at a glance, and their My hours. */
  function hours(c, area) {
    var p = part('Hours', c.hours.length ? c.hours.length + (c.hours.length === 1 ? ' day' : ' days') + ' in the next two weeks' : 'None set');
    if (!c.hours.length) p.body.appendChild(node('p', 'mn-say', 'No hours set for the next two weeks.'));
    c.hours.forEach(function (d) { var r = node('div', 'sc-day'); r.appendChild(node('b', null, day(d.date))); r.appendChild(node('span', null, d.windows.join(', '))); p.body.appendChild(r); });
    if (c.may.work && c.key) { var a = node('a', 'c-quiet sc-a', 'Open their hours'); a.href = '/staff/hours.html?area=' + area + '&surveyor=' + encodeURIComponent(c.key); p.body.appendChild(a); }
    return p.el;
  }

  /* Pay: for each business paying its surveyors by Stripe, their account and their own fees. */
  function pay(c, ctx, links) {
    var frag = document.createDocumentFragment();
    c.pay.forEach(function (b) {
      var state = { ready: 'Stripe ready', started: 'Stripe not finished', none: 'No Stripe account' }[b.account];
      var p = part('Pay, ' + b.name, money(b.owed) + ' owed · ' + state);
      var sum = node('div', 'c-summary');
      [['Owed', b.owed], ['Coming', b.coming], ['Paid', b.paid]].forEach(function (f) { var d = node('div'); d.appendChild(node('span', 'c-label', f[0])); d.appendChild(node('b', null, money(f[1]))); sum.appendChild(d); });
      p.body.appendChild(sum);
      if (!b.stripe) p.body.appendChild(node('p', 'mn-say', 'Card payments are not switched on, so Stripe waits.'));
      else {
        if (!b.on) p.body.appendChild(node('p', 'mn-say', 'Payouts are off: fees are paid by hand for now.'));
        if (b.account !== 'ready') {
          p.body.appendChild(btn(b.account === 'started' ? 'Fresh set-up link (not finished)' : 'Make their set-up link', 'c-quiet', function () { ctx.send({ op: 'stripe', id: c.id, business: b.business }); }));
          if (links[b.business]) p.body.appendChild(linkChips(links[b.business], c));
        }
      }
      var rows = node('div', 'c-rows');
      if (!b.lines.length) rows.appendChild(node('p', 'mn-say', 'No surveys with a fee yet.'));
      b.lines.slice(0, 20).forEach(function (l) {
        var r = node('div', 'c-row'), left = node('span', 'c-l');
        left.appendChild(node('b', null, (l.customer || 'Survey') + ' ' + (l.district || '')));
        left.appendChild(node('small', null, [day(l.day), l.state === 'paid' ? (l.how || 'Paid') + ' ' + day(l.paidAt) : l.state === 'owed' ? l.why : 'Once paid in full'].filter(Boolean).join(' · ')));
        var right = node('span', 'c-r'); right.appendChild(node('span', 'c-tag' + (l.state === 'paid' ? ' is-good' : l.state === 'owed' ? ' is-warn' : ''), l.state === 'paid' ? 'Paid' : l.state === 'owed' ? 'Owed' : 'Coming'));
        right.appendChild(node('span', 'c-amt', money(l.state === 'owed' ? l.owed : l.fee)));
        r.appendChild(left); r.appendChild(right); rows.appendChild(r);
      });
      p.body.appendChild(rows);
      frag.appendChild(p.el);
    });
    return frag;
  }

  function application(a) {
    var p = part('Their application', 'From the jobs site');
    p.body.appendChild(node('p', 'sc-line', [a.district, a.region, (a.quals || []).join(', ') || 'No qualification ticked', a.capacity].filter(Boolean).join(' · ')));
    p.body.appendChild(node('small', 'c-sub', 'Applied ' + day(a.at)));
    return p.el;
  }

  function history(c, ctx) {
    var p = part('History', c.history.length + (c.history.length === 1 ? ' line' : ' lines'));
    if (c.may.work) {
      var n = field('text', 'Add a note', '');
      var f = node('div', 'sc-form'); f.appendChild(n); f.appendChild(btn('Add', 'c-quiet', function () { if (n.value.trim()) ctx.send({ op: 'note', id: c.id, note: n.value }); }));
      p.body.appendChild(f);
    }
    if (!c.history.length) p.body.appendChild(node('p', 'mn-say', 'Nothing yet.'));
    c.history.forEach(function (h) { p.body.appendChild(node('p', 'sc-line', day(h.at) + ', ' + h.by + ': ' + h.note)); });
    return p.el;
  }

  global.DSSTAFFPARTS = { part: part, btn: btn, field: field, access: access, where: where, hours: hours, pay: pay, application: application, history: history };
})(window);
