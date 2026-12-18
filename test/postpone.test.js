/**
 * Postponed with the deposit held (the owner, 14 Dec 2026: Toby paid a deposit
 * and put the survey off to a date unknown): off the diary, no text, quiet on
 * What's next until the check-in, their page saying the deposit is held with
 * Book a new time; booking again clears it, and cancelling refunds it in full.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'postpone-secret-long-enough-xxxxxxxxx';
process.env.IP_SALT = 'postpone-salt-long-enough';

const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', {
  namedExports: {
    sql: () => { throw new Error('not used'); },
    query: async (t, p = []) => (await pool.query(t, p)).rows,
    queryOne: async (t, p = []) => { const { rows } = await pool.query(t, p); return rows[0] || null; },
    ping: async () => true
  }
});

const { scopeFor } = await import('../lib/access.js');
const { callRoute } = await import('../lib/mcp/shared.js');
const route = (await import('../lib/routes/admin/scheduling.js')).default;
const { nextUp } = await import('../lib/next-up.js');
const { buildView, refundOwed } = await import('../lib/portal-view.js');
const { canRebook } = await import('../lib/portal-rebook.js');
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { londonToday } = await import('../lib/pipeline.js');
const owners = () => scopeFor({ person: false, name: 'Owners' });
const call = async (body) => callRoute(route, await owners(), { method: 'POST', url: '/api/admin/scheduling', body });
const plus = (n) => new Date(Date.parse(`${londonToday()}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query(`insert into job_rates (key, label, price_pence, surveyor_fee_pence, position) values ('localised', 'Localised', 21500, 11000, 1) on conflict (key) do nothing`);
});
beforeEach(async () => { await pool.query('truncate jobs, leads, todos, audit, notifications, sms_outbox, job_payments restart identity cascade'); });
after(async () => { await pool.end(); });

async function toby() {
  const { rows: [j] } = await pool.query(`insert into jobs (site, status, surveyor, job_date, job_time, date_set, customer_name, customer_postcode, customer_phone, survey_type, survey_price_pence,
      deposit_paid_at, tick_deposit_pence, tax_bp, lead_bp, lead_earner, partner_a, partner_b, reserve_bp, fee_bp, fee_floor_pence, split_bp)
    values ('ati-london', 'booked', 'tom', $1, '10:00', true, 'Toby Purce', 'SE18 3RS', '07700900333', 'localised', 21500, now() - interval '5 days', 10750, 0, 0, '', '', '', 0, 0, 0, 5000) returning id`, [plus(10)]);
  return Number(j.id);
}
const row = async (id) => (await pool.query("select *, job_date::text as job_day from jobs where id = $1", [id])).rows[0];

test('postpone takes it off the diary with the deposit held, a check-in date and no text', async () => {
  const id = await toby();
  const out = await call({ op: 'postpone', kind: 'job', id, check: plus(30) });
  assert.equal(out.status, 200, JSON.stringify(out.data));
  const j = await row(id);
  assert.equal(j.date_set, false);
  assert.equal(j.status, 'booked', 'still theirs, never cancelled');
  assert.ok(j.postponed_at && j.deposit_paid_at, 'the deposit tick stays');
  assert.equal(new Date(j.next_contact_on).toISOString().slice(0, 10) <= plus(30), true);
  assert.equal(j.sched_stage, 'postponed', 'in the Postponed column');
  assert.match(j.sched_log.at(-1).note, /Postponed, date unknown\. £107\.50 deposit held until they book again/);
  assert.deepEqual((await pool.query('select kind, status from sms_outbox')).rows, [], 'no text');
  await pool.query("update jobs set status = 'cancelled' where id = $1", [id]);
  assert.equal((await call({ op: 'postpone', kind: 'job', id })).status, 400, 'only a booked survey');
});

test('What\'s next keeps it quiet until the check-in, then it is ours to ring', async () => {
  const id = await toby();
  await call({ op: 'postpone', kind: 'job', id, check: plus(30) });
  const s = await owners();
  let r = (await nextUp(s, ['ati-london'], { persist: false })).rows.find((x) => x.jobId === id);
  assert.deepEqual([r.lane, r.next, r.postponed], ['them', 'Postponed, £107.50 deposit held', true]);
  await pool.query('update jobs set postpone_check_on = current_date where id = $1', [id]);
  r = (await nextUp(s, ['ati-london'], { persist: false })).rows.find((x) => x.jobId === id);
  assert.deepEqual([r.lane, r.next], ['us', 'Check in: postponed, £107.50 deposit held']);
});

test('their page says the deposit is held and offers a new time; booking clears it; cancelling refunds it all', async () => {
  const id = await toby();
  await call({ op: 'postpone', kind: 'job', id });
  const j = await row(id);
  const v = buildView(j);
  assert.equal(v.state, 'postponed');
  assert.ok(canRebook(j, v));
  await pool.query("update jobs set date_set = true, job_time = '11:00' where id = $1", [id]);
  assert.equal((await row(id)).postponed_at, null, 'any way a date is set clears it');
  await call({ op: 'postpone', kind: 'job', id });
  await pool.query("update jobs set status = 'cancelled' where id = $1", [id]);
  const c = await row(id);
  assert.equal(refundOwed(c, { paidPence: 10750, refundedPence: 0, depositPence: 10750 }), 10750, 'no time booked, so a full refund');
});

test('ChatGPT postpones through the same step, never an enquiry', async () => {
  const id = await toby();
  const out = await callTool({ ...(await owners()), viaAssistant: true }, { name: 'move_on_board', arguments: { ref: `job:${id}`, to: 'postpone', check_on: plus(14) } });
  assert.equal(out.isError, false, JSON.stringify(out.content));
  assert.match(out.content[0].text, /postponed: off the diary and now in the Postponed column on Scheduling, £107\.50 deposit held for the new date/);
  assert.ok((await row(id)).postponed_at);
});
