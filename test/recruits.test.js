/**
 * Surveyor applications from dampsurveyorjobs.co.uk (the owner, 20 Dec 2026): checked, kept once,
 * one alert with first name and district only, and worked on BH's Recruits page.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
const alerts = [];
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
mock.module('../lib/notify.js', { namedExports: { notify: async (a) => { alerts.push(a); } } });
const R = await import('../lib/recruits.js');

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => { await pool.query('truncate recruits restart identity'); alerts.length = 0; });
after(async () => { await pool.end(); });

const GOOD = { name: 'Sam Rivers', phone: '+44 7700 900123', email: 'Sam@Example.com', district: 'bh8', region: 'Hampshire and Dorset', quals: ['CSRT', 'Made up'], capacity: 'part', consent: true };

test('an application is checked field by field', () => {
  const { errors } = R.validateApply({ name: 'S', phone: '0123', email: 'nope', district: 'Bournemouth' });
  assert.deepEqual(Object.keys(errors).sort(), ['consent', 'district', 'email', 'name', 'phone']);
  const { value } = R.validateApply(GOOD);
  assert.equal(value.phone, '07700900123');
  assert.equal(value.district, 'BH8');
  assert.equal(value.email, 'sam@example.com');
  assert.deepEqual(value.quals, ['CSRT']);
});

test('kept once, one alert with first name and district only', async () => {
  const one = await R.apply(GOOD, 'hash');
  assert.ok(one.id);
  const again = await R.apply({ ...GOOD, name: 'Samuel Rivers' }, 'hash');
  assert.equal(again.again, true);
  assert.equal((await pool.query('select count(*)::int n from recruits')).rows[0].n, 1);
  assert.equal(alerts.length, 1);
  assert.equal(alerts[0].business, 'bh');
  assert.match(alerts[0].message, /^Sam, BH8: CSRT, 2 to 3 days a week\.$/);
  assert.doesNotMatch(JSON.stringify(alerts[0]), /07700|example\.com|Rivers/);
});

test('moved on with a reason for Not going ahead, and notes, each in its history', async () => {
  const { id } = await R.apply(GOOD);
  assert.equal((await R.changeRecruit({ id, stage: 'closed' }, 'Scott')).error, 'Give a reason.');
  assert.ok((await R.changeRecruit({ id, stage: 'interview' }, 'Scott')).ok);
  assert.ok((await R.changeRecruit({ id, note: 'Has a van, can start in January.' }, 'Tom')).ok);
  assert.ok((await R.changeRecruit({ id, stage: 'closed', reason: 'Took a job elsewhere' }, 'Scott')).ok);
  const [r] = await R.listRecruits();
  assert.equal(r.stage, 'closed');
  assert.equal(r.closedReason, 'Took a job elsewhere');
  assert.deepEqual(r.history.map((h) => h.note), ['Applied on the jobs site.', 'Moved to Interview.', 'Has a van, can start in January.', 'Moved to Not going ahead: Took a job elsewhere.']);
});

test('where interest is coming from: areas with no site first, closed ones left out', async () => {
  const { areasOf } = await import('../lib/recruits.js');
  const r = (district, stage = 'new', region = null) => ({ district, stage, region });
  const out = areasOf([r('BH8', 'hired'), r('EX4', 'new', 'South West'), r('EX2'), r('TQ1', 'closed'), r('ME19')]);
  assert.deepEqual(out.map((a) => [a.area, a.count, a.covered]), [['EX', 2, false], ['BH', 1, true], ['ME', 1, true]]);
  assert.equal(out[0].region, 'South West');
  assert.equal(out[1].hired, 1);
});
