/* The booking form (Book it in): the day, the time, who is going, the survey and its extras, on Scheduling and on the
   dashboard alike (the owner, 31 Dec 2026: the work done where you are). host is whoever opened it: data() the board's
   answer, reload(), said(words) and back(card) for Cancel. The server checks the hours, the drive and the access. */
(function (global) {
  'use strict';
  var U = global.DSUI, host = null, booking = null, backTo = null;
  var el = function (id) { return document.getElementById(id); };
  var dlg = document.createElement('dialog'); dlg.className = 'sched-dialog'; dlg.id = 'sched-book';
  dlg.innerHTML = '<form method="dialog" id="book-form">' +
    '<h2 id="book-title">Book</h2>' +
    '<label id="b-for-row" hidden>For <select id="b-for"></select></label>' +
    '<label>Day <input type="date" id="b-date" required /></label>' +
    '<div class="sched-row"><button class="btn btn--ghost btn--sm" type="button" id="b-today">Today</button><button class="btn btn--ghost btn--sm" type="button" id="b-tomorrow">Tomorrow</button></div>' +
    '<label>Time <input type="time" id="b-time" step="900" required /></label>' +
    '<label>Who is going <select id="b-who" required><option value="">Pick who is going</option><option value="tom">Tom</option><option value="ben">Ben</option><option value="ronnie">Ronnie</option><option value="scott">Scott</option></select></label>' +
    '<label>Survey <select id="b-type"><option value="">Pick the survey</option></select></label>' +
    '<div id="b-extras-wrap" hidden><fieldset class="b-extras" id="b-extras"><legend>Extras</legend></fieldset>' +
    '<label>Total £ <input type="number" id="b-price" inputmode="decimal" min="0" step="1" /></label></div>' +
    '<p class="panel-note" id="b-note" role="status"></p>' +
    '<a class="btn btn--ghost btn--sm" id="b-hours" hidden href="/staff/hours.html?area=damp">Set their hours</a>' +
    '<div class="b-acts"><button class="btn btn--primary" type="submit" id="b-go">Book it</button><button class="btn btn--ghost" type="button" id="b-pencil">Pencil in (48h)</button><button class="btn btn--ghost" value="cancel" type="button" id="b-cancel">Cancel</button></div>' +
    '</form>';
  document.body.appendChild(dlg);
  function iso(n) { var d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' }); }

  /* Damp surveys, then damp and timber, each by size: two short lists rather than one long one. */
  function types(rates) {
    var t = el('b-type'); if (t.options.length > 1) return;
    [['Damp survey', function (r) { return !/^dt-/.test(r.key); }], ['Damp and timber', function (r) { return /^dt-/.test(r.key); }]].forEach(function (g) {
      var grp = document.createElement('optgroup'); grp.label = g[0];
      rates.filter(g[1]).forEach(function (r) { var o = document.createElement('option'); o.value = r.key; o.textContent = r.label.replace(/^Damp and timber, (.)/, function (m, a) { return a.toUpperCase(); }) + (r.pricePence ? ', \u00a3' + Math.round(r.pricePence / 100) : ''); grp.appendChild(o); });
      if (grp.children.length) t.appendChild(grp);
    });
  }

  function open(who, c, slot, fromCard) {
    host = who; var data = host.data(); types(data.rates || []);
    /* Cancel goes back to the customer card it came from, not the board. */
    backTo = fromCard ? c : null;
    /* From Who's free there is no card yet: pick who it is for. */
    el('b-for-row').hidden = Boolean(c);
    if (!c) {
      var f = el('b-for'); f.textContent = '';
      data.cards.forEach(function (x, i) { var o = document.createElement('option'); o.value = String(i); o.textContent = (x.name || 'No name') + (x.postcode ? ', ' + x.postcode : ''); f.appendChild(o); });
      if (!data.cards.length) { host.said('Nobody is waiting on the board. Add the caller with the + button first.'); return; }
      c = data.cards[0];
      f.onchange = function () { booking = host.data().cards[Number(f.value)]; };
    }
    booking = c;
    /* A pencilled time (picked online or offered) fills the form, so booking it is one tap. */
    if (!slot && c.pencil) slot = { date: c.pencil.date, time: String(c.pencil.time).slice(0, 5), surveyor: c.pencil.surveyor };
    el('book-title').textContent = 'Book ' + (c.name || 'survey') + (c.postcode ? ', ' + c.postcode : '');
    el('b-date').value = slot ? slot.date : '';
    el('b-time').value = slot ? slot.time : '';
    /* Always this customer's own choices, never the last card's. */
    el('b-who').value = slot ? slot.surveyor : (c.surveyor || '');
    el('b-type').value = c.surveyType || '';
    el('b-type').disabled = c.kind === 'job';
    /* An enquiry's survey sets its price: Book it waits for one (Pencil in does not need it). */
    el('b-type').required = c.kind !== 'job';
    global.DSSCHEDX.fill(c, data);
    el('b-note').textContent = ''; el('b-hours').hidden = true; again();
    dlg.showModal();
  }
  function again() { el('b-go').dataset.force = ''; el('b-go').textContent = 'Book it'; el('b-pencil').textContent = 'Pencil in (48h)'; }

  /* A clash about hours offers to set them, for whoever is picked. */
  function clash(text) {
    var a = el('b-hours'); a.hidden = !/set hours|My hours/.test(text || '');
    a.href = '/staff/hours.html?area=' + (global.DSSURVEY ? global.DSSURVEY.here() : 'damp') + '&surveyor=' + el('b-who').value;
    a.textContent = 'Set ' + el('b-who').selectedOptions[0].textContent + "'s hours";
    el('b-note').textContent = text + ' Go ahead anyway?'; el('b-go').textContent = 'Book anyway'; el('b-pencil').textContent = 'Pencil anyway'; el('b-go').dataset.force = '1';
  }

  async function submit(op) {
    var force = el('b-go').dataset.force === '1';
    var r = await U.send('/api/admin/scheduling', Object.assign({ op: op, kind: booking.kind, id: booking.id, date: el('b-date').value, time: el('b-time').value, surveyor: el('b-who').value, surveyType: el('b-type').value, force: force }, op === 'book' ? global.DSSCHEDX.values() : {}));
    el('b-go').dataset.force = '';
    if (r.ok) {
      dlg.close(); var d = r.data || {}; backTo = null;
      host.said(op === 'pencil'
        ? (d.byHand ? 'Pencilled in, held until someone lets it go (waiting on the agent).' : 'Pencilled in for 48 hours.') + ' It shows grey on Today.'
          + (d.sharing && d.sharing.length ? ' The same time is also offered to ' + d.sharing.join(', ') + '.' : '')
          + (d.recent && d.recent.length ? ' Heads up: ' + d.recent.join('; ') + '.' : '')
        : 'Booked. It is on Today now.' + (d.bumped && d.bumped.length ? ' ' + d.bumped.join(', ') + ' had that time pencilled and went back to Waiting, with a to-do to offer another time.' : ''));
      await host.reload();
      /* Booked: their customer card next, for the deposit and their page link. */
      if (op === 'book' && d.jobId && global.DSPOP) global.DSPOP.open(d.jobId, { onChange: host.reload });
      return;
    }
    if (r.data && r.data.clash) { clash(r.data.clash); return; }
    el('b-note').textContent = (r.data && (r.data.error || Object.values(r.data.errors || {})[0])) || 'That did not save.';
  }
  el('book-form').addEventListener('submit', function (e) { e.preventDefault(); submit('book'); });
  el('b-pencil').addEventListener('click', function () { submit('pencil'); });
  ['b-date', 'b-time', 'b-who'].forEach(function (id) { el(id).addEventListener('change', again); });
  el('b-cancel').addEventListener('click', function () { dlg.close(); var c = backTo; backTo = null; if (c) host.back(c); });
  el('b-today').addEventListener('click', function () { el('b-date').value = iso(0); again(); });
  el('b-tomorrow').addEventListener('click', function () { el('b-date').value = iso(1); again(); });
  global.DSSCHEDBOOK = { open: open };
})(window);
