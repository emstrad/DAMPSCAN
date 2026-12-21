/* The Team view on Recruits (the owner, 21 Dec 2026): everyone with a login, one row each opening their staff
   card (staff-card.js). Anyone with something missing first (no patch, no home postcode, no hours in the next
   fortnight, Stripe not ready), the next step as the row's tag; turned off folded at the end. lib/staff-view.js. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var team = null, meta = {};

  async function load() {
    try { meta = await U.get('/api/admin/team'); team = meta.team || []; } catch (e) { team = []; meta = {}; }
    return team;
  }

  function row(p, reload) {
    var r = node('button', 'c-row' + (p.active ? '' : ' is-zero')); r.type = 'button';
    var l = node('span', 'c-l');
    l.appendChild(node('b', null, p.name));
    var bits = [p.role, (p.businesses || []).join(', '), (p.patches || []).join(' and '), p.area].filter(Boolean);
    l.appendChild(node('small', null, bits.join(' · ')));
    var right = node('span', 'c-r');
    if (!p.active) right.appendChild(node('span', 'c-tag', 'Turned off'));
    else if (p.next) right.appendChild(node('span', 'c-tag is-warn', p.next));
    right.appendChild(node('span', 'c-chev', '›'));
    r.appendChild(l); r.appendChild(right);
    r.addEventListener('click', function () { global.DSSTAFF.open(p.id, reload); });
    return r;
  }

  function draw(box, reload) {
    box.textContent = '';
    var list = team || [];
    if (!list.length) { box.appendChild(node('p', 'mn-say', 'Nobody on the team yet.')); return; }
    var on = list.filter(function (p) { return p.active; });
    var off = list.filter(function (p) { return !p.active; });
    var sum = node('div', 'c-summary');
    [['On the team', on.length], ['Something missing', on.filter(function (p) { return p.missing.length; }).length]].forEach(function (f) {
      var d = node('div'); d.appendChild(node('span', 'c-label', f[0])); d.appendChild(node('b', null, String(f[1]))); sum.appendChild(d);
    });
    box.appendChild(sum);
    on.forEach(function (p) { box.appendChild(row(p, reload)); });
    if (off.length) {
      var fold = node('details', 'pay-old');
      fold.appendChild(node('summary', null, 'Turned off (' + off.length + ')'));
      off.forEach(function (p) { fold.appendChild(row(p, reload)); });
      box.appendChild(fold);
    }
  }

  global.DSTEAM = { load: load, draw: draw, team: function () { return team; }, meta: function () { return meta; } };
})(window);
