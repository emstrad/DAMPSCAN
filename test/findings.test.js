/**
 * A report's findings saved as data (the owner, 8 Dec 2026, a Lab trial): refused while the
 * Lab switch is off, tidied and checked, replaced by a second save, and shown in the Lab by
 * survey and by postcode district, a district hidden until three surveys sit in it.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const F = await import('../lib/findings.js');

const job = async (pc) => Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
  values ('ati-london', 'completed', 'Kim', $1, 'full-house', 29500, 'tom', 2000, 0, 'scott', 'tom', 'ben') returning id`, [pc])).rows[0].id);
const KITCHEN = { main_cause: 'Condensation', summary: 'Condensation, not rising damp.', rooms: [{ name: 'Kitchen', floor: 'Ground', reading_pct: 28, finding: 'Black mould behind units', fix: 'Extractor fan', cost_band: '£300 to £600' }, { name: 'Bedroom', floor: 'First', reading_pct: 14 }] };

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query('truncate jobs restart identity cascade');
  await pool.query(`update lab_flags set enabled = false where key = 'report_findings'`);
});
after(async () => { await pool.end(); });

test('off in the Lab: refused, nothing saved', async () => {
  const id = await job('SE4 1AA');
  assert.match((await F.saveFindings(id, KITCHEN, 'Tom')).error, /Lab trial/);
  assert.equal((await pool.query('select findings from jobs where id = $1', [id])).rows[0].findings, null);
});

test('checked and tidied: the cause from the list, readings 0 to 100, rooms named', () => {
  assert.match(F.clean({ main_cause: 'ghosts' }).error, /main cause must be one of/);
  assert.match(F.clean({ main_cause: 'leak', rooms: [{ name: 'Hall', reading_pct: 140 }] }).error, /0 to 100/);
  const c = F.clean({ main_cause: 'LEAK', rooms: [{ name: '  ' }, { name: 'Hall', reading_pct: '19.46' }] });
  assert.deepEqual([c.mainCause, c.rooms.length, c.rooms[0].readingPct], ['leak', 1, 19.5]);
  assert.deepEqual([F.band(14), F.band(18), F.band(28), F.band(null)], ['dry', 'watch', 'damp', null]);
});

test('on: saved with who and when, shown by survey with each room\'s band, and by district once there are three', async () => {
  await pool.query(`update lab_flags set enabled = true where key = 'report_findings'`);
  const a = await job('SE4 1AA'), b = await job('SE4 2BB'), c = await job('SE4 3CC'), d = await job('CT5 1AA');
  for (const id of [a, b, c]) assert.ok((await F.saveFindings(id, KITCHEN, 'Tom')).ok);
  await F.saveFindings(d, { main_cause: 'leak' }, 'Tom');
  const lab = await F.labFindings();
  assert.equal(lab.on, true);
  const kim = lab.surveys.find((s) => s.id === a);
  assert.deepEqual(kim.rooms.map((r) => [r.name, r.band]), [['Kitchen', 'damp'], ['Bedroom', 'dry']]);
  assert.equal(kim.by, 'Tom');
  const se4 = lab.districts.find((x) => x.district === 'SE4'), ct5 = lab.districts.find((x) => x.district === 'CT5');
  assert.deepEqual([se4.total, se4.causes.condensation, se4.shown], [3, 3, true]);
  assert.deepEqual([ct5.total, ct5.shown], [1, false], 'one survey never shown on its own');
  assert.equal(se4.line, "We've surveyed 3 homes in SE4. The most common cause was condensation (3).", 'what a postcode page would say');
  assert.equal(ct5.line, null);
  const w = await job('ME19 6AB');
  await pool.query("update jobs set report_path = 'leads/r.pdf' where id = $1", [w]);
  const after = await F.labFindings();
  assert.deepEqual(after.waiting.map((x) => x.id), [w], 'a report on the card with no findings is waiting to be read');
  assert.deepEqual([after.tally.saved, after.tally.waiting], [4, 1]);
  assert.equal(after.surveys.find((s) => s.id === a).mainCause, 'Condensation');
  await F.saveFindings(a, { main_cause: 'leak' }, 'Scott');
  assert.equal((await pool.query('select findings->>\'mainCause\' as m from jobs where id = $1', [a])).rows[0].m, 'leak', 'a second save replaces the first');
});
