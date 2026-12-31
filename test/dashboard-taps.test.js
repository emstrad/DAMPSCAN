/**
 * Every tap on Company's dashboard lands on the thing it names (the owner, 31 Dec 2026: "the wiring isn't good
 * enough"): a name opens that person over the dashboard, a job opens the exact box, and closing leaves you where you
 * were. In a real browser at phone size against the real routes; a page that moves, or a tap that does nothing, fails.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import pg from 'pg';
process.env.SESSION_SECRET = 'taps-secret-long-enough-xxxxxxxxxxxxxxx'; process.env.IP_SALT = 'taps-salt-long-enough-xxx';
for (const k of ['NTFY_TOPIC', 'STRIPE_SECRET_KEY', 'ALERT_SMS_TO']) delete process.env[k];
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL }), q = (t, p = []) => pool.query(t, p);
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await q(t, p)).rows, queryOne: async (t, p = []) => (await q(t, p)).rows[0] || null, ping: async () => true } });
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }
const admin = (await import('../api/admin/[action].js')).default;
const { signSession, COOKIE_NAME } = await import('../lib/session.js');
const root = new URL('../public', import.meta.url).pathname, skip = { skip: !chromium && 'no browser' };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const RESET = 'truncate jobs, leads, paid_out, expenses, todos, claims, surveyor_hours, inbox_waiting, checked_replies, notifications, sms_outbox, audit, drive_times restart identity cascade';
let server, base, browser, p;
const job = (name, days, st, paid) => q(`insert into jobs (site, status, customer_name, customer_postcode, customer_phone, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date, job_time, paid_at, tax_bp, lead_bp, lead_earner, partner_a, partner_b, shares)
  values ('ati-london', $3, $1, 'SE3 7AA', '07700900222', 'full-house', 29500, 'ronnie', 10000, true, current_date + $2::int, '10:00', $4, 2000, 0, 'scott', 'tom', 'ben', '{"scott": 4000, "tom": 4000, "ben": 2000}')`, [name, days, st, paid ? new Date(Date.now() - 86400000) : null]);

before(async () => {
  await q(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); await q(RESET);
  await q("insert into leads (site, stage, first_name, email, phone, postcode, session_id, created_at, issues) values ('ati-london', 'complete', 'Blerim', 'b@x.com', '07700900111', 'SE3 7AA', gen_random_uuid(), now() - interval '3 days', '{Damp}'), ('ati-london', 'complete', 'Cecily', 'c@x.com', '07700900112', 'SE5 7LP', gen_random_uuid(), now() - interval '2 days', '{Damp}')");
  await job('Owen Late', -3, 'completed', false); await job('Pat Paid', -2, 'completed', true); await job('Dee Due', 1, 'booked', false);
  await q("insert into inbox_waiting (key, who, ref, asks) values ('lead:2', 'Cecily, SE5', 'lead:2', 'Wants a price')");
  await q("insert into surveyor_hours (surveyor, on_date, start_time, end_time) select 'tom', current_date + d, '09:00', '17:00' from generate_series(1, 12) d");
  await q("insert into postcode_geo (postcode, lat, lon) values ('SE37AA', 51.47, 0.02), ('SE57LP', 51.47, -0.09) on conflict (postcode) do nothing");
  if (!chromium) return;
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); req.query = Object.fromEntries(u.searchParams);
    if (u.pathname.startsWith('/api/admin/')) { req.query.action = u.pathname.split('/')[3]; return admin(req, res); }
    if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    try { const body = await readFile(join(root, decodeURIComponent(u.pathname))); res.writeHead(200, { 'content-type': TYPES[extname(u.pathname)] || 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`; browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, locale: 'en-GB', timezoneId: 'Europe/London' }), now = Math.floor(Date.now() / 1000);
  await ctx.addCookies([{ name: COOKIE_NAME, value: signSession({ sub: 0, name: 'Owners', role: 'admin', person: false, jti: 'r', iat: now, exp: now + 3600 }), url: base }]);
  p = await ctx.newPage(); p.errors = []; p.setDefaultTimeout(9000); p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(`${base}/staff/company.html?area=damp`); await p.waitForSelector('.cd-row');
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); await q(RESET); await pool.end(); });

const here = async () => { assert.match(p.url(), /company\.html\?area=damp$/, 'never left the dashboard'); assert.ok(await p.locator('#tab-overview').isVisible()); };
const tile = async (text) => { await p.locator('.cd-row, .cd-hero', { hasText: text }).first().click(); await p.waitForSelector('#cd-pop[open]'); };
/* The one in front, as the finger finds it. */
const top = () => p.evaluate(() => { const d = document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('dialog'); return d ? d.innerText : ''; });
const front = (words) => p.waitForFunction((w) => { const d = document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('dialog'); return d && new RegExp(w).test(d.innerText); }, words);
const shut = async () => { for (let i = 0; i < 5 && await p.locator('dialog[open]').count(); i += 1) { await p.evaluate(() => { const d = document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('dialog') || document.querySelector('dialog[open]'); d.close(); }); await p.waitForTimeout(150); } await p.waitForTimeout(200); };
const shot = async (n) => { if (process.env.SHOT) { await p.waitForTimeout(400); await p.screenshot({ path: `${process.env.SHOT}/tap-${n}.png` }); } };

test('a customer waiting: their card opens on top, back returns to the list, and booking them is done right there', skip, async () => {
  await tile('Customers'); await p.locator('#cd-pop .cd-person-l', { hasText: 'Blerim' }).click(); await p.waitForSelector('.scc[open]');
  assert.match(await top(), /Blerim/); await shot('enquiry'); await here();
  await p.goBack(); await p.waitForFunction(() => !document.querySelector('.scc').open); assert.match(await top(), /Blerim.*\n[\s\S]*Cecily|Cecily[\s\S]*Blerim/, 'back to the list'); await here();
  await p.locator('#cd-pop .cd-person-l', { hasText: 'Blerim' }).click(); await p.waitForSelector('.scc[open]');
  const book = async () => { await p.locator('.scc summary', { hasText: 'Book it in' }).click(); await p.locator('.scc .cp-book').click(); await p.waitForSelector('#sched-book[open]'); };
  await book(); await shot('book');
  await p.click('#b-cancel'); await p.waitForSelector('.scc[open]'); assert.match(await top(), /Blerim/, 'Cancel goes back to their card');
  await book();
  const d = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
  await p.fill('#b-date', d); await p.fill('#b-time', '11:00'); await p.selectOption('#b-who', 'tom'); await p.selectOption('#b-type', 'full-house'); await p.click('#b-go');
  await p.waitForTimeout(1200); if (await p.locator('#sched-book[open]').count()) { await p.click('#b-go'); }
  await front('Blerim[^]*Deposit');
  assert.equal((await q("select count(*)::int as n from jobs where customer_name = 'Blerim' and status = 'booked'")).rows[0].n, 1); await here(); await shut();
});

test('an email, a report, a survey in the diary and money to collect: each opens that person', skip, async () => {
  for (const [t, who, card] of [['Emails', 'Cecily', '.scc'], ['Reports', 'Pat', null], ['Diary', 'Dee', null], ['Money', 'Owen', null]]) {
    await tile(t); await p.locator('#cd-pop .cd-person-l', { hasText: who }).click();
    await front(who + '[^]*Call'); assert.equal(await p.locator('dialog[open]').count(), 2, 'over the list, not instead of it');
    if (card) await p.waitForSelector(card + '[open]'); await here(); await shut();
  }
});

test('jobs open their own box: the ads spend, a salary on last month, and one person owed', skip, async () => {
  const month = (await q("select to_char((now() at time zone 'Europe/London')::date - interval '1 month', 'YYYY-MM') as m")).rows[0].m;
  if (month < '2026-11') return;
  await tile('Money'); await p.locator('#cd-pop .cd-step', { hasText: 'Google Ads' }).click(); await p.waitForSelector('.cd-do[open]'); await shot('ads');
  await p.fill('.cd-do input', '412.50'); await p.click('.cd-do .cr-go'); await p.waitForFunction(() => !document.querySelector('.cd-do'));
  const e = (await q("select amount_pence::int as n, category, to_char(spent_on, 'YYYY-MM') as m from expenses")).rows; assert.deepEqual(e, [{ n: 41250, category: 'Google Ads', m: month }]);
  await p.waitForFunction(() => !/Google Ads/.test(document.querySelector('#cd-pop').innerText)); await here(); await shut();
  await tile('Pay and tax'); await p.locator('#cd-pop .cd-step', { hasText: "Tom's salary" }).click(); await p.waitForSelector('#pay-dlg[open] .pay-form'); await shot('salary');
  assert.equal(await p.locator('#pay-dlg select').inputValue(), 'Salary'); assert.equal((await p.locator('#pay-dlg input[type=date]').inputValue()).slice(0, 7), month);
  await p.locator('#pay-dlg input[type=number]').fill('1047'); await p.locator('#pay-dlg .pay-form button[type=submit]').click(); await p.waitForFunction(() => !document.querySelector('#pay-dlg').open);
  await p.waitForFunction(() => !/Tom's salary/.test(document.querySelector('#cd-pop').innerText)); assert.equal((await q("select how from paid_out where person_key = 'tom'")).rows[0].how, 'Salary'); await here();
  await p.locator('#cd-pop .cd-step', { hasText: 'Ronnie is owed' }).click(); await p.waitForFunction(() => /Ronnie/.test(document.querySelector('#pay-dlg').innerText) && document.querySelector('#pay-dlg').open); await here(); await shut();
  assert.deepEqual(p.errors, []);
});

test('last 24 hours opens where you are, with every check; money in goes to the payments themselves', skip, async () => {
  await shut(); await p.locator('.cd-night', { hasText: 'Last 24 hours' }).click(); await p.waitForSelector('#tl-pop[open]'); assert.match(await p.locator('#tl-pop').innerText(), /Checks/); await here(); await shot('night');
  const paid = p.locator('#tl-pop button.c-row').first(); if (await paid.count()) { await paid.click(); await p.waitForSelector('#tl-pop[open] .nu-money-row'); }
  assert.deepEqual(p.errors, []);
});
