/**
 * Quick book on the estate agent's page, clicked through in a real browser at
 * phone size against the real routes (the owner, 27 Nov 2026: "are we sure
 * Quick book works?"): the property, the buyer, who lets us in, a size and a
 * time booked; the same buyer again shown their survey instead of a second
 * one; and a day after the visit, "Book another visit here" with the property
 * filled in. Any error in the page fails it.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'agent-e2e-secret-long-enough-xxxxxxxxxx', IP_SALT: 'agent-e2e-salt-long-enough' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => '' });
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }

const lead = (await import('../api/lead.js')).default;
const quote = (await import('../api/quote.js')).default;
const root = new URL('../public', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const TOKEN = 'agent_e2e_token_00000000000000001';
let server, base, browser, uploads = 0;

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query('truncate jobs, leads, todos, notifications, sms_outbox, surveyor_hours, estate_agents, portal_events, drive_times restart identity cascade');
  await pool.query(`insert into surveyor_hours (surveyor, on_date, start_time, end_time)
    select s, d::date, '09:00', '17:00' from unnest(array['tom','ben','ronnie']) s, generate_series(current_date, current_date + 30, '1 day') d where extract(isodow from d) < 6`);
  await pool.query(`insert into postcode_geo (postcode, lat, lon) values ('W129NE', 51.507, -0.236), ('SE41PE', 51.469, -0.03) on conflict (postcode) do update set lat = excluded.lat, lon = excluded.lon`);
  await pool.query(`insert into lab_flags (key, enabled) values ('booking_slots', true), ('survey_quiz', true), ('instant_booking', true) on conflict (key) do update set enabled = true`);
  await pool.query(`insert into estate_agents (name, site, phone, portal_token) values ('CA Services', 'ati-london', '02087400000', $1)`, [TOKEN]);
  if (!chromium) return;
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); req.query = Object.fromEntries(u.searchParams);
    if (u.pathname === '/api/lead') return lead(req, res);
    if (u.pathname === '/api/quote') return quote(req, res);
    if (u.pathname === '/api/upload') { req.resume(); res.writeHead(200, { 'content-type': 'application/json' }); return res.end(JSON.stringify(u.searchParams.get('mode') ? { ok: false } : { ok: true, path: `leads/2026-12-28/0a1b2c3d-1111-4222-8333-44445555${String(1000 + (uploads += 1))}-${u.searchParams.get('name')}` })); }
    if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    const p = u.pathname.startsWith('/a/') ? '/agent.html' : u.pathname.startsWith('/t/') ? '/tenant.html' : decodeURIComponent(u.pathname);
    try { const body = await readFile(join(root, p)); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); await pool.end(); });

async function page() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-GB', timezoneId: 'Europe/London' });
  /* Nothing leaves the test machine: the form's backup email went to FormSubmit from 127.0.0.1 (the owner, 18 Dec 2026). */
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1[:/])/, (r) => r.abort());
  const p = await ctx.newPage();
  p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(`${base}/a/${TOKEN}`); await p.waitForSelector('.ag-book');
  return p;
}
const sheet = async (p) => (await p.innerText('.ag-sheet')).replace(/\s+/g, ' ');
/* The property (unless filled in already), the buyer, then who lets us in. */
async function details(p, buyer, property) {
  if (property) { await p.fill('#ag-address', property.address); await p.fill('#ag-town', 'London'); await p.fill('#ag-postcode', property.postcode); }
  await p.click('.ag-sheet .pt-btn');
  if (buyer.role) await p.click(`.ag-sheet button:has-text("${buyer.role}")`);
  await p.fill('#ag-name', buyer.name); await p.fill('#ag-phone', buyer.phone); await p.fill('#ag-email', buyer.email);
  await p.click('.ag-sheet .pt-btn');
  await p.click('.ag-sheet button:has-text("We have the keys")');
  await p.click('.ag-sheet .pt-btn:not(.ghost)');
  await p.waitForFunction(() => /The survey|Already booked/.test(document.querySelector('.ag-sheet').innerText), null, { timeout: 10000 });
}
async function sizeAndTime(p) {
  await p.click('.ag-sheet .ag-size >> nth=1');
  await p.waitForSelector('.ag-sheet .pt-times button', { timeout: 15000 });
  await p.click('.ag-sheet .pt-times button >> nth=0');
  await p.waitForFunction(() => /Booked/.test(document.querySelector('.ag-sheet h2').textContent), null, { timeout: 15000 });
}
const SAM = { name: 'sam patel', phone: '07700 900456', email: 'sam@example.com' };

test('Quick book: booked, the same buyer again is shown their survey, and another visit a day after', { skip: !chromium && 'no browser' }, async () => {
  const p = await page();
  await p.click('.ag-book'); await p.waitForSelector('.ag-sheet.open');
  await details(p, { ...SAM, role: 'Tenant' }, { address: '12 Askew Road', postcode: 'w12 9ne' });
  await sizeAndTime(p);
  assert.match(await sheet(p), /Sam gets a text with their page and the deposit link/, 'the name tidied');
  const job = (await pool.query(`select id, customer_name, survey_type, agent_access, estate_agent_id from jobs`)).rows;
  assert.equal(job.length, 1);
  assert.deepEqual([job[0].customer_name, job[0].survey_type, job[0].agent_access], ['Sam Patel', 'full-house', 'agent']);
  await p.click('.ag-sheet .pt-btn');
  /* The card (the owner, 17 Dec 2026): who it is for as they said, the survey in words, getting in, no Call or Email to themselves. */
  /* The page draws the enquiry first and the booking a moment later: read the card once the booking is on it. */
  await p.waitForFunction(() => /full house/.test((document.querySelector('.ag-card') || {}).innerText || ''), null, { timeout: 10000 });
  const card = (await p.innerText('.ag-card')).replace(/\s+/g, ' ');
  assert.match(card, /Tenant Sam Patel/);
  assert.match(card, /Survey Damp survey, full house/);
  assert.match(card, /Getting in You have the keys/);
  assert.match(card, /due from Sam/);
  assert.equal(await p.locator('.ag-card a[href^="tel:"], .ag-card a[href^="mailto:"]').count(), 0);
  assert.equal(await p.locator('.ag-sec h2.pt-label:has-text("Your properties")').count(), 0, 'no second "Your properties"');
  assert.equal(await p.innerText('h1'), 'CA Services', 'their name is the heading');
  /* Nothing said about getting in: taps, straight onto the card (the owner, 17 Dec 2026). */
  await pool.query('update jobs set agent_access = null');
  await p.reload(); await p.waitForSelector('.ag-card');
  await p.click('.ag-card >> text=Tell us how we get in');
  await p.click('.ag-card button:has-text("The tenant")');
  await p.fill('.ag-card input[aria-label="Their name (optional)"]', 'Iris Meadows');
  await p.fill('.ag-card input[aria-label="Their phone number (optional)"]', '07834 550536');
  await p.click('.ag-card button:has-text("Save")');
  await p.waitForFunction(() => /Access arranged with the tenant/.test(document.querySelector('.ag-card').innerText), null, { timeout: 10000 });
  assert.equal((await pool.query('select agent_access from jobs')).rows[0].agent_access, 'tenant');

  /* The same buyer again: their survey, no second enquiry or booking. */
  await p.click('.ag-book'); await p.waitForSelector('.ag-sheet.open');
  await details(p, { ...SAM, name: 'Sam Patel' }, { address: '12 Askew Road', postcode: 'W12 9NE' });
  assert.match(await sheet(p), /Already booked.*Sam Patel is already booked here for/);
  assert.equal((await pool.query('select count(*)::int as n from leads')).rows[0].n, 1);
  await p.click('.ag-sheet .pt-btn');

  /* Three days on, the visit is over: another visit here, the property filled in. */
  await pool.query('update jobs set job_date = current_date - 3 where id = $1', [job[0].id]);
  const q = await page();
  await q.click('text=Book another visit here'); await q.waitForSelector('.ag-sheet.open');
  assert.deepEqual([await q.inputValue('#ag-address'), await q.inputValue('#ag-town'), await q.inputValue('#ag-postcode')], ['12 Askew Road', 'London', 'W12 9NE']);
  await details(q, { name: 'Lou Fox', phone: '07700900999', email: 'lou@example.com' });
  await sizeAndTime(q);
  assert.equal((await pool.query(`select count(*)::int as n from jobs where customer_postcode = 'W12 9NE'`)).rows[0].n, 2);
  assert.deepEqual(p.errors.concat(q.errors), []);
});

/* Still to book (the owner, 17 Dec 2026): the agent picks the time, or sends the tenant a link that only picks a time. */
test('an enquiry still to book: the tenant\'s link picks a time and shows nothing else, and the agent can pick one too', { skip: !chromium && 'no browser' }, async () => {
  const mk = (name, phone, line1) => pool.query(`insert into leads (stage, site, session_id, first_name, phone, email, postcode, address_line1, town, referred_by)
    values ('complete', 'ati-london', gen_random_uuid(), $1, $2, 'x@example.com', 'W12 9NE', $3, 'London', 1) returning id`, [name, phone, line1]);
  const tenantLead = Number((await mk('Rhea Lund', '07700900555', '20 Askew Road')).rows[0].id);
  const agentLead = Number((await mk('Omar Hale', '07700900666', '22 Askew Road')).rows[0].id);
  const p = await page();
  const card = p.locator(`#lead-${tenantLead}`);
  await card.locator('text=Send a link to the tenant').click();
  await card.locator('text=Copy link').waitFor();
  assert.match(await card.innerText(), /Only picks a time/);
  const tok = (await pool.query('select tenant_token from leads where id = $1', [tenantLead])).rows[0].tenant_token;
  assert.ok(tok);

  const q = await page();
  await q.goto(`${base}/t/${tok}`);
  await q.waitForSelector('.pt-times button', { timeout: 15000 });
  const seen = await q.innerText('main');
  assert.match(seen, /20 Askew Road/);
  assert.doesNotMatch(seen, /Rhea|07700|£|report/i, 'nothing but the property and the times');
  await q.click('.pt-times button >> nth=0');
  await q.waitForFunction(() => /Time asked for|booked/.test(document.querySelector('main').innerText), null, { timeout: 15000 });
  assert.ok((await pool.query('select pencil_date from leads where id = $1', [tenantLead])).rows[0].pencil_date, 'held for us to confirm');
  await q.reload(); await q.waitForSelector('.tn-when');

  await p.reload(); await p.waitForSelector(`#lead-${agentLead}`);
  await p.locator(`#lead-${agentLead}`).locator('text=Pick a time').click();
  await p.waitForSelector('.ag-sheet .pt-times button', { timeout: 15000 });
  await p.click('.ag-sheet .pt-times button >> nth=0');
  await p.waitForFunction(() => /With us|Booked/.test(document.querySelector('.ag-sheet h2').textContent), null, { timeout: 15000 });
  assert.ok((await pool.query('select pencil_date from leads where id = $1', [agentLead])).rows[0].pencil_date);
  assert.deepEqual(p.errors.concat(q.errors), []);
});

test('a pre-purchase survey: optional while booking, the buyer\'s yes asked for, and added to from the card', { skip: !chromium && 'no browser' }, async () => {
  const p = await page(), pdf = (name) => ({ name, mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') });
  const files = async (n) => (await pool.query(`select coalesce(l.files, '{}') as files from leads l where l.first_name = 'Ada Moss'`)).rows[0]?.files.length === n;
  const until = async (f) => { for (let i = 0; i < 40; i += 1) { if (await f()) return true; await new Promise((r) => setTimeout(r, 150)); } return false; };
  await p.click('.ag-book'); await p.waitForSelector('.ag-sheet.open');
  await p.fill('#ag-address', '9 Askew Road'); await p.fill('#ag-postcode', 'w12 9ne'); await p.click('.ag-sheet .pt-btn');
  await p.fill('#ag-name', 'Ada Moss'); await p.fill('#ag-phone', '07700 900777'); await p.fill('#ag-email', 'ada@example.com'); await p.click('.ag-sheet .pt-btn');
  assert.equal(await p.locator('.ag-sheet .ag-tick').isVisible(), false, 'no tick until there is a file');
  await p.setInputFiles('.ag-sheet input[type=file]', pdf('homebuyer.pdf'));
  await p.click('.ag-sheet button:has-text("We have the keys")');
  assert.match(await sheet(p), /homebuyer\.pdf/, 'kept when the step redraws');
  if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/survey-book.png` });
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await p.click('.ag-sheet .pt-btn:not(.ghost)');
  assert.equal((await pool.query(`select 1 from leads where first_name = 'Ada Moss'`)).rowCount, 0, 'not without the buyer\'s yes');
  await p.check('.ag-sheet .ag-tick input'); await p.click('.ag-sheet .pt-btn:not(.ghost)');
  await p.waitForFunction(() => /The survey/.test(document.querySelector('.ag-sheet h2').textContent));
  assert.ok(await until(() => files(1)), 'on the enquiry');
  await sizeAndTime(p); await p.click('.ag-sheet .pt-btn');
  const card = p.locator('.ag-card', { hasText: '9 Askew Road' });
  await card.locator('text=With our surveyor').waitFor();
  /* A slow refresh landing after they open the box never closes it on them (CI caught it, 31 Dec 2026). */
  await p.waitForTimeout(600);
  await p.route(/doc=agent|agent/, async (r) => { if (r.request().resourceType() === 'fetch' && r.request().method() === 'GET') await new Promise((ok) => setTimeout(ok, 500)); await r.continue(); });
  await p.evaluate(() => { window.AGENT.reload(); });
  await card.locator('text=Add to the pre-purchase survey').click(); await p.waitForTimeout(900);
  assert.ok(await card.locator('button:has-text("Send it")').isVisible(), 'still open'); await p.unrouteAll({ behavior: 'wait' });
  await card.locator('button:has-text("Send it")').click(); assert.match(await card.innerText(), /Choose the survey first/);
  await card.locator('input[type=file]').setInputFiles(pdf('level-3.pdf')); await card.locator('button:has-text("Send it")').click(); assert.match(await card.innerText(), /Tick to say the buyer/);
  await card.locator('.ag-tick input').check(); if (process.env.SHOT) await card.screenshot({ path: `${process.env.SHOT}/survey-card.png` });
  await card.locator('button:has-text("Send it")').click();
  assert.ok(await until(() => files(2)), 'and the second'); assert.deepEqual(p.errors, []);
});
