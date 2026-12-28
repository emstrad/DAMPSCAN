/**
 * The free check clicked through in a real browser at phone size against the real routes (28 Dec 2026): the agent
 * sends pasted words (refused without the tick, said on the sheet), an owner answers on the Agents page, the agent
 * reads it and books with the address filled in; and the buyer's link sends a survey and reads the answer.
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
  await pool.query('truncate agent_checks, jobs, leads, todos, notifications, estate_agents, rate_hits restart identity cascade');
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

test('sent, answered by an owner, read and booked from', { skip: !chromium && 'no browser' }, async () => {
  const p = await open(`/a/${TOKEN}`);
  await p.click('text=Free check on a survey'); await p.waitForSelector('.ck-sheet.open');
  await p.fill('#ck-address', '27 Charlton Lane'); await p.fill('#ck-postcode', 'SE7 8NQ'); await p.fill('#ck-words', WORDS);
  await p.click('.ck-sheet button:has-text("Send it to us")');
  assert.match(await flat(p, '.ck-msg'), /Tick to say the buyer has agreed/);
  assert.equal(await fits(p), true); if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/check-sheet.png` });
  await p.check('#ck-agree'); await p.click('.ck-sheet button:has-text("Send it to us")');
  await p.waitForSelector('text=We\u2019ve got it'); await p.click('.ck-sheet button:has-text("Done")');
  assert.match(await flat(p, '#check-1'), /27 Charlton Lane.*We\u2019re reading it.*by 5pm/);

  const s = await open('/staff/agents.html?area=damp#check-1', `${COOKIE_NAME}=${signSession({ sub: 0, name: 'Owners', role: 'admin', person: false, jti: 'e2e', iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600 })}`);
  await s.waitForSelector('#check-1 textarea');
  assert.match(await flat(s, '#check-1'), /Harbour Homes, Woolwich.*To answer/);
  const boxes = s.locator('#check-1 .ck-field textarea');
  await s.click('#check-1 button:has-text("Yes")'); await s.click('#check-1 button:has-text("Send to their page")'); await s.waitForSelector('text=Say what the survey says about damp.');
  await boxes.nth(0).fill('High readings on the rear wall (page 12).'); await s.click('#check-1 button:has-text("Worth checking")');
  await boxes.nth(1).fill('What is causing it.'); await boxes.nth(2).fill('Has the gutter been checked?'); await s.click('#check-1 button:has-text("Yes")'); await boxes.nth(3).fill('The cause decides the cost.');
  assert.equal(await fits(s), true); if (process.env.SHOT) await s.screenshot({ path: `${process.env.SHOT}/check-staff.png`, fullPage: true });
  await s.click('#check-1 button:has-text("Send to their page")'); await s.waitForSelector('text=On their page.');
  assert.deepEqual(s.errors, []);

  await p.reload(); await p.waitForSelector('#check-1');
  assert.match(await flat(p, '#check-1'), /Answered.*Worth checking.*rear wall.*A damp survey is worth it.*We haven\u2019t visited/);
  if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/check-answer.png`, fullPage: true });
  await p.click('#check-1 button:has-text("Share with the buyer")'); await p.waitForSelector('#check-1 a:has-text("WhatsApp")');
  await p.click('#check-1 button:has-text("Book the damp survey")'); await p.waitForSelector('.ag-sheet.open:not(.ck-sheet)');
  assert.equal(await p.inputValue('#ag-address'), '27 Charlton Lane');
  assert.equal(await fits(p), true); assert.deepEqual(p.errors, []);
});

test('the buyer\'s link: they agree, send it, and later read the answer', { skip: !chromium && 'no browser' }, async () => {
  const tok = (await pool.query('select share_token from agent_checks where id = 1')).rows[0].share_token;
  const r = await open(`/c/${tok}`); await r.waitForSelector('.ck-line');
  assert.match(await flat(r, 'main'), /27 Charlton Lane.*rear wall.*Book a damp survey/); assert.equal(await fits(r), true);
  await pool.query(`insert into agent_checks (agent_id, site, address, postcode, status, share_token) values (1, 'ati-london', '3 Rectory Place', 'SE18 6PF', 'asked', 'buyer_token_abcdefghijkl')`);
  const b = await open('/c/buyer_token_abcdefghijkl'); await b.waitForSelector('#ck-words');
  await b.fill('#ck-words', WORDS); await b.check('#ck-agree'); if (process.env.SHOT) await b.screenshot({ path: `${process.env.SHOT}/check-buyer.png` });
  await b.click('button:has-text("Send it")'); await b.waitForSelector('text=Thank you');
  assert.deepEqual([...r.errors, ...b.errors], []);
  const gone = await open('/c/nobody_token_abcdefghijk'); await gone.waitForSelector('text=This link has finished');
});
