/**
 * Odd cases around a visit (the owner, 24 Dec 2026): one that never happened
 * though the clock marked it done, one paid in full that morning, one the agent
 * never confirmed, and one put in too late at night for a text to reach them.
 * The customer's page says what is true each time.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'edges-secret-long-enough-xxxxxxxxxxx', IP_SALT: 'edges-salt-long-enough', SMS_AUTO: 'on', TWILIO_ACCOUNT_SID: 'ACtest', TWILIO_AUTH_TOKEN: 'test', TWILIO_FROM: 'Test' });
delete process.env.SMS_QUIET_HOURS;
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });

const { scopeFor } = await import('../lib/access.js');
const { callRoute } = await import('../lib/mcp/shared.js');
const sched = (await import('../lib/routes/admin/scheduling.js')).default;
const clients = (await import('../lib/routes/admin/clients.js')).default;
const { markSurveyed } = await import('../lib/auto-surveyed.js');
const { buildView, refundOwed } = await import('../lib/portal-view.js');
const { jobStage } = await import('../lib/journey.js');
const { goesAt, tooLate, ringInstead } = await import('../lib/late-text.js');
const { textBookedOrMoved, sendRow, queueText } = await import('../lib/texts.js');
const { sweepSystemTodos } = await import('../lib/todo-sweep.js');
const call = async (route, url, body) => callRoute(route, await scopeFor({ person: false, name: 'Owners' }), { method: 'POST', url, body });
const board = (body) => call(sched, '/api/admin/scheduling', { kind: 'job', ...body });

const schema = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
before(async () => {
  await pool.query(schema);
  await pool.query(`insert into job_rates (key, label, price_pence, surveyor_fee_pence, position) values ('localised', 'Localised', 21500, 11000, 1) on conflict (key) do nothing`);
});
beforeEach(async () => { await pool.query('truncate jobs, leads, todos, audit, notifications, sms_outbox, job_payments restart identity cascade'); });
after(async () => { await pool.end(); });

const parts = (at) => [at.toLocaleDateString('en-CA', { timeZone: 'Europe/London' }), at.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' })];
/* A survey starting `mins` from now, its deposit in. */
async function job(mins, { agent = false } = {}) {
  const [d, t] = parts(new Date(Date.now() + mins * 60000));
  const { rows: [j] } = await pool.query(`insert into jobs (site, status, surveyor, job_date, job_time, date_set, awaiting_agent, customer_name, customer_postcode, customer_phone, survey_type, survey_price_pence,
      surveyor_fee_pence, deposit_paid_at, tick_deposit_pence, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('ati-london', 'booked', 'tom', $1, $2, true, $3, 'Kim Shah', 'SE18 3RS', '07700900333', 'localised', 21500, 10000, now() - interval '5 days', 10750, 2000, 1500, 'scott', 'tom', 'ben') returning id`, [d, t, agent]);
  return Number(j.id);
}
const row = async (id) => (await pool.query(`select *, job_date::text as job_day, to_char(job_time, 'HH24:MI') as job_time from jobs where id = $1`, [id])).rows[0];
const page = async (id) => buildView(await row(id)).state;
const missed = async () => { const id = await job(-180); await markSurveyed(); assert.equal(await page(id), 'writing'); return id; };

test('a visit that didn\'t happen comes off the diary to wait for a new time, even paid in full', async () => {
  const id = await missed();
  await pool.query('update jobs set paid_at = now(), tick_paid_pence = 21500 where id = $1', [id]);
  assert.equal((await board({ op: 'unbook', id })).status, 200);
  const j = await row(id);
  assert.deepEqual([j.status, j.date_set, j.sched_stage], ['booked', false, 'waiting']);
  assert.match(j.sched_log.at(-1).note, /^The visit on .+ didn't happen\. Waiting for a new time\.$/);
  assert.equal(await page(id), 'waiting');
  assert.equal(jobStage(j), 'Waiting for time', 'no report is owed for a visit that never was');
  assert.equal(await markSurveyed(), 0, 'and the clock leaves it alone');
});

test('it can be postponed or closed instead; the late cancel keeps the deposit', async () => {
  const a = await missed();
  assert.equal((await board({ op: 'postpone', id: a, check: 'none' })).status, 200);
  assert.equal(await page(a), 'postponed');
  assert.match((await row(a)).sched_log.at(-1).note, /didn't happen\. Postponed, date unknown/);
  const b = await missed();
  assert.equal((await board({ op: 'close', id: b, reason: 'No answer' })).status, 200);
  const j = await row(b);
  assert.equal(await page(b), 'cancelled');
  assert.equal(refundOwed(j), 0);
});

test('once a report is in, or it is another trade, none of them touch it', async () => {
  const id = await missed();
  await pool.query("update jobs set report_path = 'leads/x/report.pdf' where id = $1", [id]);
  for (const op of ['unbook', 'postpone', 'close']) assert.equal((await board({ op, id })).status, 400, op);
  assert.equal((await row(id)).status, 'completed');
});

test('paid in full before the visit stays Booked; after it, Surveyed', async () => {
  const early = await job(60), late = await job(-180);
  for (const id of [early, late]) assert.equal((await call(clients, '/api/admin/clients', { id, paid: true })).status, 200);
  assert.deepEqual([(await row(early)).status, await page(early)], ['booked', 'booked']);
  assert.equal((await row(late)).status, 'completed');
});

test('a day the agent never confirmed still reads access being arranged', async () => {
  const id = await job(-60 * 26, { agent: true });
  await markSurveyed();
  assert.equal(await page(id), 'agent');
});

test('when a text would really arrive, summer and winter', () => {
  assert.equal(goesAt(new Date('2026-12-27T22:00:00Z')).toISOString(), '2026-12-28T09:00:00.000Z');
  assert.equal(goesAt(new Date('2026-12-28T06:00:00Z')).toISOString(), '2026-12-28T09:00:00.000Z');
  assert.equal(goesAt(new Date('2026-07-01T21:30:00Z')).toISOString(), '2026-07-02T08:00:00.000Z');
  assert.equal(goesAt(new Date('2026-12-28T14:00:00Z')).toISOString(), '2026-12-28T14:02:00.000Z');
  const night = new Date('2026-12-27T22:00:00Z');
  assert.equal(tooLate('2026-12-28', '08:00', night), true);
  assert.equal(tooLate('2026-12-28', '10:00', night), false);
  assert.equal(tooLate('2026-12-28', '08:00', new Date('2026-12-27T15:00:00Z')), false);
});

test('too late for a text: rung instead, once, and the to-do goes when it moves', async () => {
  const id = await job(1);
  const j = await row(id);
  await queueText({ kind: 'moved', site: 'ati-london', jobId: id, key: 'old' });
  await textBookedOrMoved(id, { first: false, date: j.job_day, time: j.job_time });
  await textBookedOrMoved(id, { first: false, date: j.job_day, time: j.job_time });
  assert.deepEqual((await pool.query('select status from sms_outbox')).rows, [{ status: 'cancelled' }], 'nothing left to go');
  const open = async () => (await pool.query('select text from todos where done_at is null')).rows.map((r) => r.text);
  assert.equal((await open()).length, 1);
  assert.match((await open())[0], /^Ring them now, no text can reach them in time/);
  assert.equal((await pool.query("select 1 from notifications where kind = 'ring'")).rows.length, 1);
  const [d, t] = parts(new Date(Date.now() + 3 * 86400000));
  await pool.query('update jobs set job_date = $2, job_time = $3 where id = $1', [id, d, t]);
  await sweepSystemTodos();
  assert.deepEqual(await open(), []);
  await ringInstead(id, d, t);
  await sweepSystemTodos();
  assert.equal((await open()).length, 1, 'kept while that visit is still to come');
});

test('a booked or moved text never goes once the visit has started', async () => {
  const id = await job(-20), j = await row(id);
  for (const kind of ['booked', 'moved']) {
    const q = await queueText({ kind, site: 'ati-london', jobId: id, key: kind, payload: { when: `${j.job_day} ${j.job_time}` } });
    await sendRow((await pool.query('select * from sms_outbox where id = $1', [q.id])).rows[0], { fetchImpl: () => { throw new Error('must not send'); } });
    const o = (await pool.query('select status, error from sms_outbox where id = $1', [q.id])).rows[0];
    assert.deepEqual([o.status, o.error], ['cancelled', 'The visit has already started.']);
  }
});

test('an alert spent on the old date is ready again for the new one', async () => {
  const id = await job(3 * 1440);
  await pool.query('update jobs set report_late_alerted_at = now(), unpaid_alerted_at = now() where id = $1', [id]);
  await pool.query(schema);
  const j = await row(id);
  assert.deepEqual([j.report_late_alerted_at, j.unpaid_alerted_at], [null, null]);
});
