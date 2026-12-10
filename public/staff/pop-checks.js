/* What to check at the property (the owner, 10 Dec 2026, lib/site-checks.js):
   inside the card's Visit part, a round tick per point for whoever goes, the
   extras' own lines marked, and for managers one Edit (a point a line).
   Open for the surveyor, since it is what they need on the doorstep. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  var TICK = '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  var send = function (b) { return U.send('/api/admin/surveys', b); };
  var shortDay = function (s) { return new Date(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' }); };

  function row(j, c, changed) {
    var r = U.node('div', 'td-row' + (c.done ? ' is-done' : ''));
    var b = U.node('button', 'td-tick'); b.type = 'button'; b.innerHTML = TICK;
    b.setAttribute('aria-label', (c.done ? 'Not checked: ' : 'Checked: ') + c.text);
    b.setAttribute('aria-pressed', c.done ? 'true' : 'false');
    b.addEventListener('click', async function () {
      b.disabled = true; r.classList.toggle('is-done');
      var res = await send({ op: 'check', id: j.id, text: c.text, done: !c.done });
      if (!res.ok) { r.classList.toggle('is-done'); b.disabled = false; return; }
      changed();
    });
    var t = U.node('span', 'td-text', c.text);
    if (c.extra) t.appendChild(U.node('small', null, ' · booked extra'));
    if (c.done && c.doneBy) t.appendChild(U.node('small', null, ' · ' + c.doneBy));
    r.appendChild(b); r.appendChild(t);
    return r;
  }

  /* A point a line: the managers' way to write or correct the list on the card. */
  function editor(j, mount, changed) {
    var f = U.node('form', 'sheet-notes ck-edit');
    var ta = document.createElement('textarea');
    ta.rows = 6; ta.maxLength = 6000; ta.setAttribute('aria-label', 'What to check, one point a line');
    ta.value = ((j.siteChecks && j.siteChecks.items) || []).filter(function (c) { return !c.extra; }).map(function (c) { return c.text; }).join('\n');
    var save = U.node('button', 'btn btn--ghost btn--sm', 'Save'); save.type = 'submit';
    var err = U.node('span', 'err');
    f.appendChild(ta); f.appendChild(save); f.appendChild(err);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault(); save.disabled = true;
      var res = await send({ op: 'checks', id: j.id, items: ta.value });
      save.disabled = false;
      if (!res.ok) { err.textContent = res.error || 'Not saved.'; return; }
      changed();
    });
    mount.appendChild(f);
    ta.focus();
  }

  /* Draws into the Visit part; boss is a manager of this business. */
  function render(j, mount, changed, boss) {
    var ck = j.siteChecks;
    if (!ck && !boss) return;
    var d = U.node('details', 'sheet-fold ck-fold');
    d.open = Boolean(ck) && !boss;
    var s = U.node('summary');
    s.appendChild(U.node('span', null, ck ? 'What to check (' + ck.items.length + ')' : 'What to check'));
    if (ck && ck.left && ck.left < ck.items.length) s.appendChild(U.node('span', 'c-tag is-warn', ck.left + ' left'));
    else if (ck && !ck.left) s.appendChild(U.node('span', 'c-tag is-good', 'All checked'));
    d.appendChild(s);
    if (ck) {
      var list = U.node('div', 'td-list');
      ck.items.forEach(function (c) { list.appendChild(row(j, c, changed)); });
      d.appendChild(list);
      if (ck.by) d.appendChild(U.node('p', 'meta', 'Set by ' + ck.by + (ck.at ? ', ' + shortDay(ck.at) : '')));
    }
    if (boss) {
      var edit = U.node('button', 'c-link', ck ? 'Edit the list' : 'Add what to check'); edit.type = 'button';
      edit.addEventListener('click', function () { edit.remove(); editor(j, d, changed); });
      d.appendChild(edit);
    }
    mount.appendChild(d);
  }

  global.DSPOPCHECKS = { render: render };
})(window);
