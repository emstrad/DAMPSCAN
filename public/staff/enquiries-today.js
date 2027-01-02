/* Today's enquiries on What's next (lib/end-of-day.js, the owner, 29 Dec 2026):
   everyone since 5pm yesterday, not contacted first, who has been in touch and
   who has each one. The 5pm alert opens it (#today). */
(function (global) {
  'use strict';
  var U = global.DSUI;
  var el = function (id) { return document.getElementById(id); };
  var HOW = { call: 'Called', email: 'Emailed', text: 'Texted', whatsapp: 'WhatsApped' };

  function row(r, h) {
    var li = U.node('li', 'nu-item' + (r.state === 'not' ? ' is-now' : ''));
    var b = U.node('button', 'c-row nu-row'); b.type = 'button';
    var l = U.node('span', 'c-l');
    l.appendChild(U.node('b', null, (r.name || 'No name') + (r.postcode ? ', ' + r.postcode : '')));
    l.appendChild(U.node('small', null, r.state === 'not' ? 'Waiting ' + h.ago(r.at)
      : r.contactedAt ? (HOW[r.how] || 'In touch') + (r.contactedBy ? ' by ' + r.contactedBy : '') + ', ' + h.ago(r.contactedAt) + ' ago' : 'Came in ' + h.ago(r.at) + ' ago'));
    var right = U.node('span', 'c-r');
    right.appendChild(U.node('span', 'c-tag ' + (r.state === 'not' ? 'is-warn' : 'is-good'), { not: 'Not contacted', contacted: 'Contacted', booked: 'Booked' }[r.state]));
    var t = global.DSCLAIM.tag(r.claim); if (t) right.appendChild(t);
    b.appendChild(l); b.appendChild(right);
    b.addEventListener('click', function () { h.open(r); });
    li.appendChild(b);
    if (r.state === 'not') {
      var chips = U.node('div', 'nu-chips');
      if (r.phone) { var a = U.node('a', 'chip', 'Call'); a.href = 'tel:' + String(r.phone).replace(/[^\d+]/g, ''); chips.appendChild(a); }
      chips.appendChild(global.DSCLAIM.control({ kind: 'lead', id: r.leadId, site: r.site, name: r.name }, r.claim, h.load, { bare: true }));
      li.appendChild(chips);
    }
    return li;
  }

  var opened = false;
  function draw(t, h) {
    var box = el('nu-today');
    box.hidden = !t; if (!t) return;
    el('nu-today-sub').textContent = [t.not && t.not + ' not contacted', t.contacted && t.contacted + ' contacted', t.booked && t.booked + ' booked'].filter(Boolean).join(' \u00b7 ') || 'None yet';
    var tag = el('nu-today-tag'); tag.textContent = t.not ? t.not + ' waiting' : t.rows.length ? 'All contacted' : 'None'; tag.className = 'c-tag ' + (t.not ? 'is-warn' : 'is-good');
    var list = el('nu-today-list'); list.textContent = '';
    t.rows.forEach(function (r) { list.appendChild(row(r, h)); });
    if (!opened && location.hash === '#today') { opened = true; box.open = true; box.scrollIntoView({ block: 'start' }); }
  }
  global.DSENQTODAY = { draw: draw };
})(window);
