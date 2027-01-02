/* "Everything so far" inside the job pop-up, so a customer reads the same
   wherever they are tapped (Today, Scheduling, Surveys, Reports, Clients):
   calls, emails, texts, notes, money and progress newest first, with a box
   to add to it. Damp jobs only, managers only (the server refuses the work
   login, and then the section is left out). Entries are drawn by
   sched-card.js so the colours match the Scheduling card. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  var DAMP = global.DSSURVEY.all();

  /* opts: into (where the folds go), top(box, composer): the reply by text, slot: where a reply owed is said, changed. */
  function render(j, opts) {
    if (DAMP.indexOf(j.site) === -1 || !global.DSSCHEDCARD) return;
    var C = global.DSCARD, f = C.fold(opts.into, 'Everything so far', 'Loading'), box = f.box, c = { kind: 'job', id: j.id, phone: j.phone, email: j.email };
    box.hidden = true;
    /* One composer, the same shape as the reply and to-do boxes: what happened, the words, send. */
    var row = U.node('form', 'hist-log scc-plain');
    var how = document.createElement('select'); how.setAttribute('aria-label', 'What happened');
    [['call', 'Called'], ['email', 'Emailed'], ['text', 'Texted'], ['whatsapp', 'WhatsApped'], ['note', 'Note']].forEach(function (h) { var o = document.createElement('option'); o.value = h[0]; o.textContent = h[1]; how.appendChild(o); });
    var said = document.createElement('input'); said.placeholder = 'What was said'; said.setAttribute('aria-label', 'What was said');
    var go = U.node('button', 'td-plus hist-go'); go.type = 'submit'; go.setAttribute('aria-label', 'Log it');
    go.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';
    row.appendChild(how); row.appendChild(said); row.appendChild(go); box.appendChild(row);
    if (opts.top) opts.top(box, row);
    async function fill() {
      try {
        var r = await U.get('/api/admin/scheduling?card=job:' + j.id);
        C.past(f, r.entries); box.hidden = false;
        opts.slot.textContent = ''; if (r.owed && !j.pageMessage) opts.slot.appendChild(C.reply(r.owed, c, opts.changed));
      } catch (e) { box.hidden = true; }
    }
    row.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      go.disabled = true;
      await U.send('/api/admin/scheduling', { op: 'log', kind: 'job', id: j.id, how: how.value, note: said.value });
      said.value = ''; go.disabled = false;
      fill();
    });
    fill();
  }

  global.DSPOPHIST = { render: render };
  /* The money part of the same pop-up (refunds), loaded wherever the history is. */
  if (!global.DSPOPMONEY) { var sc = document.createElement('script'); sc.src = '/staff/pop-money.js'; document.head.appendChild(sc); }
})(window);
