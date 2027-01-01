/* "+ New customer" on Scheduling: someone rings, and they are a card on the
   board in seconds (lib/sched-create.js), then their card opens with the
   times to offer. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  var el = function (id) { return document.getElementById(id); };
  var dlg = el('newc');
  var force = false;
  var same = null;
  /* The brands of the business on screen (area.js): BH's Scheduling offers BH, ATi and DampScan's offer theirs. */
  global.DSSURVEY.sites(global.DSSURVEY.here()).forEach(function (site) {
    var o = document.createElement('option'); o.value = site; o.textContent = global.DSSURVEY.name(site); el('nc-site').appendChild(o);
  });
  global.DSFOUND.fill(el('nc-foundUs'));
  el('newc-open').addEventListener('click', function () { el('newc-form').reset(); el('newc-note').textContent = ''; el('newc-open-same').hidden = true; same = null; force = false; if (global.DSAREA && global.DSSURVEY.own(global.DSAREA.area)) el('nc-site').value = global.DSSURVEY.sites(global.DSAREA.area)[0]; dlg.showModal(); el('nc-name').focus(); });
  /* Phone boxes take only digits, spaces and a leading +. */
  el('nc-phone').addEventListener('input', function () { var v = this.value.replace(/[^\d\s+]/g, ''); this.value = v.charAt(0) + v.slice(1).replace(/\+/g, ''); });
  /* Already on the board: their own card, rather than a second one. */
  el('newc-open-same').addEventListener('click', function () { dlg.close(); if (same) global.dispatchEvent(new CustomEvent('sched:made', { detail: same })); });
  el('newc-cancel').addEventListener('click', function () { dlg.close(); });
  el('newc-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var digits = el('nc-phone').value.replace(/\s/g, '').replace(/^\+44/, '0');
    if (digits && !/^0\d{10}$/.test(digits)) { el('newc-note').textContent = 'The phone number should be 11 digits.'; el('nc-phone').focus(); return; }
    var body = { op: 'create', force: force };
    ['site', 'name', 'phone', 'email', 'postcode', 'address', 'note', 'foundUs'].forEach(function (k) { body[k] = el('nc-' + k).value; });
    var r = await U.send('/api/admin/scheduling', body);
    if (!r.ok) { el('newc-note').textContent = (r.data && r.data.error) || 'That did not save.'; return; }
    if (r.data.same) {
      var s = r.data.same; same = { kind: s.kind, id: s.id };
      el('newc-note').textContent = (s.name || 'Someone') + (s.postcode ? ', ' + s.postcode : '') + ' is already on the board with that number or email. Tap Add again if this is someone else.';
      el('newc-open-same').hidden = false;
      force = true; return;
    }
    dlg.close();
    global.dispatchEvent(new CustomEvent('sched:made', { detail: { kind: r.data.kind, id: r.data.id } }));
  });
})(window);
