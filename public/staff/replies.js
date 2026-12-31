/* Replies to customers on What's next (lib/replies.js, the owner, 30 Dec
   2026): practice ones to mark, then live ones waiting for a yes, each with
   their words, the reply and exactly why it needs a person. The yes is only
   ever given here, signed in, never through an assistant. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  var el = function (id) { return document.getElementById(id); };
  var kinds = {}, opened = false;

  async function send(body, note) {
    var r;
    try { r = await U.send('/api/admin/replies', body); } catch (e) { r = { ok: false }; }
    if (r.ok) { load(); return; }
    note.textContent = (r.data && r.data.error) || 'Not saved. Try again.';
  }
  function btn(cls, text, fn) { var b = U.node('button', cls, text); b.type = 'button'; b.addEventListener('click', function () { fn(b); }); return b; }
  function fold(title, text) { var d = U.node('details', 'nu-draft'); d.appendChild(U.node('summary', null, title)); d.appendChild(U.node('p', 'nu-draft-text', text)); return d; }

  /* What was wrong, as ticks, and a few words. */
  function wrongBox(label, done) {
    var f = U.node('form', 're-wrong');
    Object.keys(kinds).forEach(function (k) {
      var l = U.node('label', 're-kind'), i = document.createElement('input'); i.type = 'checkbox'; i.value = k;
      l.appendChild(i); l.appendChild(document.createTextNode(kinds[k])); f.appendChild(l);
    });
    var t = document.createElement('textarea'); t.rows = 2; t.maxLength = 1000; t.placeholder = 'What should it have said?'; t.setAttribute('aria-label', t.placeholder);
    f.appendChild(t);
    var go = U.node('button', 'c-ok', label); go.type = 'submit'; f.appendChild(go);
    f.addEventListener('submit', function (ev) {
      ev.preventDefault();
      done(Array.prototype.filter.call(f.querySelectorAll('input'), function (i) { return i.checked; }).map(function (i) { return i.value; }), t.value.trim());
    });
    return f;
  }

  function card(r, group) {
    var li = U.node('li', 'nu-item re-item' + (group === 'waiting' ? ' is-now' : ''));
    li.appendChild(U.node('b', null, (r.name || 'No name') + (r.postcode ? ', ' + String(r.postcode).split(' ')[0] : '')));
    if (r.why.length && group !== 'sent') {
      var ul = U.node('ul', 're-why'); r.why.forEach(function (w) { ul.appendChild(U.node('li', null, w)); }); li.appendChild(ul);
    }
    if (r.theirs) li.appendChild(fold('Their email', r.theirs));
    if (group === 'sent') li.appendChild(fold('What we said', r.words)); else li.appendChild(U.node('p', 'nu-draft-text re-words', r.words));
    var sent = group !== 'sent' && global.DSREPLYFILES && global.DSREPLYFILES.fill(r); if (sent) li.appendChild(sent);
    if (r.weSent) li.appendChild(fold('What we really sent', r.weSent));
    var row = U.node('div', 'nu-ask'), extra = U.node('div'), note = U.node('p', 'panel-note'); note.setAttribute('role', 'status');
    var open = function (make) { extra.textContent = ''; extra.appendChild(make()); };
    if (group === 'waiting') {
      row.appendChild(btn('c-ok', 'Send it', function (b) { b.disabled = true; send({ op: 'approve', id: r.id }, note); }));
      row.appendChild(btn('c-quiet', 'Change it', function () { open(function () {
        var f = U.node('form', 're-wrong'), t = document.createElement('textarea'); t.rows = 10; t.value = r.words; t.setAttribute('aria-label', 'The reply');
        var go = U.node('button', 'c-ok', 'Send this'); go.type = 'submit'; f.appendChild(t); f.appendChild(go);
        f.addEventListener('submit', function (ev) { ev.preventDefault(); send({ op: 'approve', id: r.id, words: t.value }, note); });
        return f;
      }); }));
      row.appendChild(btn('c-quiet', 'Don\u2019t send', function () { send({ op: 'drop', id: r.id }, note); }));
    } else if (group === 'practice') {
      row.appendChild(btn('c-ok', 'Right', function (b) { b.disabled = true; send({ op: 'mark', id: r.id, right: true }, note); }));
      row.appendChild(btn('c-quiet', 'Not right', function () { open(function () { return wrongBox('Save', function (k, n) { send({ op: 'mark', id: r.id, kinds: k, note: n }, note); }); }); }));
    } else if (group === 'stuck') {
      li.insertBefore(U.node('p', 're-why', 'Cleared to go but never confirmed. Look in Sent Items.'), li.children[1]);
      row.appendChild(btn('c-quiet', 'Dealt with', function () { send({ op: 'drop', id: r.id }, note); }));
    } else if (r.mark !== 'wrong') {
      row.appendChild(btn('c-quiet', 'This was wrong', function () { open(function () { return wrongBox('Save', function (k, n) { send({ op: 'wrong', id: r.id, kinds: k, note: n }, note); }); }); }));
    } else row.appendChild(U.node('span', 'c-tag is-warn', 'Marked wrong'));
    li.appendChild(row); li.appendChild(extra); li.appendChild(note);
    return li;
  }

  function draw(d) {
    kinds = d.kinds;
    var s = d.state, todo = d.waiting.length + d.practice.length + d.stuck.length, asking = Object.keys(s.asking);
    var box = el('nu-replies'); box.hidden = !(todo || s.live || s.marked);
    if (box.hidden) return;
    el('nu-replies-sub').textContent = !s.live ? 'Practice \u00b7 ' + s.marked + ' of ' + s.first + ' marked, ' + s.right + ' right' : s.alone ? 'Live \u00b7 fully checked ones send themselves' : 'Live \u00b7 ' + s.approved + ' of the first ' + s.first + ' approved';
    var tag = el('nu-replies-tag'); tag.textContent = todo ? todo + ' to read' : 'None waiting'; tag.className = 'c-tag ' + (todo ? 'is-warn' : 'is-good');
    var list = el('nu-replies-list'); list.textContent = '';
    [['stuck', d.stuck, 'Check these went'], ['waiting', d.waiting, 'Waiting for your OK'], ['practice', d.practice, 'Practice: right or not?'], ['sent', d.sent, 'Sent this week']].forEach(function (g) {
      if (!g[1].length) return;
      list.appendChild(U.node('li', 'c-label nu-head', g[2]));
      g[1].forEach(function (r) { list.appendChild(card(r, g[0])); });
    });
    if (!d.owner) return;
    var li = U.node('li', 're-end'), note = U.node('p', 'panel-note'); note.setAttribute('role', 'status');
    asking.forEach(function (k) { li.appendChild(btn('c-quiet', kinds[k] + ': stop asking first', function () { send({ op: 'trust', kinds: [k] }, note); })); });
    li.appendChild(btn('c-quiet', s.live ? 'Stop replies' : 'Go live', function () {
      if (!global.confirm(s.live ? 'Stop all replies to customers and go back to practice?' : 'Go live? You read the first ' + s.first + ' before they go.')) return;
      send({ op: 'live', on: !s.live }, note);
    }));
    li.appendChild(note); list.appendChild(li);
  }

  async function load() {
    try { draw(await U.get('/api/admin/replies')); } catch (e) { return; }
    var box = el('nu-replies');
    if (!opened && !box.hidden && location.hash === '#replies') { opened = true; box.open = true; box.scrollIntoView({ block: 'start' }); }
  }
  global.DSREPLIES = { load: load };
  load();
})(window);
