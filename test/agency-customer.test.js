/* The agency as the customer (lib/agency-customer.js, the owner, 18 Dec 2026: Eva at
   Evalon Estates got no booked text). Strict: the agent's own number gets the
   customer's texts only when the customer's email is at the agency's own domain. */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'agency-secret-long-enough-xxxxxxxxxxxxx';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });

const T = await import('../lib/texts.js');
const A = await import('../lib/text-again.js');
const { agencyIsCustomer, agentsOnly } = await import('../lib/agency-customer.js');
const { agentAlerts } = await import('../lib/agent-alerts.js');

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => {
  await pool.query('truncate jobs, leads, todos, estate_agents, sms_outbox, sms_templates restart identity cascade');
  Object.assign(process.env, { SMS_AUTO: 'on', TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM_DAMPSCAN: 'DampScan', SMS_QUIET_HOURS: 'off' });
});
after(async () => { await pool.end(); });

const DAY = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);
async function card({ email, agentEmail = null, website = null, agentPhone = '07581 530606' }) {
  const ag = (await pool.query('insert into estate_agents (name, phone, email, website) values ($1, $2, $3, $4) returning id', ['Evalon Estates', agentPhone, agentEmail, website])).rows[0].id;
  return Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, customer_phone, customer_email, estate_agent_id, survey_price_pence, date_set, job_date, job_time, surveyor, tax_bp, lead_bp, lead_earner, partner_a, partner_b, reserve_bp, fee_bp, fee_floor_pence, split_bp)
    values ('dampscan', 'booked', 'Eva', 'DA12 1JQ', '07581530606', $1, $2, 29500, true, $3, '14:00', 'tom', 0, 0, '', '', '', 0, 0, 0, 5000) returning id`, [email, ag, DAY])).rows[0].id);
}
async function booked(id) {
  await T.queueText({ kind: 'booked', site: 'dampscan', jobId: id, key: 'b' });
  await pool.query("update sms_outbox set send_after = now() - interval '1 second' where status = 'waiting'");
  const sent = [];
  await T.flushDue({ fetchImpl: async (u, o) => { sent.push(Object.fromEntries(o.body)); return { ok: true, json: async () => ({ sid: 'SM1' }) }; } });
  return { sent, row: (await pool.query('select status, error from sms_outbox order by id desc limit 1')).rows[0] };
}

test('only the agency\'s own domain counts, never free mail or another domain', () => {
  assert.equal(agencyIsCustomer({ customerEmail: 'eva@evalonestates.com', agentSite: 'https://evalonestates.com' }), true);
  assert.equal(agencyIsCustomer({ customerEmail: 'eva@evalonestates.com', agentSite: 'www.evalonestates.com/' }), true);
  assert.equal(agencyIsCustomer({ customerEmail: 'Eva@EvalonEstates.com', agentEmail: 'lettings@evalonestates.com' }), true);
  assert.equal(agencyIsCustomer({ customerEmail: 'eva@gmail.com', agentEmail: 'evalon@gmail.com' }), false, 'free mail is never proof');
  assert.equal(agencyIsCustomer({ customerEmail: 'buyer@other.co.uk', agentSite: 'evalonestates.com' }), false);
  assert.equal(agencyIsCustomer({ customerEmail: 'eva@evalonestates.com' }), false, 'nothing known of the agency');
  assert.equal(agencyIsCustomer({ customerEmail: '', agentSite: 'evalonestates.com' }), false);
  assert.equal(agentsOnly({ agent_phone: '+44 7581 530606', phone: '07581530606', customer_email: 'x@gmail.com' }), true);
  assert.equal(agentsOnly({ agent_phone: '07700 900000', phone: '07581530606' }), false, 'a different number is the customer\'s own');
});

test('the agency as the customer gets its booked text; the agent\'s number on a buyer\'s card still gets nothing', async () => {
  let r = await booked(await card({ email: 'eva@evalonestates.com', website: 'https://evalonestates.com' }));
  assert.equal(r.row.status, 'sent');
  assert.equal(r.sent[0].To, '+447581530606');
  assert.match(r.sent[0].Body, /^Hi Eva/);
  assert.equal((await pool.query("select count(*)::int as n from todos where text like 'No mobile%'")).rows[0].n, 0);

  await pool.query('truncate jobs, todos, estate_agents, sms_outbox restart identity cascade');
  r = await booked(await card({ email: 'buyer@gmail.com', website: 'https://evalonestates.com' }));
  assert.equal(r.sent.length, 0);
  assert.equal(r.row.status, 'cancelled');
  assert.match(r.row.error, /estate agent/);

  await pool.query('truncate jobs, todos, estate_agents, sms_outbox restart identity cascade');
  r = await booked(await card({ email: 'eva@evalonestates.com' }));
  assert.equal(r.sent.length, 0, 'no website or agency email on file: not proven, stays stopped');
});

test('Send again reaches the agency as the customer; the agent\'s own alert never doubles it', async () => {
  const id = await card({ email: 'eva@evalonestates.com', website: 'evalonestates.com' });
  await T.queueText({ kind: 'booked', site: 'dampscan', jobId: id, key: 'b' });
  await pool.query("update sms_outbox set status = 'cancelled', error = 'That number is the estate agent''s: texts go only to the customer.'");
  const first = (await pool.query('select id from sms_outbox')).rows[0].id;
  assert.equal((await A.queueAgain(first, ['dampscan'], 'Scott')).ok, true);
  await pool.query("update sms_outbox set send_after = now() - interval '1 second' where status = 'waiting'");
  const sent = [];
  await T.flushDue({ fetchImpl: async (u, o) => { sent.push(Object.fromEntries(o.body)); return { ok: true, json: async () => ({ sid: 'SM2' }) }; } });
  assert.equal(sent.length, 1);
  /* Evalon ticked Text me updates on the same mobile: the customer text covers it. */
  await pool.query("update estate_agents set notify_texts = true, notify_phone = '07581530606', portal_token = 'tok-evalon'");
  const agentSent = [];
  await agentAlerts({ now: new Date('2026-12-18T12:00:00Z'), sendImpl: async (m) => { agentSent.push(m); return { sent: true }; } });
  assert.equal(agentSent.length, 0);
  /* The control: a buyer's own card on that number, the agent alone hears it. */
  assert.ok((await pool.query('select agent_told_time from jobs')).rows[0].agent_told_time, 'counted as told: the customer text told them');
  await pool.query("update jobs set customer_email = 'buyer@gmail.com', agent_told_time = null");
  await agentAlerts({ now: new Date('2026-12-18T12:00:00Z'), sendImpl: async (m) => { agentSent.push(m); return { sent: true }; } });
  assert.equal(agentSent.length, 1);
});
