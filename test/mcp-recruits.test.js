/**
 * Recruiting and the staff card from the assistant (Dot's W1 and W2, the owner, 21 Dec 2026): an applicant
 * worked from New to a login and on to bookable, through the Recruits and Team routes' own rules. Changes
 * only reach the person exactly named, a passcode is in one answer only, and a surveyor sees none of it.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'mcp-recruits-secret-long-enough-xxxxxxx';
process.env.IP_SALT = 'mcp-recruits-salt-long-enough';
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
const { exactOne } = await import('../lib/mcp/recruit-tools.js');
const SCHEMA = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const owners = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true });
const call = async (scope, name, args = {}) => callTool(scope, { name, arguments: args });
const RESET = 'truncate recruits, people, audit, todos, notifications, surveyor_hours, payout_accounts restart identity cascade';
const apply = (name, phone, email, district, stage = 'new') => pool.query(
  `insert into recruits (name, phone, email, district, quals, stage, history) values ($1, $2, $3, $4, '{CSRT}', $5, '[]') returning id`, [name, phone, email, district, stage]);

before(async () => { await pool.query(SCHEMA); });
beforeEach(async () => { await pool.query(RESET); });
after(async () => { await pool.query(RESET); await pool.end(); });

test('exact naming: a full name, an email or a phone; a shared first name asks which; nothing exact lists the near', () => {
  const list = [{ name: 'Sam Hill', email: 'sam@x.co', phone: '07700900001' }, { name: 'Sam Rowe', phone: '07700900002' }, { name: 'Jo Lake' }];
  assert.equal(exactOne(list, 'sam hill', 'applicant').hit.name, 'Sam Hill');
  assert.equal(exactOne(list, '+44 7700 900002', 'applicant').hit.name, 'Sam Rowe');
  assert.equal(exactOne(list, 'SAM@X.CO', 'applicant').hit.name, 'Sam Hill');
  assert.equal(exactOne(list, 'Jo', 'applicant').hit.name, 'Jo Lake', 'a first name nobody shares');
  assert.equal(exactOne(list, 'Sam', 'applicant').code, 'ambiguous');
  const none = exactOne(list, 'Sam Hil', 'applicant');
  assert.equal(none.code, 'no_exact_match');
  assert.deepEqual(none.near, ['Sam Hill', 'Sam Rowe']);
});

test('an applicant from New to a login, then the checklist to bookable', async () => {
  const me = await owners();
  await apply('Sam Hill', '07700900001', 'sam@example.com', 'BH8');
  await apply('Kit Ford', '07700900003', 'kit@example.com', 'ME19');
  const list = (await call(me, 'recruits_list', { area: 'BH' })).structuredContent;
  assert.deepEqual(list.applicants.map((a) => a.name), ['Sam Hill']);
  assert.ok(list.areas.some((a) => a.area === 'BH'));

  assert.equal((await call(me, 'recruit_note', { applicant: 'Sam Hill', note: 'Called: FODCS booked for March.' })).isError, false);
  assert.match((await call(me, 'recruit_move', { applicant: 'sam@example.com', stage: 'closed' })).structuredContent.error, /reason/i, 'Not going ahead needs a reason');
  const early = await call(me, 'give_login', { applicant: 'Sam Hill' });
  assert.equal(early.isError, true);
  assert.match(early.structuredContent.error, /Hired first/);
  const moved = (await call(me, 'recruit_move', { applicant: 'Sam Hill', stage: 'hired' })).structuredContent;
  assert.match(moved.said, /New to Hired/);
  const hist = (await pool.query('select history from recruits where name = $1', ['Sam Hill'])).rows[0].history.map((h) => h.note);
  assert.ok(hist.includes('Called: FODCS booked for March.') && hist.includes('Moved to Hired.'));

  const before = (await call(me, 'activation_check')).structuredContent;
  assert.deepEqual(before.notReady.map((n) => [n.name, n.next]), [['Sam Hill', 'Give them a login']]);

  const login = (await call(me, 'give_login', { applicant: 'Sam Hill', businesses: ['bh'] })).structuredContent;
  assert.match(login.passcode, /^\d{6}$/, 'the passcode, once');
  assert.match(login.passcodeNote, /exactly once/);
  const again = await call(me, 'give_login', { applicant: 'Sam Hill' });
  assert.match(again.structuredContent.error, /already have a login/);
  const stored = JSON.stringify((await pool.query('select * from audit')).rows) + JSON.stringify((await pool.query('select history from people')).rows);
  assert.ok(!stored.includes(login.passcode), 'never kept readable');

  const check = (await call(me, 'activation_check', { person: 'Sam Hill' })).structuredContent;
  assert.equal(check.bookable, false);
  assert.deepEqual(check.checklist.filter((c) => !c.done).map((c) => c.step).slice(0, 2), ['patch', 'home']);
  assert.equal(check.next, 'Set their patch');

  const patched = (await call(me, 'set_patch', { person: 'sam', patches: ['Bournemouth'] })).structuredContent;
  assert.equal(patched.ok, true);
  assert.equal(patched.next, 'Add their home postcode');
  const card = (await call(me, 'staff_card', { person: 'Sam Hill' })).structuredContent.card;
  assert.deepEqual(card.patches, ['bournemouth']);
  assert.equal((await call(me, 'set_patch', { person: 'Sam Hill', patches: ['Mars'] })).isError, true, 'a patch nobody has is refused');
  assert.equal(card.application.district, 'BH8');
  assert.equal(card.role, 'Surveyor');
});

test('a surveyor sees none of it, and a change to nobody exact changes nothing', async () => {
  const me = await owners();
  await apply('Sam Hill', '07700900001', 'sam@example.com', 'BH8');
  const worker = { name: 'Ben', personId: 77, isAdmin: false, businesses: ['dampscan'], levels: { dampscan: 'work' }, viaAssistant: true };
  assert.equal((await call(worker, 'recruits_list')).isError, true);
  assert.equal((await call(worker, 'recruit_move', { applicant: 'Sam Hill', stage: 'contacted' })).isError, true);
  const miss = await call(me, 'recruit_move', { applicant: 'Sam Hil', stage: 'contacted' });
  assert.equal(miss.structuredContent.code, 'no_exact_match');
  assert.deepEqual(miss.structuredContent.near, ['Sam Hill']);
  assert.equal((await pool.query('select stage from recruits')).rows[0].stage, 'new');
  assert.match((await call(me, 'staff_card', { person: 'Nobody Here' })).structuredContent.error, /No person/);
});
