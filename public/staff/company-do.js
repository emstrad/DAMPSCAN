/* One job done where it is asked for (the owner, 31 Dec 2026: a job opens the exact box), over the dashboard: the Google
   Ads spend for the month it is missing from. Salaries and money owed open that person's own statement (company-pay.js). */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  function ads(t) {
    var d = node('dialog', 'cd-pop cd-do'), top = node('div', 'cd-pop-top'), x = node('button', 'cd-pop-x', '\u00d7'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', function () { d.close(); });
    top.appendChild(node('h2', null, 'Google Ads, ' + t.sub)); top.appendChild(x); d.appendChild(top);
    var f = node('form', 'cd-do-form'), l = node('label', null, 'What did it cost in ' + t.sub + '?'), i = node('input'); i.type = 'number'; i.min = '0.01'; i.step = '0.01'; i.inputMode = 'decimal'; i.required = true; i.placeholder = '\u00a3'; l.appendChild(i);
    var go = node('button', 'cr-go', 'Log it'), n = node('p', 'cd-dec-note'); go.type = 'submit'; n.hidden = true; n.setAttribute('role', 'status'); f.appendChild(l); f.appendChild(go); d.appendChild(f); d.appendChild(n);
    f.addEventListener('submit', async function (e) {
      e.preventDefault(); go.disabled = true; var r;
      try { r = await U.send('/api/admin/pay', { op: 'expense', pence: Math.round(Number(i.value) * 100), day: t.day, category: 'Google Ads', what: t.sub }); } catch (er) { r = { ok: false }; }
      if (r.ok) { d.close(); if (t.done) t.done(); return; } go.disabled = false; n.hidden = false; n.textContent = (r.data && r.data.error) || 'Not saved. Try again.';
    });
    d.addEventListener('close', function () { d.remove(); }); document.body.appendChild(d); d.showModal(); i.focus();
  }
  global.DSDO = { ads: ads };
})(window);
