/**
 * The Postponed column and the money lists (the owner, 18 Dec 2026), on the two real cases:
 * Mina (DA16): put off after her visit date had passed, nothing paid, her card saying not to
 * chase; she showed on "Payments to collect" and in "Get back to". Joe (TN9): deposit paid by
 * card and refunded in full, then postponed; his card still read the deposit as paid.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'postpone-col-secret-long-enough-xxxxx';
process.env.IP_SALT = 'postpone-col-salt';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });

const { scopeFor } = await import('../lib/access.js');
const { callRoute } = await import('../lib/mcp/shared.js');
const route = (await import('../lib/routes/admin/scheduling.js')).default;
const { board, logContact } = await import('../lib/scheduling.js');
const { owed } = await import('../lib/due-sections.js');
const { actionsFor } = await import('../lib/work.js');
const { nextUp } = await import('../lib/next-up.js');
const { reportsOwed } = await import('../lib/surveys.js');
const { dueFollowUps } = await import('../lib/next-contact.js');
const { depositChase } = await import('../lib/money-todos.js');
const { depositState, untickRefunded, postponeFacts, saysNoChase } = await import('../lib/postponed.js');
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { londonToday } = await import('../lib/pipeline.js');

const SCHEMA = new URL('../db/schema.sql', import.meta.url);
const SITES = ['dampscan', 'ati-london'];
const owners = () => scopeFor({ person: false, name: 'Owners' });
const plus = (n) => new Date(Date.parse(`${londonToday()}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const COLS = 'tax_bp, lead_bp, lead_earner, partner_a, partner_b, reserve_bp, fee_bp, fee_floor_pence, split_bp';
const ZERO = "0, 0, '', '', '', 0, 0, 0, 5000";
const row = async (id) => (await pool.query('select *, postpone_check_on::text as check_on from jobs where id = $1', [id])).rows[0];
let mina, joe;

before(async () => {
  await pool.query(await readFile(SCHEMA, 'utf8'));
  await pool.query('truncate jobs, leads, todos, audit, notifications, sms_outbox, job_payments restart identity cascade');
  /* As the live cards stood before the change: postponed in Waiting for time, the check-in overwritten. */
  mina = Number((await pool.query(`insert into jobs (site, status, surveyor, job_date, date_set, customer_name, customer_postcode, customer_phone, survey_price_pence,
      sched_stage, postponed_at, next_contact_on, next_contact_why, note, ${COLS})
    values ('dampscan', 'booked', 'tom', $1, false, 'Mina Annum', 'DA16 1SP', '07903906705', 44500, 'waiting', now() - interval '1 day', $2, 'Reply to their email',
      $3, ${ZERO}) returning id`, [plus(-7), londonToday(),
    '28 Warwick Road. Quoted £445.\n17 Dec: Postponed: Mina emailed to say the seller has unexpectedly passed away. Visit on hold. Wait for Mina to get in touch; do not chase the agents or sellers for a date.'])).rows[0].id);
  joe = Number((await pool.query(`insert into jobs (site, status, surveyor, job_date, date_set, customer_name, customer_postcode, customer_phone, survey_price_pence,
      deposit_paid_at, tick_deposit_pence, sched_stage, postponed_at, next_contact_on, next_contact_why, ${COLS})
    values ('dampscan', 'booked', 'tom', $1, false, 'Joe', 'TN9 1TR', '07766250423', 67900, now() - interval '2 days', 33950, 'waiting', now(), $2, 'Postponed: check in with them', ${ZERO}) returning id`,
  [plus(4), plus(28)])).rows[0].id);
  /* Postponed the old way: off the diary, still in Waiting for time (the new trigger would file them at once). */
  await pool.query('alter table jobs disable trigger jobs_postpone_clear');
  await pool.query("update jobs set date_set = false, sched_stage = 'waiting' where id = any($1::bigint[])", [[mina, joe]]);
  await pool.query('alter table jobs enable trigger jobs_postpone_clear');
  await pool.query(`insert into job_payments (job_id, amount_pence, label, note, external_ref) values ($1, 33950, 'deposit', 'Card', 'stripe:cs_joe'),
      ($1, -33950, 'refund', 'Refunded to card by Staff', 'stripe-refund:re_joe')`, [joe]);
  /* The one-off runs as the merge re-applies the schema. */
  await pool.query("delete from cron_beats where name = 'postponed_column_2026_12_18'");
  await pool.query(await readFile(SCHEMA, 'utf8'));
});
after(async () => { await pool.end(); });

test('the one-off puts both in the Postponed column, Mina waiting for her, Joe\'s refunded deposit no longer ticked', async () => {
  const m = await row(mina), j = await row(joe);
  assert.deepEqual([m.sched_stage, m.check_on], ['postponed', null], 'Mina\'s card says not to chase');
  assert.deepEqual([j.sched_stage, j.check_on, j.deposit_paid_at], ['postponed', plus(28), null]);
  assert.match(j.sched_log.at(-1).note, /Deposit no longer ticked: refunded/);
  assert.equal(depositState(await postponeFacts(mina)).words, 'no deposit paid');
  assert.equal(depositState(await postponeFacts(joe)).words, 'deposit refunded £339.50');
});

test('neither is on any money list, deposit chase, report list or follow-up', async () => {
  const s = await owners();
  const ids = (list) => list.map((x) => Number(x.jobId || x.id));
  assert.deepEqual(ids(await owed(SITES)).filter((x) => [mina, joe].includes(x)), [], 'Payments to collect');
  const work = await actionsFor(s, SITES);
  for (const g of work.groups) assert.deepEqual(g.items.filter((i) => [mina, joe].includes(Number(i.jobId))).map((i) => i.what), [], g.key);
  assert.deepEqual(ids(await reportsOwed(SITES)).filter((x) => [mina, joe].includes(x)), [], 'Reports');
  assert.deepEqual(ids(await dueFollowUps(SITES)).filter((x) => [mina, joe].includes(x)), [], 'Get back to');
  await pool.query("update jobs set booked_at = now() - interval '5 days' where id = $1", [joe]);
  assert.equal(await depositChase(), 0, 'no deposit to-do for a postponed survey');
});

test('the board and What\'s next show the Postponed column with the deposit as it really is', async () => {
  const b = await board(SITES, londonToday());
  const card = (id) => b.cards.find((c) => c.kind === 'job' && c.id === id);
  assert.equal(card(mina).stage, 'postponed');
  assert.deepEqual([card(mina).postponed.wait, card(mina).postponed.deposit.words], [true, 'no deposit paid']);
  assert.match(card(mina).postponed.reason, /seller has unexpectedly passed away/);
  assert.deepEqual([card(joe).postponed.checkOn, card(joe).postponed.deposit.words], [plus(28), 'deposit refunded £339.50']);
  const rows = (await nextUp(await owners(), SITES, { persist: false })).rows;
  const r = (id) => rows.find((x) => x.jobId === id);
  assert.deepEqual([r(mina).lane, r(mina).next, r(mina).why, r(mina).owedPence], ['them', 'Postponed, no deposit paid', 'Waiting for them to get in touch', 0]);
  assert.deepEqual([r(joe).lane, r(joe).next, r(joe).stage], ['them', 'Postponed, deposit refunded £339.50', 'Postponed']);
});

test('a filed email from before it was put off changes nothing; one after brings it back once; our call settles it', async () => {
  const before = new Date(Date.now() - 3 * 86400000).toISOString();
  await logContact('job', mina, { at: before, by: 'Owners', how: 'email', dir: 'in', note: 'They emailed' });
  assert.equal((await row(mina)).check_on, null);
  await logContact('job', mina, { at: new Date().toISOString(), by: 'Owners', how: 'email', dir: 'in', note: 'They emailed: ready to book' });
  assert.equal((await row(mina)).check_on, londonToday(), 'they wrote: ours to answer today');
  assert.ok((await dueFollowUps(SITES)).some((f) => Number(f.id) === mina));
  await logContact('job', mina, { at: new Date(Date.now() + 1000).toISOString(), by: 'Tom', how: 'call', note: 'Rang her back' });
  assert.equal((await row(mina)).check_on, null, 'answered: wait for them again');
});

test('postponing says the money as it is and waits when the card says not to chase; moving or booking it takes it out', async () => {
  await pool.query("update jobs set postponed_at = null, sched_stage = 'waiting', date_set = true, job_time = '10:00', job_date = $2 where id = $1", [mina, plus(5)]);
  const call = async (body) => callRoute(route, await owners(), { method: 'POST', url: '/api/admin/scheduling', body });
  const out = await call({ op: 'postpone', kind: 'job', id: mina, reason: 'Seller passed away' });
  assert.equal(out.status, 200, JSON.stringify(out.data));
  assert.equal(out.data.said, 'Postponed, date unknown. No deposit paid: nothing held. Waiting for them to get in touch: no check-in. Why: Seller passed away');
  assert.deepEqual([(await row(mina)).sched_stage, (await row(mina)).postpone_reason], ['postponed', 'Seller passed away']);
  await call({ op: 'move', kind: 'job', id: mina, to: 'waiting' });
  assert.deepEqual([(await row(mina)).sched_stage, (await row(mina)).postponed_at], ['waiting', null], 'moved out, no longer postponed');
  const tool = await callTool({ ...(await owners()), viaAssistant: true }, { name: 'move_on_board', arguments: { ref: `job:${mina}`, to: 'postpone', check_on: plus(20) } });
  assert.match(tool.content[0].text, /now in the Postponed column on Scheduling, no deposit paid\. Check in .+\. No text went\./);
  await pool.query("update jobs set date_set = true, job_time = '11:00', job_date = $2 where id = $1", [mina, plus(30)]);
  const m = await row(mina);
  assert.deepEqual([m.postponed_at, m.sched_stage, m.check_on], [null, 'waiting', null], 'booked again: out of the column');
  assert.equal(saysNoChase('Wait for Mina to get in touch; do not chase'), true);
  assert.equal(saysNoChase('Chase the deposit on Friday'), false);
});

test('a card refund takes off the tick it no longer covers', async () => {
  const id = Number((await pool.query(`insert into jobs (site, status, surveyor, job_date, date_set, job_time, customer_name, customer_postcode, survey_price_pence, deposit_paid_at, tick_deposit_pence, ${COLS})
    values ('dampscan', 'booked', 'tom', $1, true, '10:00', 'Kim', 'ME19 4AA', 29500, now(), 14750, ${ZERO}) returning id`, [plus(6)])).rows[0].id);
  await pool.query(`insert into job_payments (job_id, amount_pence, label, external_ref) values ($1, 14750, 'deposit', 'stripe:cs_kim'), ($1, -5000, 'refund', 'stripe-refund:re_kim')`, [id]);
  assert.match(await untickRefunded(id, 'Tom'), /Deposit no longer ticked: £50 refunded, £97\.50 held/);
  assert.equal((await row(id)).deposit_paid_at, null);
  assert.equal(await untickRefunded(id, 'Tom'), null, 'once');
});
