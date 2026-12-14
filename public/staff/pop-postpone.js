/* Postpone, deposit held, in the job pop-up (the owner, 14 Dec 2026: Toby paid a
   deposit and put the survey off to a date unknown). Managers only, a booked damp
   survey with money in. Off the diary like Unbook, a check-in date (four weeks
   unless changed), and their page says the deposit is held with Book a new time.
   No text goes. Booking it again clears it; Not going ahead refunds it in full. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  var plus = function (days) { var d = new Date(Date.now() + days * 86400000); return d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' }); };

  /* The line under the next step while it is on hold. */
  function banner(j, body) {
    var m = j.money || {}, held = Math.max(m.paidPence || 0, j.depositPaid ? m.depositPence || 0 : 0);
    var box = U.node('div', 'sheet-next is-hold');
    box.appendChild(U.node('b', null, 'Postponed' + (held ? ': ' + U.money(held) + ' deposit held' : '')));
    var on = j.postponed.checkOn ? new Date(j.postponed.checkOn + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : null;
    box.appendChild(U.node('small', null, (on ? 'Check in ' + on + '. ' : '') + 'Book it in when they are ready; Not going ahead refunds it in full.'));
    body.appendChild(box);
  }

  function render(j, section, changed) {
    var s = section('Postpone, deposit held', 'closed');
    var row = U.node('div', 'sheet-row');
    var when = document.createElement('input'); when.type = 'date'; when.value = plus(28); when.min = plus(1);
    when.setAttribute('aria-label', 'Check in with them on');
    var go = U.node('button', 'pill', 'Postpone'); go.type = 'button';
    var note = U.node('p', 'meta', 'Off the diary, deposit kept for the new date. No text goes.');
    go.addEventListener('click', async function () {
      if (!global.confirm('Postpone ' + (j.customerName || 'this survey') + '? It comes off the diary, the deposit is held, and their page offers a new time.')) return;
      go.disabled = true;
      var r = await U.send('/api/admin/scheduling', { op: 'postpone', kind: 'job', id: j.id, check: when.value });
      go.disabled = false;
      if (!r.ok) { note.textContent = (r.data && r.data.error) || 'Could not postpone it.'; return; }
      changed();
    });
    row.appendChild(when); row.appendChild(go);
    s.appendChild(U.node('small', 'meta', 'Check in with them on'));
    s.appendChild(row); s.appendChild(note);
  }
  global.DSPOPPOSTPONE = { render: render, banner: banner };
})(window);
