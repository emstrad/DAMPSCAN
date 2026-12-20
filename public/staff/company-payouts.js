/* A survey company's Payouts tab (the owner, 20 Dec 2026: "like our Pay tab", lib/payouts-view.js): one
   summary, then one row per surveyor (owed now, coming once paid, last paid), each opening their
   statement: every survey's fee, paid by Stripe or by hand and when, or what is still owed with Mark paid.
   Stripe accounts are folded beneath. Only on a survey company's own Company (company-own.js adds the tab). */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var loaded = false, data = null;
  var money = function (p) { return '£' + (p / 100).toFixed(2).replace(/\.00$/, ''); };
  var day = function (iso) { return iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : ''; };
  var STATE = { owed: ['Owed', ' is-warn'], coming: ['Coming', ''], paid: ['Paid', ' is-good'] };

  async function load() {
    try { data = await U.get('/api/admin/payouts'); } catch (e) { var b = document.getElementById('tab-payouts'); if (b) b.textContent = 'Payouts are for the owners.'; return; }
    loaded = true; draw();
  }

  function draw() {
    var box = document.getElementById('tab-payouts');
    if (!box) return;
    box.textContent = '';
    if (!data.on) box.appendChild(node('p', 'mn-say is-bad', 'Stripe payouts are off: fees are paid by hand until BH_PAYOUTS is on in Vercel.'));
    var sum = node('div', 'c-summary');
    var big = node('div', 'c-big'); big.appendChild(node('span', 'c-label', 'Owed to surveyors')); big.appendChild(node('b', null, money(data.owed))); sum.appendChild(big);
    [['Coming once paid', data.coming], ['Paid this month', data.paidThisMonth]].forEach(function (f) {
      var d = node('div'); d.appendChild(node('span', 'c-label', f[0])); d.appendChild(node('b', null, money(f[1]))); sum.appendChild(d);
    });
    box.appendChild(sum);
    if (!data.people.length) { box.appendChild(node('p', 'mn-say', 'No surveys with a fee yet.')); }
    var rows = node('div', 'c-rows pay-people');
    data.people.forEach(function (p) {
      var r = node('button', 'c-row' + (!p.owed && !p.coming ? ' is-zero' : '')); r.type = 'button';
      var l = node('span', 'c-l'); l.appendChild(node('b', null, p.name));
      var bits = [];
      if (p.coming) bits.push(money(p.coming) + ' coming');
      var last = p.lines.filter(function (x) { return x.state === 'paid' && x.paidAt; }).sort(function (a, b) { return a.paidAt < b.paidAt ? 1 : -1; })[0];
      if (last) bits.push('Last paid ' + day(last.paidAt));
      if (p.account !== 'ready') bits.push(p.account === 'none' ? 'No Stripe account' : 'Stripe not finished');
      if (bits.length) l.appendChild(node('small', null, bits.join(' · ')));
      var rr = node('span', 'c-r'); rr.appendChild(node('span', 'c-amt', money(p.owed))); rr.appendChild(node('span', 'c-chev', '›'));
      r.appendChild(l); r.appendChild(rr);
      r.addEventListener('click', function () { statement(p.person); });
      rows.appendChild(r);
    });
    box.appendChild(rows);
    box.appendChild(accounts());
  }

  /* One surveyor's statement: newest first, each survey's fee and where it stands. */
  function statement(person) {
    var p = data.people.filter(function (x) { return x.person === person; })[0];
    if (!p) return;
    var dlg = document.getElementById('payouts-dlg') || (function () { var d = node('dialog', 'sheet'); d.id = 'payouts-dlg'; document.body.appendChild(d); d.addEventListener('click', function (e) { if (e.target === d) d.close(); }); return d; })();
    dlg.textContent = '';
    var head = node('header', 'sheet-head'), top = node('div', 'sheet-top');
    top.appendChild(node('h2', null, p.name));
    var x = node('button', 'btn btn--ghost btn--sm', 'Close'); x.type = 'button'; x.addEventListener('click', function () { dlg.close(); }); top.appendChild(x);
    head.appendChild(top); dlg.appendChild(head);
    var body = node('div', 'sheet-body');
    var hero = node('div', 'pay-hero'); hero.appendChild(node('small', null, 'Owed now')); hero.appendChild(node('b', null, money(p.owed))); body.appendChild(hero);
    body.appendChild(node('p', 'mn-say', money(p.coming) + ' coming · ' + money(p.paid) + ' paid'));
    var list = node('div', 'c-rows');
    if (!p.lines.length) list.appendChild(node('p', 'mn-say', 'No surveys yet.'));
    p.lines.forEach(function (l) {
      var r = node('div', 'c-row');
      var left = node('span', 'c-l'); left.appendChild(node('b', null, (l.customer || 'Survey') + ' ' + l.district));
      var said = l.state === 'paid' ? (l.how || 'Paid') + ', ' + day(l.paidAt) : l.state === 'owed' ? l.why : 'When the customer has paid in full';
      left.appendChild(node('small', null, (l.day ? day(l.day) + ' · ' : '') + said));
      var right = node('span', 'c-r'); right.appendChild(node('span', 'c-tag' + STATE[l.state][1], STATE[l.state][0])); right.appendChild(node('span', 'c-amt', money(l.state === 'owed' ? l.owed : l.fee)));
      r.appendChild(left); r.appendChild(right);
      if (l.state === 'owed') {
        var b = node('button', 'btn btn--ghost btn--sm', 'Mark paid'); b.type = 'button';
        b.addEventListener('click', async function () {
          if (!global.confirm('Mark ' + money(l.owed) + ' as paid to ' + p.name + ' by hand?')) return;
          b.disabled = true;
          var res = await U.send('/api/admin/payouts', { op: 'paid', jobId: l.jobId, person: p.person });
          if (!res.ok) { b.disabled = false; global.alert((res.data && res.data.error) || 'That did not work.'); return; }
          data = res.data; draw(); statement(person);
        });
        right.appendChild(b);
      }
      list.appendChild(r);
    });
    body.appendChild(list); dlg.appendChild(body);
    if (!dlg.open) dlg.showModal();
  }

  /* Each surveyor's own Stripe account, set up from a link the owners send them. Folded: rarely needed. */
  function accounts() {
    var fold = node('details', 'pay-old');
    fold.appendChild(node('summary', null, 'Stripe accounts'));
    var list = node('div', 'c-rows');
    data.people.forEach(function (x) {
      var r = node('div', 'c-row');
      var l = node('span', 'c-l'); l.appendChild(node('b', null, x.name));
      var right = node('span', 'c-r');
      var tag = { ready: ['Ready', ' is-good'], started: ['Not finished', ' is-warn'], none: ['Not set up', ' is-warn'] }[x.account];
      right.appendChild(node('span', 'c-tag' + tag[1], tag[0]));
      r.appendChild(l); r.appendChild(right); list.appendChild(r);
    });
    fold.appendChild(list);
    var f = node('form', 'rc-note');
    var who = document.createElement('input'); who.type = 'text'; who.placeholder = 'Surveyor first name'; who.setAttribute('aria-label', 'Surveyor first name');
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
    fold.appendChild(f); fold.appendChild(out);
    return fold;
  }

  (global.DSCOTABS = global.DSCOTABS || {}).payouts = function () { if (!loaded) load(); };
})(window);
