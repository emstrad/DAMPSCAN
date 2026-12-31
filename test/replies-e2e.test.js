/**
 * Replies to customers read and answered in a real browser at phone size (the
 * owner, 30 Dec 2026): practice marked, live switched on, one sent as it is,
 * one changed, one marked wrong after it went. Any page error fails it.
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
  await add(false, 'practice', 'Practice one');
  await add(false, 'practice', 'Practice two');
  await pool.query("update checked_replies set evidence = $1::jsonb where words = 'Practice two'", [JSON.stringify([{ name: 'Their survey.pdf', path: 'leads/a.pdf', opened: true, shows: 'High readings in the utility room', pages: [{ page: 40, quote: 'high readings', found: true }] }, { name: 'IMG_1.png', opened: false, shows: 'Would not open', pages: [] }])]);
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
const one = async (words) => (await pool.query('select * from checked_replies where words = $1 or first_words = $1', [words])).rows[0];

test('mark practice, go live, send one, change one, mark one wrong', { skip: !chromium && 'no browser' }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-GB', timezoneId: 'Europe/London' });
  const n = Math.floor(Date.now() / 1000);
  await ctx.addCookies([{ name: COOKIE_NAME, value: signSession({ sub: 0, name: 'Owners', role: 'admin', person: false, jti: 'r', iat: n, exp: n + 3600 }), url: base }]);
  const p = await ctx.newPage(); const errors = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('dialog', (d) => d.accept());
  const box = '#nu-replies', item = (t) => `${box} .re-item:has-text("${t}")`;
  await p.goto(base + '/staff/todo.html?area=damp#replies');
  await p.waitForSelector(`${box}[open] .re-item`);
  await p.click(`${item('Practice one')} button:text-is("Right")`);
  await p.waitForSelector(item('Practice one'), { state: 'detached' });
  await p.waitForSelector(`${item('Practice two')} .rf:has-text("1 of 2 opened"):has-text("matches the report"):has-text("Not on their card")`);
  await p.locator(`${item('Practice two')} .rf`).scrollIntoViewIfNeeded(); await shot(p, 'replies-files');
  await p.click(`${item('Practice two')} button:has-text("Not right")`);
  await p.click(`${item('Practice two')} label:has-text("Prices")`);
  await p.fill(`${item('Practice two')} textarea`, 'Theirs is a flat');
  await shot(p, 'replies-practice');
  await p.click(`${item('Practice two')} button:text-is("Save")`);
  await p.waitForSelector(item('Practice two'), { state: 'detached' });
  assert.equal((await one('Practice one')).mark, 'right');
  assert.deepEqual((await one('Practice two')).mark_kinds, ['price']);
  await p.click(`${box} button:has-text("Go live")`);
  await p.waitForSelector(`${box}:has-text("0 of the first 20 approved")`);

  await add(true, 'waiting', 'Live one', JSON.stringify([{ kind: 'advice', ok: false, level: 'ask', say: 'It gives a view on the cause' }]));
  await add(true, 'waiting', 'Live two'); await add(true, 'sent', 'Live three');
  await p.reload();
  await p.waitForSelector(`${box}[open] .re-item:has-text("It gives a view on the cause")`);
  await shot(p, 'replies-live');
  await p.click(`${item('Live one')} button:text-is("Send it")`);
  await p.waitForSelector(item('Live one'), { state: 'detached' });
  await p.click(`${item('Live two')} button:has-text("Change it")`);
  await p.fill(`${item('Live two')} textarea`, 'Better words');
  await p.click(`${item('Live two')} button:text-is("Send this")`);
  await p.waitForSelector(item('Live two'), { state: 'detached' });
  assert.equal((await one('Live one')).status, 'approved');
  assert.equal((await one('Live two')).words, 'Better words');
  await p.click(`${box} button:has-text("This was wrong")`);
  await p.click(`${box} label:has-text("Refunds")`);
  await p.click(`${box} button:text-is("Save")`);
  await p.click(`${box} button:has-text("Refunds: stop asking first")`);
  await p.waitForSelector(`${box} button:has-text("Refunds: stop asking first")`, { state: 'detached' });
  assert.equal((await one('Live three')).mark, 'wrong');
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
  assert.deepEqual(errors, []);
});
