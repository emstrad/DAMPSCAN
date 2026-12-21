/**
 * Vetting before a surveyor is offered (Dot's W3, the owner, 21 Dec 2026): a hire is never offered a time until
 * every check is in and in date; insurance must say when it runs out; an expired one blocks again; the surveyors
 * working before vetting began are not gated; only the owners choose who is.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'mcp-vetting-secret-long-enough-xxxxxxxx';
process.env.IP_SALT = 'mcp-vetting-salt-long-enough';
delete process.env.NTFY_TOPIC;
delete process.env.STRIPE_SECRET_KEY;

const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', {
  namedExports: {
    sql: () => { throw new Error('not used'); },
    query: async (t, p = []) => (await pool.query(t, p)).rows,
    queryOne: async (t, p = []) => { const { rows } = await pool.query(t, p); return rows[0] || null; },
    ping: async () => true
  }
});

const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const { mayGo } = await import('../lib/patches.js');
const { loadStaff, coveredPatches } = await import('../lib/staff.js');
const { validateCheck } = await import('../lib/vetting.js');
const SCHEMA = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const owners = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true });
const call = async (scope, name, args = {}) => callTool(scope, { name, arguments: args });
const RESET = 'truncate recruits, people, audit, todos, notifications, surveyor_checks, surveyor_hours, payout_accounts restart identity cascade';
const BH = 'BH8 8DL';
const offered = async () => { await loadStaff({ fresh: true }); return mayGo('sam', BH, ['bh']); };

before(async () => { await pool.query(SCHEMA); });
beforeEach(async () => { await pool.query(RESET); });
after(async () => { await pool.query(RESET); await pool.end(); });

test('the rules for one check', () => {
  const today = '2026-12-21';
  assert.match(validateCheck({ kind: 'insurance', reference: 'Hiscox 123' }, today).error, /runs out/);
  assert.match(validateCheck({ kind: 'id', reference: '' }, today).error, /evidence/);
  assert.match(validateCheck({ kind: 'id', reference: 'x', done_on: '2027-01-01' }, today).error, /future/);
  assert.match(validateCheck({ kind: 'insurance', reference: 'x', done_on: '2026-12-01', expires_on: '2026-11-01' }, today).error, /before/);
  assert.match(validateCheck({ kind: 'dbs', reference: 'x' }, today).error, /one of/);
  assert.equal(validateCheck({ kind: 'id', reference: 'Passport seen on Zoom' }, today).value.done, today);
});

test('a hire is offered only once every check is in and in date', async () => {
  const me = await owners();
  await pool.query(`insert into recruits (name, phone, email, district, quals, stage, history) values ('Sam Hill', '07700900001', 'sam@example.com', 'BH8', '{CSRT}', 'hired', '[]')`);
  await call(me, 'give_login', { applicant: 'Sam Hill', businesses: ['bh'] });
  await call(me, 'set_patch', { person: 'Sam Hill', patches: ['Bournemouth'] });
  assert.equal(await offered(), false, 'never offered before vetting');
  assert.ok(!coveredPatches().has('bournemouth'), 'nor counts as cover, so the form offers a call');
  const card = (await call(me, 'activation_check', { person: 'Sam Hill' })).structuredContent;
  assert.equal(card.checklist.find((c) => c.step === 'vetting').done, false);

  const day = (n) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
  for (const kind of ['qualification', 'id', 'right_to_work', 'sample_report', 'trial_survey', 'agreement']) {
    const r = await call(me, 'record_check', { person: 'Sam Hill', kind, reference: `${kind} evidence` });
    assert.equal(r.isError, false, kind);
  }
  const nearly = (await call(me, 'vetting_status', { person: 'sam' })).structuredContent;
  assert.deepEqual(nearly.gaps, ['insurance']);
  assert.equal(await offered(), false);
  const ins = (await call(me, 'record_check', { person: 'Sam Hill', kind: 'insurance', reference: 'Hiscox PI 123', done_on: day(-1), expires_on: day(20) })).structuredContent;
  assert.equal(ins.vetted, true);
  assert.equal(await offered(), true, 'offered once vetted');
  assert.ok(coveredPatches().has('bournemouth'));
  const soon = (await call(me, 'vetting_status')).structuredContent.needsYou;
  assert.deepEqual(soon.map((n) => [n.name, n.blocked]), [['Sam Hill', false]], 'insurance running out within 30 days is flagged');

  /* The latest record counts: insurance renewed with a past date blocks again. */
  await pool.query(`update surveyor_checks set expires_on = $1 where kind = 'insurance'`, [day(-1)]);
  assert.equal(await offered(), false, 'expired insurance stops offers');
  assert.match((await call(me, 'vetting_status', { person: 'Sam Hill' })).structuredContent.said, /not offered until: Insurance/);
});

test('surveyors working before vetting began are not gated; only the owners choose', async () => {
  const me = await owners();
  await pool.query(`insert into people (name, passcode_hash, surveyor_key, patches) values ('Ronnie', 'x', 'ronnie', '{kent}')`);
  await pool.query(`insert into grants (person_id, business_slug, level) select id, 'dampscan', 'work' from people`);
  await loadStaff({ fresh: true });
  assert.equal(mayGo('ronnie', 'ME19 4AB', ['dampscan']), true);
  assert.match((await call(me, 'vetting_status', { person: 'Ronnie' })).structuredContent.said, /not gated/);
  const tom = { name: 'Tom', personId: 9, isAdmin: false, businesses: ['bh'], levels: { bh: 'manage' }, viaAssistant: true };
  assert.equal((await call(tom, 'vetting_required', { person: 'Ronnie', required: true })).isError, true, 'a manager of one business cannot');
  assert.equal((await call(me, 'vetting_required', { person: 'Ronnie', required: true })).isError, false);
  await loadStaff({ fresh: true });
  assert.equal(mayGo('ronnie', 'ME19 4AB', ['dampscan']), false, 'gated once the owners say so');
  const worker = { name: 'Ben', personId: 77, isAdmin: false, businesses: ['dampscan'], levels: { dampscan: 'work' }, viaAssistant: true };
  assert.equal((await call(worker, 'vetting_status')).isError, true);
});
