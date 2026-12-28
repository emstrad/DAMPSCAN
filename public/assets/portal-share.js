/* Who else can see the report, on the customer's page (lib/agent-share.js): asked once in plain sight, one tap, and
   changed any time from the fold beneath. An agent who instructs and pays us is said, not asked. */
(function (global) {
  'use strict';
  var P = global.PT, h = P.h, t = P.t, btn = P.btn;
  function say(token, a, yes, b, done) {
    b.classList.add('busy'); b.disabled = true;
    fetch('/api/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ doc: 'portal', op: 'share', t: token, agent: a.id, yes: yes }) })
      .then(function (r) { return r.json(); }).then(function (r) { if (!r.ok) throw new Error(); P.toast(yes ? 'Shared with ' + a.name + '.' : 'Kept private.'); done(); })
      .catch(function () { b.classList.remove('busy'); b.disabled = false; P.toast('That didn\u2019t save. Please try again.'); });
  }
  /* Not answered yet: one card each. */
  function ask(p, main, token, reload) {
    if (['cancelled', 'postponed', 'requested', 'waiting'].indexOf(p.state) !== -1) return;
    (p.shares || []).filter(function (a) { return !a.pays && !a.asked; }).forEach(function (a) {
      var c = h('div', 'pt-card pt-share'), row = h('div', 'pt-share-row');
      c.appendChild(t('h2', null, 'Can ' + a.name + ' see your report?')); c.appendChild(t('p', null, 'They only see it if you say yes.'));
      var yes = btn('pt-btn', '<span class="in">Yes, share it</span>', function () { say(token, a, true, yes, reload); }), no = btn('pt-btn ghost', '<span class="in">No, keep it private</span>', function () { say(token, a, false, no, reload); });
      row.appendChild(yes); row.appendChild(no); c.appendChild(row); main.appendChild(c);
    });
  }
  function fold(p, main, token, reload) {
    var list = (p.shares || []).filter(function (a) { return a.pays || a.asked; });
    if (!list.length || p.state === 'cancelled') return;
    P.fold(main, 'Who can see your report', function (box) {
      list.forEach(function (a) {
        box.appendChild(t('p', null, a.pays ? a.name + ' instructed us, so they see the report too.' : a.name + (a.shared ? ' can see it.' : ' can\u2019t see it.')));
        if (a.pays) return;
        var b = btn('pt-btn ghost', '<span class="in"></span>', function () { say(token, a, !a.shared, b, reload); }); b.firstChild.textContent = a.shared ? 'Stop sharing' : 'Share with ' + a.name; box.appendChild(b);
      });
    });
  }
  global.PTSHARE = { ask: ask, fold: fold };
})(window);
