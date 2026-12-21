/**
 * A surveyor's own login (the owner, 21 Dec 2026: "they can log in, set it all up quick, do what they need
 * to do, see their hours"), and a new surveyor set up from the staff card being offered for bookings.
 * Strict: everything My account reads or writes is the signed-in person's own, whatever the request says.
 * Stripe is a pretend one here (fetch to api.stripe.com answered in the test).
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { hash, Algorithm } from '@node-rs/argon2';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'staff-self-test-secret-long-enough-xxx';
process.env.IP_SALT = 'staff-self-test-salt';
process.env.STAFF_ACCESS_CODE = '5528';

const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', {
  namedExports: {
    sql: () => { throw new Error('not used'); },
    query: async (t, p = []) => (await pool.query(t, p)).rows,
    queryOne: async (t, p = []) => { const { rows } = await pool.query(t, p); return rows[0] || null; },
    ping: async () => true
  }
});

/* The pretend Stripe: an account per call to /accounts, a fresh link per call to /account_links. */
const calls = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init = {}) => {
  if (!String(url).startsWith('https://api.stripe.com')) return realFetch(url, init);
  calls.push({ url: String(url), body: String(init.body || '') });
  const n = calls.length;
  const data = /\/account_links$/.test(url) ? { url: `https://connect.stripe.com/setup/${n}` } : /\/accounts$/.test(url) ? { id: `acct_${n}` } : { id: 'acct_x', payouts_enabled: false, capabilities: {} };
  return new Response(JSON.stringify(data), { status: 200, headers: { 'content-type': 'application/json' } });
};

const login = (await import('../lib/routes/auth/login.js')).default;
const dispatch = (await import('../api/admin/[action].js')).default;
const S = await import('../lib/staff.js');
const { freeSlots } = await import('../lib/availability.js');
const { uncovered } = await import('../lib/patches.js');

const req = ({ method = 'GET', url, body, headers = {} }) => ({ method, url, body, headers: { host: 'dampscan.co.uk', 'x-forwarded-for': '203.0.113.10', 'user-agent': 't', ...headers }, socket: { remoteAddress: '203.0.113.10' } });
function res() {
  const r = { statusCode: 200, headers: {}, body: undefined, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, getHeader(k) { return this.headers[k.toLowerCase()]; }, write(c) { this.body = (this.body || '') + c; }, end(p) { if (p) this.body = (this.body || '') + p; } };
  r.json = () => (r.body ? JSON.parse(r.body) : null);
  return r;
}
async function call(h, init) { const q = req(init); const s = res(); await h(q, s); return s; }
const signIn = async (code) => {
  const r = await call(login, { method: 'POST', url: '/api/auth/login', body: { code } });
  const raw = r.getHeader('set-cookie');
  return r.statusCode === 200 ? { cookie: (Array.isArray(raw) ? raw.join('; ') : String(raw)).split(';')[0] } : null;
};
async function person(name, code, grants, level = 'work') {
  const h = await hash(code, { algorithm: Algorithm.Argon2id });
  const { rows } = await pool.query('insert into people (name, passcode_hash) values ($1,$2) returning id', [name, h]);
  for (const g of grants) await pool.query('insert into grants (person_id, business_slug, level) values ($1,$2,$3)', [rows[0].id, g, level]);
  return { id: Number(rows[0].id), ...(await signIn(code)) };
}
const api = (who, method, url, body) => call(dispatch, { method, url, body, headers: { cookie: who.cookie } });
let owners, TODAY, DAY;

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_test_pretend';
  calls.length = 0;
  await pool.query('truncate leads, jobs, people, audit, todos, recruits, payout_accounts, payout_transfers, surveyor_hours, surveyor_usual, surveyor_day_set restart identity cascade');
  await pool.query(`insert into postcode_geo (postcode, lat, lon) values ('BH88AA', 50.73, -1.84), ('BH13AA', 50.72, -1.88) on conflict (postcode) do update set lat = excluded.lat, lon = excluded.lon`);
  TODAY = (await pool.query(`select (now() at time zone 'Europe/London')::date::text as d`)).rows[0].d;
  DAY = new Date(Date.parse(TODAY + 'T12:00:00Z') + 4 * 86400000).toISOString().slice(0, 10);
  owners = await signIn('5528');
  S.forgetStaff();
});
after(async () => { delete process.env.STRIPE_SECRET_KEY; globalThis.fetch = realFetch; S.forgetStaff(); await pool.end(); });

const job = (site, surveyor, name, fee, paid) => pool.query(`insert into jobs (site, status, surveyor, job_date, job_time, date_set, customer_name, customer_postcode, survey_price_pence, surveyor_fee_pence, paid_at,
    tax_bp, lead_bp, lead_earner, partner_a, partner_b) values ($1, 'completed', $2, $3, '10:00', true, $4, 'BH1 3AA', 29500, $5, $6, 0, 0, '', '', '')`,
  [site, surveyor, TODAY, name, fee, paid ? new Date() : null]);

test('a new surveyor set up on the staff card is offered for BH\'s times, and only while BH is their patch', async () => {
  const dave = await person('Dave', 'dave-1001', ['bh']);
  await person('Ben', 'ben-10001', ['dampscan']);
  await pool.query(`insert into surveyor_hours (surveyor, on_date, start_time, end_time) values ('dave', $1, '09:00', '13:00'), ('ben', $1, '09:00', '13:00')`, [DAY]);
  await S.loadStaff({ fresh: true });
  assert.equal(uncovered(['bh']), 'bournemouth');
  assert.deepEqual(await freeSlots({ today: TODAY, sites: ['bh'], postcode: 'BH8 8AA', perSurveyor: true }), [], 'nobody until someone covers Bournemouth');
  await api(owners, 'POST', '/api/admin/team', { op: 'patches', id: dave.id, patches: ['bournemouth'] });
  await api(owners, 'POST', '/api/admin/team', { op: 'home', id: dave.id, postcode: 'BH8 8AA' });
  const who = [...new Set((await freeSlots({ today: TODAY, sites: ['bh'], postcode: 'BH8 8AA', perSurveyor: true })).map((s) => s.surveyor))];
  assert.deepEqual(who, ['dave'], 'Dave, never Kent\'s Ben');
  assert.equal(uncovered(['bh']), null);
  assert.deepEqual(S.homeOf('dave').area, 'BH8', 'his day starts from home');
  await api(owners, 'POST', '/api/admin/team', { op: 'patches', id: dave.id, patches: [] });
  assert.deepEqual(await freeSlots({ today: TODAY, sites: ['bh'], postcode: 'BH8 8AA', perSurveyor: true }), [], 'patch off, offered nowhere for BH');
});

test('My account is the signed-in person\'s own: their fees only, no prices, a link only for their own key', async () => {
  const dave = await person('Dave', 'dave-1002', ['bh']);
  await person('Ben', 'ben-10002', ['bh']);
  await job('bh', 'dave', 'Kim Lee', 9000, true);
  await job('bh', 'ben', 'Sam Roe', 8000, true);
  const mine = (await api(dave, 'GET', '/api/admin/account')).json();
  assert.equal(mine.key, 'dave');
  assert.equal(mine.pay.length, 1);
  assert.deepEqual(mine.pay[0].lines.map((l) => [l.customer, l.fee]), [['Kim', 9000]]);
  const text = JSON.stringify(mine);
  assert.ok(!text.includes('8000') && !text.includes('29500') && !text.includes('Sam'), 'never another\'s fee or a customer\'s price');
  assert.equal(mine.pay[0].account, 'none');
  /* Asking for someone else's link still makes their own. */
  const link = (await api(dave, 'POST', '/api/admin/account', { op: 'stripe', person: 'ben' })).json();
  assert.match(link.url, /^https:\/\/connect\.stripe\.com\/setup\//);
  assert.deepEqual((await pool.query('select person from payout_accounts')).rows.map((r) => r.person), ['dave']);
  assert.ok(calls.some((c) => /return_url=.*account\.html/.test(decodeURIComponent(c.body))), 'back to My account');
  const again = (await api(dave, 'POST', '/api/admin/account', { op: 'stripe' })).json();
  assert.notEqual(again.url, link.url, 'every press a fresh link');
  assert.equal((await pool.query('select count(*)::int as n from payout_accounts')).rows[0].n, 1, 'one account, on their key');
  assert.equal((await api(dave, 'GET', '/api/admin/account')).json().pay[0].account, 'started', 'started, not finished');
  assert.equal((await api(dave, 'GET', '/api/admin/payouts?area=bh')).statusCode, 403, 'the Payouts tab is never theirs');
  assert.equal((await api(dave, 'POST', '/api/admin/team', { op: 'stripe', id: 1 })).statusCode, 403, 'nor a link for anyone else');
  assert.equal((await api(owners, 'GET', '/api/admin/account')).statusCode, 404, 'the owners\' code has no account');
});

test('Stripe not switched on: the Pay part says so and offers nothing broken; an account follows the key through a rename', async () => {
  const dave = await person('Dave', 'dave-1003', ['bh']);
  await pool.query("insert into payout_accounts (person, stripe_account, ready) values ('dave', 'acct_9', false)");
  delete process.env.STRIPE_SECRET_KEY;
  const pay = (await api(dave, 'GET', '/api/admin/account')).json().pay[0];
  assert.equal(pay.stripe, false);
  const refused = (await api(dave, 'POST', '/api/admin/account', { op: 'stripe' })).json();
  assert.match(refused.error, /not switched on/);
  await api(owners, 'POST', '/api/admin/team', { op: 'name', id: dave.id, name: 'David Smith' });
  const c = (await api(owners, 'GET', `/api/admin/team?id=${dave.id}`)).json().card;
  assert.equal(c.pay[0].account, 'started', 'still his account after the rename');
  const none = await person('Rob', 'rob-10001', ['dampscan']);
  assert.deepEqual((await api(none, 'GET', '/api/admin/account')).json().pay, [], 'a business with no payouts has no Pay part');
});
