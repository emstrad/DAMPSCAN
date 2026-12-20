/* A survey company's Payouts tab (the owner, 20 Dec 2026, lib/payouts.js): each person's own Stripe
   account (set up from a link the owners send them), and every amount paid out on a BH survey or
   still to pay by hand, with why. Only on a survey company's own Company (company-own.js adds the tab). */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var loaded = false;
  var money = function (p) { return '£' + (p / 100).toFixed(2).replace(/\.00$/, ''); };
  var when = function (iso) { return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };

  async function load() {
    var box = document.getElementById('tab-payouts');
    if (!box) return;
    var d;
    try { d = await U.get('/api/admin/payouts'); } catch (e) { box.textContent = 'Payouts are for the owners.'; return; }
    loaded = true; box.textContent = '';
    var sec = function (title) { var s = node('section', 'mn-sec'); s.appendChild(node('h2', null, title)); box.appendChild(s); return s; };
    if (!d.on) box.appendChild(node('p', 'mn-say is-bad', 'Payouts are off until BH_PAYOUTS is switched on in Vercel.'));

    var hand = d.transfers.filter(function (t) { return t.status !== 'sent'; });
    if (hand.length) {
      var h = sec('To pay by hand'), rows = node('div', 'c-rows');
      hand.forEach(function (t) {
        var r = node('div', 'c-row');
        var l = node('span', 'c-l'); l.appendChild(node('b', null, t.name + ', ' + t.customer + ' ' + t.district)); l.appendChild(node('small', null, when(t.at) + ': ' + (t.why || 'Stripe refused it')));
        var right = node('span', 'c-r'); right.appendChild(node('span', 'c-amt', money(t.pence)));
        r.appendChild(l); r.appendChild(right); rows.appendChild(r);
      });
      h.appendChild(rows);
    }

    var a = sec('Accounts'), list = node('div', 'c-rows');
    d.accounts.forEach(function (x) {
      var r = node('div', 'c-row');
      var l = node('span', 'c-l'); l.appendChild(node('b', null, x.name)); l.appendChild(node('small', null, x.ready ? 'Ready to be paid' : 'Not finished setting up'));
      var right = node('span', 'c-r'); right.appendChild(node('span', 'c-tag' + (x.ready ? ' is-good' : ' is-warn'), x.ready ? 'Ready' : 'Set up'));
      r.appendChild(l); r.appendChild(right); list.appendChild(r);
    });
    a.appendChild(list);
    /* A setup link for anyone, sent by the owners: they enter their own bank details with Stripe. */
    var f = node('form', 'rc-note');
    var who = document.createElement('input'); who.type = 'text'; who.placeholder = 'First name, e.g. Scott'; who.setAttribute('aria-label', 'First name');
    var go = node('button', 'btn btn--ghost btn--sm', 'Get their setup link'); go.type = 'submit';
    var out = node('p', 'mn-say');
    f.appendChild(who); f.appendChild(go);
    f.addEventListener('submit', async function (e) {
      e.preventDefault(); out.textContent = 'Asking Stripe…';
      var res = await U.send('/api/admin/payouts', { op: 'link', person: who.value });
      if (!res.ok) { out.textContent = (res.data && res.data.error) || 'That did not work.'; return; }
      out.textContent = '';
      var link = node('a', 'btn btn--ghost btn--sm', 'Open the link'); link.href = res.data.url; link.target = '_blank'; link.rel = 'noopener';
      var copy = node('button', 'btn btn--ghost btn--sm', 'Copy link'); copy.type = 'button';
      copy.addEventListener('click', function () { if (navigator.clipboard) navigator.clipboard.writeText(res.data.url).then(function () { copy.textContent = 'Copied'; }); });
      out.appendChild(link); out.appendChild(copy);
    });
    a.appendChild(f); a.appendChild(out);

    var s = sec('Paid out'), sent = d.transfers.filter(function (t) { return t.status === 'sent'; });
    if (!sent.length) s.appendChild(node('p', 'mn-say', 'Nothing paid out yet.'));
    else {
      var rs = node('div', 'c-rows');
      sent.forEach(function (t) {
        var r = node('div', 'c-row');
        var l = node('span', 'c-l'); l.appendChild(node('b', null, t.name)); l.appendChild(node('small', null, when(t.at) + ', ' + t.customer + ' ' + t.district));
        var right = node('span', 'c-r'); right.appendChild(node('span', 'c-amt', money(t.pence)));
        r.appendChild(l); r.appendChild(right); rs.appendChild(r);
      });
      s.appendChild(rs);
    }
  }
  (global.DSCOTABS = global.DSCOTABS || {}).payouts = function () { if (!loaded) load(); };
})(window);
