/**
 * One surveyor, one diary (the audit, 21 Dec 2026): a survey or hold for any business takes that time on every
 * business's screens, while each screen shows only its own customers. A survey company with its own books offers
 * only its own surveyors, so BH's screens offer nobody until a Bournemouth surveyor has a patch and hours.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { DAMP_GROUP, OWN_BUSINESSES, sitesOf } from '../lib/survey-brands.js';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', {
  namedExports: {
    sql: () => { throw new Error('not used'); },
    query: async (t, p = []) => (await pool.query(t, p)).rows,
    queryOne: async (t, p = []) => { const { rows } = await pool.query(t, p); return rows[0] || null; },
    ping: async () => true
  }
});
const { day } = await import('../lib/dispatch.js');
const { freeSlots } = await import('../lib/availability.js');
const { bestFits } = await import('../lib/best-fit.js');
const { mayGo, uncovered } = await import('../lib/patches.js');
const OWN = sitesOf(OWN_BUSINESSES[0]);
const DATE = '2030-07-02';
const JOB = `insert into jobs (site, status, surveyor, job_date, job_time, date_set, customer_name, customer_postcode, tax_bp, lead_bp, lead_earner, partner_a, partner_b, reserve_bp, fee_bp, fee_floor_pence, split_bp)
  values ($1, 'booked', $2, $3, $4, true, $5, $6, 0, 0, '', '', '', 0, 0, 0, 5000)`;

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query(`insert into postcode_geo (postcode, lat, lon) values ('BR11AA', 51.405, 0.015), ('SE41PE', 51.469, -0.030)
    on conflict (postcode) do update set lat = excluded.lat, lon = excluded.lon`);
});
beforeEach(async () => { await pool.query('truncate jobs, leads, surveyor_hours, surveyor_usual, surveyor_day_set restart identity cascade'); });
after(async () => { await pool.end(); });

test('another business\'s survey takes the surveyor\'s time on this screen, without its customer', async () => {
  await pool.query(`insert into surveyor_hours (surveyor, on_date, start_time, end_time) values ('tom', $1, '09:00', '17:00')`, [DATE]);
  await pool.query(JOB, [OWN[0], 'tom', DATE, '10:00', 'Bea Other', 'BR1 1AA']);
  const d = await day(DAMP_GROUP, DATE);
  const tom = d.lanes.find((l) => l.surveyor === 'tom');
  assert.equal(tom.surveys.length, 0, 'no other business\'s customer on the lane');
  assert.equal(tom.elsewhere.length, 1);
  assert.ok(!JSON.stringify(tom).includes('Bea'), 'nothing about them');
  assert.ok(!tom.free.includes('10:00'), 'busy at 10');
  assert.ok(!tom.free.includes('11:00'), 'nor in the drive after it');
  const slots = await freeSlots({ today: '2030-06-28', days: 10, sites: DAMP_GROUP, perSurveyor: true, postcode: 'SE4 1PE' });
  assert.ok(!slots.some((s) => s.surveyor === 'tom' && s.date === DATE && s.time === '10:00'));
});

test('another business\'s hold takes the time too', async () => {
  await pool.query(`insert into surveyor_hours (surveyor, on_date, start_time, end_time) values ('tom', $1, '09:00', '17:00')`, [DATE]);
  await pool.query(`insert into leads (site, stage, session_id, first_name, email, postcode, pencil_date, pencil_time, pencil_surveyor) values ($1, 'complete', gen_random_uuid(), 'Hal', 'hal@example.com', 'BR1 1AA', $2, '14:00', 'tom')`, [OWN[0], DATE]);
  const tom = (await day(DAMP_GROUP, DATE)).lanes.find((l) => l.surveyor === 'tom');
  assert.equal(tom.pencils.length, 0);
  assert.ok(!tom.free.includes('14:00'));
  const slots = await freeSlots({ today: '2030-06-28', days: 10, sites: DAMP_GROUP, perSurveyor: true });
  assert.ok(!slots.some((s) => s.surveyor === 'tom' && s.date === DATE && s.time === '14:00'));
  const { fits } = await bestFits([{ kind: 'lead', id: 9, postcode: 'BR1 1AA' }], DAMP_GROUP, '2030-06-28');
  assert.ok(!fits.get('lead:9').best.some((o) => o.surveyor === 'tom' && o.date === DATE && o.time === '14:00'));
});

test('a survey company with its own books shows and offers only its own surveyors', async () => {
  await pool.query(`insert into surveyor_hours (surveyor, on_date, start_time, end_time) values ('tom', $1, '09:00', '17:00'), ('ben', $1, '09:00', '17:00')`, [DATE]);
  assert.deepEqual((await day(OWN, DATE)).lanes, [], 'no BH surveyor yet, so no lanes');
  assert.ok((await day(DAMP_GROUP, DATE)).lanes.length >= 2, 'ATi and DampScan still see both');
  assert.deepEqual(await freeSlots({ today: '2030-06-28', days: 10, sites: OWN, perSurveyor: true }), []);
  const { fits } = await bestFits([{ kind: 'lead', id: 3, postcode: 'BR1 1AA' }], OWN, '2030-06-28');
  assert.deepEqual(fits.get('lead:3').best, []);
  assert.equal(mayGo('tom', null, DAMP_GROUP), true);
  assert.equal(mayGo('tom', null, OWN), false);
  assert.ok(uncovered(OWN), 'its patch is uncovered');
  assert.equal(uncovered(DAMP_GROUP), null);
});

test('a lane keeps an own-business survey already booked with a surveyor from outside it', async () => {
  await pool.query(`insert into surveyor_hours (surveyor, on_date, start_time, end_time) values ('tom', $1, '09:00', '17:00')`, [DATE]);
  await pool.query(JOB, [OWN[0], 'tom', DATE, '10:00', 'Bea', 'BR1 1AA']);
  const tom = (await day(OWN, DATE)).lanes.find((l) => l.surveyor === 'tom');
  assert.equal(tom.surveys.length, 1);
});
