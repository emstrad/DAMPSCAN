/**
 * The advertising cookie choice on the site that runs adverts (the owner, 1 Jan 2027), in a real
 * browser with a pretend Google: nothing of Google's is asked for before a yes, Reject keeps it so,
 * a yes is remembered on the next page and travels with the enquiry, the privacy page changes it
 * back, and once there is a label for calls, somebody from an advert sees the number Google gives
 * (ours if it gives none), on links drawn later too.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';

let chromium = null;
try { chromium = createRequire(import.meta.url)('playwright').chromium; } catch { /* CI installs it */ }
const root = new URL('../public', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
const CALLS = 'AW-18439115177/F9ZDCLS4qNodEKmjuthE', PHONE = 'AW-18439115177/hFJmCLe4qNodEKmjuthE', EMAIL = 'AW-18439115177/Wg2LCLq4qNodEKmjuthE', PARTIAL = 'AW-18439115177/mIENCL24qNodEKmjuthE';
const AT = { '/': '/london.html', '/estate-agents': '/hubs/ati/estate-agents.html', '/privacy': '/hubs/ati/privacy.html' };
let server, base, browser;

before(async () => {
  if (!chromium) return;
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    const p = AT[u.pathname] || u.pathname;
    try {
      const body = await readFile(join(root, p));
      res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(body);
    } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

/* A visitor, with every request to Google noted and answered by a stand-in. */
async function visitor(size = { width: 390, height: 844 }) {
  const ctx = await browser.newContext({ viewport: size, deviceScaleFactor: process.env.SHOT ? 2 : 1 });
  const google = [], errors = [];
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1[:/])/, (r) => {
    if (!/googletagmanager/.test(r.request().url())) return r.abort();
    google.push(r.request().url()); return r.fulfill({ contentType: 'text/javascript', body: 'document.cookie = "_gcl_aw=GCL.1.abc; path=/";' });
  });
  const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, google, errors, sent: () => p.evaluate(() => (window.dataLayer || []).filter((x) => x.length).map((x) => [...x])), choice: () => p.evaluate(() => localStorage.getItem('ad-choice')) };
}
const shot = (p, name) => (process.env.SHOT ? p.screenshot({ path: join(process.env.SHOT, name + '.png') }) : null);

test('nothing of Google\'s before a yes, and Reject keeps it that way', async (t) => {
  if (!chromium) return t.skip('no browser');
  const v = await visitor();
  await v.p.goto(base + '/?gclid=TEST-1'); await v.p.waitForSelector('.ads-ask');
  await shot(v.p, 'consent-phone');
  assert.deepEqual(v.google, []);
  assert.equal(await v.p.evaluate(() => typeof window.gtag), 'undefined', 'no tag, so no conversion can go either');
  const [no, yes] = await v.p.$$eval('.ads-ask button', (b) => b.map((x) => { const r = x.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), getComputedStyle(x).backgroundColor]; }));
  assert.deepEqual(no, yes, 'Accept is pushed no harder than Reject');
  assert.ok(no[1] >= 44);
  await v.p.click('.ads-ask [data-ads="no"]');
  assert.equal(await v.p.$('.ads-ask'), null);
  await v.p.goto(base + '/service-pages/ati/damp-surveys.html');
  assert.equal(await v.p.$('.ads-ask'), null, 'asked once');
  assert.deepEqual(v.google, []);
  assert.equal(await v.p.evaluate(() => DS.utm.ad_ok), undefined);
  assert.equal(await v.p.evaluate(() => DS.utm.gclid), 'TEST-1');
  assert.deepEqual(v.errors, []); await v.ctx.close();
});

test('a yes loads it, is remembered and travels with the enquiry; the privacy page takes it back', async (t) => {
  if (!chromium) return t.skip('no browser');
  const v = await visitor({ width: 1280, height: 800 });
  const long = 'G'.repeat(200);
  await v.p.goto(base + '/?gclid=' + long); await v.p.waitForSelector('.ads-ask');
  await shot(v.p, 'consent-desktop');
  await v.p.click('.ads-ask [data-ads="yes"]');
  await v.p.waitForFunction(() => document.cookie.includes('_gcl_aw'));
  assert.equal(v.google.length, 1);
  const sent = await v.sent();
  assert.deepEqual(sent[0], ['consent', 'default', { ad_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'denied', analytics_storage: 'denied' }], 'said before anything else');
  assert.deepEqual(sent.filter((x) => x[0] === 'event'), [], 'no conversion for looking');
  assert.deepEqual(await v.p.evaluate(() => [DS.utm.ad_ok, DS.utm.gclid.length]), ['1', 200], 'the click id whole');
  await v.p.goto(base + '/privacy');
  assert.match(await v.p.textContent('#ads-now'), /have accepted/);
  assert.equal(v.google.length, 2);
  await v.p.locator('#cookies').scrollIntoViewIfNeeded(); await shot(v.p, 'consent-privacy');
  await Promise.all([v.p.waitForNavigation(), v.p.click('.ads-choice [data-ads="no"]')]);
  assert.match(await v.p.textContent('#ads-now'), /have rejected/);
  assert.equal(v.google.length, 2, 'the page comes back without the tag');
  assert.ok(!(await v.p.evaluate(() => document.cookie)).includes('_gcl'), 'and its cookies are gone');
  assert.deepEqual(v.errors, []); await v.ctx.close();
});

test('calls from adverts: Google\'s number when it gives one, ours otherwise', async (t) => {
  if (!chromium) return t.skip('no browser');
  {
    const v = await visitor({ width: 1280, height: 800 });
    await v.p.goto(base + '/'); await v.p.waitForSelector('.ads-ask');
    await v.p.click('.ads-ask [data-ads="yes"]');
    const cfg = (await v.p.evaluate((id) => { const c = [...window.dataLayer].find((x) => x[0] === 'config' && x[1] === id); window.__swap = c[2].phone_conversion_callback; return c[2].phone_conversion_number; }, CALLS));
    assert.equal(cfg, '020 3355 4944');
    const all = () => v.p.$$eval('a[href^="tel:"]', (a) => a.map((x) => [x.getAttribute('href'), x.textContent.trim()]));
    assert.ok((await all()).every(([h]) => h === 'tel:+442033554944'), 'ours until Google answers');
    await v.p.evaluate(() => { window.__swap('0800 111 2222', '+448001112222'); const a = document.createElement('a'); a.href = 'tel:+442033554944'; a.textContent = 'Call 020 3355 4944'; document.body.appendChild(a); });
    await v.p.waitForFunction(() => !document.querySelector('a[href="tel:+442033554944"]'));
    const now = await all();
    assert.ok(now.length > 2 && now.every(([h]) => h === 'tel:+448001112222'));
    assert.ok(!now.some(([, w]) => w.includes('3355')), 'what they read is what they ring');
    assert.deepEqual(v.errors, []); await v.ctx.close();
  }
});

async function fillFirst(p) {
  for (const [k, v] of [['#f-name', 'Rosa Diaz'], ['#f-phone', '07700 900456'], ['#f-email', 'rosa@example.com'], ['#f-postcode', 'SE18 3NJ'], ['#f-addr1', '2 Rose Court'], ['#f-town', 'London']]) await p.fill(k, v);
}

/* Every conversion told to Google on this page, by its label; nothing is dialled, mailed or sent. */
const told = (v) => v.p.evaluate(() => [...(window.dataLayer || [])].filter((x) => x[0] === 'event').map((x) => x[2].send_to));
const quiet = (p) => p.evaluate(() => window.addEventListener('click', (e) => { if (e.target.closest('a')) e.preventDefault(); }));
const tap = (v, href) => v.p.evaluate((h) => document.querySelector(`a[href^="${h}"]`).click(), href);

test('a number or email tapped is told once, on the estate agents page too, and never without a yes', async (t) => {
  if (!chromium) return t.skip('no browser');
  for (const path of ['/', '/estate-agents']) {
    const v = await visitor({ width: 1280, height: 800 });
    await v.p.goto(base + path); await v.p.waitForSelector('.ads-ask'); await quiet(v.p);
    await tap(v, 'tel:'); await tap(v, 'mailto:');
    assert.deepEqual(await told(v), [], 'not asked yet');
    await v.p.click('.ads-ask [data-ads="no"]'); await tap(v, 'tel:');
    assert.deepEqual(await told(v), [], 'said no');
    await v.p.evaluate(() => localStorage.removeItem('ad-choice')); await v.p.reload(); await v.p.waitForSelector('.ads-ask'); await quiet(v.p);
    await v.p.click('.ads-ask [data-ads="yes"]');
    await tap(v, 'tel:'); await tap(v, 'tel:'); await tap(v, 'mailto:');
    assert.deepEqual(await told(v), [PHONE, EMAIL], path);
    assert.deepEqual(v.errors, []); await v.ctx.close();
  }
});

test('a form left after the contact details is told once; one never started is not', async (t) => {
  if (!chromium) return t.skip('no browser');
  const v = await visitor({ width: 1280, height: 800 });
  await v.p.goto(base + '/'); await v.p.waitForSelector('.ads-ask'); await v.p.click('.ads-ask [data-ads="yes"]');
  const leave = () => v.p.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  await leave(); assert.deepEqual(await told(v), [], 'nothing typed');
  await fillFirst(v.p); await v.p.click('#ht-next');
  await v.p.waitForFunction(() => document.querySelector('.ht-tile'));
  assert.deepEqual(await told(v), [], 'still going');
  await leave(); await leave();
  assert.deepEqual(await told(v), [PARTIAL]);
  assert.deepEqual(v.errors, []); await v.ctx.close();
});
