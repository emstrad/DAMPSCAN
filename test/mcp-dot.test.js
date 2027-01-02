/**
 * Dot's room (the owner, 21 Dec 2026): the operating manual is read from the code through the connector, section
 * by section, with a version; ask_for_more files a request for the owners and my_requests reads the answer back.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'mcp-dot-secret-long-enough-xxxxxxxxxxx';
process.env.IP_SALT = 'mcp-dot-salt-long-enough';
delete process.env.NTFY_TOPIC;

const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', {
  namedExports: {
    sql: () => { throw new Error('not used'); },
    query: async (t, p = []) => (await pool.query(t, p)).rows,
    queryOne: async (t, p = []) => { const { rows } = await pool.query(t, p); return rows[0] || null; },
    ping: async () => true
  }
});

const { callTool, INSTRUCTIONS_FOR_TEST } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const { TOOLS } = await import('../lib/mcp/tools.js');
const { GUIDE } = await import('../lib/mcp/guide-tools.js');
const SCHEMA = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const MANUAL = await readFile(new URL('../docs/dot/manual.md', import.meta.url), 'utf8');

const owners = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true });
const call = async (scope, name, args = {}) => (await callTool(scope, { name, arguments: args }));
async function manager(name) {
  const id = Number((await pool.query("insert into people (name, passcode_hash) values ($1, 'x') returning id", [name])).rows[0].id);
  await pool.query("insert into grants (person_id, business_slug, level) values ($1, 'dampscan', 'manage')", [id]);
  return { personId: id, name, isAdmin: false, businesses: ['dampscan'], levels: { dampscan: 'manage' }, viaAssistant: true };
}

before(async () => { await pool.query(SCHEMA); });
beforeEach(async () => { await pool.query('truncate dot_requests, todos, notifications, people, audit restart identity cascade'); });
after(async () => { await pool.query('truncate brain_docs, brain_doc_versions, brain_seen, dot_requests, todos, notifications, people restart identity cascade'); await pool.end(); });

test('the manual is read through the connector: contents with a version, then any section, and it names every tool it lists', async () => {
  const me = await owners();
  const top = (await call(me, 'dot_manual')).structuredContent;
  assert.match(top.version, /^[0-9a-f]{8}$/);
  const slugs = top.sections.map((s) => s.section);
  for (const s of ['what-you-may-do-without-asking', 'the-daily-rhythm', 'reports', 'the-rollout-plan', 'asking-for-more']) assert.ok(slugs.includes(s), s);
  const part = (await call(me, 'dot_manual', { section: 'reports' })).structuredContent;
  assert.match(part.text, /^## Reports/);
  assert.equal((await call(me, 'dot_manual', { section: 'nothing-like-this' })).isError, true);
  const names = new Set(TOOLS.map((t) => t.name));
  const live = MANUAL.replace(/## The world-class build list[\s\S]*?(?=\n## )/, '');
  const named = [...live.matchAll(/`([a-z]+_[a-z_]+)`/g)].map((m) => m[1]).filter((n) => !/^(sms|bh|lead|pencil|survey_choice|report_ready|new_company)/.test(n) && !n.includes('_at'));
  const missing = [...new Set(named)].filter((n) => !names.has(n) && !['report_ready_by', 'lead_id', 'force', 'opted_out', 'whole_firm', 'next_contact', 'send_now', 'take_back'].includes(n));
  assert.deepEqual(missing, [], 'every tool the manual names exists');
});

test('ask_for_more files a request, an owners\' to-do and an alert; asked twice is one; my_requests reads the answer back', async () => {
  const me = await owners();
  const asked = await call(me, 'ask_for_more', { what: 'A tool to move recruits between stages', why: 'Recruits waited a day for a reply', kind: 'tool', urgency: 'now' });
  assert.equal(asked.isError, false);
  const id = asked.structuredContent.id;

  const todo = (await pool.query('select text, for_owners from todos')).rows;
  assert.equal(todo.length, 1);
  assert.ok(todo[0].for_owners);
  assert.match(todo[0].text, /^Dot asks \(now\): A tool to move recruits/);
  assert.equal((await pool.query("select count(*)::int as n from notifications where kind = 'dot_request'")).rows[0].n, 1);
  const again = await call(me, 'ask_for_more', { what: 'a tool to move recruits between stages', why: 'again' });
  assert.equal(again.structuredContent.id, id, 'the same open request is not filed twice');
  assert.equal((await call(me, 'ask_for_more', { what: 'Something' })).isError, true, 'a reason is needed');

  const tom = await manager('Tom');
  assert.equal((await call(tom, 'answer_request', { id, status: 'done', answer: 'Built' })).isError, true, 'only the owners answer');
  assert.equal((await call(me, 'answer_request', { id, status: 'done', answer: 'Built: move_recruit' })).isError, false);
  const list = (await call(me, 'my_requests')).structuredContent.requests;
  assert.equal(list[0].status, 'done');
  assert.equal(list[0].answer, 'Built: move_recruit');
  assert.ok((await pool.query('select t.done_at from todos t join dot_requests r on r.todo_id = t.id')).rows[0].done_at, 'its to-do is closed once done');
});

test('the connector tells Dot to read the manual and to ask for more, and the guide lists both', () => {
  assert.match(INSTRUCTIONS_FOR_TEST, /call dot_manual/);
  assert.match(INSTRUCTIONS_FOR_TEST, /call ask_for_more/);
  assert.ok(GUIDE.some(([, , , names]) => names.split(' ').includes('ask_for_more')));
});
