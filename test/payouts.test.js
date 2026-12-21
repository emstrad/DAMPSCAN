/**
 * BH Damp Survey's payouts through Stripe Connect (the owner, 20 Dec 2026): the surveyor's fee, then
 * Scott's and Tom's halves after card fees and 20% tax, each funded from the customer's own card
 * payment; bank money and anyone not set up is left to pay by hand; never paid twice.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
const alerts = [];
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
mock.module('../lib/notify.js', { namedExports: { notify: async (a) => { alerts.push(a); } } });
process.env.STRIPE_SECRET_KEY = 'sk_test_x';
process.env.BH_PAYOUTS = 'on';
/* BH pays its surveyors only (the owner, 20 Dec 2026); paying everyone is tested on it too, switched per test. */
const BIZ = (await import('../lib/survey-brands.js')).SURVEY_BUSINESSES;
const P = await import('../lib/payouts.js');
const V = await import('../lib/payouts-view.js');

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => { BIZ.bh.payouts = true; await pool.query('truncate jobs, job_payments, payout_accounts, payout_transfers restart identity cascade'); alerts.length = 0; });
after(async () => { await pool.end(); });

/* A pretend Stripe: payment intents point at their charge; every transfer is kept. */
function fakeStripe() {
  const transfers = [];
  const api = async (path, opts = {}) => {
    if (path.startsWith('/payment_intents/')) return { latest_charge: 'ch_' + path.split('/').pop().slice(3) };
    if (path === '/transfers') { transfers.push(opts.body); return { id: 'tr_' + transfers.length }; }
    throw new Error('unexpected ' + path);
  };
  return { api, transfers };
}

async function bhSurvey({ surveyor = 'jake', card = [29500], bank = 0, fee = 400 } = {}) {
  const id = (await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date, paid_at, lead_earner, partner_a, partner_b)
    values ('bh', 'completed', 'Kim Lee', 'BH8 9AA', 'full-house', 29500, $1, 13000, true, current_date - 1, now(), 'scott', 'tom', 'ben') returning id`, [surveyor])).rows[0].id;
  for (const [i, pence] of card.entries()) await pool.query(`insert into job_payments (job_id, amount_pence, paid_on, label, external_ref, fee_pence) values ($1, $2, current_date, 'deposit', $3, $4)`, [id, pence, `stripe:pi_${id}${i}`, i === 0 ? fee : 0]);
  if (bank) await pool.query(`insert into job_payments (job_id, amount_pence, paid_on, label) values ($1, $2, current_date, 'balance')`, [id, bank]);
  return Number(id);
}
const ready = (person) => pool.query(`insert into payout_accounts (person, stripe_account, ready) values ($1, $2, true)`, [person, 'acct_' + person]);

test('who gets what: the surveyor\'s fee, then half each of what is left after card fees and 20% tax', () => {
  const { payees, tax } = P.splitFor({ survey_price_pence: 29500, fees: 400, surveyor: 'jake', surveyor_fee_pence: 13000, tax_bp: 2000, shares: { scott: 5000, tom: 5000 } });
  assert.equal(tax, 5820);
  assert.deepEqual(payees, [{ person: 'jake', pence: 13000 }, { person: 'scott', pence: 5140 }, { person: 'tom', pence: 5140 }]);
});

test('paid in full by card: each person paid from the customer\'s own payment, once', async () => {
  for (const p of ['jake', 'scott', 'tom']) await ready(p);
  const id = await bhSurvey({ card: [14750, 14750] });
  const s = fakeStripe();
  const out = await P.payOut(id, { api: s.api });
  assert.deepEqual(out.byHand, []);
  assert.equal(s.transfers.reduce((t, x) => t + x.amount, 0), 13000 + 5140 + 5140);
  assert.ok(s.transfers.every((t) => t.source_transaction && t.destination.startsWith('acct_') && t.currency === 'gbp'));
  assert.deepEqual(s.transfers.filter((t) => t.destination === 'acct_jake').map((t) => t.amount), [13000]);
  assert.equal((await P.payOut(id, { api: s.api })).skipped, 'done', 'never twice');
  const log = (await pool.query('select sched_log from jobs where id = $1', [id])).rows[0].sched_log;
  assert.match(log.at(-1).note, /^Paid out: £130 to Jake, £51\.40 to Scott, £51\.40 to Tom\.$/);
});

test('the balance paid by bank, and anyone not set up, are left to pay by hand with why', async () => {
  await ready('jake'); await ready('scott');
  const id = await bhSurvey({ card: [14750], bank: 14750 });
  const s = fakeStripe();
  const out = await P.payOut(id, { api: s.api });
  assert.equal(s.transfers.reduce((t, x) => t + x.amount, 0), 14750, 'only what came in by card');
  const hand = Object.fromEntries(out.byHand.map((b) => [b.person, b]));
  assert.equal(hand.tom.why, 'No Stripe account set up');
  assert.equal(hand.scott.pence, 5140 - (14750 - 13000));
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].business, 'bh');
  const rows = (await pool.query(`select status, count(*)::int n from payout_transfers group by 1 order by 1`)).rows;
  assert.deepEqual(rows, [{ status: 'by_hand', n: 2 }, { status: 'sent', n: 2 }]);
});

test('never anything but BH, and nothing until paid in full', async () => {
  const id = await bhSurvey();
  await pool.query(`update jobs set paid_at = null where id = $1`, [id]);
  assert.equal((await P.payOut(id, { api: fakeStripe().api })).skipped, 'not_paid');
  await pool.query(`update jobs set paid_at = now(), site = 'ati-london' where id = $1`, [id]);
  assert.equal((await P.payOut(id, { api: fakeStripe().api })).skipped, 'not_paid');
});

test('BH pays its surveyors only: the fee goes by Stripe, Scott and Tom\'s halves stay in its account', async () => {
  BIZ.bh.payouts = 'surveyor';
  await ready('jake');
  const id = await bhSurvey({ card: [14750, 14750] });
  const s = fakeStripe();
  const out = await P.payOut(id, { api: s.api });
  assert.deepEqual(s.transfers.map((t) => [t.destination, t.amount]), [['acct_jake', 13000]]);
  assert.deepEqual(out.byHand, []);
  const v = await V.payoutsView('bh');
  assert.equal(v.owed, 0);
  assert.equal(v.people[0].lines[0].state, 'paid');
  assert.equal(v.people[0].lines[0].how, 'Stripe');
});

test('the Payouts tab: owed, coming and paid by hand, marked paid once', async () => {
  BIZ.bh.payouts = 'surveyor';
  const paid = await bhSurvey({ card: [], bank: 29500 });
  const s = fakeStripe();
  await P.payOut(paid, { api: s.api });
  const coming = await bhSurvey({ surveyor: 'ronnie' });
  await pool.query('update jobs set paid_at = null where id = $1', [coming]);
  let v = await V.payoutsView('bh');
  assert.equal(v.owed, 13000);
  assert.equal(v.coming, 13000);
  const jake = v.people.find((p) => p.person === 'jake');
  assert.equal(jake.lines[0].why, 'No Stripe account set up');
  assert.ok((await V.markPaid({ jobId: paid, person: 'jake' }, 'bh', 'Scott')).ok);
  assert.equal((await V.markPaid({ jobId: paid, person: 'jake' }, 'bh', 'Scott')).error, 'Already paid.');
  assert.equal((await V.markPaid({ jobId: coming, person: 'ronnie' }, 'bh', 'Scott')).error, 'The customer has not paid in full yet.');
  v = await V.payoutsView('bh');
  assert.equal(v.owed, 0);
  assert.equal(v.people.find((p) => p.person === 'jake').lines[0].how, 'By hand');
});

test('the card payment and the hourly run arriving together pay once, with one alert', async () => {
  BIZ.bh.payouts = 'surveyor';
  const id = await bhSurvey({ card: [], bank: 29500 });
  const s = fakeStripe();
  await Promise.all([P.payOut(id, { api: s.api }), P.payOut(id, { api: s.api })]);
  const rows = (await pool.query('select count(*)::int as n from payout_transfers where job_id = $1', [id])).rows[0];
  assert.equal(rows.n, 1);
  assert.equal(alerts.length, 1);
});
