/**
 * Who surveys a booked survey, changed (the owner, 30 Dec 2026: "Change Ruth
 * to Ronnie"). ChatGPT's set_surveyor, handover_job and the customer card all
 * go through lib/surveyor-change.js: the hours, surveys, drive and holds
 * checked, the fee and the pay moved, both surveyors told once in the staff
 * app, the customer never texted, and everything else on the card left alone.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'set-surveyor-secret-long-enough-xxxxx', IP_SALT: 'set-surveyor-salt-long-enough' });
for (const k of ['NTFY_TOPIC', 'NTFY_TOPIC_SCOTT', 'NTFY_TOPIC_RONNIE', 'NTFY_TOPIC_BEN', 'NTFY_TOPIC_TOM']) delete process.env[k];
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
/* Every buzz in the staff app, by whose phone it reached. */
const buzzed = [];
mock.module('../lib/webpush.js', { namedExports: { vapidConfig: () => ({ publicKey: 'k' }), sendPush: async (sub, payload) => { buzzed.push([sub.endpoint.split('/').pop(), payload.title]); return { ok: true, status: 201 }; } } });
globalThis.fetch = async () => { throw new Error('no network in tests'); };

const { callTool } = await import('../lib/routes/admin/mcp.js');
const { callRoute } = await import('../lib/mcp/shared.js');
const { scopeFor } = await import('../lib/access.js');
const { forgetStaff } = await import('../lib/staff.js');
const { tellSurveyors } = await import('../lib/surveyor-alerts.js');
const scheduling = (await import('../lib/routes/admin/scheduling.js')).default;

const DAY = new Date(Date.now() + 9 * 86400000).toISOString().slice(0, 10);
const RUTH = 'Ruth Example SW2 2JX';
/* Not booked in yet: the day it was added, no time, nobody told. */
const UNDATED = { date_set: false, job_date: new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' }), job_time: null, surveyor_told: null };
const owners = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true });
const tool = async (name, args, scope) => callTool(scope || await owners(), { name, arguments: args });
const change = (surveyor, more = {}, scope) => tool('set_surveyor', { id: RUTH, surveyor, ...more }, scope);
const said = (r) => r.content.map((c) => c.text).join('\n');
const ids = {};

async function person(name, key, level, sites = ['ati-london', 'dampscan']) {
  const id = Number((await pool.query('insert into people (name, passcode_hash, surveyor_key) values ($1, $2, $3) returning id', [name, 'x', key])).rows[0].id);
  for (const s of sites) await pool.query('insert into grants (person_id, business_slug, level) values ($1, $2, $3)', [id, s, level]);
  await pool.query('insert into push_subscriptions (person_id, endpoint, keys) values ($1, $2, $3)', [id, `https://push.example.com/${name.toLowerCase()}`, JSON.stringify({ p256dh: 'x', auth: 'y' })]);
  return id;
}
const hours = (surveyor, from = '09:00', to = '17:00') => pool.query('insert into surveyor_hours (surveyor, on_date, start_time, end_time) values ($1, $2, $3, $4)', [surveyor, DAY, from, to]);
/* A booked survey, and its surveyor and customer already told of it, as a real one is. */
async function survey(more = {}) {
  const j = { site: 'ati-london', status: 'booked', customer_name: 'Ruth Example', customer_postcode: 'SW2 2JX', customer_phone: '07700900111', survey_type: 'localised', survey_price_pence: 21500, surveyor: 'scott', surveyor_fee_pence: 10000,
    date_set: true, job_date: DAY, job_time: '10:00', tax_bp: 2000, lead_bp: 0, lead_earner: 'scott', partner_a: 'tom', partner_b: 'ben', shares: JSON.stringify({ scott: 4000, tom: 4000, ben: 2000 }),
    pay_scott_pence: 12880, pay_tom_pence: 2880, pay_ben_pence: 1440, note: 'Ring the top bell', deposit_paid_at: '2026-12-01', surveyor_told: `scott|${DAY}|10:00`, ...more };
  const keys = Object.keys(j);
  return Number((await pool.query(`insert into jobs (${keys.join(', ')}) values (${keys.map((_, i) => '$' + (i + 1)).join(', ')}) returning id`, Object.values(j))).rows[0].id);
}
const row = async (id) => (await pool.query(`select *, job_date::text as day, to_char(job_time, 'HH24:MI') as time from jobs where id = $1`, [id])).rows[0];
const texts = async () => (await pool.query('select kind from sms_outbox')).rows.map((r) => r.kind);

const WIPE = 'truncate jobs, leads, todos, audit, notifications, sms_outbox, surveyor_hours, people, grants, push_subscriptions, payout_transfers, job_pay_moves, claims restart identity cascade';
before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query(`insert into postcode_geo (postcode, lat, lon) values ('SW22JX', 51.452, -0.118), ('SW22AA', 51.453, -0.12), ('BR60AA', 51.37, 0.09), ('BH89AA', 50.74, -1.86)
    on conflict (postcode) do update set lat = excluded.lat, lon = excluded.lon`);
});
beforeEach(async () => {
  await pool.query(WIPE);
  ids.ronnie = await person('Ronnie', 'ronnie', 'work');
  ids.tom = await person('Tom', 'tom', 'manage');
  await pool.query("insert into push_subscriptions (person_id, endpoint, keys) values (null, 'https://push.example.com/scott', '{\"p256dh\":\"x\",\"auth\":\"y\"}')");
  forgetStaff();
  await hours('ronnie'); await hours('tom');
  buzzed.length = 0;
});
after(async () => { await pool.query(WIPE); await pool.end(); });

test('Change Ruth to Ronnie: the surveyor, the fee and the pay move, and nothing else on the card does', async () => {
  const id = await survey();
  const before = await row(id);
  const r = await change('Ronnie');
  assert.equal(r.isError, false, said(r));
  const now = await row(id);
  assert.equal(now.surveyor, 'ronnie');
  for (const k of ['status', 'day', 'time', 'date_set', 'note', 'survey_type', 'survey_price_pence', 'surveyor_fee_pence', 'shares', 'deposit_paid_at', 'paid_at', 'portal_token', 'portal_hash', 'awaiting_agent']) assert.deepEqual(now[k], before[k], k);
  /* £215 less 20% tax less Ronnie's £100 leaves £72: 40, 40 and 20 per cent. */
  assert.deepEqual([now.pay_scott_pence, now.pay_tom_pence, now.pay_ben_pence].map(Number), [2880, 2880, 1440]);
  const d = r.structuredContent;
  assert.deepEqual([d.was, d.surveyor, d.surveyorFeePence], ['scott', 'ronnie', 10000]);
  assert.deepEqual(d.pay.find((p) => p.person === 'Scott'), { person: 'Scott', beforePence: 12880, afterPence: 2880 });
  assert.deepEqual(d.pay.find((p) => p.person === 'Ronnie'), { person: 'Ronnie', beforePence: 0, afterPence: 10000 });
  assert.match(d.said, /^Ronnie now surveys Ruth, SW2 \(was Scott\), still .* at 10:00\. The £100 surveyor's fee goes to Ronnie\. The customer is not texted\./);
  assert.match(said(r), /Ruth/); assert.ok(d.changed, 'whose card, each field before and after');
  assert.match(JSON.stringify(d.changed), /surveyor/);
  const log = (await pool.query("select before_json, after_json from audit where action = 'surveyor_change'")).rows;
  assert.equal(log.length, 1); assert.equal(log[0].after_json.said, 'Surveyor changed from Scott to Ronnie');
});

test('both surveyors are told once, and the customer is not texted', async () => {
  const id = await survey();
  await change('Ronnie');
  assert.deepEqual(buzzed.filter((b) => /diary|booked for you/.test(b[1])), [['scott', 'Taken off your diary'], ['ronnie', 'Survey booked for you']]);
  assert.equal((await row(id)).surveyor_told, `ronnie|${DAY}|10:00`);
  buzzed.length = 0;
  await tellSurveyors(id); await change('Ronnie');
  assert.deepEqual(buzzed, [], 'never twice');
  assert.deepEqual(await texts(), [], 'no booked or moved text');
});

test('an older survey whose surveyor was never marked as told still never texts the customer', async () => {
  const id = await survey({ surveyor_told: null });
  await change('scott');
  assert.equal((await row(id)).surveyor_told, null, 'the same surveyor changes nothing at all');
  assert.deepEqual([buzzed.length, await texts()], [0, []]);
  await change('Ronnie');
  assert.deepEqual(buzzed.map((b) => b[0]).sort(), ['ronnie', 'scott']);
  assert.deepEqual(await texts(), []);
});

test('the same surveyor: nothing changes and it says so', async () => {
  const id = await survey();
  const was = await row(id);
  const r = await change('Scott');
  assert.equal(r.isError, false);
  assert.match(said(r), /Scott is already the surveyor for Ruth, SW2\. Nothing was changed\./);
  assert.deepEqual(await row(id), was);
  assert.deepEqual([buzzed.length, (await pool.query('select 1 from audit')).rowCount], [0, 0]);
});

test('a clash is refused with why, and only goes through with force', async () => {
  const id = await survey();
  await survey({ customer_name: 'Sam Near', customer_postcode: 'SW2 2AA', surveyor: 'ronnie', job_time: '11:00', surveyor_told: `ronnie|${DAY}|11:00` });
  const r = await change('Ronnie');
  assert.equal(r.isError, true);
  assert.match(said(r), /Ronnie has Sam Near at 11:00/); assert.match(said(r), /Nothing was changed\. Ask the person/);
  assert.equal((await row(id)).surveyor, 'scott'); assert.deepEqual(buzzed, []);
  assert.equal((await change('Ronnie', { force: true })).isError, false);
  assert.equal((await row(id)).surveyor, 'ronnie');
  /* No hours that day is a clash too. */
  const ben = await change('Ben');
  assert.equal(ben.isError, true); assert.match(said(ben), /Ben/); assert.equal((await row(id)).surveyor, 'ronnie');
});

test('a time held for somebody else is a clash; forced, that customer goes back to Waiting', async () => {
  const id = await survey();
  const lead = Number((await pool.query(`insert into leads (site, stage, first_name, email, postcode, session_id, sched_stage, pencil_date, pencil_time, pencil_surveyor, pencil_by, pencil_set_at)
    values ('ati-london', 'complete', 'Kim', 'k@example.com', 'SW2 2AA', gen_random_uuid(), 'pencilled', $1, '10:00', 'ronnie', 'Tom', now()) returning id`, [DAY])).rows[0].id);
  const r = await change('Ronnie');
  assert.equal(r.isError, true); assert.match(said(r), /Ronnie is held for Kim, SW2 at 10:00, not confirmed yet/);
  const f = await change('Ronnie', { force: true });
  assert.equal(f.isError, false, said(f)); assert.match(said(f), /went back to Waiting/);
  assert.equal((await pool.query('select pencil_date from leads where id = $1', [lead])).rows[0].pencil_date, null);
  assert.equal((await row(id)).surveyor, 'ronnie');
});

test('refused once the survey is done, cancelled, not booked in, paid out or its pay moved by hand', async () => {
  const cases = [
    [{ status: 'completed' }, /visit has been done/], [{ job_date: '2026-01-05' }, /visit has been done/], [{ status: 'cancelled' }, /cancelled/],
    [UNDATED, /not booked in yet/], [{ payout_frozen_at: '2026-12-01' }, /already been paid out/], [{ payout_claimed_at: '2026-12-01' }, /already been paid out/]
  ];
  for (const [more, why] of cases) {
    await pool.query('truncate jobs restart identity cascade');
    const id = await survey(more);
    const r = await change('Ronnie', { force: true });
    assert.equal(r.isError, true, JSON.stringify(more)); assert.match(said(r), why);
    assert.equal((await row(id)).surveyor, 'scott');
  }
  await pool.query('truncate jobs restart identity cascade');
  const id = await survey();
  const move = (await pool.query("insert into job_pay_moves (job_id, from_key, to_key, pence, reason, by_name) values ($1, 'scott', 'tom', 1000, 'Both went', 'Scott') returning id", [id])).rows[0].id;
  assert.match(said(await change('Ronnie')), /Take that back first/);
  await pool.query('update job_pay_moves set removed_at = now() where id = $1', [move]);
  assert.equal((await change('Ronnie')).isError, false, 'taken back, it goes through');
  assert.deepEqual(buzzed.map((b) => b[0]), ['scott', 'ronnie'], 'nobody told of a refusal');
});

test('BH: its own surveys too, but never once the fee has gone through Stripe', async () => {
  const bh = { site: 'bh', customer_name: 'Bea Sands', customer_postcode: 'BH8 9AA', shares: JSON.stringify({ scott: 5000, tom: 5000 }) };
  const id = await survey(bh);
  await pool.query("insert into payout_transfers (job_id, person, pence, status) values ($1, 'scott', 10000, 'sent')", [id]);
  assert.match(said(await tool('set_surveyor', { id: 'Bea Sands BH8 9AA', surveyor: 'Tom' })), /already been paid out/);
  await pool.query('truncate payout_transfers');
  const r = await tool('set_surveyor', { id: 'Bea Sands BH8 9AA', surveyor: 'Tom' });
  assert.equal(r.isError, false, said(r));
  /* BH: £215 less 20% tax less the £100 fee is £72, half each, and Tom's fee on top. */
  const now = await row(id);
  assert.deepEqual([now.surveyor, Number(now.pay_scott_pence), Number(now.pay_tom_pence), Number(now.pay_ben_pence)], ['tom', 3600, 13600, 0]);
});

test('managers only, of that business; nobody unknown; never a roof', async () => {
  const id = await survey();
  const as = async (pid) => ({ ...(await scopeFor({ person: true, sub: pid })), viaAssistant: true });
  assert.equal((await change('Ronnie', {}, await as(ids.ronnie))).isError, true, 'a surveyor cannot');
  const viaPage = await callRoute(scheduling, await scopeFor({ person: true, sub: ids.ronnie }), { method: 'POST', url: '/api/admin/scheduling', body: { op: 'surveyor', kind: 'job', id, surveyor: 'ronnie' } });
  assert.ok(viaPage.status >= 400, 'nor through the page');
  const other = await person('Ann', 'ann', 'manage', ['roofing']);
  assert.equal((await change('Ronnie', {}, await as(other))).isError, true, 'not their business');
  assert.match(said(await change('Nobody')), /Say who is going: .*Ronnie/);
  assert.equal((await row(id)).surveyor, 'scott');
  await survey({ site: 'roofing', customer_name: 'Rob Roof', customer_postcode: 'BR6 0AA', surveyor: null, survey_type: null, surveyor_told: null });
  assert.equal((await tool('set_surveyor', { id: 'Rob Roof BR6 0AA', surveyor: 'Ronnie' })).isError, true);
  assert.equal((await change('Ronnie', {}, await as(ids.tom))).isError, false, 'Tom manages ATi');
});

test('only the customer exactly named, and a survey with no time says what was not checked', async () => {
  const id = await survey({ job_time: null, surveyor_told: `scott|${DAY}|` });
  assert.equal((await tool('set_surveyor', { id: 'Ruth SW2 2JZ', surveyor: 'Ronnie' })).isError, true);
  assert.equal((await row(id)).surveyor, 'scott');
  const r = await tool('set_surveyor', { ref: `job:${id}`, surveyor: 'ronnie' });
  assert.equal(r.isError, false, said(r)); assert.match(said(r), /No time is set yet, so their hours and other surveys were not checked/);
});

test('handover_job to someone with a login makes them the surveyor, and a clash stops the whole handover', async () => {
  const id = await survey({ assigned_person_id: ids.tom });
  await pool.query("delete from surveyor_hours where surveyor = 'ronnie'");
  const no = await tool('handover_job', { id: RUTH, to: 'Ronnie' });
  assert.equal(no.isError, true, said(no));
  assert.deepEqual([(await row(id)).surveyor, Number((await row(id)).assigned_person_id), (await pool.query("select 1 from todos where source = 'assistant'")).rowCount], ['scott', ids.tom, 0]);
  await hours('ronnie'); buzzed.length = 0;
  const r = await tool('handover_job', { id: RUTH, to: 'Ronnie', note: 'Bring the ladder' });
  assert.equal(r.isError, false, said(r));
  assert.match(said(r), /Handed Ruth, SW2 to Ronnie, now the surveyor, with a to-do on their list\. Ronnie now surveys Ruth/);
  const now = await row(id);
  assert.deepEqual([now.surveyor, Number(now.assigned_person_id), Number(now.pay_scott_pence)], ['ronnie', ids.ronnie, 2880]);
  assert.deepEqual(buzzed.filter((b) => /diary|booked for you/.test(b[1])), [['scott', 'Taken off your diary'], ['ronnie', 'Survey booked for you']]);
  assert.deepEqual(await texts(), []);
  /* Done already: the to-do goes on, whoever went stays. */
  await pool.query("update jobs set status = 'completed' where id = $1", [id]);
  const d = await tool('handover_job', { id: RUTH, to: 'Tom' });
  assert.equal(d.isError, false, said(d)); assert.match(said(d), /the surveyor on it stays as it was/);
  assert.equal((await row(id)).surveyor, 'ronnie');
});

test('handed to Scott by name, Scott becomes the surveyor; handed to the owners, only the to-do moves', async () => {
  const id = await survey({ surveyor: 'ronnie', surveyor_told: `ronnie|${DAY}|10:00` });
  await hours('scott');
  const o = await tool('handover_job', { id: RUTH, to: 'owners' });
  assert.equal(o.isError, false, said(o)); assert.match(said(o), /Handed Ruth, SW2 to the owners, with a to-do on the owners' list/);
  assert.equal((await row(id)).surveyor, 'ronnie');
  const r = await tool('handover_job', { id: RUTH, to: 'Scott' });
  assert.equal(r.isError, false, said(r)); assert.match(said(r), /Handed Ruth, SW2 to Scott, now the surveyor/);
  assert.deepEqual([(await row(id)).surveyor, Number((await row(id)).pay_scott_pence)], ['scott', 12880]);
});

test('handover_job on a card not booked in yet notes the surveyor and their pay, with nobody told of a date', async () => {
  const id = await survey(UNDATED);
  const r = await tool('handover_job', { id: RUTH, to: 'Ronnie' });
  assert.equal(r.isError, false, said(r)); assert.match(said(r), /now the surveyor/);
  const now = await row(id);
  assert.deepEqual([now.surveyor, Number(now.pay_scott_pence), now.date_set, now.surveyor_told], ['ronnie', 2880, false, null]);
  assert.deepEqual([buzzed.filter((b) => /booked for you/.test(b[1])).length, (await texts()).length], [0, 0]);
});

test('Scott hears his own diary on the owners\' code phones, until he has a login of his own; nobody else\'s goes there', async () => {
  const { pushToSurveyor } = await import('../lib/push.js');
  await pushToSurveyor('scott', { title: 'Survey moved', message: 'Kim in ME19.' });
  await pushToSurveyor('ronnie', { title: 'Survey moved', message: 'Kim in ME19.' });
  await pushToSurveyor('ben', { title: 'Survey moved', message: 'Kim in ME19.' });
  assert.deepEqual(buzzed.map((b) => b[0]), ['scott', 'ronnie']);
  await person('Scottie', 'scott', 'manage'); buzzed.length = 0;
  await pushToSurveyor('scott', { title: 'Survey moved', message: 'Kim in ME19.' });
  assert.deepEqual(buzzed.map((b) => b[0]), ['scottie']);
});
