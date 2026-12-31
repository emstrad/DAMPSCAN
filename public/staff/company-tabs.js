/* Company's panels, remembered in the address (#pay, #money, #bank), each one a part of the menu (survey-nav.js). Each
   panel's script registers a loader on DSCOTABS, run whenever it opens, so a panel costs nothing until it is looked at.
   Loaded after every panel's script. */
(function (global) {
  'use strict';
  var loaders = global.DSCOTABS = global.DSCOTABS || {}, panels = [].slice.call(document.querySelectorAll('main > [id^="tab-"]'));
  var has = function (t) { return panels.some(function (p) { return p.id === 'tab-' + t; }); };
  /* The first of them: the dashboard, or Growth for a company that has none. */
  var FIRST = has('overview') ? 'overview' : 'growth';
  function show(tab) {
    if (!has(tab)) tab = FIRST;
    panels.forEach(function (p) { p.hidden = p.id !== 'tab-' + tab; });
    global.DSCOPANEL = tab;
    global.history.replaceState(null, '', global.location.pathname + global.location.search + (tab === FIRST ? '' : '#' + tab));
    if (global.DSNAV) global.DSNAV.redraw();
    if (loaders[tab]) loaders[tab]();
  }
  global.DSCOSHOW = show;
  /* #week, or ?view=week as alerts and briefings link it. */
  show(global.location.hash.slice(1) || new URLSearchParams(global.location.search).get('view') || FIRST);
  global.addEventListener('hashchange', function () { var t = global.location.hash.slice(1); if (has(t) && t !== global.DSCOPANEL) show(t); });
})(window);
