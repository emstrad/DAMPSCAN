/* Visit context and interaction tracking, shared by every page on both sites.
   Loaded before book.js, which depends on DS, track() and LEAD_ENDPOINT.

   Per site values come from window.DS_CONFIG, set inline just above the script
   tag, because a static page cannot read environment variables. Everything else
   here is identical across the two sites and used to be duplicated in both home
   pages, which is how the two copies started to drift apart. */
const DS_CFG = window.DS_CONFIG || {};

const LEAD_ENDPOINT = '/api/lead';

/* The server sends the lead email through FormSubmit as the lead lands. This
   is the browser's fallback for when it could not. The address comes from
   lib/lead-email.js through the build, so changing it needs a commit. */
const NOTIFY_ENDPOINT = DS_CFG.notify || '';

/* ---------- Visit session and first-party attribution (no cookies) ----------
   One id per visit, held in sessionStorage so it dies with the tab. The partial
   and the complete post share it, which is how the two reconcile into one lead.
   Referrer and utm_* are captured on first load and kept for the whole visit, so
   an event fired later still knows where the visitor came from. */
const DS = (function visitContext(){
  const KEY = DS_CFG.sessionKey || 'site-session';
  const ATTR = DS_CFG.attrKey || 'site-attr';
  const newId = () => {
    try { return crypto.randomUUID(); } catch (e) {}
    return '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
      (c ^ Math.random() * 16 >> c / 4).toString(16));
  };
  let id = null, attr = null;
  try { id = sessionStorage.getItem(KEY); } catch (e) {}
  if (!id) {
    id = newId();
    try { sessionStorage.setItem(KEY, id); } catch (e) {}
  }
  try { attr = JSON.parse(sessionStorage.getItem(ATTR) || 'null'); } catch (e) {}
  if (!attr) {
    const utm = {};
    try {
      new URLSearchParams(location.search).forEach((v, k) => {
        if (/^(utm_|gclid$|gbraid$|wbraid$|fbclid$|ag$)/i.test(k)) utm[k.toLowerCase()] = v.slice(0, /clid$|braid$/i.test(k) ? 512 : 120);
      });
      /* Back days after an ad click: Google's own tag keeps the click id (_gcl_aw, _gcl_gb), so a
         paying customer is still told to Google Ads. Read only; nothing new is stored. */
      if (!utm.gclid && !utm.gbraid && !utm.wbraid) {
        const jar = document.cookie || '';
        const got = (name) => { const m = jar.match(new RegExp('(?:^|;\\s*)' + name + '=GCL\\.\\d+\\.([^;]+)')); return m ? decodeURIComponent(m[1]).slice(0, 512) : ''; };
        if (got('_gcl_aw')) utm.gclid = got('_gcl_aw'); else if (got('_gcl_gb')) utm.gbraid = got('_gcl_gb');
      }
    } catch (e) {}
    attr = { referrer: document.referrer || '', utm, landingPage: location.pathname + location.search };
    try { sessionStorage.setItem(ATTR, JSON.stringify(attr)); } catch (e) {}
  }
  return {
    id: id, referrer: attr.referrer, landingPage: attr.landingPage,
    /* ad_ok: they accepted advertising cookies (consent.js), so Google may be told what became of the
       click. Read each time, as they may answer, or change their mind, part way through the form. */
    get utm() {
      let ok = false;
      try { ok = localStorage.getItem('ad-choice') === 'yes'; } catch (e) {}
      return ok ? Object.assign({}, attr.utm, { ad_ok: '1' }) : attr.utm;
    }
  };
})();

/* Fire and forget. Analytics must never slow the page or surface an error. */
function track(type, detail){
  try {
    fetch('/api/event', {
      method: 'POST', keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: DS.id, type: type, detail: detail || {}, path: location.pathname,
        referrer: DS.referrer, utm: DS.utm, landingPage: DS.landingPage
      })
    }).catch(function(){});
  } catch (e) {}
}

/* Which part of the page an interaction came from. */
function placementOf(el){
  if (el.closest('.site-header')) return 'header';
  if (el.closest('.action-bar')) return 'mobile-bar';
  if (el.closest('.closing')) return 'closing';
  if (el.closest('.footer')) return 'footer';
  return 'page';
}

/* ---------- Interaction tracking (delegated, nothing added to the markup) ---------- */
/* An error in this page reaches our own log (lib/site-errors.js): the script, line and words, and
   the booking form's step, never what was typed. Three a page at most; other sites' scripts
   ("Script error.") are skipped, since they say nothing we can act on. */
(function errors(){
  let sent = 0;
  const step = () => { try { const s = JSON.parse(sessionStorage.getItem('bf-state') || 'null'); return s && s.step || null; } catch (e) { return null; } };
  const note = (message, where) => {
    if (sent >= 3 || !message || /^Script error\.?$/i.test(message)) return;
    sent += 1;
    track('page_error', { message: String(message).slice(0, 240), where: String(where || '').replace(location.origin, '').slice(0, 120), step: step() });
  };
  window.addEventListener('error', e => { if (e && e.message) note(e.message, (e.filename || '') + ':' + (e.lineno || 0)); });
  window.addEventListener('unhandledrejection', e => { const r = e && e.reason; note(r && r.message ? r.message : String(r || ''), r && r.stack ? String(r.stack).split('\n')[1] : 'promise'); });
})();

(function tracking(){
  track('page_view');
  const ad = kind => { if (window.DS_AD) window.DS_AD(kind, DS.id); };
  document.addEventListener('click', e => {
    const a = e.target.closest('a');
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (href.indexOf('tel:') === 0) { track('call_click', { placement: placementOf(a) }); ad('phoneClick'); }
    else if (href.indexOf('mailto:') === 0) { track('email_click', { placement: placementOf(a) }); ad('emailClick'); }
    else if (href === '#book') track('cta_click', { placement: placementOf(a) });
  }, true);
})();
