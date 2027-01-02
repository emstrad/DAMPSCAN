/* The customer card on Scheduling: tap a card on the board and this opens,
   like the client card elsewhere, with the basic details and then everything
   that has passed with the customer, newest first: calls, texts, notes,
   times wanted, emails in full (filed by ChatGPT or the inbox scan) and what
   the team did. Today's pop-up keeps only the basics; this is Scheduling's. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  var cap = function (s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : ''; };
  function when(iso) { return new Date(iso).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }); }
  function day(d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); }
  function btn(text, cls, fn) { var b = U.node('button', cls || 'btn btn--ghost btn--sm', text); b.type = 'button'; b.addEventListener('click', fn); return b; }
  function line(label, value) { if (!value) return null; var p = U.node('p', 'scc-line'); p.appendChild(U.node('b', null, label + ': ')); p.appendChild(document.createTextNode(value)); return p; }

  var dlg = null;
  function shell() {
    if (dlg) return dlg;
    dlg = document.createElement('dialog'); dlg.className = 'sched-dialog scc';
    document.body.appendChild(dlg);
    dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
    return dlg;
  }

  function entry(e) {
    var li = U.node('li', 'scc-entry is-' + e.kind + (e.dir ? ' is-' + e.dir : ''));
    /* A filed email has a subject or its words; "Emailed" logged by hand is just what was typed. */
    /* An automatic text: which one, whether it arrived, and its words a tap away. */
    if (e.kind === 'sms') {
      li.appendChild(U.node('span', 'scc-when', { waiting: 'Text waiting to go', failed: 'Text not sent', delivered: 'Text delivered', sent: 'Text sent', off: 'Text not sent (texts were off)', stopped: 'Text stopped' }[e.state] + ' · ' + when(e.at)));
      li.appendChild(U.node('b', null, e.subject));
      if (e.text) li.appendChild(U.node('span', 'meta', e.text));
      if (e.body) { var t = document.createElement('details'); t.appendChild(U.node('summary', null, 'Read the text')); t.appendChild(U.node('p', 'scc-body', e.body)); li.appendChild(t); }
      return li;
    }
    var filed = e.kind === 'email' && (e.subject || e.body);
    var label = filed ? (e.dir === 'out' ? 'Email to them' : 'Email from them') : { call: 'Called', email: 'Emailed', text: 'Texted', whatsapp: 'WhatsApped', note: 'Note', action: 'Done', fact: 'Survey' }[e.kind] || 'Note';
    li.appendChild(U.node('span', 'scc-when', label + ' · ' + when(e.at) + (e.by ? ' · ' + e.by : '')));
    if (filed) {
      /* Older emails were filed as "(no subject)"; name them by their first words instead. */
      var subj = e.subject && e.subject !== '(no subject)' ? e.subject : String(e.body || '').trim().split('\n')[0].slice(0, 80);
      li.appendChild(U.node('b', null, subj || 'No subject line'));
      if (e.body) { var d = document.createElement('details'); d.appendChild(U.node('summary', null, 'Read the email')); d.appendChild(U.node('p', 'scc-body', e.body)); li.appendChild(d); }
    } else li.appendChild(U.node('span', e.text ? null : 'meta', e.text || 'Nothing was written with this one.'));
    return li;
  }

  var STAGE = { new: 'New enquiry', contacted: 'Contacted', waiting: 'Waiting for time', cold: 'Gone cold', postponed: 'Postponed' };
  function chose(c) {
    var x = c.chose;
    if (!x) return null;
    if (x.unsure) return 'Not sure, help them choose';
    return x.name + ' (' + (x.from ? 'from ' : '') + '£' + x.price + ')' + ((x.addOns || []).length ? ' + ' + x.addOns.map(function (a) { return a.name.toLowerCase() + ' (£' + a.price + ')'; }).join(', ') : '');
  }

  /* The one thing to do, by what is newest: answer them, ring them, a follow-up come due. A held time has its own box. */
  function nowBox(c, owed, o) {
    var C = global.DSCARD, tel = c.phone ? 'tel:' + String(c.phone).replace(/[^\d+]/g, '') : null, mail = c.email ? 'mailto:' + c.email : null;
    if (c.pencil || !o.act) return null;
    if (owed) return C.reply(owed, c, o.fresh);
    if (!(c.log || []).some(function (e) { return e.dir !== 'in' && ['Website', 'Inbox', 'Their page', 'Brain', 'Scheduling'].indexOf(e.by) === -1; })) return C.now({ say: tel ? 'Call them' : 'Email them', why: 'Nobody in touch yet', go: tel ? 'Call' : 'Email', href: tel || mail, other: 'Log it', otherAct: o.log });
    var today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
    if (c.next && c.next.on <= today) return C.now({ say: c.next.why || 'Follow up', why: c.next.on < today ? 'Due ' + day(c.next.on) : 'Due today', go: tel ? 'Call them' : 'Email them', href: tel || mail, other: 'No follow-up', otherAct: function () { o.redo({ op: 'next', kind: c.kind, id: c.id, next: 'none' }, 'No follow-up for ' + (c.name || 'them') + '.'); } });
    return null;
  }

  /* One card, the same parts as a survey's (card-parts.js): where they are, the one thing to do now, who to ring, everything
     so far, what we know, booking, then the rest folded. */
  async function open(c, opts) {
    var shellEl = shell(); shellEl.textContent = '';
    var C = global.DSCARD, D = global.DSSCHEDDETAIL, N = global.DSSCHEDNEXT;
    var shut = function () { shellEl.close(); };
    var act = function (body, said) { shut(); return opts.act(body, said); };
    var again = function () { var x = opts.find && opts.find(c.kind, c.id); if (x) open(x, opts); };
    /* A change that keeps the card open redraws it from the board's fresh copy, so its stage and contact line move on. */
    var redo = async function (body, said) { var r = await opts.act(body, said); if (r && r.ok) again(); return r; };
    var fresh = async function () { if (opts.reload) await opts.reload(); again(); };
    var top = U.node('div', 'scc-top'), title = U.node('div', 'scc-title');
    var tag = U.node('p', 'scc-stage'); tag.appendChild(U.node('span', 'c-tag ' + (c.stage === 'new' ? 'is-warn' : 'is-info'), c.pencil ? 'Pencilled' : STAGE[c.stage] || 'Enquiry')); tag.appendChild(U.node('span', 'c-sub', global.DSSURVEY.name(c.site) || 'Enquiry'));
    title.appendChild(tag); title.appendChild(U.node('h2', null, c.name || 'No name'));
    title.appendChild(U.node('p', 'c-sub', [c.postcode, c.wanted ? 'wants ' + c.wanted : null].filter(Boolean).join(' \u00b7 ')));
    top.appendChild(title);
    var x = btn('\u00d7', 'scc-x', shut); x.setAttribute('aria-label', 'Close'); top.appendChild(x);
    shellEl.appendChild(top);
    var d = U.node('div', 'j-cards cp-body'); shellEl.appendChild(d);
    d.appendChild(C.steps(c.pencil ? 'Pencilled' : STAGE[c.stage] === 'New enquiry' ? 'New' : STAGE[c.stage]));
    /* Who has them, or take them, before anyone rings (claims.js). */
    if (opts.act && global.DSCLAIM) { var cl = U.node('div', 'scc-claim'); cl.appendChild(global.DSCLAIM.control({ kind: c.kind, id: c.id, site: c.site, name: c.name }, c.claim, opts.reload)); d.appendChild(cl); }

    var slot = U.node('div', 'cp-slot'); d.appendChild(slot);
    var logIt = function () { past.box.open = true; past.box.scrollIntoView({ block: 'nearest' }); said.focus(); };
    var place = function (owed) { slot.textContent = ''; var n = nowBox(c, owed, { act: opts.act, redo: redo, fresh: fresh, log: logIt }); if (n) slot.appendChild(n); return Boolean(n); };
    var busy = place(c.owed);
    if (!busy && N && opts.act && c.next) { var later = N.status(c, redo, shut); if (later) d.appendChild(later); }
    if (D && opts.act) D.urgent(c, act, function (s) { shut(); opts.book(c, s, true); }).forEach(function (n) { d.appendChild(n); });

    var tel = c.phone ? String(c.phone).replace(/[^\d+]/g, '') : '';
    var acts = U.node('div', 'j-quick');
    var chip = function (text, href) { var a = U.node('a', 'j-quick-b', text); a.href = href; if (/^https:/.test(href)) { a.target = '_blank'; a.rel = 'noopener'; } acts.appendChild(a); };
    if (tel) { chip('Call', 'tel:' + tel); chip('Text', 'sms:' + tel); chip('WhatsApp', 'https://wa.me/' + tel.replace(/^\+/, '').replace(/^0/, '44')); }
    if (c.email) chip('Email', 'mailto:' + c.email);
    if (c.kind === 'job' && global.DSPOP) acts.appendChild(btn('Full job', 'j-quick-b', function () { shut(); global.DSPOP.open(c.id, { onChange: opts.reload }); }));
    if (acts.children.length) d.appendChild(acts);
    if (c.phone || c.email) d.appendChild(U.node('p', 'meta scc-nums', [c.phone, c.email].filter(Boolean).join(' \u00b7 ')));
    agentLine(d, c);

    /* Book it in with the best times: the one big blue action when nothing comes first, otherwise a line to open.
       A held time has its own "They said yes: book it" above. */
    if (opts.book && !c.pencil) {
      var b1 = (c.best || [])[0], bk = busy ? C.fold(d, 'Book it in', b1 ? 'Best: ' + day(b1.date) + ', ' + b1.time : 'No free time in the next two weeks').box : U.node('div', 'c-next is-info scc-book');
      if (!busy) { bk.appendChild(U.node('span', 'c-label', 'Book it in')); d.appendChild(bk); }
      times(bk, c, function (s) { shut(); opts.book(c, s, true); });
      bk.appendChild(btn('Book it in', busy ? 'c-quiet cp-book' : 'btn sched-bookit', function () { shut(); opts.book(c, null, true); }));
    }

    /* Everything so far, the box to add to it at its top. */
    var past = C.fold(d, 'Everything so far', 'Loading');
    var log = U.node('div', 'scc-log'), how = document.createElement('select'); how.setAttribute('aria-label', 'What happened');
    [['call', 'Called'], ['email', 'Emailed'], ['text', 'Texted'], ['whatsapp', 'WhatsApped'], ['note', 'Note']].forEach(function (h) { var o = document.createElement('option'); o.value = h[0]; o.textContent = h[1]; how.appendChild(o); });
    if (c.page === 'email') how.value = 'email';
    var next = N && N.choice(), r1 = U.node('div', 'scc-pair'); r1.appendChild(how); if (next) r1.appendChild(next.select);
    log.appendChild(r1); if (next) log.appendChild(next.date);
    var said = document.createElement('input'); said.placeholder = 'What was said'; said.setAttribute('aria-label', 'What was said');
    var r2 = U.node('div', 'scc-pair is-send'); r2.appendChild(said);
    r2.appendChild(btn('Log', 'btn btn--sm', async function () {
      var body = { op: 'log', kind: c.kind, id: c.id, how: how.value, note: said.value };
      if (next && how.value !== 'note') body.next = next.value();
      var r = await redo(body, 'Logged on ' + (c.name || 'the card') + '.'); said.value = '';
      if (!(r && r.ok && opts.find)) load();
    }));
    log.appendChild(r2);
    if (next) how.addEventListener('change', function () { next.select.hidden = how.value === 'note'; next.date.hidden = how.value === 'note' || next.select.value !== 'date'; });
    if (opts.act) past.box.appendChild(log);

    var knownBox = U.node('div'), pageBox = U.node('div'), todoBox = U.node('div', 'scc-todos'); d.appendChild(knownBox); d.appendChild(pageBox); d.appendChild(todoBox);
    var dt = C.fold(d, 'Their details', [chose(c), (c.issues || []).join(', '), (c.files || []).length ? c.files.length + ' file' + (c.files.length === 1 ? '' : 's') : null].filter(Boolean).join(' \u00b7 ') || c.street || 'Address and enquiry').box;
    [line('Address', [c.street, c.postcode].filter(Boolean).join(', ')), line('Chose', chose(c)), line('Problem', (c.issues || []).join(', ')), line('Message', c.notes)].forEach(function (n) { if (n) dt.appendChild(n); });
    var pics = D && D.photos(c); if (pics) dt.appendChild(pics);
    if (D && opts.act) { dt.appendChild(U.node('p', 'meta', 'Times they want')); dt.appendChild(D.wanted(c, act)); }
    if (opts.act) agentEdit(dt, c, act);
    if (D && opts.act) C.fold(d, 'Move or close', STAGE[c.stage] || '').box.appendChild(D.move(c, act, function (s) { shut(); opts.book(c, s, true); }));
    if (!shellEl.open) shellEl.showModal();
    /* The card itself takes focus, so the close button is not lit up on opening. */
    shellEl.tabIndex = -1; shellEl.focus();

    async function load() {
      try {
        var r = await U.get('/api/admin/scheduling?card=' + c.kind + ':' + c.id);
        C.past(past, r.entries);
        /* The server reads emails the board's copy does not hold: it has the last word on who is waiting. */
        if (!c.owed && r.owed) place(r.owed);
        knownBox.textContent = ''; C.known(knownBox, r.known, c, opts.act ? load : null);
        pageBox.textContent = ''; if (opts.act) C.bookPage(pageBox, r.page, c);
        if (global.DSTODOS) {
          todoBox.textContent = ''; todoBox.className = 'scc-todos sheet-sec';
          if ((r.todos || []).length) todoBox.appendChild(U.node('h3', null, 'To-dos'));
          var mount = U.node('div'); todoBox.appendChild(mount);
          global.DSTODOS.render(mount, c.kind === 'job' ? c.id : { leadId: c.id }, r.todos || [], load, { fold: true });
        }
      } catch (e) { past.sub.textContent = 'Could not load the history.'; }
    }
    load();
  }

  function times(d, c, pick) {
    var best = (c.best || []).slice(0, 6);
    if (!best.length) { d.appendChild(U.node('p', 'meta', 'No free time in the next two weeks: check My hours.')); return; }
    var box = U.node('div', 'scc-times');
    var more = document.createElement('details'); more.className = 'scc-more';
    best.forEach(function (s, i) {
      var b = btn('', 'scc-time', function () { pick(s); });
      b.appendChild(U.node('b', null, day(s.date) + ', ' + s.time));
      b.appendChild(U.node('span', null, cap(s.surveyor)));
      b.title = s.why || '';
      (i < 3 ? box : more).appendChild(b);
    });
    d.appendChild(box);
    /* Why the first one is best, once, rather than under every time. */
    if (best[0].why) d.appendChild(U.node('p', 'meta scc-why', best[0].why));
    if (best.length > 3) { more.insertBefore(U.node('summary', null, 'More times'), more.firstChild); d.appendChild(more); }
  }

  /* The estate agent in view when there is one: who, with Call and Email. */
  function agentLine(d, c) {
    var a = c.agentInfo;
    if (!a) return;
    var row = U.node('div', 'scc-agent');
    row.appendChild(U.node('span', null, 'Agent: ' + [a.name, a.branch].filter(Boolean).join(', ')));
    if (a.phone) { var t = U.node('a', 'scc-link', 'Call'); t.href = 'tel:' + String(a.phone).replace(/[^\d+]/g, ''); row.appendChild(t); }
    if (a.email) { var m = U.node('a', 'scc-link', 'Email'); m.href = 'mailto:' + a.email; row.appendChild(m); }
    d.appendChild(row);
  }

  /* Add, change or remove the agent, inside Their details. */
  function agentEdit(f, c, act) {
    var a = c.agentInfo;
    var ed = document.createElement('details'); ed.className = 'todo-addfold';
    ed.appendChild(U.node('summary', null, a ? 'Change the estate agent' : '+ Add an estate agent'));
    var box = U.node('div', 'sched-row');
    var fields = [['name', 'Agent name'], ['branch', 'Branch'], ['phone', 'Phone'], ['email', 'Email']].map(function (k) {
      var i = document.createElement('input'); i.placeholder = k[1]; i.setAttribute('aria-label', k[1]); i.value = (a && a[k[0]]) || '';
      if (k[0] === 'phone') i.type = 'tel'; if (k[0] === 'email') i.type = 'email';
      box.appendChild(i); return [k[0], i];
    });
    var save = function (agent) { return act({ op: 'agent', kind: c.kind, id: c.id, agent: agent }, agent ? 'Estate agent saved for ' + (c.name || 'the card') + '.' : 'Estate agent taken off.'); };
    box.appendChild(btn('Save agent', null, function () { var o = {}; fields.forEach(function (x) { o[x[0]] = x[1].value.trim(); }); save(o.name ? o : null); }));
    if (a) box.appendChild(btn('Remove', null, function () { save(null); }));
    ed.appendChild(box); f.appendChild(ed);
  }

  global.DSSCHEDCARD = { open: open, entry: entry };
})(window);
