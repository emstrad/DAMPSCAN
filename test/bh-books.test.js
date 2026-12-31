/**
 * Each survey business reads its own books (the audit, 21 Dec 2026): BH's Monday briefing, Friday money
 * check, Last 24 hours, Money in, What's next for the assistant, Left to set up, its split on Money and
 * rates, and the shared Stripe account said plainly. Nothing of ATi and DampScan's leaks into BH's, nor back.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'bh-books-secret-long-enough-xxxxxxxxxxx';
process.env.IP_SALT = 'bh-books-salt-long-enough';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', {
  namedExports: {
    sql: () => { throw new Error('not used'); },
    query: async (t, p = []) => (await pool.query(t, p)).rows,
    queryOne: async (t, p = []) => { const { rows } = await pool.query(t, p); return rows[0] || null; },
    ping: async () => true
  }
});
let pushes = [];
globalThis.fetch = async (url, init) => { try { pushes.push(JSON.parse(init.body)); } catch { /* not a push */ } return { ok: true, status: 200, json: async () => ({}) }; };

const { SURVEY_BUSINESSES, OWN_BUSINESSES, DAMP_GROUP, sitesOf } = await import('../lib/survey-brands.js');
const OWN = OWN_BUSINESSES[0], SITE = sitesOf(OWN)[0], NAME = SURVEY_BUSINESSES[OWN].name;
const { runWeekly } = await import('../lib/weekly-summary.js');
const { alertFridayMoney } = await import('../lib/friday-money.js');
const { overnight } = await import('../lib/overnight.js');
const { moneyIn } = await import('../lib/money-in.js');
const { readiness } = await import('../lib/readiness.js');
const { ourShare, SHARED_NOTE } = await import('../lib/company-money-parts.js');
const { MILESTONES } = await import('../lib/growth-plan.js');
const { BRIEF_TOOLS } = await import('../lib/mcp/brief-tools.js');
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { callRoute } = await import('../lib/mcp/shared.js');
const { scopeFor } = await import('../lib/access.js');
const rates = (await import('../lib/routes/admin/rates.js')).default;
const owners = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true });

async function lead(site, name, email) {
  return Number((await pool.query(`insert into leads (session_id, site, stage, first_name, email, postcode) values (gen_random_uuid(), $1, 'complete', $2, $3, 'BH1 1AA') returning id`, [site, name, email])).rows[0].id);
}
async function surveyDone(site, name) {
  return Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, job_date, date_set, survey_price_pence, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ($1, 'completed', $2, 'BH1 1AA', (now() at time zone 'Europe/London')::date - 10, true, 30000, 0, 0, '', '', '') returning id`, [site, name])).rows[0].id);
}

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => {
  await pool.query('truncate leads, jobs, job_payments, notifications, todos restart identity cascade');
  pushes = [];
  process.env.NTFY_TOPIC = 'bh-books-test-topic';
});
after(async () => { await pool.end(); });

test("an own business's Monday briefing opens its own Week", async () => {
  await lead(SITE, 'Bea', 'bea@example.com');
  await runWeekly(new Date('2026-10-12T06:30:00Z'));
  const brief = pushes.find((p) => p.title === `Monday briefing: ${NAME}`);
  assert.ok(brief, pushes.map((p) => p.title).join(', '));
  assert.match(brief.click, new RegExp(`/company\\.html\\?area=${OWN}#week$`));
  assert.ok(!pushes.some((p) => p.title === `Last week: ${NAME}`), 'never the quoted trades\' weekly line');
  assert.equal(Number((await pool.query(`select count(*) from notifications where kind = 'briefing' and business_slug = $1`, [SITE])).rows[0].count), 1);
});

test('the Friday money check is one alert per survey business, each with its own figure and link', async () => {
  await surveyDone(SITE, 'Bea Owes');
  await surveyDone(DAMP_GROUP[0], 'Kim Owes');
  const out = await alertFridayMoney(new Date('2026-10-23T08:00:00Z'));
  assert.equal(out.sent, 2);
  const own = pushes.find((p) => p.title.includes(NAME));
  assert.match(own.title, /1 unpaid, £300/);
  assert.match(own.click, new RegExp(`area=${OWN}`));
  assert.ok(!/Kim/.test(own.message));
  const main = pushes.find((p) => !p.title.includes(NAME));
  assert.ok(main && /Kim/.test(main.message) && !/Bea/.test(main.message));
  assert.equal((await alertFridayMoney(new Date('2026-10-23T09:00:00Z'))).skipped, 'sent', 'once a Friday');
});

test("What's next's Last 24 hours and Money in read the business being shown", async () => {
  const j = await surveyDone(SITE, 'Bea Paid');
  await pool.query(`insert into job_payments (job_id, amount_pence, label, external_ref) values ($1, 15000, 'deposit', 'stripe:test1')`, [j]);
  const m = await moneyIn([SITE]);
  assert.equal(m.rows.length, 1);
  assert.equal((await moneyIn(DAMP_GROUP)).rows.length, 0, 'none of it on ATi and DampScan');
  const o = await overnight([SITE]);
  assert.ok(o);
  assert.equal(o.lines.find((l) => l.key === 'paid').n, 1);
});

test("the assistant's What's next holds every survey business it manages, each labelled", async () => {
  await lead(SITE, 'Bea', 'bea@example.com');
  await lead(DAMP_GROUP[0], 'Kim', 'kim@example.com');
  const out = await callTool(await owners(), { name: 'whats_next', arguments: {} });
  assert.equal(out.isError, false, JSON.stringify(out.content));
  const data = out.structuredContent || JSON.parse(out.content[0].text);
  const bea = data.rows.find((r) => r.customer === 'Bea'), kim = data.rows.find((r) => r.customer === 'Kim');
  assert.ok(bea && kim, JSON.stringify(data.rows));
  assert.equal(bea.company, NAME);
  assert.equal(bea.business, SITE);
  assert.equal(data.rows.filter((r) => r.customer === 'Kim').length, 1, 'once each');
});

test('Left to set up asks for every brand\'s sender and bank details', async () => {
  const r = await readiness();
  const all = JSON.stringify(r);
  assert.ok(all.includes(`Its name in Vercel: TWILIO_FROM_${SITE.toUpperCase()}.`), all.slice(0, 400));
  assert.ok(all.includes(`Bank details on ${(await import('../lib/survey-brands.js')).SURVEY_BRANDS[SITE].short} customer pages`));
});

test('Money and rates with ?area= explains that business\'s own split', async () => {
  const out = await callRoute(rates, await owners(), { url: `/api/admin/rates?area=${OWN}` });
  assert.equal(out.status, 200);
  assert.deepEqual(out.data.settings.shares, SURVEY_BUSINESSES[OWN].shares);
  assert.equal(out.data.settings.taxBp, SURVEY_BUSINESSES[OWN].taxBp);
  const main = await callRoute(rates, await owners(), { url: '/api/admin/rates' });
  assert.notDeepEqual(main.data.settings.shares, SURVEY_BUSINESSES[OWN].shares);
  const refused = await callRoute(rates, await owners(), { method: 'POST', url: `/api/admin/rates?area=${OWN}`, body: { settings: { taxBp: 0 } } });
  assert.equal(refused.status, 400);
});

test('the shared Stripe account is said, and the other business\'s money taken off what is ours', () => {
  assert.ok(SHARED_NOTE.includes(NAME));
  const s = ourShare({ available: 10000, pending: 5000, paidOut: 0, payouts: 0 }, 12000);
  assert.deepEqual([s.available, s.pending, s.othersHeld, s.shared], [0, 3000, 12000, true]);
  assert.deepEqual(ourShare({ error: true }, 5), { error: true });
});

test('milestones name no region, and still_to_pay takes every brand', () => {
  assert.ok(!MILESTONES.some((m) => /South East/.test(m.say)));
  const tool = BRIEF_TOOLS.find((t) => JSON.stringify(t).includes('still_to_pay'));
  assert.ok(JSON.stringify(tool).includes(`"${SITE}"`));
});

test('free_slots says plainly when nobody covers the patch yet', async () => {
  const out = await callTool(await owners(), { name: 'free_slots', arguments: { surveyor: 'Tom', postcode: 'BH1 1AA' } });
  const data = out.structuredContent || JSON.parse(out.content[0].text);
  assert.deepEqual(data.slots, []);
  assert.match(data.tip, /^Nobody covers \w+ yet: confirm by phone/);
});
