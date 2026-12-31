/* The ATi and DampScan customer card in journey order (the owner's calmer
   screens, 16 Nov 2026): one row of Call, Text, Directions and Email, the one
   next step, anything they asked or that is due, then the job as it happens,
   each part one line to open with what it holds said beneath: Everything so
   far, What we know, Visit, Money, Report, Messages, Details; Not going ahead at the very bottom.
   Every part is the same one the card had before (calendar-pop.js and its
   pop-*.js files), only placed and summed up. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  var DAY = function (d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); };
  var manages = function (j) { var R = global.DSAREA.rights; return !R || !R.known || R.manages[j.site]; };

  /* One line to open: the name, what it holds beneath, a tag at the right when it needs you. */
  function group(k, title, sub, tag, tagCls, open) {
    var d = U.node('details', 'sheet-sec sheet-fold j-group'); d.open = Boolean(open);
    var s = U.node('summary'), l = U.node('span', 'c-l');
    l.appendChild(U.node('b', null, title)); if (sub) l.appendChild(U.node('small', null, sub));
    s.appendChild(l); if (tag) s.appendChild(U.node('span', 'c-tag ' + (tagCls || ''), tag));
    d.appendChild(s); k.body.appendChild(d);
    return d;
  }

  /* Call, Text, Directions and Email as four equal tiles; only those we have. */
  function quick(j, k) {
    var tel = j.phone ? String(j.phone).replace(/[^\d+]/g, '') : '';
    var addr = (j.address || []).join(', ') || j.postcode || '';
    var all = [tel && ['Call', 'tel:' + tel], tel && ['Text', 'sms:' + tel], addr && ['Directions', 'https://www.google.com/maps/dir/?api=1&destination=' + encodeURIComponent(addr)], j.email && ['Email', 'mailto:' + j.email]].filter(Boolean);
    if (!all.length) return;
    var row = U.node('div', 'j-quick');
    all.forEach(function (a) { var x = U.node('a', 'j-quick-b', a[0]); x.href = a[1]; if (/^https:/.test(a[1])) { x.target = '_blank'; x.rel = 'noopener'; } row.appendChild(x); });
    k.body.appendChild(row);
    if (tel || j.email) k.body.appendChild(U.node('p', 'meta j-contact', [j.phone, j.email].filter(Boolean).join(' · ')));
    /* The estate agent sits with the customer's own contacts, the first people you ring (the owner, 18 Nov 2026). */
    var a = j.agent;
    if (a) {
      var ag = U.node('div', 'j-agent'), who = U.node('span', 'c-l');
      who.appendChild(U.node('small', 'c-label', 'Estate agent')); who.appendChild(U.node('b', null, a.name + (a.branch ? ', ' + a.branch : '')));
      ag.appendChild(who);
      [a.phone && ['Call', 'tel:' + String(a.phone).replace(/[^\d+]/g, '')], a.email && ['Email', 'mailto:' + a.email]].filter(Boolean).forEach(function (c) { var x = U.node('a', 'j-quick-b j-agent-b', c[0]); x.href = c[1]; ag.appendChild(x); });
      k.body.appendChild(ag);
    }
  }

  /* A part kept in its own file, loaded the first time it is needed. */
  function need(name, src, fn) {
    if (global[name]) { fn(); return; }
    var sc = document.createElement('script'); sc.src = src; sc.onload = fn; document.head.appendChild(sc);
  }

  /* The note for the surveyor, in Visit where it is read before going (the owner, 10 Dec 2026):
     a manager writes it, a surveyor reads it (their login cannot save it). */
  function noteFold(j, v, boss) {
    var words = String(j.note || '').trim();
    if (!words && !boss) return;
    var d = U.node('details', 'sheet-fold'); d.open = Boolean(words) && !boss;
    var s = U.node('summary'), l = U.node('span', 'c-l');
    l.appendChild(U.node('b', null, 'Note for the surveyor'));
    /* The extras line is said in What to check already, so the line beneath reads the rest. */
    var gist = words.split('\n').filter(function (x) { return x.trim() && !/^Extras:/.test(x); })[0] || (words ? 'Extras only' : 'None yet');
    l.appendChild(U.node('small', null, gist.slice(0, 60)));
    s.appendChild(l); d.appendChild(s);
    if (!boss) { d.appendChild(U.node('p', 'sheet-note', words)); v.appendChild(d); return; }
    var f = U.node('form', 'sheet-notes'), ta = document.createElement('textarea');
    ta.rows = 3; ta.maxLength = 2000; ta.value = j.note || ''; ta.setAttribute('aria-label', 'Note for the surveyor');
    var save = U.node('button', 'btn btn--ghost btn--sm', 'Save note'); save.type = 'submit';
    var said = U.node('span', 'panel-note');
    f.appendChild(ta); f.appendChild(save); f.appendChild(said);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var r = await U.send('/api/admin/clients', { id: j.id, note: ta.value });
      said.textContent = r.ok ? 'Saved.' : 'Not saved.';
    });
    d.appendChild(f); v.appendChild(d);
  }

  function draw(j, k) {
    var X = global.DSPOPX, boss = manages(j), m = j.money;
    var today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
    var live = j.status === 'booked' || !j.dateSet;
    /* Every part below is its own card, so what a fold holds sits inside it (the owner, 18 Nov 2026). */
    k.body.classList.add('j-cards');
    /* The same card from first email to report (card-parts.js): where they are, then the one thing to do. */
    k.body.appendChild(global.DSCARD.steps(j.stage));
    /* Who has them, or take them, before anyone rings (claims.js). */
    if (boss) { var cl = U.node('div', 'j-claim'); k.body.appendChild(cl); need('DSCLAIM', '/staff/claims.js', function () { cl.appendChild(global.DSCLAIM.control({ kind: 'job', id: j.id, site: j.site, name: j.customerName }, j.claim, null)); }); }
    /* Somebody waiting for our answer comes before the survey's own next step (lib/owed-reply.js). */
    var owed = U.node('div', 'cp-slot'); k.body.appendChild(owed);
    quick(j, k);
    /* Getting in, with the agent: keys, who meets us, who lets us in (lib/access-info.js). */
    var gi = U.node('div'); k.body.appendChild(gi);
    need('DSPOPACCESS', '/staff/pop-access.js', function () { global.DSPOPACCESS.render(j, gi, k.changed, boss); });
    if (X.next) X.next(j, k.body);
    /* Postponed with the deposit held: said straight under the next step (the file loads after, so its place is kept). */
    if (j.postponed) { var hold = U.node('div'); k.body.appendChild(hold); need('DSPOPPOSTPONE', '/staff/pop-postpone.js', function () { global.DSPOPPOSTPONE.banner(j, hold); }); }
    /* The next step's own tick sits in its box (managers): Deposit paid, or Paid in full once surveyed. */
    var nx = k.body.querySelector('.sheet-next');
    if (nx && j.money && /^Deposit/.test(nx.textContent)) nx.appendChild(k.tick(j, 'depositPaid', 'Deposit paid', j.depositPaid, 'Deposit marked paid.'));
    else if (nx && j.money && /^Balance/.test(nx.textContent)) nx.appendChild(k.tick(j, 'paid', 'Paid in full', j.paid, 'Marked paid in full.'));
    if (j.moveAsked) k.moveAsked(j);
    /* A page message waiting for us comes straight after the next step. */
    if (j.phone && boss && j.pageMessage) k.part('DSPOPREPLY', '/staff/pop-reply.js', function (sec) { global.DSPOPREPLY.render(j, sec, k.changed); });
    k.outstanding(j);
    k.todos(j);

    /* Everything so far, a reply by text at its top, then what they sent and what it shows (a surveyor reads it before going). */
    var top = j.phone && boss && !j.pageMessage ? function (box, row) {
      need('DSPOPREPLY', '/staff/pop-reply.js', function () {
        global.DSPOPREPLY.render(j, function (t) { var d = U.node('details', 'sheet-fold'); d.appendChild(U.node('summary', null, t)); box.insertBefore(d, row); return d; }, k.changed);
      });
    } : null;
    if (boss && global.DSPOPHIST) global.DSPOPHIST.render(j, { into: k.body, top: top, slot: owed, changed: k.changed });
    global.DSCARD.known(k.body, j.known, { kind: 'job', id: j.id }, boss ? k.changed : null);

    /* Visit: when, where, who, what to check, the note for the surveyor, On my way and the date. */
    var when = j.postponed ? 'Postponed' : !j.dateSet ? 'Not booked in yet' : DAY(j.date) + (j.time ? ' ' + j.time : ', time to confirm');
    var ck = j.siteChecks;
    /* Points still to check show as the Visit's tag, so a long line beneath never hides them. */
    var left = ck && j.status === 'booked' && ck.left ? ck.left + ' to check' : null;
    var v = group(k, 'Visit', [when, j.surveyType, k.cap(j.surveyor)].filter(Boolean).join(' · '), j.awaitingAgent ? 'Agent to confirm' : left, 'is-info', !j.dateSet || j.status === 'cancelled' || Boolean(!boss && j.status === 'booked' && (ck || j.note)));
    X.where(j, v, true);
    var cs = U.node('div'); v.appendChild(cs);
    if (ck || (boss && j.status === 'booked')) need('DSPOPCHECKS', '/staff/pop-checks.js', function () { global.DSPOPCHECKS.render(j, cs, k.changed, boss); });
    noteFold(j, v, boss);
    /* Moving, unbooking and the agent's tick are the managers' (a surveyor's login cannot save them). */
    if (boss && j.status !== 'paid') X.dateForm(j, function (t, f) { return k.section(t, f, v); }, k.changed);
    if (boss && j.status === 'booked' && j.dateSet) { var sw = U.node('div'); v.appendChild(sw); need('DSPOPSURVEYOR', '/staff/pop-surveyor.js', function () { global.DSPOPSURVEYOR.render(j, sw, k.changed); }); }
    if (boss && live) v.appendChild(k.tick(j, 'awaitingAgent', 'Awaiting estate agent', j.awaitingAgent, 'Marked awaiting the agent.'));

    /* Money (the managers'): how the price is made up, what is paid and due, the ticks, their page, and who gets what. */
    if (m) {
      /* Money actually in (card, transfer or a tick), as their page counts it, so a part payment shows. */
      var got = Math.max(m.paidPence || 0, j.paid ? m.pricePence : j.depositPaid ? m.depositPence : 0);
      var due = j.paid ? null : Math.max(0, (got >= m.depositPence ? m.pricePence : m.depositPence) - got);
      var paidSay = j.paid ? 'paid in full' : got >= m.depositPence ? (got > m.depositPence ? U.money(got) + ' paid' : 'deposit paid') : got ? U.money(got) + ' paid' : 'nothing paid yet';
      var mg = group(k, 'Money', U.money(m.pricePence) + ' · ' + paidSay, j.paid ? 'Paid' : U.money(due) + ' due', j.paid ? 'is-good' : 'is-warn', false);
      if (m.parts) mg.appendChild(U.node('p', 'meta', m.parts.parts.map(function (x) { return U.money(x.pence) + ' ' + x.label; }).join(' + ') + (m.parts.byHand ? ', price set by hand' : '')));
      X.surveyEdit(mg, j, k.changed);
      if (global.DSPOPMONEY) global.DSPOPMONEY.render(mg, j, k.changed);
      mg.appendChild(k.tick(j, 'depositPaid', 'Deposit paid, ' + U.money(m.depositPence), j.depositPaid, 'Deposit marked paid.'));
      mg.appendChild(k.tick(j, 'paid', 'Paid in full', j.paid, 'Marked paid in full.'));
      /* Who gets what, folded inside Money: each person's share and money moved between people (owners). */
      var sg = U.node('details', 'sheet-fold'), ss = U.node('summary'), sl = U.node('span', 'c-l');
      sl.appendChild(U.node('b', null, 'Who gets what')); sl.appendChild(U.node('small', null, 'Each person\'s share'));
      ss.appendChild(sl); sg.appendChild(ss); mg.appendChild(sg);
      need('DSPOPSPLIT', '/staff/pop-split.js', function () { global.DSPOPSPLIT.render(sg, j); });
    }

    /* Report: upload, Ready, Hold and Report sent. A surveyor's once the visit has begun. */
    var begun = j.status !== 'booked' || (j.report && j.report.file) || (j.dateSet && j.date <= today);
    if (j.report && (boss || begun)) k.part('DSPOPREPORT', '/staff/pop-report.js', function (sec) { global.DSPOPREPORT.render(j, sec, k.tick, k.changed); });

    /* Words to send by hand stay their own line. */
    if (boss) k.dampMessages(j, k.section(j.textsOn ? 'Message by hand' : 'Messages to send', 'closed'));

    /* Details: what they wrote, their photos and files. */
    var all = (j.files || []).concat((j.photos || []).map(function () { return { image: true }; }));
    var imgs = all.filter(function (f) { return f.image; }).length, files = all.length - imgs;
    var lead = j.lead && (j.lead.notes || j.lead.issues.length) ? j.lead : null;
    if (lead || all.length) {
      var dg = group(k, 'Details', [lead && 'Their enquiry', imgs && imgs + ' photo' + (imgs === 1 ? '' : 's'), files && files + ' file' + (files === 1 ? '' : 's')].filter(Boolean).join(' · '), null, null, false);
      if (lead && lead.issues.length) dg.appendChild(U.node('p', 'sheet-note', lead.issues.join(', ')));
      if (lead && lead.notes) dg.appendChild(U.node('p', 'sheet-note', lead.notes));
      X.pictures(j, dg, k.changed);
    }

    /* Marked done by the clock with no report: nobody home, or no way in (lib/no-visit.js). */
    if (j.status === 'completed' && boss && j.dateSet && j.report && !j.report.file && !j.report.ready && !j.reportSent) k.part('DSPOPMISSED', '/staff/pop-missed.js', function (sec) { global.DSPOPMISSED.render(j, sec, k.changed); });
    if (j.status === 'booked' && boss && !j.postponed) k.part('DSPOPPOSTPONE', '/staff/pop-postpone.js', function (sec) { global.DSPOPPOSTPONE.render(j, sec, k.changed); });
    if (j.status === 'booked' && boss) k.part('DSPOPCLOSE', '/staff/pop-close.js', function (sec) { global.DSPOPCLOSE.render(j, sec, k.changed); });
  }

  /* The shared parts load with it, wherever the survey's card opens. */
  global.DSPOPJ = { draw: function (j, k) { need('DSCARD', '/staff/card-parts.js', function () { draw(j, k); }); } };
})(window);
