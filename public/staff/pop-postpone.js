/* Postpone in the job pop-up (the owner, 14 Dec 2026: Toby put his survey off to a
   date unknown; 18 Dec 2026: its own column, and the deposit as it really is).
   Managers only, a booked damp survey. Off the diary into the Postponed column on
   Scheduling, a check-in date (four weeks unless changed) or none, to wait for
   them; a few words why. No text goes. Booking it again clears it. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  var plus = function (days) { var d = new Date(Date.now() + days * 86400000); return d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' }); };
  var nice = function (iso) { return new Date(iso + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); };

  /* The line under the next step while it is on hold: the deposit as it stands, then when to check in. */
  function banner(j, body) {
    var p = j.postponed, dep = p.deposit;
    var box = U.node('div', 'sheet-next is-hold');
    box.appendChild(U.node('b', null, 'Postponed' + (dep ? ': ' + dep.words : '')));
    box.appendChild(U.node('small', null, (p.checkOn ? 'Check in ' + nice(p.checkOn) + '. ' : 'Waiting for them to get in touch. ') + (p.reason ? p.reason : '')));
    body.appendChild(box);
  }

  /* What happens to the money, said before the tap. */
  function moneyWords(j) {
    var m = j.money || {}, held = m.heldPence != null ? m.heldPence : m.paidPence || 0;
    if (held > 0) return U.money(held) + ' deposit held for the new date.';
    if (m.refundedPence > 0) return 'Deposit already refunded: nothing held.';
    return 'No deposit paid: nothing held.';
  }

  function render(j, section, changed) {
    var s = section('Postpone', 'closed');
    var when = document.createElement('input'); when.type = 'date'; when.value = plus(28); when.min = plus(1);
    when.setAttribute('aria-label', 'Check in with them on');
    var waitLab = U.node('label', 'sheet-tick'), wait = document.createElement('input'); wait.type = 'checkbox';
    waitLab.appendChild(wait); waitLab.appendChild(U.node('span', null, 'Wait for them to get in touch'));
    wait.addEventListener('change', function () { when.disabled = wait.checked; });
    var why = document.createElement('input'); why.type = 'text'; why.maxLength = 200; why.placeholder = 'Why, in a few words';
    why.setAttribute('aria-label', 'Why it is postponed');
    var go = U.node('button', 'pill', 'Postpone'); go.type = 'button';
    var note = U.node('p', 'meta', moneyWords(j) + ' No text goes.');
    go.addEventListener('click', async function () {
      if (!global.confirm('Postpone ' + (j.customerName || 'this survey') + '? It comes off the diary into Postponed on Scheduling. ' + moneyWords(j))) return;
      go.disabled = true;
      var r = await U.send('/api/admin/scheduling', { op: 'postpone', kind: 'job', id: j.id, check: wait.checked ? 'none' : when.value, reason: why.value });
      go.disabled = false;
      if (!r.ok) { note.textContent = (r.data && r.data.error) || 'Could not postpone it.'; return; }
      changed();
    });
    var row = U.node('div', 'sheet-row'); row.appendChild(when); row.appendChild(go);
    s.appendChild(U.node('small', 'meta', 'Check in with them on'));
    s.appendChild(row); s.appendChild(waitLab); s.appendChild(why); s.appendChild(note);
  }
  global.DSPOPPOSTPONE = { render: render, banner: banner };
})(window);
