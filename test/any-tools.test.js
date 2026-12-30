/**
 * New builds without refreshing the connector (the owner, 30 Dec 2026): look
 * and do run any tool by name, a way in and never a way round.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'any-secret-long-enough-xxxxxxxxx', IP_SALT: 'any-salt-long-enough' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { TOOLS } = await import('../lib/mcp/tools.js');
const { scopeFor } = await import('../lib/access.js');
const me = async (o = {}) => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true, ...o });
const call = async (name, args, who) => callTool(who || await me(), { name, arguments: args });
const RESET = 'truncate tool_forms, team_board, claims, leads, jobs, todos, people, audit restart identity cascade';
const worker = { personId: 1, name: 'Ben', isAdmin: false, businesses: ['dampscan'], levels: { dampscan: 'work' }, viaAssistant: true };

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => { await pool.query(RESET); await pool.query("insert into people (name, passcode_hash) values ('Ben', 'x')"); });
after(async () => { await pool.query(RESET); await pool.end(); });

test('a read and a change by name, just as by their own', async () => {
  const p = await call('do', { tool: 'board_post', arguments: { to: 'tom', message: 'Hello' } });
  assert.equal(p.isError, false); assert.match(p.content[0].text, /Posted to tom/);
  const r = await call('look', { tool: 'board_read', arguments: '{"for":"tom"}' });
  assert.equal(r.structuredContent.board[0].message, 'Hello');
  assert.equal((await call('look', { tool: 'where_we_are' })).isError, false, 'no arguments is fine');
});

test('never a way round: reads and changes kept apart, a delete by its own name only, the form checked first', async () => {
  for (const [tool, args, re] of [['look', { tool: 'board_post', arguments: { message: 'x' } }, /use do/], ['do', { tool: 'board_read' }, /use look/], ['do', { tool: 'delete_enquiry', arguments: { enquiry: 'Kim' } }, /own name/],
    ['do', { tool: 'do', arguments: {} }, /another tool/], ['do', { tool: 'nonsense' }, /no tool called/], ['do', { tool: 'board_post', arguments: {} }, /needs message/], ['do', { tool: 'board_post', arguments: { message: 'x', colour: 'red' } }, /no \\"colour\\"/],
    ['do', { tool: 'board_post', arguments: { message: 'x', to: 'everyone' } }, /one of: all/], ['do', { tool: 'board_post', arguments: [1] }, /object/]]) {
    const o = await call(tool, args); assert.equal(o.isError, true, JSON.stringify(args)); assert.match(o.content[0].text, re);
  }
  assert.equal((await pool.query('select 1 from team_board')).rowCount, 0, 'nothing ran');
  assert.equal((await pool.query('select 1 from todos')).rowCount, 0, 'a slip in a call is no to-do');
});

test('the same rights: a surveyor gets nothing more, and a customer somebody else has is left alone', async () => {
  assert.equal((await call('do', { tool: 'mark_paid_in_full', arguments: { id: '1' } }, worker)).isError, true);
  assert.match((await call('look', { tool: 'pay_book' }, worker)).content[0].text, /whoever manages|not|owners/i);
  await pool.query("insert into leads (site, stage, first_name, email, postcode, session_id) values ('dampscan', 'complete', 'Kim Lee', 'k@x.com', 'BR6 0AA', gen_random_uuid())");
  await pool.query("insert into claims (key, site, lead_id, holder, side, by_name, until) values ('lead-1', 'dampscan', 1, 'c:b', 'p9', 'Jarvis', now() + interval '1 hour')");
  const held = await call('do', { tool: 'suggest_survey', arguments: { enquiry: 'Kim Lee BR6 0AA', service: 'damp', size: 'localised', why: 'One room' } }, await me({ agentKey: 'a', agentName: 'Charvis' }));
  assert.equal(held.structuredContent.code, 'held');
});

test('finding one: every tool, a few words, or one form', async () => {
  const every = (await call('look', {})).structuredContent.tools;
  assert.equal(every.length, TOOLS.length - 2);
  assert.ok((await call('look', { find: 'team board' })).structuredContent.tools.some((t) => t.name === 'board_read'));
  const f = (await call('look', { tool: 'board_post', form: true })).structuredContent.form;
  assert.deepEqual([f.use, f.required, Object.keys(f.arguments).includes('topic')], ['do', ['message'], true]);
});

test('my_setup names what is new or changed, and nothing the first time', async () => {
  assert.equal((await call('my_setup', {})).structuredContent.newTools, undefined);
  await pool.query("delete from tool_forms where name = 'check_reply'"); await pool.query("update tool_forms set form = 'old' where name = 'add_enquiry'");
  const n = (await call('my_setup', {})).structuredContent.newTools.tools;
  assert.deepEqual(n.map((t) => [t.name, t.use]).sort(), [['add_enquiry', 'do'], ['check_reply', 'do']]);
  await pool.query("update tool_forms set at = now() - interval '61 days'");
  assert.equal((await call('my_setup', {})).structuredContent.newTools, undefined);
});
