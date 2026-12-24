/* Visit didn't happen, in the job pop-up (the owner, 24 Dec 2026): nobody home,
   or no way in, so the clock marked a survey done that never was. Managers
   only, while there is no report: take it off the diary to wait for a new time,
   postpone it, or close it as not going ahead. A new date already agreed is
   Change the date, which books it again by itself. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  function need(name, src, fn) {
    if (global[name]) { fn(); return; }
    var s = document.createElement('script'); s.src = src; s.onload = fn; document.head.appendChild(s);
  }
  function render(j, section, changed) {
    var s = section('Visit didn\'t happen', 'closed');
    var off = U.node('button', 'pill', 'Wait for a new time'); off.type = 'button';
    var note = U.node('p', 'meta');
    off.addEventListener('click', async function () {
      if (!global.confirm('The visit to ' + (j.customerName || 'this customer') + ' didn\'t happen? It comes off the diary, back to Scheduling to wait for a new time. No text goes.')) return;
      off.disabled = true;
      var r = await U.send('/api/admin/scheduling', { op: 'unbook', kind: 'job', id: j.id });
      off.disabled = false;
      if (!r.ok) { note.textContent = (r.data && r.data.error) || 'Could not change it.'; return; }
      changed();
    });
    s.appendChild(off); s.appendChild(note);
    /* The same two parts a booked survey has, one fold in, kept in this order however they load. */
    [['DSPOPPOSTPONE', '/staff/pop-postpone.js'], ['DSPOPCLOSE', '/staff/pop-close.js']].forEach(function (p) {
      var slot = U.node('div'); s.appendChild(slot);
      need(p[0], p[1], function () {
        global[p[0]].render(j, function (title) {
          var d = U.node('details', 'sheet-fold'); d.appendChild(U.node('summary', null, title)); slot.appendChild(d); return d;
        }, changed);
      });
    });
  }
  global.DSPOPMISSED = { render: render };
})(window);
