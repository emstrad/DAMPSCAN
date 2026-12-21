/* Today's company filters and its Scheduling links (calendar.js calls it once). One filter per company, from
   the company list (area.js), so a company added later has its own; the companies this person holds only, and
   none for one. A survey company's own Today (calendar.html?area=bh, the owner, 20 Dec 2026) is that company
   alone: no filters, and Who's free and Book them on Scheduling stay in it. */
(function (global) {
  'use strict';
  var el = function (id) { return document.getElementById(id); };
  global.DSTODAYFILTERS = function (state, load) {
    var A = global.DSAREA || {}, S = global.DSSURVEY, own = A.area && S.own(A.area), here = S.here();
    Object.keys(A.names || {}).forEach(function (k) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'pill'; b.setAttribute('data-area-filter', k); b.textContent = A.names[k];
      el('filters').appendChild(b);
    });
    if (own) { state.area = A.area; el('filters').hidden = true; }
    el('who-free').href = '/staff/schedule.html?area=' + here + '#free';
    el('today-sched').href = '/staff/schedule.html?area=' + here;
    document.querySelectorAll('[data-area-filter]').forEach(function (b) {
      b.addEventListener('click', function () { state.area = b.getAttribute('data-area-filter'); load(); });
    });
    global.DSUI.get('/api/admin/me').catch(function () { return null; }).then(function (me) {
      if (!me || !me.businesses) return;
      var held = me.businesses.map(function (b) { return S.of(b.slug) || b.slug; });
      /* Who's free opens Scheduling, which is for whoever manages a brand of the business shown. */
      el('who-free').hidden = !me.businesses.some(function (b) { return S.of(b.slug) === here && b.level === 'manage'; });
      document.querySelectorAll('[data-area-filter]').forEach(function (b) {
        var a = b.getAttribute('data-area-filter');
        if (a && held.indexOf(a) === -1) b.remove();
      });
      if (own || document.querySelectorAll('[data-area-filter]').length <= 2) el('filters').hidden = true;
    });
  };
})(window);
