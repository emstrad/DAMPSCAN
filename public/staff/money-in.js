/* Money in (lib/money-in.js; the owner, 20 Nov 2026): every payment of the last 30 days by day, each opening that
   customer's card. On Money, In and out for ATi and DampScan; on What's next for a business with its own books. */
(function (global) {
  'use strict';
  var node = global.DSUI.node;
  var gbp = function (p) { var n = Math.abs(p) / 100; return (p < 0 ? '-' : '') + '\u00a3' + (n % 1 ? n.toFixed(2) : n.toLocaleString('en-GB')); };
  function draw(box, m, changed) {
    if (!m.rows.length) { box.appendChild(node('p', 'mn-say', 'Nothing in the last ' + m.days + ' days.')); return; }
    var days = [];
    m.rows.forEach(function (r) { var d = days[days.length - 1]; if (!d || d.day !== r.day) days.push(d = { day: r.day, rows: [] }); d.rows.push(r); });
    days.forEach(function (d) {
      var h = node('p', 'c-label nu-money-day');
      h.appendChild(document.createTextNode(new Date(d.day + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })));
      h.appendChild(node('span', null, gbp(d.rows.reduce(function (t, r) { return t + r.pence; }, 0)))); box.appendChild(h);
      d.rows.forEach(function (r) {
        var b = node('button', 'nu-money-row' + (r.pence < 0 ? ' is-out' : '')), l = node('span', 'nu-money-l'); b.type = 'button';
        l.appendChild(node('b', null, r.name + (r.postcode ? ', ' + String(r.postcode).split(' ')[0] : '')));
        l.appendChild(node('small', null, r.kind + ' \u00b7 ' + r.how + ' \u00b7 ' + new Date(r.at).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' })));
        b.appendChild(l); b.appendChild(node('b', 'nu-money-amt', gbp(r.pence)));
        b.addEventListener('click', function () { global.DSPOP.open(r.jobId, { onChange: changed }); });
        box.appendChild(b);
      });
    });
  }
  global.DSMONEYIN = { draw: draw, gbp: gbp };
})(window);
