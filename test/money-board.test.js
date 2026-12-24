/**
 * The money board (lib/money-board.js, the owner, 24 Dec 2026): the big number
 * follows Stripe live and Tide from the balance typed in, counts each pound
 * once, and opens only to the owners or the wall screen's own link.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'board-secret-long-enough-xxxxxxxxxxxx', IP_SALT: 'board-salt', STRIPE_SECRET_KEY: 'sk_test_board' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });

const { boardView, tideNow } = await import('../lib/money-board.js');
const { boardStats } = await import('../lib/board-stats.js');
const { moneyIn } = await import('../lib/money-in.js');
const handler = (await import('../api/admin/[action].js')).default;
const { signSession, COOKIE_NAME } = await import('../lib/session.js');

let stripe;
const realFetch = globalThis.fetch;
before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  globalThis.fetch = async (url) => ({ ok: true, json: async () => (String(url).includes('/balance') ? { available: [{ amount: stripe.available, currency: 'gbp' }], pending: [{ amount: stripe.pending, currency: 'gbp' }] } : { data: stripe.payouts }) });
});
beforeEach(async () => {
  stripe = { available: 200000, pending: 7000, payouts: [] };
  await pool.query("truncate jobs, job_payments, paid_out, expenses restart identity cascade; update money_board set tide_pence = null, tide_at = null, tide_payouts = '[]', link_hash = null, options = '{}'");
});
after(async () => { globalThis.fetch = realFetch; await pool.end(); });

const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const job = async (name, price = 29500, site = 'ati-london') => Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, tax_bp, lead_bp, lead_earner, partner_a, partner_b, date_set, job_date, job_time)
  values ($3, 'booked', $1, 'SE4 1XZ', 'full-house', $2, 'tom', 13000, 2000, 0, 'scott', 'tom', 'ben', true, current_date + 3, '09:00') returning id`, [name, price, site])).rows[0].id);
const pay = (id, pence, ref, label = 'payment', fee = 0) => pool.query('insert into job_payments (job_id, amount_pence, label, external_ref, fee_pence) values ($1, $2, $3, $4, $5)', [id, pence, label, ref, fee]);

async function hit(method, path, { body, key, person } = {}) {
  const n = Math.floor(Date.now() / 1000);
  const headers = { host: 'x', ...(key ? { 'x-board-key': key } : {}), ...(person === null ? {} : { cookie: `${COOKIE_NAME}=${signSession({ sub: person || 0, name: person ? 'Ronnie' : 'Owners', role: person ? 'staff' : 'admin', person: Boolean(person), jti: 'b', iat: n, exp: n + 600 })}` }) };
  const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; }, writeHead(c) { this.statusCode = c; return this; }, end(b) { this.body = b; } };
  await handler({ method, url: path, headers, body, socket: {} }, res);
  return { status: res.statusCode, data: JSON.parse(res.body || '{}') };
}

test('the number is Stripe, its payouts on their way, and Tide from the balance typed in', async () => {
  stripe.payouts = [{ id: 'po_old', amount: 50000, status: 'paid' }];
  assert.equal((await hit('POST', '/api/admin/board', { body: { op: 'tide', pence: 400000 } })).status, 200);
  let v = await boardView();
  assert.deepEqual([v.total, v.tide, v.stripe, v.estimate], [607000, 400000, 207000, false], 'the payout already in Tide is not counted again');
  /* Stripe sends 90000: on its way it is still ours, and landing changes nothing. */
  stripe.available = 110000; stripe.payouts.unshift({ id: 'po_new', amount: 90000, status: 'in_transit' });
  assert.equal((await boardView()).total, 607000);
  stripe.payouts[0].status = 'paid';
  v = await boardView();
  assert.deepEqual([v.total, v.tide, v.stripe], [607000, 490000, 117000]);
  /* Pay and a cost take it down; tax moved to savings is still the company's, tax paid to HMRC is not. */
  await pool.query("insert into paid_out (person_key, amount_pence, paid_on, how, book) values ('tom', 100000, $1, 'Bank transfer', 'new'), ('tax', 50000, $1, 'Moved to tax savings', 'new')", [today]);
  await pool.query("insert into expenses (spent_on, amount_pence, category) values ($1, 5000, 'Google Ads'), ($1::date - 3, 7000, 'Software')", [today]);
  v = await boardView();
  assert.equal(v.tide, 385000, 'an old cost logged late was already in the balance');
  assert.deepEqual(v.paid.map((p) => [p.who, p.pence]), [['Tom', 100000]]);
  await pool.query("insert into paid_out (person_key, amount_pence, paid_on, how, book) values ('tax', 20000, $1, 'Paid to HMRC', 'new')", [today]);
  assert.equal((await boardView()).tide, 365000);
});

test('a card payment is only in Stripe; a transfer is only in Tide', async () => {
  await hit('POST', '/api/admin/board', { body: { op: 'tide', pence: 100000 } });
  const kim = await job('Kim Lee'), raj = await job('Mr Raj Patel', 44500);
  await pay(kim, 14750, 'stripe:pi_1', 'deposit', 241);
  await pay(raj, 44500, 'tide:abc', 'balance');
  await pool.query('update jobs set deposit_paid_at = now(), tick_deposit_pence = 14750 where id = $1', [kim]);
  await pool.query('update jobs set deposit_paid_at = now(), paid_at = now(), tick_paid_pence = 44500 where id = $1', [raj]);
  const v = await boardView();
  assert.equal(v.tide, 144500);
  assert.deepEqual(v.in.map((p) => [p.name, p.area, p.pence, p.net, p.how, p.full]).sort(), [['Kim', 'SE4', 14750, 14509, 'Card', false], ['Raj', 'SE4', 44500, 44500, 'Bank', true]]);
  assert.equal(v.month, 59250); assert.equal(v.today, 59250); assert.equal(v.streak, 1);
  assert.ok(!JSON.stringify(v).includes('Lee') && !JSON.stringify(v).includes('1XZ'), 'first name and district only');
  assert.equal(new Set((await moneyIn(['ati-london'])).rows.map((r) => r.key)).size, 2);
});

test('money in the old Revolut book is never on it', async () => {
  const old = await job('Old One');
  await pool.query("update jobs set paid_at = now(), tick_paid_pence = 29500, money_book = 'old' where id = $1", [old]);
  const v = await boardView();
  assert.deepEqual([v.month, v.in.length, v.tide, v.estimate], [0, 0, 0, true]);
});

test('Tide with nothing recorded since is what was typed in', () => {
  assert.equal(tideNow({ pence: 123, at: new Date().toISOString(), payouts: [] }, { rows: [], paidOut: [], costs: [], payouts: null }), 123);
});

test('days, records, streak and the race with last month', () => {
  const r = (day, pence) => ({ day, pence });
  const s = boardStats([r('2027-01-04', 50000), r('2027-01-05', 90000), r('2027-01-20', 20000), r('2027-02-02', 30000), r('2027-02-03', 40000), r('2027-02-04', 95000), r('2027-02-04', -1000)], '2027-02-04');
  assert.deepEqual(s.days, [0, 30000, 40000, 94000]);
  assert.deepEqual(s.best, { day: { on: '2027-01-05', pence: 90000 }, week: { on: '2027-01-04', pence: 140000 }, month: { on: '2027-01', pence: 160000 } });
  assert.deepEqual([s.today, s.week, s.month, s.streak], [94000, 164000, 164000, 3]);
  assert.deepEqual(s.race, { month: '2027-01', then: 50000 }, 'to the same day of last month');
  assert.equal(boardStats([r('2026-12-24', 1)], '2026-12-25').race, null, 'November was not a whole month of the company\'s');
  assert.equal(boardStats([r('2026-12-24', 1)], '2026-12-25').streak, 1, 'today not done yet never breaks it');
});

test('only the owners open it, or the wall link, which opens nothing else and can be switched off', async () => {
  assert.equal((await hit('GET', '/api/admin/board', { person: null })).status, 401);
  const { rows: [p] } = await pool.query("insert into people (name, active, passcode_hash) values ('Ronnie', true, 'x') returning id");
  await pool.query("insert into person_businesses (person_id, business_slug, level) values ($1, 'dampscan', 'work')", [p.id]).catch(() => null);
  assert.ok([401, 403].includes((await hit('GET', '/api/admin/board', { person: Number(p.id) })).status), 'never a surveyor');
  const { data } = await hit('POST', '/api/admin/board', { body: { op: 'link' } });
  const key = data.path.split('#k=')[1];
  assert.ok(key.length >= 32);
  assert.ok(!(await pool.query('select link_hash from money_board')).rows[0].link_hash.includes(key), 'only its hash is kept');
  const wall = await hit('GET', '/api/admin/board', { key, person: null });
  assert.equal(wall.status, 200); assert.ok(!wall.data.owner && !wall.data.link);
  assert.deepEqual((await hit('GET', `/api/admin/board?v=${encodeURIComponent(wall.data.v)}`, { key, person: null })).data, { ok: true, same: true });
  assert.equal((await hit('POST', '/api/admin/board', { key, person: null, body: { op: 'tide', pence: 1 } })).status, 403, 'reading only');
  assert.equal((await hit('GET', '/api/admin/pay', { key, person: null })).status, 401, 'and nothing else');
  assert.equal((await hit('GET', '/api/admin/board', { key: key + 'x', person: null })).status, 403);
  await hit('POST', '/api/admin/board', { body: { op: 'unlink' } });
  assert.equal((await hit('GET', '/api/admin/board', { key, person: null })).status, 403);
});

test('switches keep; everyone\'s pay hidden never leaves the server; a new payment moves the stamp', async () => {
  await pool.query("insert into paid_out (person_key, amount_pence, paid_on, how, book) values ('ben', 100000, $1, 'Bank transfer', 'new')", [today]);
  await hit('POST', '/api/admin/board', { body: { op: 'options', options: { pay: false, rain: false, volume: 4, made_up: true } } });
  const a = (await hit('GET', '/api/admin/board')).data;
  assert.deepEqual(a.options, { pay: false, rain: false, volume: 1 });
  assert.equal(a.owed, null); assert.deepEqual(a.paid.map((p) => p.pence), [null]);
  await pay(await job('Kim'), 14750, 'stripe:pi_9', 'deposit');
  const b = (await hit('GET', `/api/admin/board?v=${encodeURIComponent(a.v)}`)).data;
  assert.ok(!b.same && b.in[0].pence === 14750);
  for (const bad of ['', null, 'lots']) assert.equal((await hit('POST', '/api/admin/board', { body: { op: 'tide', pence: bad } })).status, 400);
});
