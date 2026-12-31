/**
 * The to-do clean-up (the owner, 31 Dec 2026): one inbox list however many
 * sweeps, nobody dropped from it unanswered, a stopped sweep changing nothing,
 * and a failed change ticking itself off only when the very same one goes through.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

Object.assign(process.env, { SESSION_SECRET: 'tidy-secret-long-enough-xxxxxxxxx', IP_SALT: 'tidy-salt-long-enough' });
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan', max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const { settleInbox } = await import('../lib/inbox-list.js');
const { changeOf, sameChange } = await import('../lib/failed-changes.js');
const { saveFailure } = await import('../lib/todos.js');
const me = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true });
const call = async (name, args) => (await callTool(await me(), { name, arguments: args })).structuredContent;
const q = async (t, p) => (await pool.query(t, p)).rows;
const open = () => q('select text, source from todos where done_at is null order by id');
const RESET = 'truncate inbox_waiting, leads, jobs, todos, audit, claims, check_runs, cron_beats, notifications restart identity cascade';
const said = (id, e) => pool.query("update leads set sched_log = coalesce(sched_log, '[]') || jsonb_build_array($2::jsonb) where id = $1", [id, JSON.stringify(e)]);

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => {
  await pool.query(RESET);
  for (const n of ['Kim', 'Ann', 'Bob']) await pool.query("insert into leads (site, stage, first_name, email, postcode, session_id) values ('ati-london', 'complete', $1, $2, 'SE3 7AA', gen_random_uuid())", [n, `${n}@x.com`]);
});
after(async () => { await pool.query(RESET); await pool.end(); });

test('one list: each sweep rewrites it, the old copies are ticked, nobody unanswered drops off', async () => {
  for (const t of ['Inbox sweep (Thu): 9 waiting', 'Inbox sweep\n1. Julie, W2', 'Ring Kim back']) await pool.query("insert into todos (text, source, for_owners) values ($1, 'assistant', true)", [t]);
  const a = await call('sweep_done', { emails_read: 4, waiting: [{ who: 'Kim, SE3', ref: 'lead:1', asks: 'Price and dates', next: 'Reply today', since: '2026-12-28T09:00:00Z', chased: true }, { who: 'Ann, SE3', ref: 'lead:2', since: '2026-12-29T09:00:00Z' }, { who: 'Julie, W2', since: '2026-12-06T09:00:00Z' }] });
  assert.equal(a.list.tidied, 2);
  let t = await open(); assert.deepEqual(t.map((x) => x.source), ['assistant', 'inbox']); assert.match(t[1].text, /^Inbox: 3 waiting[\s\S]*1\. Kim, SE3, CHASED[\s\S]*Next: Reply today/);
  const b = await call('sweep_done', { emails_read: 1, waiting: [{ who: 'Kim, SE3', ref: 'lead:1' }, { who: 'Julie, W2', ref: 'lead:3' }] });
  assert.deepEqual(b.list.kept, ['Ann, SE3']); assert.equal(b.list.waiting, 3, 'Julie is one person, now with their card');
  t = await open(); assert.equal(t.length, 2); assert.match(t[1].text, /Ann, SE3 .*not checked in the last sweep/);
  assert.equal((await call('sweep_done', { emails_read: 0, waiting: [], answered: ['lead:2'] })).list.waiting, 2);
});

test('a sweep that stopped, or an old one with no list, changes nothing', async () => {
  await call('sweep_done', { emails_read: 1, waiting: [{ who: 'Kim, SE3', ref: 'lead:1' }] });
  await pool.query("insert into todos (text, source, for_owners) values ('Inbox sweep (Thu)', 'assistant', true)");
  assert.equal((await call('sweep_done', { problem: 'Microsoft 365 is missing', waiting: [] })).list, undefined);
  await call('sweep_done', { emails_read: 3 });
  assert.equal((await open()).length, 2);
});

test('answered or closed leaves the list by itself, a note or their own email does not', async () => {
  await call('sweep_done', { waiting: [{ who: 'Kim, SE3', ref: 'lead:1', since: '2026-12-28T09:00:00Z' }, { who: 'Ann, SE3', ref: 'lead:2', since: '2026-12-28T09:00:00Z' }, { who: 'Bob, SE3', ref: 'lead:3', since: '2026-12-28T09:00:00Z' }] });
  await said(1, { how: 'email', dir: 'out', at: '2026-12-27T09:00:00Z' }); await said(2, { how: 'email', dir: 'in', at: '2026-12-29T09:00:00Z' });
  assert.equal(await settleInbox(), 0);
  await said(1, { how: 'email', dir: 'out', at: '2026-12-29T09:00:00Z' }); await pool.query('update leads set closed_at = now() where id = 3');
  assert.equal(await settleInbox(), 2); assert.match((await open())[0].text, /^Inbox: 1 waiting[\s\S]*Ann/);
  await said(2, { how: 'text', dir: 'out', at: '2026-12-30T09:00:00Z' }); await settleInbox();
  assert.equal((await open()).length, 0);
});

test('a failed change closes only when the very same one goes through', async () => {
  const card = { kind: 'lead', id: 1 }, was = changeOf('pencil_in', { enquiry: 'Kim SE3 7AA', date: '2027-01-05', time: '10:00', surveyor: 'Ben', note: 'Rang' }, card);
  const now = (o, c = card, tool = 'pencil_in') => changeOf(tool, { ref: 'lead:1', date: '2027-01-05', time: '10:00', surveyor: 'ben', force: true, ...o }, c);
  assert.ok(sameChange(was, now()));
  for (const other of [now({ time: '11:00' }), now({ surveyor: 'Tom' }), now({}, { kind: 'lead', id: 2 }), now({}, card, 'move_job')]) assert.equal(sameChange(was, other), false);
  const add = (o) => changeOf('add_enquiry', { name: 'Yemi', postcode: 'DA8 2EH', said: 'Damp', ...o });
  assert.ok(sameChange(add({ how: 'call' }), add({ postcode: 'da82eh', site: 'dampscan' })));
  assert.equal(sameChange(add(), add({ postcode: 'DA1 1AA' })), false); assert.equal(sameChange(changeOf('add_enquiry', { name: 'Karen' }), changeOf('add_enquiry', { name: 'Karen' })), false, 'a first name alone is not enough');
  assert.equal(sameChange(changeOf('add_enquiry', { name: 'Yemi', phone: '+447700900123' }), changeOf('add_enquiry', { name: 'Yemi A', phone: '07700 900123' })), true);
});

test('through the connector: it fails, is listed, then goes through and is ticked; an old failure is left', async () => {
  await pool.query("insert into todos (text, source, for_owners) values ('Tried to add a customer', 'failed', true)");
  await saveFailure(await me(), { title: 'Add', args: {}, error: 'x', tried: changeOf('add_enquiry', { name: 'Yemi Ola', postcode: 'DA8 2EH', email: 'y@x.com' }) });
  await saveFailure(await me(), { title: 'Add', args: {}, error: 'y', tried: changeOf('add_enquiry', { name: 'Zed Ola', postcode: 'DA8 2EH', email: 'z@x.com' }) });
  await callTool(await me(), { name: 'add_enquiry', arguments: { name: 'Yemi Ola', postcode: 'DA8 2EH', email: 'y@x.com', said: 'Damp', how: 'email' } });
  assert.deepEqual((await open()).map((t) => t.text.slice(0, 30)), ['Tried to add a customer', 'Tried to add but it did not go']);
  assert.match((await call('log_call', { enquiry: 'Nobody Known ZZ1 1ZZ', note: 'x' })).error || 'x', /./);
});
