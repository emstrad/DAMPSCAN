/**
 * A surveyor's Today in a real browser at phone size against the real routes (the owner, 21 Dec 2026: "can they
 * see their Today page, so they can see what surveys they've got coming up, the same as the company's Today but
 * only their surveys"). Dave works for DampScan and BH: his Today holds his surveys from both, never Ben's, never
 * a money tag, and is never narrowed to one business (BH's own Today, ?area=bh, sends him to his whole one; the
 * bar's Today goes there too). Tapping a survey opens his limited card, no money. My account is his own.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'worker-today-secret-long-enough-xxxxxx', IP_SALT: 'worker-today-salt' });
delete process.env.STRIPE_SECRET_KEY;
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }

const admin = (await import('../api/admin/[action].js')).default;
const { signSession, COOKIE_NAME } = await import('../lib/session.js');
const root = new URL('../public', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/json' };
let server, base, browser, dave;

const job = (site, surveyor, name, time, dated = true) => pool.query(`insert into jobs (site, status, customer_name, customer_postcode, customer_phone, survey_type, survey_price_pence, surveyor, surveyor_fee_pence,
    date_set, job_date, job_time, deposit_paid_at, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
  values ($1, 'booked', $2, 'ME19 4AA', '07700900222', 'full-house', 29500, $3, 9000, $4, (now() at time zone 'Europe/London')::date, $5::time, now(), 2000, 0, '', '', '')`, [site, name, surveyor, dated, time]);

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query('truncate jobs, leads, todos, notifications, sms_outbox, surveyor_hours, audit, people restart identity cascade');
  dave = Number((await pool.query("insert into people (name, passcode_hash) values ('Dave Lane', 'x') returning id")).rows[0].id);
  for (const s of ['dampscan', 'bh']) await pool.query("insert into grants (person_id, business_slug, level) values ($1, $2, 'work')", [dave, s]);
  const ben = Number((await pool.query("insert into people (name, passcode_hash) values ('Ben', 'x') returning id")).rows[0].id);
  await pool.query("insert into grants (person_id, business_slug, level) values ($1, 'dampscan', 'work')", [ben]);
  await job('dampscan', 'dave', 'Della Damp', '09:00');
  await job('bh', 'dave', 'Bea Bourne', '13:00');
  await job('bh', 'dave', 'Nina Notyet', null, false);
  await job('dampscan', 'ben', 'Bob Bens', '11:00');
  if (!chromium) return;
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    req.query = Object.fromEntries(u.searchParams);
    if (u.pathname.startsWith('/api/admin/')) { req.query.action = u.pathname.split('/')[3]; return admin(req, res); }
    if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    try { const p = decodeURIComponent(u.pathname); const body = await readFile(join(root, p.endsWith('/') ? p + 'index.html' : p)); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); await pool.end(); });

async function asDave() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-GB', timezoneId: 'Europe/London' });
  const n = Math.floor(Date.now() / 1000);
  await ctx.addCookies([{ name: COOKIE_NAME, value: signSession({ sub: dave, name: 'Dave Lane', role: 'staff', person: true, jti: 'w', iat: n, exp: n + 3600 }), url: base }]);
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  return p;
}
const MONEY_TAG = /£|Deposit due|Deposit in|Surveyed not paid|Paid in full/;

test('a surveyor\'s Today is every business they work for, their own surveys only, no money; BH\'s own Today never narrows it', { skip: !chromium && 'no browser' }, async () => {
  const p = await asDave();
  await p.goto(base + '/staff/calendar.html?area=bh');
  await p.waitForURL((u) => !/area=/.test(String(u)), { timeout: 10000 });
  await p.waitForFunction(() => /Della Damp/.test(document.body.innerText) && /Bea Bourne/.test(document.body.innerText), null, { timeout: 10000 });
  const text = await p.evaluate(() => document.querySelector('main').innerText);
  assert.match(text, /Nina Notyet/, 'his survey not booked in yet, from BH');
  assert.doesNotMatch(text, /Bob Bens/, 'never another surveyor\'s');
  assert.doesNotMatch(text, MONEY_TAG, 'never a money tag');
  const today = await p.evaluate(() => [...document.querySelectorAll('.bottom-bar a')].filter((a) => /Today/.test(a.textContent)).map((a) => a.getAttribute('href')));
  assert.deepEqual(today, ['/staff/calendar.html'], 'the bar\'s Today is his whole Today');
  await p.click('button.tl-job:has-text("Della Damp") >> nth=0');
  await p.waitForFunction(() => /Della/.test((document.querySelector('dialog[open]') || {}).innerText || ''), null, { timeout: 10000 });
  const card = await p.evaluate(() => document.querySelector('dialog[open]').innerText);
  assert.match(card, /Della/);
  assert.doesNotMatch(card, /£/, 'his card carries no money');
  assert.deepEqual(p.errors, []);
});

test('My account is his own: his businesses, no money but his own fees, and no team or Recruits', { skip: !chromium && 'no browser' }, async () => {
  const p = await asDave();
  await p.goto(base + '/staff/account.html');
  await p.waitForFunction(() => !document.getElementById('acc').hidden, null, { timeout: 10000 });
  await p.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  const text = await p.evaluate(() => document.querySelector('main').innerText);
  assert.match(text, /Dave Lane/);
  assert.match(text, /On the diary as "dave"/);
  assert.match(text, /Pay, BH Damp Survey/, 'BH pays him through Stripe');
  assert.match(text, /not switched on/, 'no Stripe key: it says so and offers nothing broken');
  assert.doesNotMatch(text, /Bob|295/, 'never another\'s survey or a customer\'s price');
  await p.goto(base + '/staff/recruits.html');
  await p.waitForURL(/calendar\.html/, { timeout: 10000 });
  assert.deepEqual(p.errors, []);
});
