/**
 * The estate agent's page, more (the owner, 17 Dec 2026): a tenant's link that
 * only picks a time (never the report, money or the customer's details, and
 * finished once a time is held), a recheck offered once the visit is done with
 * the same customer and survey, and texts to the agent only when they tick it,
 * once each for a time booked and a report ready, never at night or for the past.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'agent-tenant-secret-long-enough-xxxxxxxx';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });

const T = await import('../lib/tenant-link.js');
const { tellAccess } = await import('../lib/agent-book.js');
const { accessLine } = await import('../lib/agent-job-view.js');
const AL = await import('../lib/agent-alerts.js');
const { recheckOf } = await import('../lib/agent-portal.js');

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => { await pool.query('truncate jobs, leads, estate_agents restart identity cascade'); });
after(async () => { await pool.end(); });

const agent = async (phone = null) => (await pool.query(`insert into estate_agents (name, site, phone, portal_token) values ('Evalon Estates', 'dampscan', $1, 'tok_abcdefghijklmnopqrstuv') returning *`, [phone])).rows[0];
const lead = async (a) => (await pool.query(`insert into leads (stage, site, session_id, first_name, phone, email, postcode, address_line1, town, referred_by)
  values ('complete', 'dampscan', gen_random_uuid(), 'Eva Stone', '07700900123', 'eva@example.com', 'DA12 1JQ', '90 Wellington Street', 'Gravesend', $1) returning *`, [a.id])).rows[0];
const job = async (a, extra = '') => Number((await pool.query(`insert into jobs (site, status, customer_name, customer_phone, customer_email, customer_postcode, customer_address, survey_type, extras,
    survey_price_pence, date_set, job_date, job_time, surveyor, estate_agent_id, customer_role, tax_bp, lead_bp, lead_earner, partner_a, partner_b, reserve_bp, fee_bp, fee_floor_pence, split_bp)
  values ('dampscan', 'booked', 'Eva Stone', '07700900123', 'eva@example.com', 'DA12 1JQ', '90 Wellington Street, Gravesend', 'dt-full-house', '{drone}', 29500, true, current_date + 5, '14:00', 'tom', $1, 'tenant',
    2000, 0, 'scott', 'tom', 'ben', 0, 0, 0, 5000) returning id`, [a.id])).rows[0].id);
const NOON = new Date(new Date().toISOString().slice(0, 10) + 'T12:00:00Z');

test('the tenant\'s link shows the property and nothing else, and finishes once a time is held', async () => {
  const a = await agent(), l = await lead(a);
  const link = await T.tenantLinkFor(a, l.id);
  assert.match(link.url, /^https:\/\/dampscan\.co\.uk\/t\/[A-Za-z0-9_-]{20,40}$/);
  assert.equal((await T.tenantLinkFor(a, l.id)).url, link.url, 'one link per enquiry');
  const tok = link.url.split('/t/')[1];
  const view = await T.tenantView(tok);
  assert.equal(view.line1, '90 Wellington Street');
  assert.equal(view.when, null);
  assert.doesNotMatch(JSON.stringify(view), /Eva|07700|eva@|DA12|£|price|report/i, 'never the customer, the money or the report');
  assert.equal(await T.tenantView('not-a-real-token-xxxxxxxxxx'), null);
  const other = (await pool.query(`insert into estate_agents (name, site) values ('Someone Else', 'dampscan') returning *`)).rows[0];
  assert.equal((await T.tenantLinkFor(other, l.id)).error, 'not_found', 'only the agent\'s own enquiry');
  await pool.query(`update leads set pencil_date = current_date + 4, pencil_time = '10:00' where id = $1`, [l.id]);
  assert.equal((await T.tenantView(tok)).when.booked, false, 'shows the time asked for');
  assert.equal((await T.tenantTimes(tok, 14)).error, 'not_found', 'no second pick');
});

test('a recheck is the same customer and survey, add-ons included', () => {
  const r = recheckOf({ line1: '90 Wellington Street', town: 'Gravesend', customer_postcode: 'DA12 1JQ', customer_name: 'Eva Stone', customer_phone: '07700900123',
    customer_email: 'eva@example.com', customer_role: 'tenant', survey_type: 'dt-full-house', extras: ['drone'] });
  assert.deepEqual(r.choice, { service: 'timber', size: 'full-house', extras: ['drone'] });
  assert.deepEqual([r.address, r.postcode, r.name, r.role, r.reason], ['90 Wellington Street', 'DA12 1JQ', 'Eva Stone', 'tenant', 'recheck']);
});

test('texts to the agent only when ticked: a time booked and a report ready, once each, never the past or at night', async () => {
  process.env.SMS_AUTO = 'on'; process.env.TWILIO_ACCOUNT_SID = 'AC_test'; process.env.TWILIO_AUTH_TOKEN = 'test'; delete process.env.SMS_TEST_TO;
  const a = await agent('01474 555000');
  const before = await job(a);
  const sent = [];
  const send = async (m) => { sent.push(m); return { sent: true }; };
  assert.equal(await AL.agentAlerts({ now: NOON, sendImpl: send }), 0, 'not ticked: nothing');
  assert.equal((await AL.setNotify(a, { texts: true, phone: '01474 555000' })).error, 'mobile', 'a landline cannot tick it');
  assert.equal((await AL.setNotify(a, { texts: true, phone: '07700 900777' })).ok, true);
  assert.equal(await AL.agentAlerts({ now: NOON, sendImpl: send }), 0, 'what was booked before ticking is never texted');

  const id = await job(a);
  assert.equal(await AL.agentAlerts({ now: new Date(NOON.getTime() + 10 * 3600000), sendImpl: send }), 0, 'not at night');
  assert.equal(await AL.agentAlerts({ now: NOON, sendImpl: send }), 1);
  assert.equal(sent[0].to, '07700900777');
  assert.match(sent[0].body, /90 Wellington Street is booked for .* at 14:00 with Tom\. Your page: https:\/\/dampscan\.co\.uk\/a\/tok_abcdefghijklmnopqrstuv#job-\d+/);
  assert.doesNotMatch(sent[0].body, /£/);
  assert.equal(await AL.agentAlerts({ now: NOON, sendImpl: send }), 0, 'once');

  await pool.query(`update jobs set job_time = '10:00' where id = $1`, [id]);
  await AL.agentAlerts({ now: NOON, sendImpl: send });
  assert.match(sent[1].body, /is now booked for .* at 10:00/, 'a move is a time booked too');

  /* Theirs to open: they instruct and pay (lib/agent-share.js; not theirs is in agent-share.test.js). */
  await pool.query(`update jobs set report_ready_at = now(), agent_instructs = true where id in ($1, $2)`, [id, before]);
  assert.equal(await AL.agentAlerts({ now: NOON, sendImpl: send }), 2);
  assert.match(sent[2].body, /the report for 90 Wellington Street is ready\. It opens on your page once paid in full/);
  assert.equal(await AL.agentAlerts({ now: NOON, sendImpl: send }), 0);

  await AL.setNotify(a, { texts: false });
  await pool.query(`update jobs set job_time = '15:00' where id = $1`, [id]);
  assert.equal(await AL.agentAlerts({ now: NOON, sendImpl: send }), 0, 'untick: nothing');
  delete process.env.SMS_AUTO;
});

test('how we get in is set from the agent\'s taps straight onto the card, a tenant with a name and number', async () => {
  const a = await agent(), id = await job(a);
  assert.equal((await tellAccess(a, id, { way: 'by owl' })).error, 'pick_one');
  assert.ok((await tellAccess(a, id, { way: 'tenant', name: 'Iris', phone: '0712' })).errors, 'a number given must be real');
  assert.equal((await tellAccess(a, id, { way: 'vendor' })).ok, true, 'name and number optional: the time may be sorted already');
  assert.equal((await tellAccess(a, id, { way: 'tenant', name: 'Iris Meadows', phone: '07834 550536' })).ok, true);
  const j = (await pool.query('select agent_access, access_name, access_phone, sched_log from jobs where id = $1', [id])).rows[0];
  assert.deepEqual([j.agent_access, j.access_name], ['tenant', 'Iris Meadows']);
  assert.match(j.access_phone, /07834/);
  assert.match(accessLine(j), /Access arranged with the tenant \(Iris Meadows/);
  assert.match(JSON.stringify(j.sched_log), /Agent's page: access with the tenant/);
  assert.equal((await tellAccess(a, id, { way: 'agent' })).ok, true);
  assert.equal((await pool.query('select agent_access from jobs where id = $1', [id])).rows[0].agent_access, 'agent');
});
