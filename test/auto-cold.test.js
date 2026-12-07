/**
 * An enquiry with nothing for 14 days goes to Gone cold by itself, with a line in its
 * history (the owner, 7 Dec 2026). Never one held, with an agent arranging access, booked,
 * closed, or with a follow-up still to come; anything happening in the last 14 days keeps it.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const { autoCold } = await import('../lib/auto-cold.js');

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query('truncate jobs, leads, estate_agents restart identity cascade');
});
after(async () => { await pool.end(); });

const lead = async (name, extra = '', vals = []) => Number((await pool.query(
  `insert into leads (session_id, site, stage, first_name, email, postcode, created_at ${extra ? ', ' + extra.split('=')[0] : ''})
   values (gen_random_uuid(), 'ati-london', 'complete', $1, $1 || '@example.com', 'SE1 1AA', now() - interval '20 days' ${extra ? ', ' + extra.split('=')[1] : ''}) returning id`, [name, ...vals])).rows[0].id);

test('fourteen days with nothing: Gone cold with a history line; anything still live stays', async () => {
  const quiet = await lead('quiet');
  const talked = await lead('talked', `sched_log=jsonb_build_array(jsonb_build_object('at', (now() - interval '3 days')::text, 'by', 'Staff', 'how', 'call', 'note', 'Rang'))`);
  const held = await lead('held', `pencil_date=current_date + 3`);
  const later = await lead('later', `next_contact_on=current_date + 2`);
  const closed = await lead('closed', `closed_at=now()`);
  const young = Number((await pool.query(`insert into leads (session_id, site, stage, first_name, email, postcode) values (gen_random_uuid(), 'ati-london', 'complete', 'young', 'y@example.com', 'SE1 1AA') returning id`)).rows[0].id);
  const agent = Number((await pool.query(`insert into estate_agents (name, site) values ('CA Services', 'ati-london') returning id`)).rows[0].id);
  const viaAgent = await lead('agent', 'estate_agent_id=$2', [agent]);
  const booked = await lead('booked');
  await pool.query(`insert into jobs (site, status, lead_id, customer_name, survey_type, survey_price_pence, surveyor, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('ati-london', 'booked', $1, 'booked', 'full-house', 29500, 'tom', 2000, 0, 'scott', 'tom', 'ben')`, [booked]);

  assert.equal(await autoCold(), 1);
  const rows = Object.fromEntries((await pool.query('select id, sched_stage, sched_log from leads')).rows.map((r) => [Number(r.id), r]));
  assert.equal(rows[quiet].sched_stage, 'cold');
  assert.match(rows[quiet].sched_log.at(-1).note, /^Gone cold by itself: nothing for 14 days/);
  for (const id of [talked, held, later, closed, young, viaAgent, booked]) assert.notEqual(rows[id].sched_stage, 'cold', String(id));
  assert.equal(await autoCold(), 0, 'once only');
});
