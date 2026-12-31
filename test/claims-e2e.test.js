/**
 * "I've got this" clicked in a real browser at phone size against the real
 * routes (the owner, 29 Dec 2026): today's enquiries, What's next, the
 * Scheduling card, the survey's card and the to-do list, and somebody else
 * having it asked before it is taken over. Any page error fails it.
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
let server, base, browser, tomId;
const RESET = 'truncate claims, jobs, leads, todos, notifications, sms_outbox, audit, people, grants restart identity cascade';

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query(RESET);
  tomId = Number((await pool.query("insert into people (name, passcode_hash, surveyor_key) values ('Tom M', 'x', 'tom') returning id")).rows[0].id);
  await pool.query("insert into grants (person_id, business_slug, level) values ($1, 'dampscan', 'manage'), ($1, 'ati-london', 'manage')", [tomId]);
  await pool.query(`insert into leads (site, stage, first_name, email, phone, postcode, session_id, created_at) values
    ('dampscan', 'complete', 'Kim Lee', 'k@x.com', '07700900123', 'BR6 0AA', gen_random_uuid(), now() - interval '3 hours'), ('ati-london', 'complete', 'Joe Ash', 'j@x.com', '07700900124', 'SE3 7AA', gen_random_uuid(), now() - interval '1 hour')`);
  await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, customer_phone, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('dampscan', 'booked', 'Alex Krut', 'CT11 9LS', '07700900125', 'full-house', 29500, 'ben', 13000, false, 2000, 1500, 'scott', 'tom', 'ben')`);
  await pool.query("insert into todos (site, text) values ('dampscan', 'Order meters')");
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

async function page(who) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-GB', timezoneId: 'Europe/London' });
  const n = Math.floor(Date.now() / 1000);
  const s = who === 'tom' ? { sub: tomId, name: 'Tom M', person: true } : { sub: 0, name: 'Owners', role: 'admin', person: false };
  await ctx.addCookies([{ name: COOKIE_NAME, value: signSession({ ...s, jti: 'c' + who, iat: n, exp: n + 3600 }), url: base }]);
  const p = await ctx.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message));
  return p;
}
const has = async (name) => ((await pool.query('select c.by_name from claims c left join leads l on l.id = c.lead_id left join jobs j on j.id = c.job_id left join todos t on t.id = c.todo_id where coalesce(l.first_name, j.customer_name, t.text) = $1', [name])).rows[0] || {}).by_name;
const shot = (p, n) => (process.env.SHOT ? p.screenshot({ path: join(process.env.SHOT, n + '.png'), fullPage: false }) : null);

test('Scott takes Kim from today\'s enquiries; Tom sees who has her everywhere, and is asked before taking her over', { skip: !chromium && 'no browser' }, async () => {
  const s = await page('scott');
  await s.goto(base + '/staff/todo.html?area=damp#today');
  await s.waitForSelector('#nu-today[open] .nu-item');
  await shot(s, 'claims-today');
  assert.match(await s.innerText('#nu-today'), /2 waiting/);
  await s.click('#nu-today .nu-item:has-text("Kim Lee") .cl-b');
  await s.waitForSelector('#nu-today .nu-item:has-text("Kim Lee"):has-text("You have this")');
  assert.equal(await has('Kim Lee'), 'Scott');

  const t = await page('tom');
  await t.goto(base + '/staff/todo.html?area=damp');
  const row = '#nu-list .nu-item:has-text("Kim Lee")';
  await t.waitForSelector(`${row}:has-text("Scott has this")`);
  await shot(t, 'claims-next');
  await t.click(`${row} .nu-under > summary`);
  t.once('dialog', (d) => d.dismiss());
  await t.click(`${row} .cl-b`); await t.waitForTimeout(200);
  assert.equal(await has('Kim Lee'), 'Scott', 'No keeps it with Scott');
  /* The to-do list. */
  await t.click('details.nu-fold:has(#list) > summary');
  await t.click('#list li:has-text("Order meters") .cl-b');
  await t.waitForSelector('#list li:has-text("Order meters"):has-text("You have this")');
  await shot(t, 'claims-todo');
  assert.equal(await has('Order meters'), 'Tom');

  await t.goto(base + '/staff/schedule.html?area=damp'); await t.waitForSelector('text=Scott has this');
  await t.goto(base + '/staff/schedule.html?area=damp#lead-1'); await t.reload();
  await t.waitForSelector('dialog[open] .scc-claim:has-text("Scott has this")');
  await shot(t, 'claims-card');
  t.once('dialog', (d) => d.accept());
  await t.click('dialog[open] .scc-claim .cl-b');
  await t.waitForSelector('dialog[open] .scc-claim:has-text("You have this")');
  assert.equal(await has('Kim Lee'), 'Tom');
  assert.deepEqual([...s.errors, ...t.errors], []);
});

test('the survey\'s own card: taken, then let go', { skip: !chromium && 'no browser' }, async () => {
  const p = await page('scott');
  await p.goto(base + '/staff/calendar.html'); await p.waitForFunction(() => window.DSPOP);
  await p.evaluate(() => window.DSPOP.open(1, {}));
  await p.click('dialog[open] .j-claim .cl-b');
  await p.waitForSelector('dialog[open] .j-claim:has-text("You have this")');
  await shot(p, 'claims-job');
  assert.equal(await has('Alex Krut'), 'Scott');
  await p.click('dialog[open] .j-claim .cl-b:has-text("Let it go")');
  await p.waitForSelector('dialog[open] .j-claim .cl-b:has-text("got this")');
  assert.equal(await has('Alex Krut'), undefined);
  assert.deepEqual(p.errors, []);
});
