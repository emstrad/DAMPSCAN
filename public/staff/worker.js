/* The surveyors' staff area (work level, such as Ronnie and Ben): only what
   they need to do their own surveys. Today (their own jobs), My hours, the +
   menu (notifications, Refresh, Sign out) and Search. No company pages, no
   Scheduling, no money; the server keeps their lists to their own jobs too
   (lib/worker-view.js). Loaded after shell.js by area.js. */
(function (global) {
  'use strict';
  var A = global.DSAREA;
  /* The pages a surveyor uses (My account their own details, hours and pay); anything else sends them to Today. */
  var PAGES = ['calendar.html', 'hours.html', 'day.html', 'todo.html', 'account.html'];

  function isWorker() {
    var r = A && A.rights;
    return Boolean(r && r.known && !r.money && !Object.keys(r.manages || {}).some(function (k) { return r.manages[k]; }));
  }

  function apply() {
    /* Scheduling is for whoever manages a brand of the survey business here (the server says so too). */
    var m = (A.rights && A.rights.manages) || {};
    if (A.rights && A.rights.known && !global.DSSURVEY.sites(global.DSSURVEY.here()).some(function (s) { return m[s]; })) document.querySelectorAll('.bottom-bar a[href*="schedule.html"]').forEach(function (n) { n.hidden = true; });
    if (!isWorker()) return;
    A.rights.worker = true;
    document.documentElement.classList.add('is-worker');
    if (PAGES.indexOf(A.page) === -1) { global.location.replace('/staff/calendar.html'); return; }
    /* Their Today is every business they work for, never one company's (an alert's ?area=bh included). */
    if (A.page === 'calendar.html' && A.area) { global.location.replace('/staff/calendar.html'); return; }
    /* The Due page is the company's list: the pointer to it goes, words and all. */
    document.querySelectorAll('a[href="/staff/due.html"]').forEach(function (a) { var t = a.nextSibling; if (t && t.nodeType === 3) t.remove(); a.remove(); });
    var bar = document.querySelector('.bottom-bar');
    if (!bar || bar.dataset.worker) return;
    bar.dataset.worker = '1';
    bar.classList.add('bb-worker');
    bar.querySelectorAll('a[href*="schedule.html"], [data-shell="companies"]').forEach(function (n) { n.remove(); });
    bar.querySelectorAll('a[href*="calendar.html"]').forEach(function (a) { a.href = '/staff/calendar.html'; });
    /* Hours and Route open in a business they work for (a surveyor for BH alone has no ATi and DampScan pages). */
    var here = global.DSSURVEY.here(), mine = (A.held || []).indexOf(here) !== -1 ? here : (A.held || [here])[0];
    var hours = document.createElement('a');
    hours.className = 'bb-item';
    hours.textContent = 'My hours';
    hours.href = '/staff/hours.html?area=' + mine;
    if (A.page === 'hours.html') hours.setAttribute('aria-current', 'page');
    bar.insertBefore(hours, bar.querySelector('.bb-plus'));
    /* Route, after the +: their day in order with the drives (day.html). */
    var route = document.createElement('a'); route.className = 'bb-item'; route.textContent = 'Route'; route.href = '/staff/day.html?area=' + mine;
    if (A.page === 'day.html') route.setAttribute('aria-current', 'page');
    bar.insertBefore(route, bar.querySelector('.bb-plus').nextSibling);
    if (A.page === 'day.html') {
      var h = document.querySelector('h1'); if (h) h.textContent = 'My route';
      document.title = 'My route';
    }
  }

  /* A search hit for a surveyor: no company pages, so the way to reach the
     customer (a survey handed over at short notice). */
  /* Call and Email on every search hit: whoever rang is reached in one tap. */
  function chips(c, links) {
    function chip(text, href) { var a = document.createElement('a'); a.className = 'pill'; a.textContent = text; a.href = href; links.appendChild(a); }
    if (c.phone) chip('Call', 'tel:' + String(c.phone).replace(/[^\d+]/g, ''));
    if (c.email) chip('Email', 'mailto:' + c.email);
  }
  function hit(c, box) {
    var links = document.createElement('div'); links.className = 'gs-links';
    chips(c, links);
    if (!links.children.length) return null;
    box.appendChild(links);
    return box;
  }
  global.DSWORKER = { hit: hit, chips: chips };
  if (A && A.rights && A.rights.known) apply();
  document.addEventListener('ds:me', apply);
})(window);
