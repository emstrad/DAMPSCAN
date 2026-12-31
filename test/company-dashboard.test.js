/**
 * The dashboard Company opens on (the owner, 31 Dec 2026): each part of the
 * business as one card with what needs to happen, the worst first, its figures
 * the same as the pages it opens; and in a real browser at phone and desktop.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import pg from 'pg';

Object.assign(process.env, { SESSION_SECRET: 'dash-secret-long-enough-xxxxxxxxxxxxxxxx', IP_SALT: 'dash-salt-long-enough', SMS_AUTO: 'on' });
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan', max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }
const { dashboard } = await import('../lib/company-dashboard.js');
const { scopeFor } = await import('../lib/access.js');
const admin = (await import('../api/admin/[action].js')).default;
const { signSession, COOKIE_NAME } = await import('../lib/session.js');
const root = new URL('../public', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const RESET = 'truncate jobs, leads, paid_out, expenses, todos, run_log, cron_beats, check_runs, seo_sites, seo_changes, checked_replies, inbox_waiting, owner_decisions, recruits, surveyor_hours, team_board, claims, audit, notifications restart identity cascade';
const owners = () => scopeFor({ person: false, name: 'Owners' });
const q = (t, p) => pool.query(t, p);
const lead = (n, days) => q("insert into leads (site, stage, first_name, email, phone, postcode, session_id, created_at, issues) values ('ati-london', 'complete', $1, $1 || '@x.com', '07700900111', 'SE3 7AA', gen_random_uuid(), now() - make_interval(hours => ($2::numeric * 24)::int), '{Damp}')", [n, days]);
const job = (days, st, paid) => q(`insert into jobs (site, status, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date, job_time, paid_at, tax_bp, lead_bp, lead_earner, partner_a, partner_b, shares)
  values ('dampscan', $2, 'Kim Lee', 'ME19 6AB', 'full-house', 29500, 'ronnie', 10000, true, current_date + $1::int, '10:00', $3, 2000, 0, 'scott', 'tom', 'ben', '{"scott": 4000, "tom": 4000, "ben": 2000}')`, [days, st, paid ? new Date() : null]);
let server, base, browser;

before(async () => {
  await q(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  if (!chromium) return;
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); req.query = Object.fromEntries(u.searchParams);
    if (/^\/api\/admin\/(seo|me|pay|run-sheet|replies)$/.test(u.pathname)) { req.query.action = u.pathname.split('/')[3]; return admin(req, res); }
    if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    try { const body = await readFile(join(root, decodeURIComponent(u.pathname))); res.writeHead(200, { 'content-type': TYPES[extname(u.pathname)] || 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`; browser = await chromium.launch();
});
beforeEach(async () => { await q(RESET); });
after(async () => { if (browser) await browser.close(); if (server) server.close(); await q(RESET); await pool.end(); });
const busy = async () => {
  await lead('Blerim', 5); await lead('Ann', 0.5); await job(-3, 'completed', false); await job(-2, 'completed', true); await job(1, 'booked', false); await job(1, 'booked', true); await job(4, 'booked', false);
  await q("insert into checked_replies (site, lead_id, to_email, words, verdict, status) values ('ati-london', 1, 'x@x.com', 'x', 'send', 'practice')");
  await q("insert into inbox_waiting (key, who) values ('a', 'Cecily, SE5'), ('b', 'Udoka')");
  await q("insert into seo_sites (site, at, data) values ('ati-london', now(), '{\"now\": {\"clicks\": 150}, \"before\": {\"clicks\": 118}}'), ('dampscan', now(), '{\"now\": {\"clicks\": 51}, \"before\": {\"clicks\": 68}}')");
  await q("insert into surveyor_hours (surveyor, on_date, start_time, end_time) values ('ronnie', current_date + 1, '09:00', '17:00')");
  await q("insert into cron_beats (name) values ('hourly'), ('texts')"); await q("insert into run_log (run, said) values ('hourly', '1 survey marked done')");
};

test('each card says how it stands and what needs to happen, the worst first', async () => {
  await busy();
  const d = await dashboard(await owners()), c = (k) => d.cards.find((x) => x.key === k);
  assert.deepEqual(d.cards.map((x) => x.key), ['customers', 'emails', 'diary', 'reports', 'money', 'pay', 'growth', 'week', 'websites', 'team', 'paperwork', 'runs']);
  assert.equal(c('customers').figure, 2); assert.match(c('customers').todo[0].sub, /^Blerim, SE3 has waited since/); assert.equal(c('customers').todo[0].text, 'Answer 2 customers');
  assert.equal(c('emails').figure, 2); assert.equal(c('emails').todo[0].text, 'Mark 1 practice reply');
  assert.equal(c('diary').figure, 3); assert.equal(c('diary').bars.length, 7); assert.equal(c('diary').bars[1].n, 2);
  assert.equal(c('reports').figure, 2); assert.equal(c('reports').todo[0].text, 'Send 2 late reports');
  assert.equal(c('money').figure, '£295'); assert.ok(c('money').todo.some((t) => /to collect/.test(t.text) && t.figure === '£295'));
  assert.equal(c('websites').figure, '201'); assert.match(c('websites').note, /^Up from 186/); assert.equal(c('team').note, 'Ronnie');
  assert.ok(d.cards.every((x) => x.href && x.figure != null && x.todo.every((t) => t.href)));
  assert.deepEqual(c('customers').people.map((p) => p.who), ['Blerim, SE3', 'Ann, SE3']); assert.equal(c('customers').people[0].phone, '07700900111'); assert.match(c('customers').people[0].href, /^\/staff\/schedule\.html\?area=damp#lead-1$/);
  assert.equal(c('emails').people[0].who, 'Cecily, SE5'); assert.match(c('reports').people[0].what, /^Ronnie, \d+ (days|hours) late$/); assert.match(c('diary').people[0].what, /10:00, Ronnie$/);
  assert.equal(c('diary').todo[0].text, '2 with no deposit'); assert.match(c('diary').todo[0].sub, /^Kim, ME19 is tomorrow$/); assert.equal(c('diary').todo[0].bad, true);
  assert.deepEqual(c('diary').people.map((p) => p.flag), ['No deposit', null, 'No deposit']);
  assert.ok(d.night.some((l) => l.key === 'enquiries' && l.n === 1), 'the last 24 hours');
  assert.ok(c('pay').todo.length > 1, 'every one of them kept, none lost from Overview');
});

test('a quiet business says so, and a card that could not be read never shows a nought', async () => {
  const d = await dashboard(await owners());
  assert.equal(d.cards.find((x) => x.key === 'customers').todo.length, 0); assert.equal(d.cards.find((x) => x.key === 'diary').note, 'Nothing booked this week');
  assert.equal(d.cards.find((x) => x.key === 'websites').figure, null);
});

test('somebody a colleague has goes last with their name on, and one part failing never takes the page down', async () => {
  await busy();
  await q("insert into claims (key, site, lead_id, holder, side, by_name, is_person, until) values ('lead-1', 'ati-london', 1, 'p9', 'p9', 'Tom', true, now() + interval '1 hour')");
  let c = (await dashboard(await owners())).cards.find((x) => x.key === 'customers');
  assert.deepEqual(c.people.map((p) => [p.who, p.claim]), [['Ann, SE3', null], ['Blerim, SE3', 'Tom']]);
  await q('alter table paid_out rename to paid_out_x');
  try {
    const d = await dashboard(await owners());
    assert.equal(d.cards.length, 12); assert.equal(d.cards.find((x) => x.key === 'money').figure, null); assert.equal(d.year, null); assert.equal(d.cards.find((x) => x.key === 'customers').figure, 2);
  } finally { await q('alter table paid_out_x rename to paid_out'); }
});

for (const [name, width, height] of [['phone', 390, 844], ['desktop', 1366, 900]]) {
  test(`in a real browser, ${name}: every card and row opens its page`, { skip: !chromium }, async () => {
    await busy();
    const now = Math.floor(Date.now() / 1000);
    const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
    await ctx.addCookies([{ name: COOKIE_NAME, value: signSession({ sub: 0, name: 'Owners', role: 'admin', person: false, jti: 'r', iat: now, exp: now + 3600 }), url: base }]);
    const page = await ctx.newPage(), errors = []; page.on('pageerror', (e) => errors.push(e.message));
    const tall = { width, height: name === 'phone' ? 2300 : 1150 };
    await page.goto(`${base}/staff/company.html?area=damp`); await page.waitForSelector('.cd-row');
    assert.deepEqual([await page.locator('.cd-hero').count(), await page.locator('.cd-row').count()], [3, 9], 'twelve parts, three of them as pictures');
    assert.match(await page.locator('.cd-sum').textContent(), /^\d+ of 12 need you$/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll');
    await page.waitForTimeout(900);
    assert.ok(await page.locator('.cd-bar i').nth(1).evaluate((e) => e.getBoundingClientRect().height) > 10, 'the bars are drawn');
    if (process.env.SHOT) { await page.setViewportSize(tall); await page.waitForTimeout(400); await page.screenshot({ path: `${process.env.SHOT}/dash-${name}.png` }); await page.setViewportSize({ width, height }); }
    /* Who is waiting, with a number to ring, without leaving the page; still open after it refreshes, with what moved. */
    const sizes = async (sel) => new Set(await page.locator(sel).evaluateAll((l) => l.map((e) => `${Math.round(e.offsetWidth)}x${Math.round(e.offsetHeight)}`)));
    for (const s of ['.cd-hero', '.cd-row', '.cd-panel']) assert.equal((await sizes(s)).size, 1, `every ${s} the same size`);
    const was = [...await sizes('.cd-row')][0], pop = page.locator('#cd-pop');
    await page.locator('.cd-row', { hasText: 'Answer 2 customers' }).click(); assert.equal(await pop.locator('.cd-call').first().getAttribute('href'), 'tel:07700900111');
    if (process.env.SHOT) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT}/dash-open-${name}.png` }); await page.setViewportSize({ width, height }); }
    await lead('Cara', 0.2); await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await page.waitForFunction(() => /Answer 3 customers/.test(document.querySelector('#cd-pop').textContent));
    assert.equal(await pop.locator('.cd-person').count(), 3, 'the open pop-up keeps up'); assert.equal([...await sizes('.cd-row')][0], was, 'and no tile has grown');
    assert.ok(await pop.evaluate((e) => { const b = e.getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth && b.top >= 0 && b.bottom <= innerHeight; }), 'inside the screen');
    await page.goBack(); await page.waitForFunction(() => !document.querySelector('#cd-pop').open); assert.ok(await page.locator('.cd-hero').first().isVisible(), 'back closes it and stays here');
    /* What Scott and Tom need to decide: added, agreed with what was said, put back, and never lost to a refresh. */
    await page.locator('.cd-decide').click(); await pop.locator('#cd-dec-what').fill('Who runs the mailbox?'); await page.evaluate(() => window.dispatchEvent(new Event('online'))); await page.waitForTimeout(400);
    assert.equal(await pop.locator('#cd-dec-what').inputValue(), 'Who runs the mailbox?', 'typing is never wiped'); await pop.locator('.cd-dec-add button').click(); await pop.locator('.cd-dec', { hasText: 'Who runs the mailbox?' }).waitFor();
    if (process.env.SHOT) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT}/dash-decide-${name}.png` }); }
    await pop.locator('.cd-dec-tick').click(); await pop.getByPlaceholder('What did you agree?').fill('Charvis'); await pop.getByRole('button', { name: 'Agreed', exact: true }).click();
    await pop.locator('.cd-dec-done summary').click(); assert.match(await pop.locator('.cd-dec.is-done').textContent(), /Charvis/); await pop.getByRole('button', { name: 'Put back' }).click(); await pop.locator('.cd-dec-tick').waitFor();
    assert.match(await page.locator('.cd-decide').textContent(), /1 to decide/); assert.equal((await sizes('.cd-strips > *')).size, 1); await pop.locator('.cd-pop-x').click(); await page.waitForTimeout(300);
    await page.locator('.cd-hero.is-diary').click(); assert.equal(await pop.locator('.cd-person').count(), 3);
    if (process.env.SHOT) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT}/dash-diary-${name}.png` }); }
    await pop.locator('.cd-pop-x').click(); await page.waitForTimeout(200);
    /* Charvis's replies, read here one at a time: marked wrong with why, marked right, then all marked and nothing live by one tap. */
    await q("update checked_replies set their_words = 'Do you cover SE3?', words = 'Yes, we cover SE3.', by_name = 'Charvis'");
    await q("insert into checked_replies (site, lead_id, to_email, their_words, words, verdict, status, by_name, checks) values ('ati-london', 2, 'y@x.com', 'How much for a full house?', 'It is £215.', 'ask', 'practice', 'Charvis', '[{\"ok\": false, \"say\": \"A full house is £295\"}]')");
    await page.goto(`${base}/staff/company.html?area=damp&open=replies`); await pop.locator('.cr-letter.is-ours', { hasText: 'Yes, we cover SE3.' }).waitFor(); assert.match(await pop.locator('.cr-head').textContent(), /Blerim, SE3.*1 of 2/);
    if (process.env.SHOT) { await page.waitForTimeout(500); await page.screenshot({ path: `${process.env.SHOT}/dash-replies-${name}.png` }); }
    await pop.getByRole('button', { name: 'Right', exact: true }).click(); await pop.locator('.cr-why', { hasText: 'A full house is £295' }).waitFor(); assert.match(await pop.locator('.cr-head').textContent(), /2 of 2/);
    await pop.getByRole('button', { name: 'Not right' }).click(); await pop.getByRole('button', { name: 'Save' }).click(); await pop.locator('.cr-note', { hasText: 'Say what was wrong.' }).waitFor();
    await pop.locator('.cr-kinds input').first().check(); await pop.locator('.cr-wrong textarea').fill('£295'); if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/dash-wrong-${name}.png` });
    await pop.getByRole('button', { name: 'Save' }).click(); await pop.locator('.cr-end', { hasText: '1 of 2 right' }).waitFor();
    assert.deepEqual((await q('select mark, mark_note from checked_replies order by id')).rows, [{ mark: 'right', mark_note: null }, { mark: 'wrong', mark_note: '£295' }]);
    await pop.getByRole('button', { name: 'Go live' }).click(); await pop.getByRole('button', { name: 'Yes, go live' }).waitFor(); assert.equal((await q("select 1 from dot_controls where key = 'replies' and value->>'live' = 'true'")).rows.length, 0, 'one tap is never enough');
    assert.ok(await pop.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)); await pop.locator('.cd-pop-x').click(); await page.waitForTimeout(300); assert.match(await page.locator('.cd-replies').textContent(), /nothing to mark/);
    /* The connection drops: the figures stay, and it says when they are from. */
    await page.route(/view=dashboard/, (r) => r.abort());
    await page.evaluate(() => window.dispatchEvent(new Event('online'))); await page.waitForSelector('#cd-stale:not([hidden])');
    assert.match(await page.locator('#cd-stale').textContent(), /Could not refresh\. These are from \d\d:\d\d/); assert.equal(await page.locator('.cd-hero').count(), 3);
    await page.reload(); await page.locator('.cd-fail button').waitFor(); await page.unroute(/view=dashboard/); await page.locator('.cd-fail button').click(); await page.waitForSelector('.cd-hero');
    /* More than one thing to do opens to show them, each its own tap. */
    await page.locator('.cd-row', { hasText: 'Pay and tax' }).click();
    await pop.locator('.cd-pop-go').click(); await page.waitForSelector('#tab-pay:not([hidden])'); await page.waitForTimeout(500); assert.match(page.url(), /#pay$/);
    await page.goto(`${base}/staff/company.html?area=damp`); await page.locator('.cd-row', { hasText: 'Websites' }).click();
    await page.waitForSelector('#tab-seo:not([hidden])'); assert.match(page.url(), /#seo$/);
    await page.goto(`${base}/staff/company.html?area=damp`); await page.locator('.cd-row', { hasText: 'Run sheet' }).click();
    await page.waitForURL(/run-sheet\.html/); await page.waitForSelector('#today .rs-row'); assert.ok(await page.locator('#today > li').count() >= 8);
    await page.locator('#today summary').first().click(); assert.match(await page.locator('#today .rs-more').first().textContent(), /Reads every new customer email/);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'no sideways scroll');
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/runs-${name}.png`, fullPage: true });
    assert.deepEqual(errors, []); await ctx.close();
  });
}
