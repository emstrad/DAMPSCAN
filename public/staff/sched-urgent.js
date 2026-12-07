/* Needs you now on Scheduling, kept short (the owner, 7 Dec 2026: it filled up with
   weeks-old enquiries and nobody could see what mattered). Always first: a booked
   customer's ask from their page, a time picked online and a hold about to need a
   chase. A new enquiry nobody has touched, or a follow-up come due, counts only for
   its first two days; older ones fold into one line beneath, and after 14 days with
   nothing an enquiry goes cold by itself (lib/auto-cold.js). */
(function (global) {
  'use strict';
  var U = global.DSUI, DAY = 86400000;

  /* h: { day, ago, todayIso, open(row) } from schedule.js. */
  function draw(box, data, h) {
    box.textContent = '';
    var now = Date.now(), list = [], older = [];
    var recent = new Date(now - 2 * DAY).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
    data.cards.forEach(function (c) {
      if (c.stage === 'cold') return;
      /* Their own email, a form or the system writing on the card is not us in touch. */
      var touched = (c.log || []).some(function (e) { return e.dir !== 'in' && ['Website', 'Inbox', 'Their page', 'Brain'].indexOf(e.by) === -1; });
      if (c.pencil && c.pencil.by === 'Website') list.push([0, c, 'Picked ' + h.day(c.pencil.date) + ' ' + c.pencil.time + ' online: confirm it']);
      else if (c.pencil && c.pencil.until && new Date(c.pencil.until).getTime() - now < 12 * 3600000) list.push([1, c, 'Chase in ' + Math.max(1, Math.round((new Date(c.pencil.until).getTime() - now) / 3600000)) + 'h: confirm or let go']);
      else if (!touched && now - new Date(c.since).getTime() > 2 * 3600000) {
        (now - new Date(c.since).getTime() <= 2 * DAY ? list : older).push([2, c, 'Nobody in touch, ' + h.ago(c.since).replace(' ago', '') + ' waiting']);
      } else if (c.next && c.next.on <= h.todayIso()) {
        (c.next.on >= recent ? list : older).push([c.next.why === 'Follow up' ? 4 : 3, c, (c.next.why || 'Follow up') + (c.next.on < h.todayIso() ? ', due ' + h.day(c.next.on) : ', due today')]);
      }
    });
    /* Booked customers who asked something on their page: first, and they open the job card. */
    (data.asks || []).forEach(function (a) {
      list.push([-1, { name: a.name, postcode: a.postcode, jobId: a.id }, a.ask.what === 'rebook' ? 'Wants to book again: ' + h.day(a.ask.date) + ' ' + a.ask.time : a.ask.what === 'move' ? 'Asked to move to ' + h.day(a.ask.date) + ' ' + a.ask.time : 'Messaged: "' + a.ask.text + '"']);
    });
    box.hidden = !list.length && !older.length;
    if (box.hidden) return;
    var row = function (u) {
      var b = U.node('button', 'sched-urgent-row'); b.type = 'button';
      b.appendChild(U.node('b', null, (u[1].name || 'No name') + (u[1].postcode ? ', ' + u[1].postcode : '')));
      b.appendChild(U.node('span', null, u[2]));
      b.addEventListener('click', function () { h.open(u[1]); });
      return b;
    };
    box.appendChild(U.node('h2', null, list.length ? 'Needs you now (' + list.length + ')' : 'Needs you now'));
    if (!list.length) box.appendChild(U.node('p', 'panel-note', 'Nothing new.'));
    list.sort(function (a, b) { return a[0] - b[0]; }).forEach(function (u) { box.appendChild(row(u)); });
    if (older.length) {
      var fold = U.node('details', 'sched-urgent-older');
      fold.appendChild(U.node('summary', null, 'Older, still to chase (' + older.length + ')'));
      older.sort(function (a, b) { return new Date(b[1].since) - new Date(a[1].since); }).forEach(function (u) { fold.appendChild(row(u)); });
      box.appendChild(fold);
    }
  }

  global.DSURGENT = { draw: draw };
})(window);
