/* Who has each customer (lib/claims.js, the owner, 29 Dec 2026): "I've got
   this" on What's next, the to-do list, today's enquiries and both customer
   cards, so Scott, Tom and their Dots never ring the same person twice. Taking
   one tells the other owner's phone. One control that redraws itself. */
(function (global) {
  'use strict';
  var U = global.DSUI;

  function words(c) { return c.mine ? 'You have this' : c.by + ' has this'; }
  /* A small tag for a row or a board card; nothing when nobody has it. */
  function tag(c) { return c ? U.node('span', 'c-tag ' + (c.mine ? 'is-good' : 'is-info'), words(c)) : null; }
  function may(site) { var R = global.DSAREA && global.DSAREA.rights; return !R || !R.known || !R.worker && (!site || Boolean(R.manages[site])); }

  /* card: {kind: 'lead' | 'job' | 'todo', id, site, name}. opts.bare leaves the tag to the row; done() after a change. */
  function control(card, claim, done, opts) {
    var box = U.node('span', 'cl');
    function draw(c, problem) {
      box.textContent = '';
      if (c && !(opts && opts.bare)) box.appendChild(tag(c));
      if (may(card.site)) {
        var other = c && !c.mine && !c.yourDot;
        var b = U.node('button', 'cl-b' + (c ? ' is-quiet' : ''), !c || c.yourDot ? 'I\u2019ve got this' : c.mine ? 'Let it go' : 'Take over');
        b.type = 'button';
        b.setAttribute('aria-label', b.textContent + (card.name ? ': ' + card.name : ''));
        b.addEventListener('click', async function () {
          if (other && !global.confirm(c.by + ' has this. Take it over?')) return;
          b.disabled = true;
          var r;
          try { r = await U.send('/api/admin/todos', { op: c && c.mine ? 'unclaim' : 'claim', kind: card.kind, id: card.id, take: Boolean(other) }); } catch (e) { r = { ok: false }; }
          var d = r.data || {};
          /* Someone got there first: say who, and show it. */
          if (!r.ok) { draw(d.claim || c, d.claim ? null : 'Not saved. Try again.'); if (d.claim && done) done(); return; }
          draw(d.claim || null);
          if (done) done();
        });
        box.appendChild(b);
      }
      if (problem) box.appendChild(U.node('small', 'cl-err', problem));
    }
    draw(claim || null);
    return box;
  }

  global.DSCLAIM = { control: control, tag: tag };
})(window);
