/**
 * Company's SEO tab in a real browser at phone size (the owner, 30 Dec 2026):
 * a yes, a no, a result kept, the lists opened, BH's own tab, and the phone
 * rules with everything open. Any page error fails it.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import pg from 'pg';

Object.assign(process.env, { SESSION_SECRET: 'e2e-secret-long-enough-xxxxxxxxxxxxxxxx', IP_SALT: 'e2e-salt-long-enough' });
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan', max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }
const admin = (await import('../api/admin/[action].js')).default;
const { signSession, COOKIE_NAME } = await import('../lib/session.js');
const root = new URL('../public', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const RESET = 'truncate seo_sites, seo_pages, seo_changes, notifications, audit restart identity cascade';
let server, base, browser;
const status = async (t) => (await pool.query('select status from seo_changes where title = $1', [t])).rows[0].status;

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query(RESET);
  const page = (path, seen, clicks) => ({ path, seen, clicks, words: [{ q: 'damp survey havering', seen: 120, clicks: 1, position: 13.4 }, { q: 'damp surveyor near romford and hornchurch', seen: 40, clicks: 0, position: 17 }] });
  const data = { now: { seen: 15400, clicks: 151, position: 29.1 }, before: { seen: 8470, clicks: 124, position: 25.9 }, near: [page('/damp-survey/havering', 393, 4), page('/damp-proofing/kensington-and-chelsea', 210, 2)], unclicked: [page('/services/damp-surveys', 90, 0)], sitemap: 'ok' };
  for (const [s, d] of [['ati-london', data], ['dampscan', { ...data, near: [], unclicked: [], pagesShut: true }]]) await pool.query('insert into seo_sites (site, at, data) values ($1, now(), $2)', [s, JSON.stringify(d)]);
  await pool.query(`insert into seo_pages (site, path, listed, state, checked_at) values ('ati-london', '/', true, 'Submitted and indexed', now()), ('ati-london', '/damp-survey/hillingdon', false, 'Crawled - currently not indexed', now()), ('ati-london', '/pricing', null, null, null)`);
  const result = { before: { clicks: 1, seen: 100, position: 14, enquiries: 0 }, after: { clicks: 6, seen: 160, position: 8, enquiries: 2 }, siteBefore: {}, siteAfter: {}, verdict: 'better' };
  const add = (path, title, st, extra = [null, null]) => pool.query('insert into seo_changes (site, path, title, what, why, status, by_name, live_on, result, measured_at) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, case when $9::jsonb is not null then now() end)',
    ['ati-london', path, title, 'Old title: Damp survey Havering\nNew title: Damp survey in Havering and Romford, report next day', 'Seen 393 times in four weeks at position 13, clicked 4 times', st, 'Charvis', extra[0], extra[1]]);
  await add('/damp-survey/havering', 'A clearer title for Havering', 'proposed'); await add('/damp-survey/merton', 'More on Merton', 'proposed');
  await add('/damp-survey/brent', 'Brent answers', 'live', ['2026-11-01', JSON.stringify(result)]); await add('/damp-survey/sutton', 'Sutton words', 'live', ['2026-12-20', null]);
  if (!chromium) return;
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    req.query = Object.fromEntries(u.searchParams);
    if (/^\/api\/admin\/(seo|me|pay)$/.test(u.pathname)) { req.query.action = u.pathname.split('/')[3]; return admin(req, res); }
    if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    try { const body = await readFile(join(root, decodeURIComponent(u.pathname))); res.writeHead(200, { 'content-type': TYPES[extname(u.pathname)] || 'application/octet-stream' }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); await pool.query(RESET); await pool.end(); });
const shot = (p, n) => (process.env.SHOT ? p.screenshot({ path: join(process.env.SHOT, n + '.png'), fullPage: false }) : null);

test('yes, no, keep, and what each site shows', { skip: !chromium && 'no browser' }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, colorScheme: 'dark', locale: 'en-GB', timezoneId: 'Europe/London' });
  const n = Math.floor(Date.now() / 1000);
  await ctx.addCookies([{ name: COOKIE_NAME, value: signSession({ sub: 0, name: 'Owners', role: 'admin', person: false, jti: 'r', iat: n, exp: n + 3600 }), url: base }]);
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.stack));
  const item = (t) => `#tab-seo .seo-change:has-text("${t}")`;
  await p.goto(base + '/staff/company.html?area=damp#seo');
  await p.waitForSelector(item('A clearer title'));
  await shot(p, 'seo-1');
  await p.click(`${item('A clearer title')} summary`);
  await p.waitForSelector(`${item('A clearer title')} >> text=New title: Damp survey in Havering`);
  await p.click(`${item('A clearer title')} button:text-is("Yes, do it")`);
  await p.waitForSelector('#tab-seo .seo-fold:has-text("Under way") .c-tag:text-is("2")');
  await p.click(`${item('More on Merton')} button:text-is("No")`);
  await p.waitForSelector('#tab-seo h2:text-is("Yes or no?")', { state: 'detached' });
  await p.waitForSelector(`${item('Brent answers')} >> text=It worked`);
  await shot(p, 'seo-2');
  await p.click(`${item('Brent answers')} button:text-is("Keep it")`);
  await p.waitForSelector('#tab-seo h2:text-is("Keep or undo?")', { state: 'detached' });
  assert.deepEqual([await status('A clearer title for Havering'), await status('More on Merton'), await status('Brent answers')], ['approved', 'declined', 'kept']);
  for (const f of await p.$$('#tab-seo details.seo-fold > summary')) await f.click();
  const text = await p.innerText('#tab-seo');
  for (const want of ['15,400', '1 of 2', '1 still to check', 'Google read it and left it out', 'damp survey havering · position 13, seen 120', 'Live, result on 21 Jan', 'Full access']) assert.ok(text.includes(want), `${want} in\n${text}`);
  await p.evaluate(() => document.querySelector('#tab-seo .seo-fold').scrollIntoView());
  await shot(p, 'seo-3');
  assert.deepEqual(await p.evaluate(() => [...document.querySelectorAll('#tab-seo button, #tab-seo a, #tab-seo summary')].filter((e) => e.offsetHeight && e.offsetHeight < 44).map((e) => e.textContent)), [], 'taps');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
  await p.goto(base + '/staff/company.html?area=bh#seo');
  await p.waitForSelector('#tab-seo >> text=First figures within the hour.');
  assert.ok(!(await p.innerText('#tab-seo')).includes('ATi'), "BH's own only");
  assert.deepEqual(errors, []);
});
