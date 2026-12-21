/**
 * The team space (the owner, 21 Dec 2026): one board for Scott, Tom, each Dot and Claude Code; and the outreach
 * record, so an address that opted out is never contacted again from any mailbox and a customer never gets a sales
 * email. Owners only.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'mcp-space-secret-long-enough-xxxxxxxxx';
process.env.IP_SALT = 'mcp-space-salt-long-enough';
delete process.env.NTFY_TOPIC;
process.env.OUTREACH_HOURS = 'off';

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
const SCHEMA = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const owners = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true });
const call = async (scope, name, args = {}) => callTool(scope, { name, arguments: args });
const RESET = 'truncate team_board, outreach_contacts, outreach_domains, outreach_events, todos, people, audit restart identity cascade';

before(async () => { await pool.query(SCHEMA); });
beforeEach(async () => { await pool.query(RESET); });
after(async () => { await pool.query(RESET); await pool.end(); });

test('the board: anyone of the four posts, claims and closes; a surveyor never sees it', async () => {
  const me = await owners();
  const id = (await call(me, 'board_post', { to: 'claude', topic: 'Build', message: 'Send from each brand mailbox', as: 'Growth dot' })).structuredContent.id;
  await call(me, 'board_post', { to: 'tom', message: 'Vet the Poole surveyor' });
  const mine = (await call(me, 'board_read', { for: 'claude' })).structuredContent.board;
  assert.deepEqual(mine.map((m) => m.from), ['Growth dot'], 'only what is for Claude (and all)');
  assert.equal((await call(me, 'board_update', { id, status: 'picked up', as: 'Claude Code' })).isError, false);
  await call(me, 'board_update', { id, status: 'done', note: 'PR opened' });
  const done = (await call(me, 'board_read', { status: 'done' })).structuredContent.board[0];
  assert.equal(done.pickedBy, 'Claude Code');
  assert.equal(done.note, 'PR opened');
  const pid = Number((await pool.query("insert into people (name, passcode_hash) values ('Ben', 'x') returning id")).rows[0].id);
  await pool.query("insert into grants (person_id, business_slug, level) values ($1, 'dampscan', 'work')", [pid]);
  const ben = { personId: pid, name: 'Ben', isAdmin: false, businesses: ['dampscan'], levels: { dampscan: 'work' }, viaAssistant: true };
  assert.equal((await call(ben, 'board_read')).isError, true);
  assert.equal((await call(ben, 'outreach_check', { emails: ['a@b.co'] })).isError, true);
});

test('outreach: an opt-out holds for good, a customer is never sold to, and every send is counted', async () => {
  const me = await owners();
  await pool.query("insert into leads (site, first_name, email, postcode, stage, session_id) values ('dampscan', 'Kim', 'kim@home.com', 'ME19 4AA', 'complete', gen_random_uuid())");
  await call(me, 'outreach_record', { email: 'Sales@Agency.co.uk', organisation: 'Agency', kind: 'estate agent', town: 'Poole', brand: 'bh', direction: 'sent', subject: 'Fast damp reports' });
  await call(me, 'outreach_record', { email: 'sales@agency.co.uk', direction: 'sent', subject: 'Follow up' });
  const checked = (await call(me, 'outreach_check', { emails: ['sales@agency.co.uk', 'kim@home.com', 'new@firm.co.uk'] })).structuredContent.results;
  assert.equal(checked.find((r) => r.email === 'sales@agency.co.uk').contacts, 2);
  assert.equal(checked.find((r) => r.email === 'kim@home.com').mayContact, false, 'a customer gets no sales email');
  assert.equal(checked.find((r) => r.email === 'new@firm.co.uk').mayContact, true);
  await call(me, 'outreach_record', { email: 'sales@agency.co.uk', direction: 'received', outcome: 'asked to stop', opted_out: true });
  assert.equal((await call(me, 'outreach_check', { emails: ['sales@agency.co.uk'] })).structuredContent.results[0].mayContact, false);
  assert.equal((await call(me, 'outreach_record', { email: 'sales@agency.co.uk', direction: 'sent' })).isError, true, 'a send to an opted-out address is refused');
  await call(me, 'outreach_record', { email: 'sales@agency.co.uk', opted_out: false, notes: 'tried to undo' });
  assert.equal((await call(me, 'outreach_check', { emails: ['sales@agency.co.uk'] })).structuredContent.results[0].mayContact, false, 'an opt-out is never undone');
  const list = (await call(me, 'outreach_list', { town: 'poole' })).structuredContent;
  assert.equal(list.contacts.length, 1);
  assert.equal(list.lastSevenDays.sent, 2);
});

test('edge cases: a claim holds for 24 hours, a whole firm opts out by domain, free mail never blocks a domain', async () => {
  const me = await owners();
  const id = (await call(me, 'board_post', { message: 'Call Poole branch' })).structuredContent.id;
  await call(me, 'board_update', { id, status: 'picked up', as: 'Growth dot' });
  assert.equal((await call(me, 'board_update', { id, status: 'picked up', as: 'Surveyor lead dot' })).isError, true, 'never two on one job');
  await pool.query("update team_board set updated_at = now() - interval '25 hours'");
  assert.equal((await call(me, 'board_update', { id, status: 'picked up', as: 'Surveyor lead dot' })).isError, false, 'a stale claim can be taken');
  await call(me, 'outreach_record', { email: 'manager@bigagents.co.uk', direction: 'received', outcome: 'nobody here wants this', whole_firm: true });
  const res = (await call(me, 'outreach_check', { emails: ['sales@BigAgents.co.uk'] })).structuredContent.results[0];
  assert.equal(res.mayContact, false);
  assert.match(res.why, /whole firm/);
  assert.equal((await call(me, 'outreach_record', { email: 'new@bigagents.co.uk', direction: 'sent' })).isError, true);
  assert.equal((await call(me, 'outreach_record', { email: 'joe@gmail.com', whole_firm: true })).isError, true, 'free mail is opted out one address at a time');
  assert.equal((await call(me, 'outreach_check', { emails: ['amy@gmail.com'] })).structuredContent.results[0].mayContact, true);
});
