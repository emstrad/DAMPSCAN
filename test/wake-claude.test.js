/**
 * A board post for Claude Code starts one run (lib/wake-claude.js, the owner, 30 Dec 2026): gathered, never twice,
 * never in circles; and a message's own number is never the job with that number.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'wake-secret-long-enough-xxxxxxxxx', IP_SALT: 'wake-salt-long-enough' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const { wakeClaude, wakeReady } = await import('../lib/wake-claude.js');
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const RESET = 'truncate team_board, jobs, leads, todos, audit restart identity cascade';
let calls, answer;
const fetchImpl = async (url, o) => { calls.push({ url, ...o }); if (answer === 'none') throw new Error('timeout'); return { ok: answer === 200, status: answer }; };
const go = () => wakeClaude({ fetchImpl });
const post = (topic, from = 'Charvis', to = 'claude', age = '5 minutes') => pool.query(`insert into team_board (from_name, to_name, topic, message, created_at) values ($1, $2, $3, 'Secret words', now() - $4::interval)`, [from, to, topic, age]);
const states = async () => (await pool.query('select wake_state from team_board order by id')).rows.map((r) => r.wake_state);

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => { await pool.query(RESET); calls = []; answer = 200;
  process.env.CLAUDE_WAKE_URL = 'https://api.anthropic.com/v1/claude_code/routines/trig_abc/fire'; process.env.CLAUDE_WAKE_TOKEN = 'tok'; });
after(async () => { await pool.query(RESET); await pool.end(); });

test('posts waiting are one run, with their numbers and nothing they say, never twice', async () => {
  await post('A'); await post('B'); await post('C', 'Claude Code'); await post('D', 'Charvis', 'tom'); await post('E', 'Charvis', 'claude', '10 seconds');
  assert.equal(await go(), 2); assert.equal(await go(), 0);
  assert.equal(calls.length, 1);
  assert.deepEqual(JSON.parse(calls[0].body), { text: 'Team board messages 1, 2' });
  assert.equal(calls[0].headers.Authorization, 'Bearer tok');
});

test('never in circles: twice a topic, ten in all', async () => {
  for (let i = 0; i < 4; i += 1) { await post('Same'); await go(); }
  assert.equal(calls.length, 2);
  for (let i = 0; i < 12; i += 1) { await post(`T${i}`); await go(); }
  assert.equal(calls.length, 10);
});

test('busy is tried again up to three times, a wrong token is not, and no answer is never repeated', async () => {
  await post('A'); answer = 503;
  for (let i = 0; i < 5; i += 1) await go();
  assert.equal(calls.length, 3); assert.deepEqual(await states(), ['failed']);
  await post('B'); answer = 401; await go(); await go(); assert.equal(calls.length, 4);
  await post('C'); answer = 'none'; await go(); await go(); assert.equal(calls.length, 5);
});

test('off without its address and token, and the token only ever goes to that address', async () => {
  await post('A');
  process.env.CLAUDE_WAKE_TOKEN = ''; assert.equal(wakeReady(), false); assert.equal(await go(), 0);
  process.env.CLAUDE_WAKE_TOKEN = 'tok'; process.env.CLAUDE_WAKE_URL = 'https://example.com/v1/claude_code/routines/trig_abc/fire';
  assert.equal(await go(), 0); assert.equal(calls.length, 0); assert.deepEqual(await states(), ['waiting']);
});

test('message 1 is not job 1: no customer in the answer, and words never become a job', async () => {
  await pool.query("insert into jobs (site, status, customer_name, customer_postcode, survey_price_pence, surveyor, tax_bp, lead_bp, lead_earner, partner_a, partner_b) values ('dampscan', 'booked', 'Kim Lee', 'BR6 0AA', 29500, 'tom', 2000, 1500, 'scott', 'tom', 'ben')");
  await post('A');
  const me = { ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true };
  const out = await callTool(me, { name: 'board_update', arguments: { id: '1', status: 'done' } });
  assert.equal(out.isError, false); assert.doesNotMatch(JSON.stringify(out), /Kim|BR6|job:1|scheduler/);
  assert.equal((await callTool(me, { name: 'board_update', arguments: { id: 'Kim Lee BR6 0AA', status: 'open' } })).isError, true);
  assert.equal((await pool.query('select status from team_board')).rows[0].status, 'done');
});
