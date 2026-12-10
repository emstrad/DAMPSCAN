/**
 * Getting in (the owner, 10 Dec 2026): who lets us in and the day's details kept per
 * survey, the key times dropped when it stops being a key run, the history saying what
 * changed, the agent's page and the customer's texts reading the new ways, and the
 * evening line warning when a survey ends after the keys are due back.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const A = await import('../lib/access-info.js');
const V = await import('../lib/agent-job-view.js');
const { allowedWrite } = await import('../lib/work-only.js');

const job = async () => Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, tax_bp, lead_bp, lead_earner, partner_a, partner_b, job_date, job_time, date_set)
  values ('ati-london', 'booked', 'Kim', 'SE4 1PE', 'full-house', 29500, 'tom', 2000, 0, 'scott', 'tom', 'ben', current_date + 1, '15:00', true) returning id`)).rows[0].id);
const row = async (id) => (await pool.query('select agent_access, access_name, access_phone, access_info, sched_log from jobs where id = $1', [id])).rows[0];

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query('truncate jobs restart identity cascade');
});
after(async () => { await pool.end(); });

test('keys from the agent: times and key number kept, said in the history, shown in one line', async () => {
  const id = await job();
  await A.setAccess(id, { way: 'agent', collect: '09:00', back: '17:30', ref: 'K12', empty: true }, 'Scott');
  const r = await row(id);
  assert.deepEqual([r.agent_access, r.access_info], ['agent', { collect: '09:00', back: '17:30', ref: 'K12', empty: true }]);
  assert.match(r.sched_log.at(-1).note, /Getting in: keys from 09:00, back by 17:30, empty property/);
  assert.equal(A.accessLine(r, 'Foxtons'), 'Keys from Foxtons (collect 09:00, back by 17:30)');
  assert.equal(A.accessView(r).words, 'Keys from the agent');
});

test('switched to the seller: the key details go, the seller\'s name and number come, the empty flag stays', async () => {
  const id = await job();
  await A.setAccess(id, { way: 'agent', collect: '09:00', empty: true }, 'Scott');
  await A.setAccess(id, { way: 'vendor', name: 'Mr Shah', phone: '07700 900123', askFirst: true }, 'Scott');
  const r = await row(id);
  assert.deepEqual([r.agent_access, r.access_name, r.access_phone], ['vendor', 'Mr Shah', '07700 900123']);
  assert.deepEqual(r.access_info, { empty: true, askFirst: true });
  assert.match((await A.setAccess(id, { way: 'garden gate' }, 'Scott')).error, /Getting in is one of/);
  assert.equal(A.accessView({}), null, 'nothing said shows nothing');
});

test('the agent meeting us counts as the agent letting us in; the customer does not', () => {
  assert.equal(V.agentLetsIn({ agent_access: 'meets' }), true);
  assert.equal(V.agentLetsIn({ agent_access: 'customer', estate_agent_id: 3 }), false);
  assert.match(V.accessLine({ agent_access: 'meets', access_name: 'Jo' }), /meeting us there \(Jo\)/);
});

test('only a manager sets it: a surveyor\'s login may not', () => {
  assert.equal(allowedWrite('surveys', 'POST', { op: 'access', id: 1, way: 'agent' }), false);
});
