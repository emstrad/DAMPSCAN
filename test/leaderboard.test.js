/**
 * The leaderboard (lib/leaderboard.js, the owner, 29 Dec 2026): a point for
 * each customer a person took whose survey was then booked, once, to the last
 * one who had them; each finished month kept as it ended and told once. Then
 * the tab in a real browser at phone size.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'board-secret-long-enough-xxxxxxxxxxxx', IP_SALT: 'board-salt-long-enough' });
delete process.env.NTFY_TOPIC;
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 6 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }
const { claim, letGo } = await import('../lib/claims.js');
const { leaderboard, tellWinner } = await import('../lib/leaderboard.js');
const { scopeFor } = await import('../lib/access.js');
const { signSession, COOKIE_NAME } = await import('../lib/session.js');
const admin = (await import('../api/admin/[action].js')).default;
const RESET = 'truncate claims, claim_log, month_winners, leads, jobs, todos, people, grants, audit, notifications restart identity cascade';
let scott, tom, tomId;

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => {
  await pool.query(RESET);
  tomId = Number((await pool.query("insert into people (name, passcode_hash) values ('Tom M', 'x') returning id")).rows[0].id);
  await pool.query("insert into grants (person_id, business_slug, level) values ($1, 'dampscan', 'manage'), ($1, 'ati-london', 'manage')", [tomId]);
  scott = await scopeFor({ person: false, name: 'Owners' }); tom = await scopeFor({ person: true, sub: tomId });
});
after(async () => { await pool.query(RESET); await pool.end(); });

const lead = async (name) => Number((await pool.query(`insert into leads (site, stage, first_name, email, postcode, session_id) values ('dampscan', 'complete', $1, $2, 'BR6 0AA', gen_random_uuid()) returning id`, [name, name + '@x.com'])).rows[0].id);
const book = async (leadId, name) => Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, lead_id, date_set, job_date, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
  values ('dampscan', 'booked', $2, 'BR6 0AA', $1, true, current_date + 5, 'full-house', 29500, 'ben', 13000, 2000, 1500, 'scott', 'tom', 'ben') returning id`, [leadId, name])).rows[0].id);
const take = (scope, id, o) => claim(scope, { kind: 'lead', id }, o);
const tally = (d) => Object.fromEntries(d.scores.map((s) => [s.person, [s.booked, s.taken]]));

test('a point for whoever had them last when they were booked; none for a Dot, one let go, or one never taken', async () => {
  assert.deepEqual(tally(await leaderboard()), { Scott: [0, 0], Tom: [0, 0] });
  const [a, b, c, d, e] = [await lead('Ann'), await lead('Bob'), await lead('Cat'), await lead('Dee'), await lead('Eve')];
  await take(tom, a); await book(a, 'Ann');
  await take(scott, b); await take(tom, b, { take: true }); await book(b, 'Bob');
  await take(scott, c); await letGo(scott, { kind: 'lead', id: c }); await book(c, 'Cat');
  await take({ ...tom, viaAssistant: true, agentKey: 't1', agentName: 'Jarvis' }, d); await book(d, 'Dee');
  await take({ ...tom, viaAssistant: true, agentKey: 't1', agentName: 'Jarvis' }, e, { forPerson: true }); const eve = await book(e, 'Eve');
  await book(await lead('Fay'), 'Fay');
  const got = await leaderboard();
  assert.deepEqual(tally(got), { Tom: [3, 3], Scott: [0, 2] });
  assert.equal(got.leader, 'Tom');
  assert.deepEqual(got.bookings.map((x) => x.name).sort(), ['Ann', 'Bob', 'Eve']);
  /* Taken off the diary and booked again is still one; cancelled gives it back. */
  await pool.query('update jobs set date_set = false where id = $1', [eve]); await pool.query('update jobs set date_set = true where id = $1', [eve]);
  assert.equal((await leaderboard()).scores[0].booked, 3);
  await pool.query("update jobs set status = 'cancelled' where id = $1", [eve]);
  assert.equal((await leaderboard()).scores[0].booked, 2);
});

test('taking a customer already booked scores nothing', async () => {
  const id = await lead('Ann'); await book(id, 'Ann');
  await take(scott, id);
  assert.deepEqual(tally(await leaderboard()), { Scott: [0, 1], Tom: [0, 0] });
});

test('a finished month is kept as it ended, and told once, in the morning', async () => {
  const id = await lead('Ann'); await take(tom, id); const job = await book(id, 'Ann');
  await pool.query("update claim_log set taken_at = now() - interval '32 days'"); await pool.query("update jobs set booked_at = now() - interval '31 days 23 hours'");
  assert.equal(await tellWinner(7), 0);
  assert.equal(await tellWinner(9), 1);
  assert.equal(await tellWinner(10), 0);
  const n = (await pool.query("select title, message from notifications where kind = 'month_winner'")).rows;
  assert.equal(n[0].title, 'Employee of the month: Tom');
  assert.match(n[0].message, /booked: Tom 1, Scott 0\.$/);
  await pool.query("update jobs set status = 'cancelled' where id = $1", [job]);
  const got = await leaderboard();
  assert.deepEqual(got.past.map((p) => p.winner), ['Tom']);
  assert.equal(got.scores.find((s) => s.person === 'Tom').wins, 1);
  assert.deepEqual(tally(got), { Scott: [0, 0], Tom: [0, 0] }, 'a new month starts from nothing');
});

test('the tab: the race, the crown and the winners, on a phone', { skip: !chromium && 'no browser' }, async () => {
  for (const [who, n] of [[tom, 'Ann'], [tom, 'Bob'], [scott, 'Cat']]) { const id = await lead(n); await take(who, id); await book(id, n); }
  await pool.query(`insert into month_winners (month, winner, scores) values ('2026-10', 'Scott', '[{"person":"Scott","booked":9},{"person":"Tom","booked":7}]'), ('2026-09', 'Draw', '[{"person":"Scott","booked":4},{"person":"Tom","booked":4}]')`);
  const root = new URL('../public', import.meta.url).pathname, TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
  const server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); req.query = Object.fromEntries(u.searchParams);
    if (u.pathname.startsWith('/api/admin/')) { req.query.action = u.pathname.split('/')[3]; return admin(req, res); }
    try { const f = await readFile(join(root, decodeURIComponent(u.pathname))); res.writeHead(200, { 'content-type': TYPES[extname(u.pathname)] || 'application/octet-stream' }); res.end(f); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`, browser = await chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-GB', timezoneId: 'Europe/London' }), t = Math.floor(Date.now() / 1000);
    await ctx.addCookies([{ name: COOKIE_NAME, value: signSession({ sub: 0, name: 'Owners', role: 'admin', person: false, jti: 'lb', iat: t, exp: t + 3600 }), url: base }]);
    const p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(base + '/staff/company.html?area=damp#leaderboard');
    await p.waitForSelector('.lb-side.is-ahead:has-text("Tom")');
    if (process.env.SHOT) { await p.waitForTimeout(400); await p.screenshot({ path: join(process.env.SHOT, 'leaderboard.png') }); }
    assert.match(await p.innerText('#tab-leaderboard'), /Tom leads by 1/);
    assert.match(await p.innerText('#tab-leaderboard'), /October 2026\s+Scott 9 · Tom 7\s+Scott/);
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no sideways scroll');
    await p.click('#tab-leaderboard button.c-row >> nth=0'); await p.waitForSelector('dialog[open]:has-text("Visit")');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); server.close(); }
});
