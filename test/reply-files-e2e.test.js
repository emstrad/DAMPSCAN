/**
 * The files a customer sent, beside Charvis's reply as an owner reads it, at
 * phone size on the dashboard (public/staff/reply-evidence.js, the owner,
 * 31 Dec 2026): opened or not, the page that matches, and the try before.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'e2e-secret-long-enough-xxxxxxxxxxxxxxxx', IP_SALT: 'e2e-salt-long-enough' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }
const admin = (await import('../api/admin/[action].js')).default;
const { signSession, COOKIE_NAME } = await import('../lib/session.js');
const root = new URL('../public', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const RESET = "truncate checked_replies, claims, jobs, leads, todos, notifications, sms_outbox, audit, people, grants restart identity cascade; update dot_controls set value = '{\"live\": false, \"asking\": {}}' where key = 'replies'";
let server, base, browser;
const add = (live, status, words, why = '[]') => pool.query(`insert into checked_replies (site, lead_id, live, to_email, words, their_words, we_sent, verdict, checks, status, sent_at) values ('ati-london', 1, $1, 'k@x.com', $2, 'How much is it?', $3, 'ask', $4::jsonb, $5, case when $5 = 'sent' then now() end)`, [live, words, live ? null : 'It is £295.', why, status]);

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query(RESET);
  await pool.query("insert into leads (site, stage, first_name, email, phone, postcode, session_id) values ('ati-london', 'complete', 'Kim Lee', 'k@x.com', '07700900123', 'SE3 7AA', gen_random_uuid())");
  await add(false, 'practice', 'First try');
  await pool.query("update checked_replies set mark = 'wrong', mark_kinds = '{files}', mark_note = 'Open the report'");
  await add(false, 'practice', 'Second try');
  await pool.query("update checked_replies set first_try = 1, evidence = $1::jsonb where words = 'Second try'", [JSON.stringify([
    { name: 'Their survey.pdf', path: 'leads/a.pdf', opened: true, shows: 'High readings in the utility room', pages: [{ page: 40, quote: 'high readings', found: true }] },
    { name: 'IMG_1.png', opened: false, shows: 'Would not open', pages: [] }])]);
  if (!chromium) return;
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    req.query = Object.fromEntries(u.searchParams);
    if (u.pathname.startsWith('/api/admin/')) { req.query.action = u.pathname.split('/')[3]; return admin(req, res); }
    if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    try { const body = await readFile(join(root, decodeURIComponent(u.pathname))); res.writeHead(200, { 'content-type': TYPES[extname(u.pathname)] || 'application/octet-stream' }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); await pool.query(RESET); await pool.end(); });
const shot = (p, n) => (process.env.SHOT ? p.screenshot({ path: join(process.env.SHOT, n + '.png') }) : null);

test('the files, the page that matches and the try before are beside the reply', { skip: !chromium && 'no browser' }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-GB', timezoneId: 'Europe/London' });
  const n = Math.floor(Date.now() / 1000);
  await ctx.addCookies([{ name: COOKIE_NAME, value: signSession({ sub: 0, name: 'Owners', role: 'admin', person: false, jti: 'r', iat: n, exp: n + 3600 }), url: base }]);
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(base + '/staff/company.html?open=replies');
  const box = p.locator('.cr .rf'); await box.waitFor();
  assert.match(await box.innerText(), /1 of 2 opened/); assert.match(await box.innerText(), /matches the report/); assert.match(await box.innerText(), /Not on their card/);
  assert.match(await box.locator('a').first().getAttribute('href'), /attachment\?path=leads%2Fa\.pdf/);
  await box.locator('summary').click(); assert.match(await box.innerText(), /Open the report/);
  await box.scrollIntoViewIfNeeded(); await shot(p, 'reply-files');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
  /* What's next draws the same screen. */
  await p.goto(base + '/staff/todo.html?area=damp#replies'); await p.locator('#nu-replies .rf').waitFor();
  assert.deepEqual(errors, []);
});
