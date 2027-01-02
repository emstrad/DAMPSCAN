/* Charvis's replies to customers, read one at a time inside the dashboard's pop-up (the owner, 31 Dec 2026: "where do
   we even go to check the responses?"): their email beside the reply, then Right or Not right while practising, Send
   it, Change it or Don't send once live. The same yes as on What's next (lib/replies.js), only ever by a person. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var btn = function (cls, text, fn) { var b = node('button', cls, text); b.type = 'button'; b.addEventListener('click', function () { fn(b); }); return b; };
  var who = function (r) { return (r.name || 'No name') + (r.postcode ? ', ' + String(r.postcode).split(' ')[0] : ''); };

  function fill(box, done) {
    var data = null, queue = [], total = 0, room = node('div', 'cr'); box.appendChild(room);
    room.appendChild(node('p', 'cr-wait', 'Loading'));

    async function load() {
      try { data = await U.get('/api/admin/replies'); } catch (e) {
        room.textContent = ''; room.appendChild(node('p', 'cr-wait', 'Could not load the replies.')); room.appendChild(btn('cd-call', 'Try again', load)); return;
      }
      var tag = function (g) { return function (r) { r.group = g; return r; }; };
      queue = data.stuck.map(tag('stuck')).concat(data.waiting.map(tag('waiting')), data.practice.map(tag('practice'))); total = queue.length; draw();
    }
    /* Saved, or somebody else got there first: either way it is done with, so on to the next. */
    async function send(body, note, keep) {
      var all = room.querySelectorAll('button'); all.forEach(function (b) { b.disabled = true; });
      var r; try { r = await U.send('/api/admin/replies', body); } catch (e) { r = { ok: false }; }
      var said = r.data && r.data.error;
      if (!r.ok && !/already been dealt with/.test(said || '')) { all.forEach(function (b) { b.disabled = false; }); note.textContent = said || 'Not saved. Try again.'; return; }
      box.dataset.typed = ''; if (done) done();
      if (keep) { load(); return; }
      queue.shift(); if (queue.length) { draw(); box.scrollTop = 0; } else load();
    }
    function wrong(op, r, note) {
      var f = node('form', 'cr-wrong'), ks = node('div', 'cr-kinds'); f.appendChild(node('b', null, 'What was wrong?'));
      Object.keys(data.kinds).forEach(function (k) { var l = node('label'), i = node('input'); i.type = 'checkbox'; i.value = k; l.appendChild(i); l.appendChild(document.createTextNode(data.kinds[k])); ks.appendChild(l); }); f.appendChild(ks);
      var t = node('textarea'); t.rows = 3; t.maxLength = 1000; t.placeholder = 'What should it have said?'; t.setAttribute('aria-label', t.placeholder); f.appendChild(t);
      var go = node('button', 'cr-go', 'Save'); go.type = 'submit'; f.appendChild(go);
      f.addEventListener('submit', function (e) { e.preventDefault(); send({ op: op, id: r.id, kinds: [].filter.call(f.querySelectorAll('input'), function (i) { return i.checked; }).map(function (i) { return i.value; }), note: t.value.trim() }, note, op === 'wrong'); });
      return f;
    }
    function change(r, note) {
      var f = node('form', 'cr-wrong'), t = node('textarea'), go = node('button', 'cr-go', 'Send this'); t.rows = 12; t.value = r.words; t.setAttribute('aria-label', 'The reply'); go.type = 'submit';
      f.appendChild(t); f.appendChild(go); f.addEventListener('submit', function (e) { e.preventDefault(); if (t.value.trim()) send({ op: 'approve', id: r.id, words: t.value }, note); }); return f;
    }
    function letter(title, text, cls) { var s = node('section', 'cr-letter' + (cls || '')); s.appendChild(node('h3', null, title)); s.appendChild(node('p', null, text)); return s; }

    function draw() {
      room.textContent = ''; if (!queue.length) { finished(); return; }
      var r = queue[0], g = r.group, n = total - queue.length + 1;
      var bar = node('div', 'cr-bar'), i = node('i'); i.style.width = Math.round(100 * (n - 1) / total) + '%'; bar.appendChild(i); room.appendChild(bar);
      var head = node('div', 'cr-head'); head.appendChild(node('b', null, who(r))); head.appendChild(node('span', 'c-tag' + (g === 'practice' ? ' is-info' : ' is-warn'), g === 'practice' ? 'Practice, never sent' : g === 'waiting' ? 'Waiting for your yes' : 'Did this go?')); if (r.score != null) head.appendChild(node('span', 'c-tag' + (r.score >= data.state.sendAt ? ' is-good' : ' is-warn'), r.score + '% sure')); head.appendChild(node('span', 'cr-n', n + ' of ' + total)); room.appendChild(head);
      if (g === 'stuck') room.appendChild(node('p', 'cr-why', 'Cleared to go but never confirmed. Look in Sent Items.'));
      if (r.why.length) { var ul = node('ul', 'cr-why'); r.why.forEach(function (w) { ul.appendChild(node('li', null, w)); }); room.appendChild(ul); }
      var two = node('div', 'cr-two'); two.appendChild(letter('They wrote', r.theirs || 'Not kept')); two.appendChild(letter((r.by || 'Charvis') + (g === 'practice' ? ' would say' : ' says'), r.words, ' is-ours')); room.appendChild(two);
      var sent = global.DSREPLYFILES && global.DSREPLYFILES.fill(r); if (sent) room.appendChild(sent);
      if (r.weSent) { var d = node('details', 'cr-sent'); d.appendChild(node('summary', null, 'What we really sent')); d.appendChild(node('p', null, r.weSent)); room.appendChild(d); }
      var extra = node('div'), note = node('p', 'cr-note'); note.setAttribute('role', 'status'); room.appendChild(extra); room.appendChild(note);
      var row = node('div', 'cr-acts');
      var open = function (make) { extra.textContent = ''; extra.appendChild(make); row.hidden = true; make.appendChild(btn('cr-skip', 'Back', function () { extra.textContent = ''; note.textContent = ''; row.hidden = false; box.dataset.typed = ''; })); box.dataset.typed = '1'; var t = extra.querySelector('textarea'); t.scrollIntoView({ block: 'nearest' }); };
      if (g === 'practice') { row.appendChild(btn('cr-go', 'Right', function () { send({ op: 'mark', id: r.id, right: true }, note); })); row.appendChild(btn('cr-no', 'Not right', function () { open(wrong('mark', r, note)); })); }
      else if (g === 'waiting') { row.appendChild(btn('cr-go', 'Send it', function () { send({ op: 'approve', id: r.id }, note); })); row.appendChild(btn('cr-no', 'Change it', function () { open(change(r, note)); })); row.appendChild(btn('cr-no', 'Don\u2019t send', function () { send({ op: 'drop', id: r.id }, note); })); }
      else row.appendChild(btn('cr-go', 'Dealt with', function () { send({ op: 'drop', id: r.id }, note); }));
      if (queue.length > 1) row.appendChild(btn('cr-skip', 'Later', function () { queue.push(queue.shift()); box.dataset.typed = ''; draw(); box.scrollTop = 0; }));
      room.appendChild(row); var sw = node('p', 'cr-note'); sw.setAttribute('role', 'status'); if (data.owner) { var end = node('div', 'cr-acts cr-switch'); end.appendChild(onOff(sw)); room.appendChild(end); room.appendChild(sw); }
    }

    /* Going live, or stopping, in two taps, always in reach. */
    function onOff(note) {
      var s = data.state, sure = false;
      return btn(s.live ? 'cr-no' : 'cr-go', s.live ? 'Stop replies' : 'Go live', function (b) {
        if (!sure) { sure = true; b.textContent = s.live ? 'Yes, stop all replies' : 'Yes, go live'; note.textContent = s.live ? 'Charvis goes back to practice.' : 'Replies ' + s.sendAt + '% sure or more send themselves. The rest wait for you.'; return; }
        send({ op: 'live', on: !s.live }, note, true);
      });
    }

    /* Nothing left to read: how it is doing, going live, and what went this week. */
    function finished() {
      var s = data.state, note = node('p', 'cr-note'), e = node('div', 'cr-end'); note.setAttribute('role', 'status');
      e.appendChild(node('b', null, s.live ? 'Nothing waiting for you' : s.marked ? 'All marked' : 'No replies yet'));
      e.appendChild(node('p', null, !s.live ? (s.marked ? s.right + ' of ' + s.marked + ' right' : 'Practice ones show here as they come in') : 'Live. ' + s.sendAt + '% sure or more sends itself, the rest wait for you')); room.appendChild(e);
      if (data.owner) {
        var acts = node('div', 'cr-acts');
        Object.keys(s.asking).forEach(function (k) { acts.appendChild(btn('cr-no', data.kinds[k] + ': stop asking first', function () { send({ op: 'trust', kinds: [k] }, note, true); })); });
        acts.appendChild(onOff(note));
        room.appendChild(acts);
      }
      room.appendChild(note);
      if (!data.sent.length) return;
      room.appendChild(node('h3', 'cr-week', 'Sent this week'));
      data.sent.forEach(function (r) {
        var d = node('details', 'cr-sent'), x = node('div'), n = node('p', 'cr-note'), sm = node('summary', null, who(r)); if (r.mark === 'wrong') sm.appendChild(node('span', 'c-tag is-warn', 'Marked wrong')); d.appendChild(sm); d.appendChild(node('p', null, r.words));
        if (r.mark !== 'wrong') d.appendChild(btn('cr-no', 'This was wrong', function () { x.textContent = ''; x.appendChild(wrong('wrong', r, n)); box.dataset.typed = '1'; })); d.appendChild(x); d.appendChild(n); room.appendChild(d);
      });
    }
    load();
  }
  global.DSCHARVIS = { fill: fill };
  /* The same, as the Assistants tab's own page. */
  (global.DSCOTABS = global.DSCOTABS || {}).replies = function () { var box = document.getElementById('tab-replies'); box.textContent = ''; fill(box); };
})(window);
