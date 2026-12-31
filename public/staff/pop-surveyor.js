/* Change surveyor, in the customer card's Visit part (the owner, 30 Dec 2026):
   who is going on a booked survey, its date and time left alone. Managers
   only. Everyone who surveys comes from the server, so somebody new is there
   with no code change; a clash says why and asks before going past it. Saved
   by Scheduling's op surveyor (lib/surveyor-change.js), as ChatGPT does. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  function option(value, words) { var o = document.createElement('option'); o.value = value; o.textContent = words; return o; }
  function render(j, into, changed) {
    var d = U.node('details', 'sheet-sec sheet-fold');
    d.appendChild(U.node('summary', null, 'Change surveyor'));
    var f = U.node('form', 'sheet-row');
    var who = document.createElement('select'); who.required = true; who.setAttribute('aria-label', 'Who is going now');
    who.appendChild(option('', 'Who is going'));
    var go = U.node('button', 'btn btn--ghost btn--sm', 'Change'); go.type = 'submit';
    var note = U.node('p', 'panel-note'); note.setAttribute('role', 'status');
    var asked = false;
    d.addEventListener('toggle', async function () {
      if (!d.open || asked) return;
      asked = true;
      try {
        var r = await U.get('/api/admin/hours?from=' + j.date + '&to=' + j.date);
        (r.surveyors || []).filter(function (s) { return s !== j.surveyor; }).forEach(function (s) { who.appendChild(option(s, s.charAt(0).toUpperCase() + s.slice(1))); });
      } catch (e) { asked = false; note.textContent = 'Could not load the surveyors.'; }
    });
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      var send = function (force) { return U.send('/api/admin/scheduling', { op: 'surveyor', kind: 'job', id: j.id, surveyor: who.value, force: force }); };
      go.disabled = true;
      try {
        var r = await send(false);
        if (!r.ok && r.data && r.data.clash && global.confirm(r.data.clash + ' Change it anyway?')) r = await send(true);
        if (!r.ok) { note.textContent = (r.data && r.data.error) || 'Not changed'; return; }
        changed();
      } catch (e) { note.textContent = 'Not changed. Try again in a moment.'; }
      finally { go.disabled = false; }
    });
    f.appendChild(who); f.appendChild(go);
    d.appendChild(f); d.appendChild(note); into.appendChild(d);
  }
  global.DSPOPSURVEYOR = { render: render };
})(window);
