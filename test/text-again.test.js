/* Send again from the Texts page (lib/text-again.js, the owner, 18 Dec 2026):
   a stopped text can be seen and sent again, past the check that stopped it,
   two minutes to stop it, never to the agent's own number. */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'again-secret-long-enough-xxxxxxxxxxxxxx';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });

const T = await import('../lib/texts.js');
const A = await import('../lib/text-again.js');
const SITES = ['ati-london', 'dampscan'];

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => {
  await pool.query('truncate jobs, leads, todos, estate_agents, sms_outbox, sms_templates restart identity cascade');
  Object.assign(process.env, { SMS_AUTO: 'on', TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM_ATI: 'ATi Damp', SMS_QUIET_HOURS: 'off' });
});
after(async () => { await pool.end(); });

const DAY = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
const job = async () => Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, customer_phone, survey_price_pence, date_set, job_date, job_time, surveyor, tax_bp, lead_bp, lead_earner, partner_a, partner_b, reserve_bp, fee_bp, fee_floor_pence, split_bp)
    values ('ati-london', 'booked', 'Kim Lee', 'N4 4ED', '07700 900123', 29500, true, $1, '09:00', 'tom', 0, 0, '', '', '', 0, 0, 0, 5000) returning id`, [DAY])).rows[0].id);
const sendAll = async (sent) => {
  await pool.query("update sms_outbox set send_after = now() - interval '1 second' where status = 'waiting'");
  return T.flushDue({ fetchImpl: async (u, o) => { sent.push(Object.fromEntries(o.body)); return { ok: true, json: async () => ({ sid: 'SM' + sent.length }) }; } });
};

test('a stopped text shows its words, goes again after two minutes past the check, and the first stays stopped', async () => {
  const id = await job();
  await T.queueText({ kind: 'booked', site: 'ati-london', jobId: id, key: 'b' });
  await pool.query("update sms_outbox set status = 'cancelled', error = 'Stopped by Scott.'");
  const first = (await pool.query('select id from sms_outbox')).rows[0].id;
  const d = await A.textDetail(first, SITES);
  assert.match(d.words, /^Hi Kim, you're booked in/);
  assert.equal(d.canAgain, true);
  assert.equal((await A.textDetail(first, ['dampscan'])), null, 'another brand\'s text is not seen');
  const out = await A.queueAgain(first, SITES, 'Scott');
  assert.equal(out.ok, true);
  const again = (await pool.query('select * from sms_outbox where id = $1', [out.id])).rows[0];
  assert.equal(again.status, 'waiting');
  assert.ok(new Date(again.send_after) - Date.now() > 100000, 'two minutes to stop it');
  assert.equal(again.created_by, 'Scott');
  /* The survey lost its date meanwhile: the first check would stop it, sent again it goes. */
  await pool.query('update jobs set date_set = false where id = $1', [id]);
  const sent = [];
  assert.equal(await sendAll(sent), 1);
  assert.equal(sent[0].To, '+447700900123');
  assert.match(sent[0].Body, /^Hi Kim, you're booked in/);
  const after1 = (await pool.query('select id, status from sms_outbox order by id')).rows.map((r) => r.status);
  assert.deepEqual(after1, ['cancelled', 'sent']);
  assert.equal((await A.queueAgain(out.id, SITES, 'Scott')).ok, true, 'a sent one can go again too');
});

test('never while still waiting, and never to the estate agent\'s own number', async () => {
  const id = await job();
  await T.queueText({ kind: 'booked', site: 'ati-london', jobId: id, key: 'b' });
  const first = (await pool.query('select id from sms_outbox')).rows[0].id;
  assert.equal((await A.queueAgain(first, SITES, 'Scott')).error, 'still_waiting');
  await pool.query("update sms_outbox set status = 'cancelled', error = 'Stopped by Scott.'");
  const ag = (await pool.query("insert into estate_agents (site, name, phone) values ('ati-london', 'Evalon', '07700 900123') returning id")).rows[0].id;
  await pool.query('update jobs set estate_agent_id = $2 where id = $1', [id, ag]);
  await A.queueAgain(first, SITES, 'Scott');
  const sent = [];
  await sendAll(sent);
  assert.equal(sent.length, 0);
  const last = (await pool.query('select status, error from sms_outbox order by id desc limit 1')).rows[0];
  assert.equal(last.status, 'cancelled');
  assert.match(last.error, /estate agent/);
});
