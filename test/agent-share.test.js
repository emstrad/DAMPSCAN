/**
 * Who sees the report (the owner, 28 Dec 2026): an agent who instructs and pays us does; one who only put us in touch
 * does once the customer says yes on their page, and stops when they change their mind; never another agent, never
 * before it is paid; reports already open to agents stay open. Clicked through on both pages at phone size.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'agent-share-secret-long-enough-xxxxxxxxx', IP_SALT: 'agent-share-salt-long-enough' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => '' });
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }
const quote = (await import('../api/quote.js')).default;
const P = await import('../lib/agent-portal.js'), S = await import('../lib/agent-share.js'), B = await import('../lib/agent-book.js');
const { agentWords } = await import('../lib/agent-alerts.js');
const { agentsOnly } = await import('../lib/agency-customer.js');
const { setAgentView } = await import('../lib/agent-job-view.js');
const { issuePortal, findPortal } = await import('../lib/portal.js');
const SCHEMA = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const root = new URL('../public', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2' };
let server, base, browser;
before(async () => {
  await pool.query(SCHEMA);
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); req.query = Object.fromEntries(u.searchParams);
    if (u.pathname === '/api/quote') return quote(req, res);
    const p = u.pathname.startsWith('/a/') ? '/agent.html' : u.pathname.startsWith('/m/') ? '/my.html' : decodeURIComponent(u.pathname);
    try { const body = await readFile(join(root, p)); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`;
  if (chromium) browser = await chromium.launch();
});
beforeEach(async () => { await pool.query('truncate jobs, leads, estate_agents, notifications, sms_outbox, todos, rate_hits restart identity cascade'); });
after(async () => { if (browser) await browser.close(); server.close(); await pool.end(); });

const agent = async (name = 'Harbour Homes', email = 'sales@harbourhomes.example') => (await pool.query(`insert into estate_agents (name, site, email, phone, portal_token) values ($1, 'ati-london', $2, '020 7946 0000', $3) returning *`, [name, email, `tok_${name.replace(/\W/g, '')}_abcdefghijklmnop`])).rows[0];
const job = async (a, email = 'dan@example.com') => (await pool.query(`insert into jobs (site, status, customer_name, customer_email, customer_postcode, customer_address, estate_agent_id, survey_price_pence, date_set, job_date, job_time, tax_bp, lead_bp, lead_earner, partner_a, partner_b, reserve_bp, fee_bp, fee_floor_pence, split_bp, paid_at, deposit_paid_at, survey_sent_at, report_ready_at, report_path)
  values ('ati-london', 'paid', 'Dan Reed', $2, 'SE7 8NQ', '27 Charlton Lane', $1, 29500, true, current_date - 2, '10:00', 2000, 0, 'scott', 'tom', 'ben', 0, 0, 0, 5000, now(), now(), now(), now(), 'leads/r.pdf') returning *`, [a.id, email])).rows[0];
const card = async (a) => { const v = await P.agentView(await P.agentByToken(a.portal_token)); return [...v.needsYou, ...v.current, ...v.finished][0]; };
const file = async (a, j) => (await fetch0(`${base}/api/quote?doc=agent&t=${a.portal_token}&file=report&job=${j.id}`)).status;
const { request } = await import('node:http');
const fetch0 = (url) => new Promise((ok, no) => { const r = request(url, (res) => { res.resume(); ok({ status: res.statusCode }); }); r.on('error', no); r.end(); });
const row = async (j) => { const t = (await issuePortal(j.id)).split('t=')[1]; return (await findPortal(t)).job; };

test('put us in touch only: locked, on the page and by the link, until the customer says yes; and locked again when they change their mind', async () => {
  const a = await agent(), j = await job(a);
  assert.deepEqual([(await card(a)).report, (await card(a)).mayRead, await file(a, j)], [false, false, 403]);
  const r = await row(j);
  assert.deepEqual(await S.sharesFor(r), [{ id: Number(a.id), name: 'Harbour Homes', pays: false, shared: false, asked: false }]);
  assert.equal((await S.shareReport(r, { agent: a.id, yes: true })).ok, true);
  assert.equal((await card(a)).report, true); assert.notEqual(await file(a, j), 403);
  await S.shareReport(await row(j), { agent: a.id, yes: false });
  assert.deepEqual([(await card(a)).report, await file(a, j)], [false, 403]);
  assert.match(JSON.stringify((await pool.query('select sched_log from jobs')).rows[0]), /can see their report.*can't see their report/);
});

test('the agent instructs and pays: theirs to open, the customer told not asked, and their page to pay from', async () => {
  const a = await agent(), j = await job(a);
  assert.match((await setAgentView(j.id, { instructs: true }, 'Scott')).said, /instructs and pays us/);
  const c = await card(a); assert.deepEqual([c.report, c.pays], [true, true]);
  assert.deepEqual((await S.sharesFor(await row(j))).map((x) => x.pays), [true]);
  assert.equal((await S.shareReport(await row(j), { agent: a.id, yes: false })).error, 'not_found', 'not the customer\'s to switch off');
  await pool.query(`update jobs set paid_at = null, status = 'completed'`);
  const owed = await card(a); assert.equal(owed.report, false, 'never before it is paid'); assert.match(owed.page, /my\.html\?t=/);
  await setAgentView(j.id, { instructs: false }, 'Scott'); assert.equal((await card(a)).page, null);
});

test('the agency is the customer by its own email domain: it instructs us; free mail never counts', async () => {
  const a = await agent('Evalon', 'office@evalon.example'), j = await job(a, 'eva@evalon.example');
  assert.equal((await card(a)).report, true); assert.deepEqual(await S.sharesFor(await row(j)), [], 'not asked about itself');
  await pool.query(`update estate_agents set email = 'evalon@gmail.com'; update jobs set customer_email = 'dan@gmail.com'`);
  assert.equal((await card(a)).report, false);
});

test('permission is for that agent: another put on the card later starts again', async () => {
  const a = await agent(), j = await job(a);
  await S.shareReport(await row(j), { agent: a.id, yes: true });
  const b = await agent('Riverside', 'hi@riverside.example'); await pool.query('update jobs set estate_agent_id = $1', [b.id]);
  assert.equal((await card(b)).report, false); assert.equal((await S.shareReport(await row(j), { agent: a.id, yes: true })).error, 'not_found');
  assert.equal(await file(a, j), 404);
});

test('Quick book: we are paying makes them the customer, on the job once booked, and their own number may be texted', async () => {
  const a = await agent();
  const book = (payer, phone) => B.quickBook(a, { address: `${payer} Road`, postcode: 'SE7 8NQ', name: 'Eva Cole', phone, email: `${payer}@example.com`, access: 'agent', payer });
  const ours = await book('agent', '07700 900111'), theirs = await book('customer', '07700 900222');
  const got = (await pool.query('select id, agent_instructs from leads order by id')).rows.map((x) => x.agent_instructs);
  assert.deepEqual(got, [true, false]); assert.ok(ours.leadId && theirs.leadId);
  const r = { agent_phone: '07700900111', phone: '07700900111', customer_email: 'eva@gmail.com' };
  assert.equal(agentsOnly(r), true); assert.equal(agentsOnly({ ...r, agent_instructs: true }), false);
});

test('the agent\'s text says who to ask; reports already open to agents stay open when this came in', async () => {
  const r = { id: 1, site: 'ati-london', portal_token: 'x', customer_name: 'Dan Reed', address: '27 Charlton Lane', paid: true, estate_agent_id: 5, agent: { id: 5 } };
  assert.match(agentWords(r, 'report'), /Dan needs to say you can see it/); assert.match(agentWords({ ...r, agent_share: { 5: true } }, 'report'), /It is on your page/);
  const a = await agent(), j = await job(a);
  await pool.query('alter table jobs drop column agent_share'); await pool.query(SCHEMA);
  assert.equal((await card(a)).report, true); await S.shareReport(await row(j), { agent: a.id, yes: false }); await pool.query(SCHEMA);
  assert.equal((await card(a)).report, false, 'a merge never undoes the customer\'s no');
});

test('clicked: the agent asks, the customer taps yes, the agent opens it; and stop sharing', { skip: !chromium && 'no browser' }, async () => {
  const a = await agent(), j = await job(a), link = (await issuePortal(j.id)).split('t=')[1];
  const open = async (path) => { const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-GB' }); await ctx.route(/^https?:\/\/(?!127\.0\.0\.1[:/])/, (r) => r.abort());
    const p = await ctx.newPage(); p.setDefaultTimeout(10000); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message)); await p.goto(base + path); return p; };
  const shot = async (p, n) => { if (process.env.SHOT) await p.screenshot({ path: `${process.env.SHOT}/${n}.png`, fullPage: true }); };
  const fits = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  const ag = await open(`/a/${a.portal_token}`); await ag.locator('text=Dan needs to say you can see it').waitFor();
  await ag.click('text=Ask Dan to share the report'); assert.match(decodeURIComponent(await ag.locator('.ag-share a').first().getAttribute('href')), /Yes, share it/); await shot(ag, 'share-agent'); assert.ok(await fits(ag));
  const me = await open(`/m/${link}`); await me.locator('text=Can Harbour Homes see your report?').waitFor(); await shot(me, 'share-customer'); assert.ok(await fits(me));
  await me.click('text=Yes, share it'); await me.locator('.pt-share').waitFor({ state: 'detached' });
  await ag.reload(); await ag.locator('text=Open the report').waitFor();
  await me.click('text=Who can see your report'); await me.click('text=Stop sharing'); await me.locator('text=can\u2019t see it').waitFor({ state: 'attached' });
  await ag.reload(); await ag.locator('text=Dan needs to say you can see it').waitFor();
  assert.deepEqual(me.errors.concat(ag.errors), []);
});
