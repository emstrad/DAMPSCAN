/* Growth's last tiles, from what Insights held (the owner, 31 Dec 2026: seven screens of numbers become one story): the
   average job and the last twelve months, how customers rated us, and what people ask about and where. Read after the
   page is drawn, as Google is asked too (/api/admin/insights). */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var pounds = function (p) { return '\u00a3' + Math.round((Number(p) || 0) / 100).toLocaleString('en-GB'); };
  var few = function (label, list, words) { return function (box) { box.appendChild(node('h3', 'pay-h', label)); if (!list.length) box.appendChild(node('p', 'mn-say', 'Nothing yet.')); global.DSTILES.rows(box, list.map(words)); }; };

  function year(box, d) {
    var a = d.allTime, T = global.DSTILES, c = node('div', 'chart'), m = node('div', 'chart'); c.setAttribute('role', 'img'); m.setAttribute('role', 'img');
    var count = function (n) { return U.num(n); };
    global.DSCHART(c, d.months, { key: 'enquiries', label: 'Enquiries', show: count }, { key: 'won', label: 'Jobs won', show: count }); box.appendChild(c);
    if (d.money) { global.DSCHART(m, d.months, { key: 'workPence', label: 'Work done', show: U.money }, { key: 'receivedPence', label: 'Money in', show: U.money }); box.appendChild(m); }
    var f = d.funnel, rows = [T.row('Enquiry to survey', 'Last 90 days', f.daysToJob === null ? 'None yet' : f.daysToJob + ' days'), T.row('Lost', 'Last 90 days', U.num(f.lost))];
    if (a) rows = [T.row('Total earned', 'All time, both books', pounds(a.earnedPence)), T.row('If every enquiry had booked', U.num(a.enquiries) + (a.enquiries === 1 ? ' enquiry' : ' enquiries') + (a.bookingRate != null ? ', ' + a.bookingRate + '% booked' : ''), pounds(a.everyEnquiryPence)),
      T.row('If every visitor had booked', U.num(a.visitors) + ' visitors', pounds(a.everyVisitorPence))].concat(rows);
    T.rows(box, rows);
  }
  function rated(box, r) {
    if (!r.low.length) { box.appendChild(node('p', 'mn-say', 'No low ratings in the last year.')); return; }
    global.DSTILES.rows(box, r.low.map(function (x) { return global.DSTILES.row(x.customerName || 'Not given', x.comment || 'No comment', x.stars + ' of 5', function () { global.DSPOP.open(x.id); }); }));
  }

  async function load(box) {
    var d, T = global.DSTILES; try { d = await U.get('/api/admin/insights'); } catch (e) { return; }
    var a = d.allTime, r = d.ratings, top = d.issues[0], row = T.row, small = [];
    small.push({ key: 'year', label: 'Average job', figure: a ? pounds(a.averageJobPence) : d.funnel.avgJobPence ? pounds(d.funnel.avgJobPence) : 'None yet', sub: 'And the last twelve months', fill: function (b) { year(b, d); } });
    if (r) small.push({ key: 'ratings', label: 'How customers rated us', figure: r.average === null ? 'None yet' : r.average + ' of 5', sub: r.count ? r.five + ' of ' + r.count + ' gave five' : 'The last year', tone: r.low.length ? 'todo' : '', fill: function (b) { rated(b, r); } });
    small.push({ key: 'asks', label: 'What people ask about', figure: top ? top.issue : 'None yet', sub: top ? top.count + ' enquiries' : '', fill: function (b) {
      few('Asked about', d.issues, function (x) { return row(x.issue, null, U.num(x.count)); })(b);
      few('Where they are', d.places, function (x) { return row(x.district, x.won + ' won', U.num(x.enquiries)); })(b);
      if ((d.pagesToWrite || []).length) few('Places with no page yet', d.pagesToWrite, function (x) { return row(x.district, x.site, U.num(x.enquiries)); })(b);
    } });
    T.draw(box, null, small);
  }
  global.DSYEAR = { load: load };
})(window);
