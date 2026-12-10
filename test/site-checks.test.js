/**
 * What to check at the property (the owner, 10 Dec 2026): a list tidied a point a line,
 * each booked extra adding its own line, ticks kept by point and through an edit, the old
 * list kept in the history, an enquiry's list carried onto its survey when booked, and a
 * surveyor allowed to tick only.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const C = await import('../lib/site-checks.js');
const { afterLeadBooked } = await import('../lib/lead-booked.js');
const { allowedWrite } = await import('../lib/work-only.js');

const job = async (extras = null, leadId = null) => Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, tax_bp, lead_bp, lead_earner, partner_a, partner_b, extras, lead_id, job_date, date_set)
  values ('ati-london', 'booked', 'Ana', 'SE9 1SA', 'dt-full-house', 44500, 'tom', 2000, 0, 'scott', 'tom', 'ben', $1, $2, current_date + 1, true) returning id`, [extras, leadId])).rows[0].id);

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query('truncate jobs, leads restart identity cascade');
});
after(async () => { await pool.end(); });

test('tidied: bullets and numbers off, blanks and repeats dropped, at most twenty', () => {
  assert.deepEqual(C.cleanItems('- Rear wall\n\n2. Roof timbers\n• rear wall\n  Sub-floor vents  '), ['Rear wall', 'Roof timbers', 'Sub-floor vents']);
  assert.equal(C.cleanItems(Array.from({ length: 30 }, (_, i) => 'Point ' + i)).length, 20);
});

test('each booked extra adds its line unless the list already covers it; nothing at all shows nothing', () => {
  assert.equal(C.checksView(null, []), null);
  const v = C.checksView({ items: ['Rear reception wall'] }, ['camera', 'drone']);
  assert.deepEqual(v.items.map((c) => c.extra), [false, true, true]);
  assert.equal(v.left, 3);
  const covered = C.checksView({ items: ['Underfloor camera: under the sloping front floor'] }, ['camera']);
  assert.equal(covered.items.length, 1, 'the written point stands for the extra');
});

test('set, tick and edit: ticks follow the point, the old list stays in the history', async () => {
  const id = await job(['camera']);
  await C.setChecks(id, ['Rear reception wall', 'Roof timbers by the party wall'], 'Scott');
  assert.ok((await C.tickCheck(id, 'Roof timbers by the party wall', true, 'Tom')).done);
  assert.ok((await C.tickCheck(id, C.EXTRA_LINES.camera, true, 'Tom')).done, 'an extra\'s line ticks too');
  assert.match((await C.tickCheck(id, 'Not on the list', true, 'Tom')).error, /not on the list/);
  await C.setChecks(id, ['Roof timbers by the party wall', 'Chimney breast readings'], 'Scott');
  const row = (await pool.query('select site_checks, extras, sched_log from jobs where id = $1', [id])).rows[0];
  const v = C.checksView(row.site_checks, row.extras);
  assert.deepEqual(v.items.map((c) => [c.text, c.done]), [['Roof timbers by the party wall', true], ['Chimney breast readings', false], [C.EXTRA_LINES.camera, true]]);
  assert.equal(v.items[0].doneBy, 'Tom');
  assert.match(row.sched_log.at(-1).note, /It was: Rear reception wall; Roof timbers/);
  await C.setChecks(id, [], 'Scott');
  assert.equal((await pool.query('select site_checks from jobs where id = $1', [id])).rows[0].site_checks, null, 'an empty list clears it');
});

test('agreed by email before the booking: kept on the enquiry, carried onto the survey', async () => {
  const lead = Number((await pool.query(`insert into leads (site, first_name, email, postcode, stage, session_id) values ('ati-london', 'Ana', 'ana@example.com', 'SE9 1SA', 'complete', gen_random_uuid()) returning id`)).rows[0].id);
  await C.setChecks(lead, ['Rear reception wall'], 'Scott', 'lead');
  const id = await job(null, lead);
  await afterLeadBooked({ leadId: lead });
  const row = (await pool.query('select site_checks from jobs where id = $1', [id])).rows[0];
  assert.deepEqual(row.site_checks.items, ['Rear reception wall']);
});

test('a surveyor may tick on site, never write the list', () => {
  assert.equal(allowedWrite('surveys', 'POST', { op: 'check', id: 1, text: 'x', done: true }), true);
  assert.equal(allowedWrite('surveys', 'POST', { op: 'checks', id: 1, items: ['x'] }), false);
});
