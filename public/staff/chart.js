/* Two figures a month side by side, as bars: Insights (Verge and CoolRight) and Growth's twelve months. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  /* Two series side by side per month, each scaled to its own largest value
     so a count and a sum of money can share one chart. */
  function chart(mount, months, a, b) {
    mount.textContent = '';
    var maxA = Math.max.apply(null, months.map(function (m) { return m[a.key]; })) || 1;
    var maxB = Math.max.apply(null, months.map(function (m) { return m[b.key]; })) || 1;
    var title = U.node('div', 'chart-title');
    [[a, 'bar-a'], [b, 'bar-b']].forEach(function (s) {
      var key = U.node('span', 'chart-key');
      key.appendChild(U.node('i', s[1]));
      key.appendChild(document.createTextNode(s[0].label));
      title.appendChild(key);
    });
    mount.appendChild(title);
    var bars = U.node('div', 'chart-bars');
    var labels = U.node('div', 'chart-labels');
    var said = [];
    months.forEach(function (m) {
      var col = U.node('div', 'chart-col');
      var name = new Date(m.month + '-15T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
      [[a, maxA, 'bar-a'], [b, maxB, 'bar-b']].forEach(function (s) {
        var bar = U.node('span', s[2]);
        bar.style.height = Math.round((m[s[0].key] / s[1]) * 100) + '%';
        bar.title = name + ': ' + s[0].label + ' ' + s[0].show(m[s[0].key]);
        col.appendChild(bar);
      });
      bars.appendChild(col);
      labels.appendChild(U.node('span', null, name));
      said.push(name + ' ' + a.show(m[a.key]) + ' and ' + b.show(m[b.key]));
    });
    mount.setAttribute('aria-label', a.label + ' and ' + b.label + ' by month: ' + said.join('; '));
    mount.appendChild(bars);
    mount.appendChild(labels);
  }
  global.DSCHART = chart;
})(window);
