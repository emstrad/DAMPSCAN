/**
 * Tom's calls clicked through on the Agents page at phone size (28 Dec 2026): the pill says Call today, a cold number
 * is checked first, one tap says what happened, a yes gives the links to send, and Partners is as it was.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'checks-e2e-secret-long-enough-xxxxxxxxxx', IP_SALT: 'checks-e2e-salt-long-enough' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => '' });
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }
const quote = (await import('../api/quote.js')).default;
const admin = (await import('../api/admin/[action].js')).default;
const { signSession, COOKIE_NAME } = await import('../lib/session.js');
const root = new URL('../public', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const TOKEN = 'checks_e2e_token_0000000000000001';
let server, base, browser;
before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query('truncate outreach_contacts, outreach_events, outreach_calls, agent_checks, jobs, leads, todos, notifications, estate_agents, rate_hits restart identity cascade');
  await pool.query(`insert into estate_agents (name, branch, site, phone, email, portal_token) values ('Harbour Homes', 'Woolwich', 'ati-london', '020 7946 0000', 'sam@harbour.example', $1)`, [TOKEN]);
  if (!chromium) return;
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); req.query = Object.fromEntries(u.searchParams);
    if (u.pathname === '/api/quote') return quote(req, res);
    if (u.pathname.startsWith('/api/admin/')) return admin(req, res);
    if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    const p = u.pathname.startsWith('/a/') ? '/agent.html' : u.pathname.startsWith('/c/') ? '/check.html' : decodeURIComponent(u.pathname);
    try { const body = await readFile(join(root, p)); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`; browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); await pool.end(); });
async function open(path, cookie) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-GB', timezoneId: 'Europe/London' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1[:/])/, (r) => r.abort());
  if (cookie) await ctx.addCookies([{ name: cookie.split('=')[0], value: cookie.split('=').slice(1).join('='), url: base }]);
  const p = await ctx.newPage(); p.setDefaultTimeout(12000); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); await p.goto(base + path); return p;
}
const flat = async (p, s) => (await p.innerText(s)).replace(/\s+/g, ' ');
const fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
const WORDS = 'High moisture readings to the rear wall, further investigation recommended (page 12).';


test('who to ring, the check, the call and a yes', { skip: !chromium && 'no browser' }, async () => {
  await pool.query(`insert into outreach_contacts (email, name, organisation, kind, role, town, site, status, touches, phone, call_on, next_touch_on, last_contacted, line) values
    ('sam@riverside.co.uk', 'Sam Lee', 'Riverside Homes', 'estate agent', 'Sales progressor', 'Woolwich', 'ati-london', 'contacted', 1, '020 7946 0002', current_date, current_date + 2, now() - interval '2 days', 'We surveyed one of your sales in November.'),
    ('kim@parkside.co.uk', 'Kim Wood', 'Parkside Lettings', 'letting agent', 'Property manager', 'Eltham', 'ati-london', 'contacted', 1, '020 7946 0003', current_date + 2, current_date + 4, now(), null)`);
  await pool.query(`insert into outreach_events (email, direction, site, subject, body, by_name, kind) values ('sam@riverside.co.uk', 'sent', 'ati-london', 'The survey says damp. Now what?', 'Hi Sam, a buyer', 'Dot', 'estate agent')`);
  const s = await open('/staff/agents.html?area=damp#outreach', `${COOKIE_NAME}=${signSession({ sub: 0, name: 'Owners', role: 'admin', person: false, jti: 'e2e', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 })}`);
  await s.waitForSelector('#ag-outreach .ck-item');
  assert.match(await flat(s, '#ag-outreach'), /1 to ring today.*Needs you now.*Riverside Homes.*Call today.*Waiting.*Parkside Lettings/);
  if (process.env.SHOT) await s.screenshot({ path: `${process.env.SHOT}/outreach.png` });
  await s.click('summary:has-text("Riverside Homes")'); await s.waitForSelector('text=Not on them');
  assert.equal(await s.locator('a:has-text("Call 020")').count(), 0, 'not before it is checked');
  await s.click('button:has-text("Not on them")'); await s.waitForSelector('a:has-text("Call 020 7946 0002")');
  await s.fill('input[aria-label="What was said"]', 'Wants to try it'); assert.equal(await fits(s), true);
  if (process.env.SHOT) await s.screenshot({ path: `${process.env.SHOT}/outreach-open.png` });
  await s.click('button:has-text("Said yes")'); await s.waitForTimeout(1500); if (process.env.SHOT) await s.screenshot({ path: `${process.env.SHOT}/outreach-yes.png` }); await s.waitForSelector('text=Riverside Homes is a partner');
  assert.match(await flat(s, '#ag-outreach'), /Their page https:\/\/atidampsurvey\.co\.uk\/a\//);
  assert.equal((await pool.query(`select note from outreach_calls`)).rows[0].note, 'Wants to try it');
  await s.click('#ag-switch button:has-text("Partners")'); await s.waitForSelector('#ag-list', { state: 'visible' });
  assert.deepEqual(s.errors, []);
});
