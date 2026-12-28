/* Getting in, at the top of the customer card under the agent (the owner, 10 Dec
   2026, lib/access-info.js): keys from the agent (collect and return times, key
   number), the agent meeting us, or the seller, tenant or customer letting us in,
   with a number to ring; and whether it is empty and whether invasive checks
   need the owner's say so. Everyone sees it; managers set it with Change. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  var WAYS = [['agent', 'Keys'], ['meets', 'Agent meets'], ['vendor', 'Seller'], ['tenant', 'Tenant'], ['customer', 'Customer']];
  var NAMED = { meets: 'Who is meeting us', vendor: 'Seller\'s name', tenant: 'Tenant\'s name' };

  function input(type, label, value) {
    var x = document.createElement('input'); x.type = type; x.value = value || ''; x.setAttribute('aria-label', label); x.placeholder = label;
    return x;
  }
  function check(label, on) {
    var l = U.node('label', 'sheet-tick'), b = document.createElement('input'); b.type = 'checkbox'; b.checked = Boolean(on);
    l.appendChild(b); l.appendChild(U.node('span', null, label)); l.box = b;
    return l;
  }

  /* What it says when shut: the way in, the agent or person, the times, and the flags. */
  function summary(j, a) {
    var box = U.node('div', 'j-agent ga-box'), who = U.node('span', 'c-l');
    who.appendChild(U.node('small', 'c-label', 'Getting in'));
    var line = a.way === 'agent' ? 'Keys from ' + (j.agent ? j.agent.name + (j.agent.branch ? ', ' + j.agent.branch : '') : 'the agent') : a.words || 'Not said yet';
    if (a.name && a.way !== 'agent') line += ': ' + a.name;
    who.appendChild(U.node('b', null, line));
    var when = [a.collect && 'collect from ' + a.collect, a.back && 'back by ' + a.back, a.ref && 'key ' + a.ref].filter(Boolean).join(' · ');
    if (when) who.appendChild(U.node('small', null, when));
    var tags = U.node('span', 'ga-tags');
    if (a.empty) tags.appendChild(U.node('span', 'c-tag is-info', 'Empty property'));
    if (a.askFirst) tags.appendChild(U.node('span', 'c-tag is-warn', 'Ask before invasive'));
    if (tags.children.length) who.appendChild(tags);
    box.appendChild(who);
    if (a.phone && a.way !== 'agent') { var c = U.node('a', 'j-quick-b j-agent-b', 'Call'); c.href = 'tel:' + String(a.phone).replace(/[^\d+]/g, ''); box.appendChild(c); }
    return box;
  }

  function editor(j, a, mount, changed) {
    var f = U.node('form', 'ga-edit'), way = a.way || '';
    var ways = U.node('div', 'ga-ways'); ways.setAttribute('role', 'group'); ways.setAttribute('aria-label', 'Who lets us in');
    var keys = U.node('div', 'sheet-row'), named = U.node('div', 'sheet-row');
    var collect = input('time', 'Collect from', a.collect), back = input('time', 'Back by', a.back), ref = input('text', 'Key number', a.ref);
    keys.appendChild(collect); keys.appendChild(back); keys.appendChild(ref);
    var nm = input('text', 'Name', a.name), ph = input('tel', 'Phone', a.phone);
    named.appendChild(nm); named.appendChild(ph);
    var empty = check('Empty property (heating and water may be off)', a.empty), ask = check('Invasive checks need the owner\'s say so', a.askFirst);
    var show = function () {
      [].forEach.call(ways.children, function (b) { b.setAttribute('aria-pressed', String(b.dataset.way === way)); });
      keys.hidden = way !== 'agent'; named.hidden = !NAMED[way]; nm.placeholder = NAMED[way] || 'Name'; nm.setAttribute('aria-label', nm.placeholder);
    };
    WAYS.forEach(function (w) {
      var b = U.node('button', 'ga-way', w[1]); b.type = 'button'; b.dataset.way = w[0];
      b.addEventListener('click', function () { way = w[0]; show(); });
      ways.appendChild(b);
    });
    var save = U.node('button', 'btn btn--ghost btn--sm', 'Save'); save.type = 'submit';
    var err = U.node('span', 'err');
    [ways, keys, named, empty, ask, save, err].forEach(function (x) { f.appendChild(x); });
    show();
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault(); save.disabled = true;
      var r = await U.send('/api/admin/surveys', { op: 'access', id: j.id, way: way || undefined, name: nm.value, phone: ph.value, collect: collect.value, back: back.value, ref: ref.value, empty: empty.box.checked, askFirst: ask.box.checked });
      save.disabled = false;
      if (!r.ok) { err.textContent = (r.data && r.data.error) || 'Not saved.'; return; }
      changed();
    });
    mount.appendChild(f);
  }

  /* boss: a manager of this business. Nothing at all for a surveyor when nothing is said. */
  function render(j, into, changed, boss) {
    getIn(j, into, changed, boss);
    if (boss && j.agent && j.status !== 'cancelled') { var rp = U.node('div', 'ga'); report(j, rp, changed); into.appendChild(rp); }
  }
  function getIn(j, into, changed, boss) {
    var a = j.access;
    var live = ['booked'].indexOf(j.status) !== -1 || !j.dateSet;
    if (!a && !(boss && live && j.agent)) return;
    var wrap = U.node('div', 'ga');
    if (a) wrap.appendChild(summary(j, a));
    if (boss && live) {
      var open = U.node('button', 'c-link ga-change', a ? 'Change how we get in' : 'Who lets us in?'); open.type = 'button';
      open.addEventListener('click', function () { open.remove(); editor(j, a || {}, wrap, changed); });
      wrap.appendChild(open);
    }
    into.appendChild(wrap);
  }

  /* Who sees the report, by who instructs and pays (lib/agent-share.js): the managers' to put right in one tap. */
  function report(j, into, changed) {
    var a = j.agent, box = U.node('div', 'j-agent ga-box'), l = U.node('span', 'c-l');
    l.appendChild(U.node('small', 'c-label', 'Agent and the report')); l.appendChild(U.node('b', null, a.pays ? 'Agent pays us: sees it' : a.sees ? 'Customer said yes: sees it' : 'Not until the customer says yes'));
    var b = U.node('button', 'c-link ga-change', a.pays ? 'The customer pays us' : 'The agent pays us'), err = U.node('span', 'err'); b.type = 'button';
    b.addEventListener('click', async function () {
      b.disabled = true; var r = await U.send('/api/admin/surveys', { op: 'access', id: j.id, instructs: !a.pays });
      if (!r.ok) { b.disabled = false; err.textContent = 'Not saved.'; return; } changed();
    });
    box.appendChild(l); into.appendChild(box); into.appendChild(b); into.appendChild(err);
  }

  global.DSPOPACCESS = { render: render };
})(window);
