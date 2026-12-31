/* For Scott and Tom, on the dashboard (lib/decisions.js): what the two of them need to decide, added in one line and
   ticked off with what was agreed. DSDECIDE.fill draws it into the dashboard's pop-up (company-overview.js). */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var when = function (t) { return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' }); };
  function button(cls, text, fn) { var b = node('button', cls, text); b.type = 'button'; b.addEventListener('click', fn); return b; }

  function fill(dlg, list, again) {
    var note = node('p', 'cd-dec-note'); note.setAttribute('role', 'status'); note.hidden = true;
    async function send(body, from) {
      from.disabled = true;
      var r; try { r = await U.send('/api/admin/pay', body); } catch (e) { r = { ok: false, data: { error: 'Could not save. Try again.' } }; }
      if (!r.ok) { from.disabled = false; note.hidden = false; note.textContent = (r.data && r.data.error) || 'Could not save. Try again.'; return; }
      if (document.activeElement) document.activeElement.blur(); dlg.dataset.typed = ''; again();
    }
    var add = node('form', 'cd-dec-add'), what = node('input'); what.id = 'cd-dec-what'; what.maxLength = 300; what.required = true; what.placeholder = 'Add a decision'; what.setAttribute('aria-label', 'Add a decision'); what.autocomplete = 'off';
    var go = node('button', 'cd-call', 'Add'); go.type = 'submit'; add.appendChild(what); add.appendChild(go);
    add.addEventListener('submit', function (e) { e.preventDefault(); if (what.value.trim()) send({ op: 'decide_add', what: what.value }, go); });
    add.addEventListener('input', function () { dlg.dataset.typed = what.value ? '1' : ''; });
    dlg.appendChild(add); dlg.appendChild(note);

    var rows = node('div', 'cd-steps');
    if (!list.open.length) rows.appendChild(node('p', 'cd-dec-none', 'Nothing to decide.'));
    list.open.forEach(function (d) {
      var r = node('div', 'cd-dec'), l = node('span', 'cd-dec-l'); l.appendChild(node('b', null, d.what)); if (d.why) l.appendChild(node('small', null, d.why)); l.appendChild(node('small', null, d.by + ', ' + when(d.at)));
      var tick = button('cd-dec-tick', '', function () {
        if (r.querySelector('form')) { r.querySelector('form').remove(); tick.setAttribute('aria-expanded', 'false'); dlg.dataset.typed = ''; return; }
        var f = node('form', 'cd-dec-add'), i = node('input'); i.maxLength = 600; i.placeholder = 'What did you agree?'; i.setAttribute('aria-label', 'What did you agree?'); i.autocomplete = 'off';
        var ok = node('button', 'cd-call', 'Agreed'); ok.type = 'submit'; f.appendChild(i); f.appendChild(ok); dlg.dataset.typed = '1';
        f.addEventListener('submit', function (e) { e.preventDefault(); send({ op: 'decide_agree', id: d.id, agreed: i.value }, ok); }); r.appendChild(f); tick.setAttribute('aria-expanded', 'true'); i.focus();
      });
      tick.setAttribute('aria-label', 'Agreed: ' + d.what); tick.setAttribute('aria-expanded', 'false');
      r.appendChild(tick); r.appendChild(l); rows.appendChild(r);
    });
    dlg.appendChild(rows);
    if (!list.done.length) return;
    var old = node('details', 'cd-dec-done'), s = node('summary', null, 'Agreed (' + list.done.length + ')'); old.appendChild(s);
    old.addEventListener('toggle', function () { dlg.dataset.agreed = old.open ? '1' : ''; }); old.open = dlg.dataset.agreed === '1';
    list.done.forEach(function (d) {
      var r = node('div', 'cd-dec is-done'), l = node('span', 'cd-dec-l'); l.appendChild(node('b', null, d.what)); if (d.agreed) l.appendChild(node('small', 'cd-dec-said', d.agreed)); l.appendChild(node('small', null, d.agreedBy + ', ' + when(d.agreedAt)));
      var b = button('cd-call', 'Put back', function () { send({ op: 'decide_reopen', id: d.id }, b); }); r.appendChild(l); r.appendChild(b); old.appendChild(r);
    });
    dlg.appendChild(old);
  }
  global.DSDECIDE = { fill: fill };
})(window);
