/* Free checks on the Agents page (lib/check-answers.js): surveys agents have sent us, the soonest due open at the
   top. The assistant's draft is filled in; an owner reads it beside the survey and sends it to their page. One
   answered folds away and can still be corrected: what was said before is kept. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node, box = document.getElementById('ag-checks'), AREA = function () { return global.DSSURVEY.here(); };
  if (!box) return;
  /* A refusal comes back as words, not an error: said, never taken as done. */
  var ask = async function (body) { var r = await U.send('/api/admin/agents?area=' + AREA(), body); if (!r.ok) throw new Error((r.data && r.data.message) || 'That didn\u2019t go through. Try again.'); return r.data; };
  var LINES = [['says', 'What the survey says about damp, with the page number'], ['missing', 'What it doesn\u2019t tell them'], ['ask', 'What to ask next'], ['why', 'Why a damp survey is, or isn\u2019t, worth it']];
  var when = function (iso) { return new Date(iso).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Europe/London' }); };

  function seg(label, items, value, onPick) {
    var w = node('div', 'c-seg'); w.setAttribute('role', 'group'); w.setAttribute('aria-label', label);
    items.forEach(function (it) { var b = node('button', null, it[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(it[0] === value)); b.addEventListener('click', function () { w.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); onPick(it[0]); }); w.appendChild(b); });
    return w;
  }
  function text(label, value, set, rows) {
    var l = node('label', 'ck-field'); l.appendChild(node('span', 'c-sub', label)); var t = node('textarea'); t.rows = rows || 3; t.maxLength = 1500; t.value = value || ''; t.addEventListener('input', function () { set(t.value); }); l.appendChild(t); return l;
  }
  function survey(c) {
    var w = node('div', 'ag-acts');
    c.files.forEach(function (f) { var a = node('a', 'chip', f.name); a.href = '/api/admin/attachment?path=' + encodeURIComponent(f.path); w.appendChild(a); });
    if (c.phone) { var p = node('a', 'chip', 'Call'); p.href = 'tel:' + String(c.phone).replace(/[^\d+]/g, ''); w.appendChild(p); }
    return w;
  }
  function emailLink(e) { var a = node('a', 'btn', 'Tell them by email'); a.href = 'mailto:' + encodeURIComponent(e.to) + '?subject=' + encodeURIComponent(e.subject) + '&body=' + encodeURIComponent(e.body); return a; }

  function editor(c, body) {
    var v = Object.assign({ says: '', worry: null, missing: '', ask: '', survey: null, why: '', urgent: '' }, c.status === 'answered' ? c.answer : c.draft || {});
    LINES.slice(0, 1).forEach(function (l) { body.appendChild(text(l[1], v[l[0]], function (x) { v[l[0]] = x; }, 4)); });
    body.appendChild(node('span', 'c-sub', 'How worried to be'));
    body.appendChild(seg('How worried to be', [['low', 'Low'], ['check', 'Worth checking'], ['soon', 'Act soon']], v.worry, function (x) { v.worry = x; }));
    LINES.slice(1, 3).forEach(function (l) { body.appendChild(text(l[1], v[l[0]], function (x) { v[l[0]] = x; })); });
    body.appendChild(node('span', 'c-sub', 'Is a damp survey worth it?'));
    body.appendChild(seg('Is a damp survey worth it?', [[true, 'Yes'], [false, 'Not yet']], v.survey, function (x) { v.survey = x; }));
    body.appendChild(text(LINES[3][1], v.why, function (x) { v.why = x; }));
    body.appendChild(text('Something dangerous? Shown at the top, and ring them', v.urgent, function (x) { v.urgent = x; }, 2));
    var msg = node('p', 'ck-msg'), go = node('button', 'c-ok', c.status === 'answered' ? 'Send the correction' : 'Send to their page'); go.type = 'button'; msg.setAttribute('role', 'alert');
    go.addEventListener('click', async function () {
      if (v.survey === null) { msg.textContent = 'Say whether a damp survey is worth it.'; return; }
      go.disabled = true; msg.textContent = '';
      try {
        var r = await ask(Object.assign({ op: 'answer', id: c.id }, v));
        body.textContent = ''; body.appendChild(node('p', null, 'On their page.')); if (r.email) body.appendChild(emailLink(r.email)); setTimeout(load, r.email ? 20000 : 1200);
      } catch (e) { go.disabled = false; msg.textContent = e.message; }
    });
    body.appendChild(msg); body.appendChild(go);
    if (c.status === 'new') {
      var again = node('details', 'ck-ask'); again.appendChild(node('summary', null, 'Can\u2019t read it?')); var need = '';
      again.appendChild(text('Which part, in words they\u2019ll see', '', function (x) { need = x; }, 2));
      var b = node('button', 'btn', 'Ask for a clearer copy'); b.type = 'button'; b.addEventListener('click', async function () { try { await ask({ op: 'clearer', id: c.id, need: need }); load(); } catch (e) { msg.textContent = e.message; } });
      again.appendChild(b); body.appendChild(again);
    }
  }

  function row(c, open) {
    var d = node('details', 'ck-item'); d.id = 'check-' + c.id; d.open = open;
    var s = node('summary', 'c-row'), l = node('span', 'c-l'), r = node('span', 'c-r');
    l.appendChild(node('b', null, c.agent + (c.branch ? ', ' + c.branch : '')));
    l.appendChild(node('small', null, [c.address || c.postcode || 'No address given', c.status === 'new' ? 'due ' + when(c.dueAt) : c.status === 'need' ? 'waiting for a clearer copy' : 'answered ' + when(c.answeredAt) + ' by ' + c.answeredBy].join(', ')));
    var tag = c.status === 'new' ? (Date.parse(c.dueAt) < Date.now() ? ['Late', 'is-warn'] : c.late ? ['Due soon', 'is-warn'] : c.draft ? ['Draft ready', 'is-info'] : ['To answer', 'is-info']) : c.status === 'need' ? ['Asked again', ''] : ['Answered', 'is-good'];
    r.appendChild(node('span', 'c-tag ' + tag[1], tag[0])); r.appendChild(node('span', 'c-chev', '\u203a')); s.appendChild(l); s.appendChild(r); d.appendChild(s);
    var body = node('div', 'ag-body ck-body'); d.appendChild(body); var drawn = false;
    function fill() {
      if (drawn || !d.open) return; drawn = true;
      body.appendChild(survey(c));
      if (c.words) body.appendChild(node('p', 'ag-text', c.words));
      if (c.unread.length) body.appendChild(node('p', 'c-sub', 'A photo or scan, so look at it yourself: ' + c.unread.join(', ')));
      if (c.twin) body.appendChild(node('p', 'c-sub', 'Another agent sent one for this postcode. Don\u2019t mention it to either.'));
      if (c.status === 'need') { body.appendChild(node('p', null, c.need)); if (c.email) body.appendChild(emailLink(c.email)); return; }
      editor(c, body);
      if (c.status === 'answered' && c.email) body.appendChild(emailLink(c.email));
    }
    d.addEventListener('toggle', fill); fill();
    return d;
  }

  async function load() {
    var d; try { d = await U.get('/api/admin/agents?view=checks&area=' + AREA()); } catch (e) { return; /* not an owner */ }
    box.textContent = ''; var open = d.checks.filter(function (c) { return c.status !== 'answered'; }), done = d.checks.filter(function (c) { return c.status === 'answered'; });
    var hash = location.hash.slice(1);
    if (!d.checks.length) return;
    box.appendChild(node('h2', null, 'Free checks'));
    var list = node('div', 'c-rows'); box.appendChild(list);
    if (!open.length) list.appendChild(node('p', 'c-sub', 'All answered.'));
    open.forEach(function (c) { list.appendChild(row(c, hash === 'check-' + c.id)); });
    if (done.length) { var f = node('details', 'ck-done'); f.appendChild(node('summary', 'c-row', 'Answered (' + done.length + ')')); done.forEach(function (c) { f.appendChild(row(c, hash === 'check-' + c.id)); }); f.open = done.some(function (c) { return hash === 'check-' + c.id; }); list.appendChild(f); }
    var at = hash && document.getElementById(hash); if (at) at.scrollIntoView({ block: 'start' });
  }
  global.DSCHECKS = { load: load };
  load();
})(window);
