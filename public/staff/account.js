/* My account (the owner, 21 Dec 2026: "they can log in, set it all up quick, do what they need to do, see their
   hours, nice and slick"): a person's own card, read only bar one thing. Where they work, their next fortnight's
   hours with Set my hours, and, where a business pays them through Stripe, Set up how you get paid (their own
   link, back here) with their own fees: owed, coming and paid. Never anyone else's; the server reads only the
   signed-in person (lib/routes/admin/account.js). */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node, P = global.DSSTAFFPARTS;
  var el = function (id) { return document.getElementById(id); };
  var money = function (p) { return '£' + (Number(p || 0) / 100).toFixed(2).replace(/\.00$/, ''); };
  var day = function (iso) { return iso ? new Date(iso).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' }) : ''; };
  var STATE = { ready: ['Ready', ' is-good'], started: ['Not finished', ' is-warn'], none: ['Not set up', ' is-warn'] };

  function summary(a) {
    var sum = node('div', 'c-summary');
    var big = node('div', 'c-big'); big.appendChild(node('span', 'c-label', 'Signed in as')); big.appendChild(node('b', null, a.name)); sum.appendChild(big);
    var b = node('div'); b.appendChild(node('span', 'c-label', 'Works for')); b.appendChild(node('span', null, a.businesses.join(', ') || 'None')); sum.appendChild(b);
    return sum;
  }

  /* The one next step: Stripe to finish, else hours to set. */
  function next(a) {
    var pay = a.pay.filter(function (p) { return p.stripe && p.account !== 'ready'; })[0];
    if (pay) {
      var box = node('div', 'c-next');
      box.appendChild(node('b', null, pay.account === 'started' ? 'Finish setting up how you get paid' : 'Set up how you get paid'));
      var msg = node('small', 'c-sub');
      box.appendChild(P.btn(pay.account === 'started' ? 'Finish with Stripe' : 'Set up with Stripe', 'c-ok', async function () { await stripe(pay.business, msg); }));
      box.appendChild(msg);
      return box;
    }
    if (!a.hours.length) {
      var h = node('div', 'c-next'); h.appendChild(node('b', null, 'Set your hours'));
      var l = node('a', 'c-ok sc-a', 'Set my hours'); l.href = hoursHref(); h.appendChild(l);
      return h;
    }
    return null;
  }

  async function stripe(business, msg) {
    msg.textContent = 'Opening Stripe…';
    var out = await U.send('/api/admin/account', { op: 'stripe', business: business });
    if (!out.ok) { msg.textContent = (out.data && out.data.error) || 'That did not work. Try again.'; return; }
    global.location.href = out.data.url;
  }

  var area = 'damp';
  function hoursHref() { return '/staff/hours.html?area=' + area; }

  function where(a) {
    var p = P.part('Where you work', a.patches.join(' and ') || 'No patch yet', true);
    p.body.appendChild(node('p', 'sc-line', 'Patch: ' + (a.patches.join(' and ') || 'not set yet, the owners set it')));
    p.body.appendChild(node('p', 'sc-line', 'Home: ' + (a.home || 'not set yet, the owners set it')));
    p.body.appendChild(node('small', 'c-sub', 'On the diary as "' + a.key + '"'));
    return p.el;
  }

  function hours(a) {
    var p = P.part('Your hours', a.hours.length ? a.hours.length + (a.hours.length === 1 ? ' day' : ' days') + ' in the next two weeks' : 'None set', true);
    if (!a.hours.length) p.body.appendChild(node('p', 'mn-say', 'No hours set for the next two weeks.'));
    a.hours.forEach(function (d) { var r = node('div', 'sc-day'); r.appendChild(node('b', null, day(d.date))); r.appendChild(node('span', null, d.windows.join(', '))); p.body.appendChild(r); });
    var l = node('a', 'c-quiet sc-a', 'Set my hours'); l.href = hoursHref(); p.body.appendChild(l);
    return p.el;
  }

  function pay(b) {
    var p = P.part('Pay, ' + b.name, money(b.owed) + ' owed · ' + STATE[b.account][0]);
    var sum = node('div', 'c-summary');
    [['Owed to you', b.owed], ['Coming', b.coming], ['Paid', b.paid]].forEach(function (f) { var d = node('div'); d.appendChild(node('span', 'c-label', f[0])); d.appendChild(node('b', null, money(f[1]))); sum.appendChild(d); });
    p.body.appendChild(sum);
    var tag = node('span', 'c-tag' + STATE[b.account][1], 'Stripe: ' + STATE[b.account][0]); p.body.appendChild(tag);
    if (!b.stripe) p.body.appendChild(node('p', 'mn-say', 'Card payments are not switched on yet, so there is nothing to set up.'));
    else if (b.account !== 'ready') { var msg = node('small', 'c-sub'); p.body.appendChild(P.btn(b.account === 'started' ? 'Finish with Stripe' : 'Set up with Stripe', 'c-quiet', function () { stripe(b.business, msg); })); p.body.appendChild(msg); }
    var rows = node('div', 'c-rows');
    if (!b.lines.length) rows.appendChild(node('p', 'mn-say', 'No surveys with a fee yet.'));
    b.lines.forEach(function (l) {
      var r = node('div', 'c-row'), left = node('span', 'c-l');
      left.appendChild(node('b', null, (l.customer || 'Survey') + ' ' + (l.district || '')));
      left.appendChild(node('small', null, [day(l.day), l.state === 'paid' ? 'Paid ' + day(l.paidAt) : l.state === 'owed' ? 'Owed' : 'Once the customer has paid'].filter(Boolean).join(' · ')));
      var right = node('span', 'c-r'); right.appendChild(node('span', 'c-amt', money(l.state === 'owed' ? l.owed : l.fee)));
      r.appendChild(left); r.appendChild(right); rows.appendChild(r);
    });
    p.body.appendChild(rows);
    return p.el;
  }

  (async function load() {
    var a;
    try { a = await U.get('/api/admin/account'); } catch (e) { el('state').textContent = 'My account is for anyone signed in with their own passcode.'; return; }
    if (!a || !a.name) { el('state').textContent = 'My account is for anyone signed in with their own passcode.'; return; }
    area = a.area || area;
    a.businesses = a.businesses || []; a.patches = a.patches || []; a.hours = a.hours || []; a.pay = a.pay || [];
    var box = el('acc');
    box.appendChild(summary(a));
    var n = next(a); if (n) box.appendChild(n);
    box.appendChild(where(a));
    box.appendChild(hours(a));
    a.pay.forEach(function (b) { box.appendChild(pay(b)); });
    el('state').hidden = true; box.hidden = false;
  })();
})(window);
