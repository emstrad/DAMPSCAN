/**
 * The survey companies' menu (the owner, 31 Dec 2026: 23 tabs down to seven): every page and panel sits under one tab,
 * old links and alerts still land on the thing they name, and nobody sees a tab that is not theirs. A real browser
 * against the real routes.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import pg from 'pg';
process.env.SESSION_SECRET = 'menu-secret-long-enough-xxxxxxxxxxxxxxx'; process.env.IP_SALT = 'menu-salt-long-enough-xxx';
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL }), q = (t, p = []) => pool.query(t, p);
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await q(t, p)).rows, queryOne: async (t, p = []) => (await q(t, p)).rows[0] || null, ping: async () => true } });
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }
const admin = (await import('../api/admin/[action].js')).default;
const { signSession, COOKIE_NAME } = await import('../lib/session.js');
const root = new URL('../public', import.meta.url).pathname, skip = { skip: !chromium && 'no browser' };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
let server, base, browser;
before(async () => {
  await q(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); await q('truncate people, grants, jobs, leads restart identity cascade');
  if (!chromium) return;
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); req.query = Object.fromEntries(u.searchParams);
    if (u.pathname.startsWith('/api/admin/')) { req.query.action = u.pathname.split('/')[3]; return admin(req, res); }
    if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    try { const body = await readFile(join(root, decodeURIComponent(u.pathname))); res.writeHead(200, { 'content-type': TYPES[extname(u.pathname)] || 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`; browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); await q('truncate people, grants restart identity cascade'); await pool.end(); });
async function page(person, width = 1280) {
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, locale: 'en-GB', timezoneId: 'Europe/London' }), now = Math.floor(Date.now() / 1000);
  const session = person ? { sub: person.id, name: person.name, role: 'work', person: true } : { sub: 0, name: 'Owners', role: 'admin', person: false };
  await ctx.addCookies([{ name: COOKIE_NAME, value: signSession({ ...session, jti: 'm' + (person ? person.id : 0), iat: now, exp: now + 3600 }), url: base }]);
  const p = await ctx.newPage(); p.setDefaultTimeout(9000); p.errors = []; p.on('pageerror', (e) => p.errors.push(`${p.url()}: ${e.message}`)); return p;
}
const menu = (p) => p.evaluate(() => { const t = (s) => [...document.querySelectorAll(s)].map((x) => x.textContent), on = (s) => (document.querySelector(s + '[aria-current]') || {}).textContent || null; return { tabs: t('.section-tab'), on: on('.section-tab'), part: on('.sub-tab'), parts: t('.sub-tab') }; });
const known = (p) => p.waitForFunction(() => window.DSAREA && window.DSAREA.rights && window.DSAREA.rights.known);
const TABS = ['Dashboard', 'Customers', 'Diary', 'Money', 'Growth', 'Assistants', 'Team'];

test('seven tabs, every part under its own, and every one opens with nothing broken', skip, async () => {
  const p = await page();
  await p.goto(`${base}/staff/company.html?area=damp`); await known(p); assert.deepEqual((await menu(p)).tabs, TABS);
  for (const tab of TABS.slice(1)) {
    await p.goto(`${base}/staff/company.html?area=damp`); await known(p); await p.locator('.section-tab', { hasText: tab }).click(); await p.waitForFunction((t) => { const c = document.querySelector('.section-tab[aria-current]'); return c && c.textContent === t; }, tab);
    for (const part of (await menu(p)).parts) {
      await p.locator('.sub-tab', { hasText: part }).first().click();
      if (part === 'Run sheet') { await p.waitForURL(/run-sheet\.html/); break; }
      await p.waitForFunction((t) => { const c = document.querySelector('.sub-tab[aria-current]'); return c && c.textContent === t; }, part);
      assert.equal((await menu(p)).on, tab, part);
    }
  }
  assert.deepEqual(p.errors, []);
});

test('old links and alerts still land on what they name', skip, async () => {
  const p = await page(null, 390);
  for (const [url, tab, part] of [['company.html?area=damp#pay', 'Money', 'Pay'], ['company.html?area=damp&view=week', 'Growth', 'Last week'], ['company.html?area=damp#leaderboard', 'Team', 'Leaderboard'], ['company.html?area=damp#nothing', 'Dashboard', null],
    ['todo.html?area=damp#replies', 'Customers', 'Next'], ['schedule.html?area=damp', 'Diary', 'Booking'], ['reports.html?area=damp', 'Customers', 'Reports'], ['records.html?area=damp', 'Growth', 'Records'],
    ['schedule.html?area=bh', 'Diary', 'Booking'], ['company.html?area=bh', 'Growth', 'Plan'], ['company.html?area=bh#payouts', 'Money', 'Payouts']]) {
    await p.goto('about:blank'); await p.goto(`${base}/staff/${url}`); await known(p); const m = await menu(p); assert.deepEqual([m.on, m.part], [tab, part], url);
    assert.ok(await p.evaluate(() => { const r = document.querySelector('.section-tab[aria-current]').getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; }), `${url}: the tab you are on is in view on a phone`);
  }
  assert.ok(!(await menu(p)).tabs.includes('Assistants'), 'the assistants are ATi and DampScan\'s');
  /* Verge keeps its own sections, and the lists that belong to no company have no company tabs. */
  await p.goto(`${base}/staff/roofing.html?area=roofing`); await known(p); assert.ok((await menu(p)).tabs.includes('Pipeline'));
  await p.goto(`${base}/staff/todo.html`); await known(p); assert.equal((await menu(p)).tabs.length, 0);
  assert.deepEqual(p.errors, []);
});

test('a manager of one brand never sees the owners\' tabs, and lands on the customers', skip, async () => {
  const id = Number((await q("insert into people (name, passcode_hash) values ('Mandy', 'x') returning id")).rows[0].id);
  await q("insert into grants (person_id, business_slug, level) values ($1, 'dampscan', 'manage')", [id]);
  const p = await page({ id, name: 'Mandy' }); await p.goto(`${base}/staff/company.html?area=damp`); await p.waitForURL(/todo\.html\?area=damp/); await known(p);
  const m = await menu(p); assert.deepEqual(m.tabs, ['Customers', 'Diary', 'Money', 'Growth', 'Team']); await p.locator('.section-tab', { hasText: 'Growth' }).click(); await known(p);
  assert.ok(!(await menu(p)).parts.some((x) => ['Plan', 'SEO', 'Last week'].includes(x)));
});

test('every staff link in the pages and scripts names a page that is there', async () => {
  const dir = new URL('../public/staff/', import.meta.url).pathname, bad = [];
  for (const f of (await readdir(dir)).filter((x) => /\.(js|html)$/.test(x))) {
    for (const m of (await readFile(dir + f, 'utf8')).matchAll(/["'(=]\/staff\/([\w-]+\.(?:html|js|css))/g)) if (!existsSync(dir + m[1])) bad.push(`${f}: ${m[1]}`);
  }
  assert.deepEqual(bad, []);
});
