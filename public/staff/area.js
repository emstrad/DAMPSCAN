/* The staff site's two levels of navigation.

   Across the top: Today (the calendar, with everything due and the to-do
   list), then the companies, ATi & DampScan, Verge Roofing and CoolRight,
   then the Settings cog. Underneath, once a company is chosen: its own
   sections, the survey companies' from survey-nav.js, the trades' from here,
   which differ because the businesses work differently.
   Every company page shows only the chosen company's data. On a phone the
   top row becomes a bar along the bottom (shell.js draws it).

   The company comes from ?area= in the address, then from the last one used
   on this device, then the first the signed in person holds. A person sees
   only the companies their grants cover; the shared owners' code and an
   admin see all three.

   Loaded straight after ui.js on every staff page and before the page's own
   script, so the navigation and the brand pills are right before anything
   loads, and DSUI.get adds the company to every request that takes one. */
(function (global) {
  'use strict';

  /* Every survey brand and business (lib/survey-brands.js): a company added there gets its staff area here. */
  /* brand-kit:start (scripts/brand-kit.js writes this from lib/survey-brands.js) */
  var REGISTRY = {"brands":{"dampscan":{"name":"DampScan","short":"DampScan","label":"Kent","business":"damp"},"ati-london":{"name":"ATi Damp Survey","short":"ATi","label":"London","business":"damp"},"bh":{"name":"BH Damp Survey","short":"BH","label":"Bournemouth","business":"bh"}},"businesses":{"damp":{"name":"ATi & DampScan","sites":["dampscan","ati-london"],"main":true,"origin":"https://dampscan.co.uk","logo":null,"recruits":false,"payouts":false},"bh":{"name":"BH Damp Survey","sites":["bh"],"main":false,"origin":"https://bhdampsurvey.co.uk","logo":{"word":["BH"," Damp"]},"recruits":true,"payouts":true}}};
/* brand-kit:end */
  var BRANDS = REGISTRY.brands, BUSINESSES = REGISTRY.businesses;
  var OWN = Object.keys(BUSINESSES).filter(function (k) { return !BUSINESSES[k].main; });
  var AREAS = {
    damp: {
      name: 'ATi & DampScan', sites: ['dampscan', 'ati-london'], books: 'damp', survey: true
    },
    roofing: {
      name: 'Verge Roofing', sites: ['roofing'], books: 'roofing',
      tabs: [['Pipeline', 'roofing.html'], ['Week', 'week.html'], ['Leads', 'dashboard.html'], ['Quotes and jobs', 'quoted.html'], ['Insights', 'insights.html']]
    },
    ac: {
      name: 'CoolRight', sites: ['ac'], books: 'ac',
      tabs: [['Installs', 'coolright.html'], ['Services', 'service.html'], ['Leads', 'dashboard.html'], ['Quotes and jobs', 'quoted.html'], ['Insights', 'insights.html']]
    },
  };
  /* Each survey company with its own books (BH Damp Survey first, the owner, 20 Dec 2026): the same menu
     (survey-nav.js), its own business and books. */
  OWN.forEach(function (k) { AREAS[k] = { name: BUSINESSES[k].name, sites: BUSINESSES[k].sites.slice(), books: k, survey: true }; });
  var ORDER = ['damp'].concat(OWN, ['roofing', 'ac']);
  /* Which survey business a brand is in, and the one this page is open in (ATi and DampScan when none):
     every link to a survey, an enquiry or Scheduling goes to its own business. */
  global.DSSURVEY = {
    of: function (site) { return BRANDS[site] ? BRANDS[site].business : null; },
    here: function () { var a = global.DSAREA && global.DSAREA.area; return OWN.indexOf(a) !== -1 ? a : 'damp'; },
    is: function (area) { return area === 'damp' || OWN.indexOf(area) !== -1; },
    /* A business with its own books beside the main one. */
    own: function (area) { return OWN.indexOf(area) !== -1; },
    sites: function (business) { return BUSINESSES[business] ? BUSINESSES[business].sites.slice() : []; },
    all: function () { return Object.keys(BRANDS); },
    name: function (site) { return BRANDS[site] ? BRANDS[site].name : ''; },
    short: function (site) { return BRANDS[site] ? BRANDS[site].short : ''; },
    label: function (site) { return BRANDS[site] ? BRANDS[site].label : ''; },
    businessName: function (business) { return BUSINESSES[business] ? BUSINESSES[business].name : ''; },
    /* { site: its short name } and the like, with the trades' own added where a page lists them too. */
    map: function (field, extra) { var o = {}; Object.keys(BRANDS).forEach(function (s) { o[s] = BRANDS[s][field]; }); Object.keys(extra || {}).forEach(function (k) { o[k] = extra[k]; }); return o; },
    /* [site, short] for the brands of the business this page is open in, for a brand picker. */
    picker: function () { return this.sites(this.here()).map(function (s) { return [s, BRANDS[s].short]; }); },
    brands: BRANDS,
    businesses: BUSINESSES
  };
  var KEY = 'ds_staff_area';
  var CALENDAR = 'calendar.html';
  var TODO = 'todo.html';
  var SETTINGS = 'settings.html';
  /* Pages every company has but which are not section tabs: Due and the
     to-do list now live in Today and keep working for old links and alerts. */
  var EXTRA = ['due.html', TODO];
  /* Pages a company keeps reachable without a tab: the old pipeline, which Verge's and CoolRight's new boards
     replaced, stays for anyone with it bookmarked; a survey company's own Today. */
  var ALSO = { roofing: ['pipeline.html'], ac: ['pipeline.html'] };
  OWN.forEach(function (k) { ALSO[k] = [CALENDAR]; });

  function stored() { try { return global.localStorage.getItem(KEY); } catch (e) { return null; } }
  function remember(a) { try { global.localStorage.setItem(KEY, a); } catch (e) {} }

  var page = global.location.pathname.split('/').pop() || CALENDAR;
  var fromUrl = new URLSearchParams(global.location.search).get('area');
  /* Today and Settings belong to no one company: they show them all. The
     to-do list is both: under a company it is that company's list, and with
     no company in the address it is everything. */
  /* A survey company with its own books has a Today of its own (calendar.html?area=bh, the owner, 20 Dec 2026):
     its diary only, in its own look, everything tapped there staying in it. */
  /* Recruits and the team, and a person's own My account, belong to every company (the owner, 21 Dec 2026). */
  var overall = (page === CALENDAR && OWN.indexOf(fromUrl) === -1) || page === SETTINGS || (page === TODO && !AREAS[fromUrl]) || (page === 'recruits.html' && !(AREAS[fromUrl] && AREAS[fromUrl].survey)) || page === 'account.html';
  var area = AREAS[fromUrl] ? fromUrl : (AREAS[stored()] ? stored() : 'damp');
  if (!overall) remember(area);

  function href(a, file) { return '/staff/' + file + '?area=' + a; }
  /* Today for the business you are in: a survey company's own, else every company's. */
  /* A surveyor's Today is always every business they work for, their own surveys only (worker.js). */
  function todayHref() { return '/staff/' + CALENDAR + (!overall && OWN.indexOf(area) !== -1 && !(rights.known && !Object.keys(rights.manages).length) ? '?area=' + area : ''); }
  /* Whoever owns a business: the owners' code, or a manager of every brand in it (lib/survey-brands.js). */
  function owns(a) { return Boolean(rights.known && (rights.money || AREAS[a].sites.every(function (x) { return rights.manages[x]; }))); }
  /* A survey company opens on its dashboard for its owners, and on its customers for anyone else. */
  function first(a) { return !AREAS[a].survey ? AREAS[a].tabs[0][1] : a === 'damp' && (!rights.known || owns(a)) ? 'company.html' : TODO; }
  function hasPage(a, file) { return EXTRA.indexOf(file) !== -1 || (ALSO[a] || []).indexOf(file) !== -1 || (AREAS[a].survey ? global.DSNAV.files(OWN.indexOf(a) !== -1).indexOf(file) !== -1 : AREAS[a].tabs.some(function (t) { return t[1] === file; })); }

  /* A page this company does not have, such as Jobs under Verge, goes to the
     company's first section rather than showing another business's screen. */
  if (!overall && !hasPage(area, page)) { global.location.replace(href(area, first(area))); return; }

  var root = document.documentElement;
  if (!overall) root.setAttribute('data-area', area);

  function link(text, to, current, cls) {
    var a = document.createElement('a');
    a.href = to;
    a.textContent = text;
    if (cls) a.className = cls;
    if (current) a.setAttribute('aria-current', 'page');
    return a;
  }

  /* The top bar: Today, one link per company, Money and the Settings cog. */
  function drawCompanies(allowed) {
    var nav = document.querySelector('nav.tabs');
    if (!nav) return;
    nav.textContent = '';
    nav.setAttribute('aria-label', 'Main');
    nav.appendChild(link('Today', todayHref(), page === CALENDAR || page === 'due.html' || (page === TODO && overall), 'co-tab co-tab--today'));
    allowed.forEach(function (a) {
      nav.appendChild(link(AREAS[a].name, href(a, first(a)), !overall && a === area && (AREAS[a].survey || EXTRA.indexOf(page) === -1), 'co-tab co-tab--' + a));
    });
    /* Settings is drawn once /api/admin/me says this person may have it, so somebody who only works on a
       business never sees it, not even for a moment. */
    if (rights.settings) {
      var cog = link('\u2699', '/staff/' + SETTINGS, page === SETTINGS, 'co-tab co-tab--settings');
      cog.setAttribute('aria-label', 'Settings');
      cog.title = 'Settings';
      nav.appendChild(cog);
    }
    held = allowed;
  }
  var held = ORDER;
  var rights = { money: false, settings: false, manages: {} };

  /* The row under it: the chosen company's own sections. */
  function drawSections() {
    if (overall || page === 'due.html') return;
    if (AREAS[area].survey) {
      var own = OWN.indexOf(area) !== -1;
      global.DSNAV.draw({ area: area, own: own, pays: own && BUSINESSES[area].payouts, page: page, name: AREAS[area].name, known: rights.known, owner: owns(area), manage: AREAS[area].sites.some(function (x) { return rights.manages[x]; }) });
      return;
    }
    if (page === TODO) return;
    var header = document.querySelector('header.top');
    if (!header) return;
    var old = document.querySelector('nav.section-tabs');
    if (old) old.remove();
    var bar = document.createElement('nav');
    bar.className = 'section-tabs';
    bar.setAttribute('aria-label', AREAS[area].name + ' sections');
    AREAS[area].tabs.forEach(function (t) {
      bar.appendChild(link(t[0], href(area, t[1]), t[1] === page, 'section-tab'));
    });
    header.parentNode.insertBefore(bar, header.nextSibling);
    /* On a phone the row scrolls: bring the one you are on into view. */
    var cur = bar.querySelector('[aria-current]');
    if (cur && cur.offsetLeft + cur.offsetWidth > bar.clientWidth) bar.scrollLeft = cur.offsetLeft - 24;
  }

  /* The header lockup is the business you are working in. The damp area keeps
     the hostname's DampScan or ATi mark; the other two wear their own. */
  function drawLogo() {
    if (area === 'damp') return;
    if (OWN.indexOf(area) !== -1) { ownLogo(area); return; }
    var logos = document.querySelectorAll('header.top > a.logo');
    if (!logos.length) return;
    var a = document.createElement('a');
    a.href = area === 'roofing' ? 'https://vergeroofing.com/' : 'https://coolright.co.uk/';
    a.className = 'logo logo--' + area;
    a.setAttribute('aria-label', AREAS[area].name + ' website');
    if (area === 'roofing') {
      var img = document.createElement('img');
      img.src = '/assets/verge-logo.png'; img.alt = ''; img.width = 103; img.height = 32;
      a.appendChild(img);
    } else {
      var word = document.createElement('span');
      word.className = 'logo-word';
      word.appendChild(document.createTextNode('Cool'));
      var right = document.createElement('span');
      right.className = 'scan';
      right.textContent = 'Right';
      word.appendChild(right);
      a.appendChild(word);
    }
    logos[0].parentNode.insertBefore(a, logos[0]);
    logos.forEach(function (l) { l.remove(); });
    document.title = document.title.replace(/DampScan|ATi Damp Survey/, AREAS[area].name);
  }

  /* A survey company's own lockup, from its registry logo: its mark, then its word with the first part lit. */
  function ownLogo(k) {
    var logos = document.querySelectorAll('header.top > a.logo');
    var b = BUSINESSES[k], logo = b.logo || { word: [b.name, ''] };
    if (!logos.length) return;
    var a = document.createElement('a');
    a.href = b.origin + '/';
    a.className = 'logo logo--' + k;
    a.setAttribute('aria-label', b.name + ' website');
    if (logo.img) {
      var img = document.createElement('img');
      img.src = logo.img; img.alt = ''; img.width = 32; img.height = 32;
      a.appendChild(img);
    }
    var word = document.createElement('span');
    word.className = 'logo-word';
    var lit = document.createElement('span'); lit.className = 'scan'; lit.textContent = logo.word[0];
    word.appendChild(lit);
    word.appendChild(document.createTextNode(logo.word[1] || ''));
    a.appendChild(word);
    logos[0].parentNode.insertBefore(a, logos[0]);
    logos.forEach(function (l) { l.remove(); });
    document.title = document.title.replace(/DampScan|ATi Damp Survey/, b.name);
  }

  /* Brand pills outside the area come off the page. An area of one brand has
     no use for brand pills at all, so the row goes. */
  function trimPills() {
    var sites = AREAS[area].sites;
    document.querySelectorAll('[data-site]').forEach(function (pill) {
      var s = pill.getAttribute('data-site');
      if (s && sites.indexOf(s) === -1) pill.remove();
      else if (!s && sites.length > 1) pill.textContent = 'Both brands';
    });
    if (sites.length === 1) {
      document.querySelectorAll('[data-site]').forEach(function (pill) {
        var row = pill.closest('.pills, [role="group"]');
        if (row) row.hidden = true; else pill.remove();
      });
    }
  }

  /* Which companies this person holds, once /api/admin/me says. Until then
     the top bar shows all three, which is what most people with access see. */
  async function trimCompanies() {
    var me;
    try { me = await global.DSUI.get('/api/admin/me'); } catch (e) { return; }
    var held = {};
    (me.businesses || []).forEach(function (b) { held[b.slug] = true; });
    rights = { known: true, money: Boolean(me.isAdmin), manages: {} };
    (me.businesses || []).forEach(function (b) { if (me.isAdmin || b.level === 'manage') rights.manages[b.slug] = true; });
    rights.settings = Boolean(me.isAdmin) || Object.keys(rights.manages).length > 0;
    global.DSAREA.rights = rights;
    var allowed = ORDER.filter(function (a) { return AREAS[a].sites.some(function (s) { return held[s]; }); });
    if (!allowed.length) return;
    if (!overall && allowed.indexOf(area) === -1) { remember(allowed[0]); global.location.replace(href(allowed[0], first(allowed[0]))); return; }
    /* The dashboard is the owners': a manager of one brand lands on the customers. */
    if (area === 'damp' && page === 'company.html' && !owns('damp') && Object.keys(rights.manages).length) { global.location.replace(href('damp', TODO)); return; }
    drawCompanies(allowed);
    drawSections();
    global.DSAREA.held = allowed.slice();
    global.DSAREA.me = me;
    document.dispatchEvent(new CustomEvent('ds:me', { detail: me }));
  }

  drawCompanies(ORDER);
  drawSections();
  if (!overall) { drawLogo(); trimPills(); }
  trimCompanies();

  /* Phone notifications and the shared shell (search, the + button, the
     phone's bottom bar and the page-view count): their own files, loaded
     after the page so neither holds it up. */
  ['/staff/push.js', '/staff/shell.js', '/staff/app-fit.js', '/staff/worker.js'].forEach(function (src) {
    var tag = document.createElement('script');
    tag.src = src;
    /* In order: worker.js reshapes the bar shell.js has just built. */
    tag.async = false;
    document.head.appendChild(tag);
  });

  global.DSAREA = {
    area: overall ? null : area,
    name: overall ? 'All companies' : AREAS[area].name,
    sites: overall ? [] : AREAS[area].sites.slice(),
    books: overall ? null : AREAS[area].books,
    page: page,
    held: ORDER.slice(),
    names: ORDER.reduce(function (o, k) { o[k] = AREAS[k].name; return o; }, {}),
    first: first,
    today: todayHref,
    /* The routes that narrow by company. The calendar asks for every company
       the person holds, so nothing is added to its requests. */
    scoped: overall ? /(?!)/ : /^\/api\/admin\/(leads|summary|due|clients|jobs|quoted|contracts|calendar|insights|surveys|roofing|coolright|scheduling|texts|hours|pay|payouts|company|todos|rates)\b/
  };
})(window);
