/* An enquiry's card opened over whatever page you are on (the owner, 31 Dec 2026: a name opens that person, and closing
   it leaves you where you were): Scheduling's own card and booking form, on the board's fresh copy. warm() reads the
   board ahead of the tap. Booked, or already a survey: the survey's card opens instead. */
(function (global) {
  'use strict';
  var U = global.DSUI, data = null, at = 0, asking = null, changed = null, area = null;
  function read() {
    if (!asking) asking = U.get('/api/admin/scheduling' + (area ? '?area=' + area : '')).then(function (d) { data = d; at = Date.now(); asking = null; return d; }, function (e) { asking = null; throw e; });
    return asking;
  }
  function warm() { if (Date.now() - at > 60000) read().catch(function () {}); }
  /* Said over the top pop-up, then gone. */
  function said(text, bad) {
    if (!text) return;
    var n = U.node('p', 'lp-said' + (bad ? ' is-bad' : ''), text), open = [].slice.call(document.querySelectorAll('dialog[open]')), on = open.filter(function (d) { return d.contains(document.activeElement); })[0] || open.pop() || document.body;
    n.setAttribute('role', 'status'); on.appendChild(n); setTimeout(function () { n.remove(); }, bad ? 6000 : 3500);
  }
  var find = function (kind, id) { return data && data.cards.find(function (x) { return x.kind === kind && x.id === id; }); };
  async function reload() { try { await read(); } catch (e) { said('Could not refresh the card.', true); } if (changed) changed(); }
  var opts = {
    act: async function (body, words) { var r = await U.send('/api/admin/scheduling', body); if (r.ok) await reload(); said(r.ok ? words : (r.data && r.data.error) || 'That did not save.', !r.ok); return r; },
    book: function (c, slot, fromCard) { global.DSSCHEDBOOK.open(host, c, slot, fromCard); }, reload: reload, find: find
  };
  var host = { data: function () { return data; }, reload: reload, said: said, back: function (c) { var x = find(c.kind, c.id); if (x) global.DSSCHEDCARD.open(x, opts); } };

  async function open(id, o) {
    changed = (o && o.onChange) || null;
    /* From a list of every company, that customer's own business. */
    var biz = o && o.site && global.DSSURVEY.of(o.site); if (biz && biz !== area && !(global.DSAREA && global.DSAREA.area === biz)) { area = biz; data = null; asking = null; }
    try { if (!data || Date.now() - at > 60000) await read(); if (!find('lead', id)) await read(); } catch (e) { said('Could not open their card. Try again.', true); return; }
    var c = find('lead', id); if (c) { global.DSSCHEDCARD.open(c, opts); return; }
    said('They are no longer waiting to be booked.', true); if (changed) changed();
  }
  global.DSLEADPOP = { open: open, warm: warm };
})(window);
