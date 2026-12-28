/**
 * A pre-purchase survey uploaded by an estate agent (the owner, 28 Dec 2026, in place of the free check): only with the
 * buyer's yes and only our own uploads; onto the customer's own files, whoever's card it is; never another agent's
 * property; not once the report is done; the team told. Then working days, and surveys kept on their page for good.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'agent-surveys-secret-long-enough-xxxxxx', IP_SALT: 'agent-surveys-salt-long' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const { addSurvey } = await import('../lib/agent-surveys.js');
const { agentRows, agentView } = await import('../lib/agent-portal.js');
const W = await import('../lib/working-days.js');
const SCHEMA = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');

before(async () => { await pool.query(SCHEMA); });
beforeEach(async () => { await pool.query('truncate jobs, leads, estate_agents, notifications, audit restart identity cascade'); });
after(async () => { await pool.end(); });

const agent = async (name = 'Harbour Homes') => (await pool.query(`insert into estate_agents (name, site, portal_token) values ($1, 'ati-london', $2) returning *`, [name, `tok_${name.replace(/\W/g, '')}_abcdefghijklmnop`])).rows[0];
const job = async (a, more = '', vals = '') => (await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, estate_agent_id, survey_price_pence, date_set, job_date, tax_bp, lead_bp, lead_earner, partner_a, partner_b, reserve_bp, fee_bp, fee_floor_pence, split_bp${more})
  values ('ati-london', 'booked', 'Dan Reed', 'SE7 8NQ', $1, 29500, true, current_date + 3, 2000, 0, 'scott', 'tom', 'ben', 0, 0, 0, 5000${vals}) returning *`, [a.id])).rows[0];
const lead = async (a) => (await pool.query(`insert into leads (stage, site, session_id, first_name, email, postcode, referred_by) values ('complete', 'ati-london', gen_random_uuid(), 'Dan', 'dan@example.com', 'SE7 8NQ', $1) returning *`, [a.id])).rows[0];
const PATH = (n = 'survey.pdf') => `leads/2026-12-28/0a1b2c3d-1111-4222-8333-444455556666-${n}`;

test('only with the buyer\'s yes, and only files we stored', async () => {
  const a = await agent(), j = await job(a);
  assert.equal((await addSurvey(a, { job: j.id, paths: [PATH()] })).error, 'agree');
  assert.equal((await addSurvey(a, { job: j.id, paths: ['../../etc/passwd', 'https://x.example/a.pdf', PATH('run.exe')], agreed: true })).error, 'nothing');
  assert.deepEqual((await pool.query('select customer_files, agent_surveys from jobs')).rows[0].agent_surveys, 0);
});

test('on the customer\'s own files, said in their history, the team told, and shown on the agent\'s card', async () => {
  const a = await agent(), j = await job(a), l = await lead(a);
  assert.deepEqual(await addSurvey(a, { job: j.id, paths: [PATH(), PATH()], agreed: true }), { ok: true, added: 1 }, 'the same file twice is one');
  assert.deepEqual(await addSurvey(a, { lead: l.id, paths: [PATH('page-1.jpg'), PATH('page-2.jpg')], agreed: true }), { ok: true, added: 2 });
  const row = (await pool.query('select customer_files, sched_log from jobs')).rows[0];
  assert.deepEqual(row.customer_files, [PATH()]); assert.match(JSON.stringify(row.sched_log), /pre-purchase survey \(1 file\)/);
  assert.equal((await pool.query('select files from leads')).rows[0].files.length, 2);
  assert.equal((await pool.query(`select count(*)::int n from notifications where kind = 'portal_photos'`)).rows[0].n, 2);
  const v = await agentView(a), all = [...v.needsYou, ...v.current];
  assert.deepEqual(all.map((s) => [s.kind, s.surveys]).sort(), [['job', 1], ['lead', 2]]);
});

test('booked from an enquiry: with the enquiry\'s files, counted once', async () => {
  const a = await agent(), l = await lead(a);
  const j = await job(a, ', lead_id', `, ${l.id}`);
  await addSurvey(a, { lead: l.id, paths: [PATH('one.pdf')], agreed: true }); await addSurvey(a, { job: j.id, paths: [PATH('two.pdf')], agreed: true });
  assert.equal((await pool.query('select files from leads')).rows[0].files.length, 2);
  assert.equal((await agentRows(a.id, 'ati-london')).jobs[0].agent_surveys, 2);
});

test('never another agent\'s property, a cancelled one, or one already reported', async () => {
  const a = await agent(), b = await agent('Riverside'), j = await job(a), l = await lead(a);
  assert.equal((await addSurvey(b, { job: j.id, paths: [PATH()], agreed: true })).error, 'not_found');
  assert.equal((await addSurvey(b, { lead: l.id, paths: [PATH()], agreed: true })).error, 'not_found');
  await pool.query('update jobs set report_ready_at = now()');
  assert.equal((await addSurvey(a, { job: j.id, paths: [PATH()], agreed: true })).error, 'reported');
  await pool.query(`update jobs set report_ready_at = null, status = 'cancelled'`);
  assert.equal((await addSurvey(a, { job: j.id, paths: [PATH()], agreed: true })).error, 'not_found');
});

test('the free check is gone: its table goes when empty, and is left alone if anybody sent one', async () => {
  await pool.query('create table agent_checks (id int)'); await pool.query('insert into agent_checks values (1)'); await pool.query(SCHEMA);
  assert.ok((await pool.query(`select to_regclass('agent_checks') t`)).rows[0].t);
  await pool.query('delete from agent_checks'); await pool.query(SCHEMA);
  assert.equal((await pool.query(`select to_regclass('agent_checks') t`)).rows[0].t, null);
});

test('working days: weekends and bank holidays skipped, outreach rests over Christmas', () => {
  assert.equal(W.addWorkingDays('2026-12-24', 1), '2026-12-29', 'Christmas, the weekend and the Boxing Day holiday');
  assert.equal(W.addWorkingDays('2027-03-25', 1), '2027-03-30', 'Good Friday to Easter Monday');
  assert.equal(W.outreachDay('2026-12-30'), false); assert.equal(W.outreachDay('2027-01-04'), true);
});

test('a survey stays on their page for good', async () => {
  const a = await agent(); await job(a);
  await pool.query(`update jobs set status = 'completed', job_date = current_date - 900, created_at = now() - interval '900 days'`);
  assert.equal((await agentRows(a.id, 'ati-london')).jobs.length, 1);
});
