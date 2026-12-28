/* The free check on the estate agent's page (lib/agent-checks.js): send us a survey they have received, or send the
   buyer a link to do it, then read the damp points here and share or book from them. Reached by #check too. */
(function (global) {
  'use strict';
  var P = global.PT, C = global.CHECKS, h = P.h, t = P.t, btn = P.btn;
  var scrim, sheet, body, at = null;

  function head(title) {
    body.textContent = '';
    var hd = h('div', 'pt-sheet-head'); hd.appendChild(t('h2', null, title));
    var x = btn('pt-sheet-x', '<span>&times;</span>', close); x.setAttribute('aria-label', 'Close'); hd.appendChild(x); body.appendChild(hd);
  }
  function field(id, label) {
    var w = h('div', 'ag-q'), l = t('label', 'pt-label', label), f = h('div', 'pt-field'), i = t('input'); i.id = id; l.htmlFor = id; i.autocomplete = 'off';
    i.addEventListener('input', function () { f.classList.remove('bad'); });
    f.appendChild(i); w.appendChild(l); w.appendChild(f); body.appendChild(w); return i;
  }
  var bad = function (i) { i.parentNode.classList.add('bad'); i.focus(); };

  function open() {
    if (!sheet) {
      scrim = h('div', 'pt-scrim'); scrim.addEventListener('click', close);
      sheet = h('div', 'pt-sheet ck-sheet'); sheet.setAttribute('role', 'dialog'); sheet.setAttribute('aria-modal', 'true'); sheet.setAttribute('aria-label', 'Free check');
      sheet.appendChild(h('div', 'pt-grab')); body = h('div', 'ag-body'); sheet.appendChild(body);
      document.body.appendChild(scrim); document.body.appendChild(sheet);
    }
    head('Free check on a survey');
    var line1 = field('ck-address', 'First line of the address'), pc = field('ck-postcode', 'Postcode');
    C.form(body, {
      label: 'Send it to us', agree: 'The buyer is happy for us to see it', agreeFirst: 'Tick to say the buyer has agreed, or send them the link below.',
      send: function (x) { x.op = 'check'; x.address = line1.value; x.postcode = pc.value; return global.AGENT.post(x).then(function (r) { if (r.ok) sent(r); return r; }); },
      words: function (r) {
        if (r.errors && r.errors.postcode) { bad(pc); return r.errors.postcode; }
        if (r.own) { return r.job ? 'That\u2019s our own report. Open it on the property\u2019s card below.' : 'That\u2019s one of our own reports. Call us about it any time.'; }
        return r.error === 'too_many_requests' ? 'That\u2019s a lot at once. Try again in ten minutes.' : null;
      }
    });
    body.appendChild(btn('pt-btn ghost', 'Ask the buyer to send it', function () {
      if (!line1.value.trim()) return bad(line1); if (!pc.value.trim()) return bad(pc);
      link({ address: line1.value, postcode: pc.value }, function (r) {
        if (r.errors) { bad(r.errors.postcode ? pc : line1); return; }
        head('Send this to the buyer'); body.appendChild(t('p', 'ag-done', 'They send us the survey, and the answer comes back here.'));
        global.AGENTSHARE.row(body, 'Please send us your survey for ' + r.line1 + ' for a free check on the damp: ' + r.url, r.url, 'Free check on your survey');
      });
    }));
    requestAnimationFrame(function () { scrim.classList.add('open'); sheet.classList.add('open'); });
  }
  function close() { if (!sheet) return; scrim.classList.remove('open'); sheet.classList.remove('open'); }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
  function sent(r) {
    head('We\u2019ve got it'); body.appendChild(t('p', 'ag-done', 'Your answer is here by 5pm on ' + C.due(r.dueAt) + '.'));
    body.appendChild(btn('pt-btn', 'Done', close)); global.AGENT.reload(true);
  }
  function link(what, then) { what.op = 'check_link'; global.AGENT.post(what).then(function (r) { if (!r.ok && !r.errors) { P.toast('That didn\u2019t work. Try again.'); return; } then(r); }); }

  function share(card, c) {
    var old = card.querySelector('.ag-share'); if (old) { old.remove(); return; }
    var box = h('div', 'ag-share'); card.appendChild(box);
    link({ check: c.id }, function (r) {
      box.appendChild(t('small', null, 'They see the answer only, never the survey or your other properties.'));
      global.AGENTSHARE.row(box, 'The damp points from the survey for ' + r.line1 + ', in plain English: ' + r.url, r.url, 'The damp points from your survey');
      box.appendChild(btn('pt-chip', 'Stop this link', function () { global.AGENT.post({ op: 'check_stop', check: c.id }).then(function (x) { if (x.ok) { box.remove(); P.toast('Link stopped.'); } }); }));
    });
  }

  function card(c) {
    var el = h('article', 'pt-card ag-card'); el.id = 'check-' + c.id;
    var top = h('div', 'ag-top'), where = h('div', 'ag-where'); where.appendChild(t('h2', null, c.address || c.postcode || 'Survey check')); where.appendChild(t('small', null, c.address ? c.postcode || '' : '')); top.appendChild(where);
    var S = { asked: ['Waiting for the buyer', ''], 'new': ['We\u2019re reading it', ''], need: ['Needs a clearer copy', 'warn'], answered: ['Answered', 'good'] }[c.status], b = h('span', 'pt-badge ' + S[1]); b.appendChild(t('span', null, S[0])); top.appendChild(b); el.appendChild(top);
    if (c.status === 'new') el.appendChild(t('p', null, 'Your answer is here by 5pm on ' + C.due(c.dueAt) + '.'));
    if (c.status === 'asked') el.appendChild(btn('pt-btn ghost', 'Send the link again', function () { share(el, c); }));
    if (c.status === 'need') {
      el.appendChild(P.banner('warn', c.need));
      var again = h('div', 'ag-body ck-again'); el.appendChild(again);
      C.form(again, { label: 'Send it', send: function (x) { x.op = 'check_more'; x.check = c.id; return global.AGENT.post(x).then(function (r) { if (r.ok) { P.toast('Sent.'); global.AGENT.reload(true); } return r; }); }, words: function () { return null; } });
    }
    if (c.answer) {
      C.answer(el, c.answer);
      if (c.answer.survey && !c.booked) el.appendChild(btn('pt-btn', '<span class="in">Book the damp survey</span>', function () { global.AGENTBOOK.open({ address: c.address || '', postcode: c.postcode || '', reason: 'valuer', role: 'buyer', check: c.id }); }));
      el.appendChild(btn('pt-btn ghost', 'Share with the buyer', function () { share(el, c); }));
    }
    return el;
  }

  /* Under Quick book: the button, then the ones still live; older answers folded and found by the search. */
  function draw(main, d) {
    main.appendChild(btn('pt-btn ghost ck-open', '<span class="in">Free check on a survey</span>', open));
    var all = d.checks || [], week = Date.now() - 14 * 86400000;
    var live = all.filter(function (c) { return c.status !== 'answered' || Date.parse(c.answer.at) > week; }), old = all.filter(function (c) { return live.indexOf(c) === -1; });
    if (live.length) { var s = h('section', 'ag-sec'); s.appendChild(t('h2', 'pt-label', 'Free checks')); live.forEach(function (c) { s.appendChild(card(c)); }); main.appendChild(s); }
    at = old;
  }
  function older(main) { if (at && at.length) P.fold(main, 'Earlier checks (' + at.length + ')', function (inner) { at.forEach(function (c) { inner.appendChild(card(c)); }); }); }
  global.AGENTCHECK = { draw: draw, older: older, open: open, card: card };
})(window);
