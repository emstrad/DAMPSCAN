/* The parts every survey customer's card is made of, the same from first email to report (the owner, 31 Dec 2026: "one
   card"): where they are, the one thing to do now, everything so far in one list, and what we know of their home. The
   enquiry's card (sched-card.js) and the survey's (pop-journey.js) both place these, so a customer never changes card. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var STEPS = ['Enquiry', 'Booked', 'Surveyed', 'Report', 'Paid'];
  var AT = { Booked: 2, Surveyed: 3, 'Report to send': 3, 'Report sent': 4, Paid: 5, Closed: 5 };
  function btn(text, cls, fn) { var b = node('button', cls, text); b.type = 'button'; b.addEventListener('click', function () { fn(b); }); return b; }

  /* Five steps, filled as far as they have got. Cancelled shows none. */
  function steps(stage) {
    if (stage === 'Cancelled') return node('span');
    var n = AT[stage] || 1, w = node('div', 'cp-steps'), bar = node('div', 'cp-bar');
    STEPS.forEach(function (s, i) { bar.appendChild(node('i', i < n ? 'is-on' : null)); });
    bar.setAttribute('aria-hidden', 'true'); w.appendChild(bar);
    w.appendChild(node('small', null, STEPS[n - 1] + (stage && stage !== STEPS[n - 1] && stage !== 'New' ? ', ' + stage.toLowerCase() : '') + ' \u00b7 step ' + n + ' of 5'));
    return w;
  }

  /* The one job: what, why in a few words, its button, and at most one quiet way out. */
  function now(o) {
    var b = node('div', 'c-next cp-now' + (o.calm ? ' is-info' : ''));
    b.appendChild(node('span', 'c-label', 'Do this now')); b.appendChild(node('b', null, o.say));
    if (o.why) b.appendChild(node('small', null, o.why));
    var row = node('div', 'cp-acts');
    if (o.href) { var a = node('a', 'c-ok cp-go', o.go); a.href = o.href; row.appendChild(a); } else if (o.act) row.appendChild(btn(o.go, 'c-ok cp-go', o.act));
    if (o.other) row.appendChild(btn(o.other, 'c-quiet', o.otherAct));
    if (row.children.length) b.appendChild(row);
    return b;
  }
  /* Waiting on our answer. Already answered covers a reply sent from a phone or another mailbox. */
  function reply(owed, c, answered) {
    var tel = String(c.phone || '').replace(/[^\d+]/g, ''), mail = owed.how === 'email' && c.email;
    return now({ say: owed.say, why: owed.waited, go: mail ? 'Email them' : 'Call them', href: mail ? 'mailto:' + c.email : tel ? 'tel:' + tel : null, other: 'Already answered',
      otherAct: async function (b) { b.disabled = true; var r = await U.send('/api/admin/scheduling', { op: 'log', kind: c.kind, id: c.id, how: 'note', note: 'Already answered', next: '2days' }); if (r.ok) answered(); else { b.disabled = false; b.textContent = 'Not saved. Try again'; } } });
  }

  /* A line to open, saying what it holds beneath. */
  function fold(into, title, sub, tag, cls, open) {
    var d = node('details', 'sheet-sec sheet-fold j-group cp-fold'), s = node('summary'), l = node('span', 'c-l'), small = node('small', null, sub || '');
    d.open = Boolean(open); l.appendChild(node('b', null, title)); l.appendChild(small); s.appendChild(l);
    var t = node('span', 'c-tag ' + (cls || ''), tag || ''); t.hidden = !tag; s.appendChild(t); d.appendChild(s); into.appendChild(d);
    return { box: d, sub: small, tag: t };
  }

  var SHORT = { call: 'Called', email: 'Emailed', text: 'Texted', whatsapp: 'WhatsApped', note: 'Note', sms: 'Text', fact: 'Survey', action: 'Done' };
  function gist(e) {
    var d = new Date(e.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' });
    var what = e.kind === 'email' ? (e.dir === 'in' ? 'They emailed' : 'We emailed') : e.kind === 'fact' || e.kind === 'note' ? String(e.text || 'Note') : e.kind === 'sms' ? 'Text: ' + (e.subject || '') : SHORT[e.kind] || 'Note';
    return d + ', ' + what;
  }
  /* Emails, texts, calls, money and the visit in one list, newest first; what the team moved about sits one tap away. */
  function past(f, entries) {
    var old = f.box.querySelector('.cp-past'); if (old) old.remove();
    var w = node('div', 'cp-past scc-plain'), main = entries.filter(function (e) { return e.kind !== 'action'; }), rest = entries.length - main.length;
    var now = new Date().toISOString(), last = main.filter(function (e) { return e.at <= now; })[0] || main[0];
    f.sub.textContent = main.length ? gist(last) : 'Nothing yet';
    var draw = function (list) { var ol = node('ol', 'scc-list'); if (!list.length) ol.appendChild(node('li', 'meta', 'Nothing yet.')); list.forEach(function (e) { ol.appendChild(global.DSSCHEDCARD.entry(e)); }); return ol; };
    var shown = main.slice(0, 12), ol = draw(shown); w.appendChild(ol);
    if (main.length > 12 || rest) w.appendChild(btn(main.length > 12 ? 'Show all ' + entries.length : 'Show what the team did', 'cp-more', function (b) { b.remove(); var all = draw(entries); w.replaceChild(all, ol); }));
    f.box.appendChild(w);
  }

  var STATUS = { not_ruled_out: 'Not ruled out', said: 'They say', clear: 'Checked, clear' };
  /* What they sent, what it shows and which survey that comes to. boss: a manager can put a fact right. */
  function known(into, k, c, changed) {
    if (!k) return null;
    var boss = Boolean(changed), sub = k.waiting ? k.waiting + (k.waiting === 1 ? ' file' : ' files') + ' not read yet' : k.survey ? k.survey.said.replace(/, because:[^]*$/, '').replace(/^(Ask them first|Scott or Tom first): /, '') : 'Nothing read yet';
    var tag = k.survey && !k.waiting ? { ask: ['Ask first', 'is-warn'], person: ['Look first', 'is-warn'] }[k.survey.state] : null;
    var f = fold(into, 'What we know', sub, tag && tag[0], tag && tag[1]);
    var send = async function (body, b) { b.disabled = true; var r = await U.send('/api/admin/scheduling', Object.assign({ kind: c.kind, id: c.id }, body)); if (r.ok) changed(); else { b.disabled = false; b.textContent = (r.data && r.data.error) || 'Not saved'; } };
    if (k.survey) f.box.appendChild(node('p', 'cp-survey', k.survey.said));
    var ul = node('ul', 'cp-facts');
    k.findings.forEach(function (x) {
      var li = node('li'), l = node('span', 'c-l');
      l.appendChild(node('b', null, (x.place ? x.place.charAt(0).toUpperCase() + x.place.slice(1) + ': ' : '') + x.what));
      l.appendChild(node('small', null, [STATUS[x.status], x.from, x.byEye ? 'read by eye' : null].filter(Boolean).join(' \u00b7 '))); li.appendChild(l);
      if (boss) { var b = btn('Not right', 'cp-wrong', function (me) { send({ op: 'fact_wrong', fact: x.id }, me); }); b.setAttribute('aria-label', 'Not right: ' + x.what); li.appendChild(b); }
      ul.appendChild(li);
    });
    if (k.findings.length) f.box.appendChild(ul);
    var beds = k.home.find(function (h) { return h.key === 'bedrooms'; });
    if (k.home.length) f.box.appendChild(node('p', 'cp-home', k.home.map(function (h) { return h.label + ': ' + h.value + (h.clash ? ' (or ' + h.clash + ')' : h.unsure ? '?' : ''); }).join(' \u00b7 ')));
    if (boss) {
      var form = node('form', 'cp-beds'), lab = node('label', null, beds ? 'Bedrooms' : 'How many bedrooms?'), i = node('input'), go = node('button', 'c-quiet', 'Save'); i.type = 'number'; i.min = 0; i.max = 40; i.inputMode = 'numeric'; i.value = beds ? beds.value : ''; go.type = 'submit';
      lab.appendChild(i); form.appendChild(lab); form.appendChild(go); form.addEventListener('submit', function (e) { e.preventDefault(); if (i.value !== '') send({ op: 'bedrooms', bedrooms: Number(i.value) }, go); }); f.box.appendChild(form);
    }
    if (k.files.length) f.box.appendChild(node('p', 'cp-files', k.files.map(function (x) { return x.name + ' (' + ({ read: 'read', waiting: 'not read yet', part: 'read to page ' + x.upTo, cannot: 'would not open' + (x.why ? ': ' + x.why : ''), same: 'a copy', not_needed: 'not needed' }[x.state]) + ')'; }).join(', ')));
    return f;
  }
  /* Their own page before they book (lib/book-page.js): what was found, the survey, the price and our times. Copied into an
     email, or texted from the brand name with two minutes to undo. Nothing goes by itself. */
  function bookPage(into, p, c) {
    if (!p) return null;
    var seen = p.opens ? 'Opened ' + p.opens + (p.opens === 1 ? ' time' : ' times') + ', last ' + new Date(p.openedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' }) : 'Not opened yet';
    var f = fold(into, 'Their booking page', p.can ? seen : 'Not ready', null, null), said = node('p', 'meta'), row = node('div', 'cp-acts');
    if (!p.can) { f.box.appendChild(node('p', 'meta', p.why)); return f; }
    var h = Number(new Date().toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false })), id = null;
    var show = function (r) { said.textContent = r.survey + ', \u00a3' + r.price + '. ' + (r.holds ? 'A time they tap is held for you: ' + r.holds + '.' : 'A time they tap is booked there and then.'); };
    var get = async function (b) { b.disabled = true; var r = await U.send('/api/admin/scheduling', { op: 'book_page', kind: c.kind, id: c.id }); b.disabled = false; if (r.ok) show(r.data); else said.textContent = (r.data && r.data.error) || 'Try again.'; return r.ok ? r.data : null; };
    row.appendChild(btn('Copy the link', 'c-quiet', async function (b) { var r = await get(b); if (!r) return; (navigator.clipboard ? navigator.clipboard.writeText(r.url) : Promise.reject()).then(function () { b.textContent = 'Copied'; }, function () { global.prompt('Their booking page', r.url); }); }));
    row.appendChild(btn('See it', 'c-quiet', async function (b) { var r = await get(b); if (!r) return; var a = node('a', 'c-quiet', 'Open it'); a.href = r.url + '?look=1'; a.target = '_blank'; a.rel = 'noopener'; b.replaceWith(a); }));
    if (c.phone) {
      var txt = btn('Text them the link', 'c-quiet', async function (b) { b.disabled = true; var r = await U.send('/api/admin/texts', { op: 'booklink', leadId: c.id }); b.disabled = false; if (!r.ok) { said.textContent = (r.data && r.data.error) || 'Not sent. Try again.'; return; } id = r.data.textId; txt.hidden = true; undo.hidden = false; said.textContent = (h >= 21 || h < 9 ? 'Texts them at 9am' : 'Texts them in 2 min') + ': Undo stops it'; });
      var undo = btn('Undo', 'c-quiet', async function (b) { b.disabled = true; var r = await U.send('/api/admin/texts', { op: 'cancel', id: id }); b.disabled = false; undo.hidden = true; txt.hidden = false; said.textContent = r.ok ? 'Stopped. Nothing sent.' : 'Too late: it has gone.'; });
      undo.hidden = true; row.appendChild(txt); row.appendChild(undo);
    }
    f.box.appendChild(row); f.box.appendChild(said);
    return f;
  }
  global.DSCARD = { bookPage: bookPage, steps: steps, now: now, reply: reply, fold: fold, past: past, known: known };
})(window);
