/* The advertising cookie choice, on a site that runs Google Ads (scripts/ads-tag.js sets DS_ADS;
   any other site never loads this). Nothing of Google's is fetched until the visitor accepts: no
   tag, no cookie, no conversion. The answer is kept in their browser (ad-choice: yes or no), asked
   once, and changed on the privacy page (buttons marked data-ads="yes" and data-ads="no").
   visit.js reads the same answer, so a click is only ever reported back with a yes behind it. */
(function (global) {
  'use strict';
  var A = global.DS_ADS; if (!A || !A.id) return;
  var KEY = 'ad-choice', loaded = false, box = null;
  var get = function () { try { return localStorage.getItem(KEY); } catch (e) { return null; } };
  var set = function (v) { try { localStorage.setItem(KEY, v); } catch (e) {} };

  /* Somebody from an advert gets a Google number that rings the same phone; if Google gives none,
     ours stays. The form draws its own call button later, so what is added is looked at too. */
  function swap(shown, dial) {
    var words = function (n) { return String(n).split(A.phone).join(shown); };
    var each = function () {
      [].forEach.call(document.querySelectorAll('a[href="tel:' + A.tel + '"]'), function (a) {
        a.href = 'tel:' + dial;
        if (a.getAttribute('aria-label')) a.setAttribute('aria-label', words(a.getAttribute('aria-label')));
        var w = document.createTreeWalker(a, NodeFilter.SHOW_TEXT), n;
        while ((n = w.nextNode())) n.nodeValue = words(n.nodeValue);
      });
    };
    each();
    if (global.MutationObserver) new MutationObserver(each).observe(document.body, { childList: true, subtree: true });
  }

  /* One of the smaller things an advert led to (visit.js, bf-live.js): once each a visit, and only with
     a yes behind it. The visit's own random number lets Google drop a repeat. */
  global.DS_AD = function (kind, id) {
    if (!A[kind] || get() !== 'yes' || typeof global.gtag !== 'function') return;
    try { if (sessionStorage.getItem('ad-' + kind)) return; sessionStorage.setItem('ad-' + kind, '1'); } catch (e) {}
    var what = { send_to: A[kind], transport_type: 'beacon' }; if (id) what.transaction_id = kind + '-' + id;
    global.gtag('event', 'conversion', what);
  };

  function load() {
    if (loaded) return; loaded = true;
    global.dataLayer = global.dataLayer || [];
    global.gtag = function () { global.dataLayer.push(arguments); };
    /* Measuring adverts, and nothing else: no personalised ads, no Google analytics. */
    global.gtag('consent', 'default', { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'denied', analytics_storage: 'denied' });
    global.gtag('js', new Date());
    global.gtag('config', A.id);
    if (A.calls) global.gtag('config', A.calls, { phone_conversion_number: A.phone, phone_conversion_callback: swap });
    var s = document.createElement('script'); s.async = true; s.src = 'https://www.googletagmanager.com/gtag/js?id=' + encodeURIComponent(A.id);
    document.head.appendChild(s);
  }

  /* A change of mind takes Google's cookies away, and the page starts again without its tag. */
  function clear() {
    var host = location.hostname.replace(/^www\./, '');
    (document.cookie || '').split(';').forEach(function (c) {
      var name = c.split('=')[0].trim(); if (!/^_gcl/.test(name)) return;
      ['', '; domain=' + host, '; domain=.' + host].forEach(function (d) { document.cookie = name + '=; path=/; max-age=0' + d; });
    });
  }

  function show() {
    var v = get();
    [].forEach.call(document.querySelectorAll('[data-ads]'), function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-ads') === v)); });
    var line = document.getElementById('ads-now');
    if (line) line.textContent = v === 'yes' ? 'You have accepted advertising cookies.' : v === 'no' ? 'You have rejected advertising cookies.' : 'You have not chosen yet, so none are set.';
  }

  function choose(v) {
    set(v); if (box) { box.remove(); box = null; } show();
    if (v === 'yes') return load();
    clear(); if (loaded) location.reload();
  }

  function ask() {
    box = document.createElement('div'); box.className = 'ads-ask'; box.setAttribute('role', 'region'); box.setAttribute('aria-label', 'Cookie choice');
    box.innerHTML = '<p>Can we use Google Ads cookies? They only tell us which adverts lead to enquiries. <a href="/privacy">Privacy and cookies</a></p>'
      + '<div><button type="button" data-ads="no">Reject</button><button type="button" data-ads="yes">Accept</button></div>';
    document.body.appendChild(box);
  }

  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-ads]');
    if (b) choose(b.getAttribute('data-ads'));
  });
  if (get() === 'yes') load(); else if (get() !== 'no') ask();
  show();
})(window);
