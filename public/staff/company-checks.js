/* Assistants, Checks (lib/audits.js, the owner, 1 Jan 2027): what Atlas, the Dots or Claude found wrong or could be better,
   each opening to how they know and the other side, with Yes, put it right or No. Only an owner answers, and only here. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node, T = global.DSTILES, box = null;
  var when = function (t) { return new Date(t).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/London' }); };
  var KIND = { wrong: ['Wrong', 'is-warn'], better: ['Could be better', ''], fine: ['All correct', 'is-good'] };
  var ABOUT = { charvis: 'Charvis', jarvis: 'Jarvis', claude: 'Claude', atlas: 'Atlas', system: 'The system', owners: 'Scott and Tom' };
  var SAID = { no: 'No', done: 'Done', fine: 'All correct' };

  function part(b, title, words) { if (!words) return; b.appendChild(node('h3', 'pay-h', title)); b.appendChild(node('p', 'au-words', words)); }
  function fill(c) {
    return function (b) {
      b.appendChild(node('p', 'mn-say', c.by + ' about ' + ABOUT[c.about] + ', ' + when(c.at)));
      part(b, 'What', c.what); part(b, 'How they know', c.evidence); part(b, 'What would put it right', c.suggest); part(b, (c.sideBy || '') + '\u2019s side', c.side);
      part(b, c.answeredBy ? c.answeredBy + ' said' : 'Answer', c.answer);
      var note = node('input'); note.type = 'text'; note.maxLength = 600; note.placeholder = 'Anything to add (optional)'; note.setAttribute('aria-label', 'Anything to add'); note.className = 'au-note';
      var err = node('p', 'err'); err.setAttribute('role', 'alert');
      var acts = node('div', 'sheet-row'), go = function (text, look, status) {
        var x = node('button', 'btn btn--sm ' + look, text); x.type = 'button';
        x.addEventListener('click', async function () {
          acts.querySelectorAll('button').forEach(function (y) { y.disabled = true; });
          var r = await U.send('/api/admin/run-sheet', { op: 'answer', id: c.id, status: status, answer: note.value }).catch(function () { return null; });
          if (r && r.ok) { T.close(); draw(r.data); return; }
          acts.querySelectorAll('button').forEach(function (y) { y.disabled = false; }); err.textContent = (r && r.data && r.data.error) || 'Could not save. Try again.';
        });
        acts.appendChild(x);
      };
      if (c.status === 'open') { b.appendChild(note); go('Yes, put it right', 'btn--primary', 'yes'); go('No', 'btn--ghost', 'no'); }
      else if (c.status === 'yes') { b.appendChild(note); go('Done', 'btn--primary', 'done'); go('Put back', 'btn--ghost', 'open'); }
      else if (c.status !== 'fine') go('Put back', 'btn--ghost', 'open');
      b.appendChild(acts); b.appendChild(err);
    };
  }
  function row(c) {
    var t = c.status === 'yes' ? ['You said yes', 'is-good'] : SAID[c.status] ? [SAID[c.status], c.status === 'no' ? '' : 'is-good'] : KIND[c.kind];
    var r = T.row(c.what, c.by + ' about ' + ABOUT[c.about] + ', ' + when(c.at) + (c.side ? ', with their side' : ''), null, function () { T.pop({ key: 'check-' + c.id, label: KIND[c.kind][0], fill: fill(c) }); });
    r.dataset.check = c.id; r.querySelector('.c-r').insertBefore(node('span', 'c-tag ' + t[1], t[0]), r.querySelector('.c-chev')); return r;
  }
  function draw(d) {
    box.textContent = '';
    var ask = d.open.filter(function (c) { return c.status === 'open'; }), yes = d.open.filter(function (c) { return c.status === 'yes'; }), p = T.panel(box, 'For you to answer');
    if (ask.length) T.rows(p, ask.map(row)); else p.appendChild(node('p', 'mn-say', 'Nothing to answer.'));
    if (yes.length) T.rows(T.panel(box, 'Being put right'), yes.map(row));
    if (!d.done.length) return;
    var old = node('details', 'sheet-fold'); old.appendChild(node('summary', null, 'Answered (' + d.done.length + ')')); T.rows(old, d.done.map(row)); box.appendChild(old);
  }
  (global.DSCOTABS = global.DSCOTABS || {}).checks = async function () {
    box = document.getElementById('tab-checks');
    try { draw(await U.get('/api/admin/run-sheet?view=checks')); } catch (e) { box.textContent = 'This is for the owners.'; }
  };
})(window);
