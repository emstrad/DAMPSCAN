/**
 * The brain (the owner, 21 Dec 2026): the owners' plans in the database, read by every assistant; the owners'
 * assistants (Scott's code, Tom who manages both damp brands) rewrite them with each version kept; a surveyor
 * reads only what is marked for everyone; my_setup says what changed since you last looked and where we are now.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'mcp-brain-secret-long-enough-xxxxxxxxx';
process.env.IP_SALT = 'mcp-brain-salt-long-enough';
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

const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const SCHEMA = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const owners = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true });
const call = async (scope, name, args = {}) => callTool(scope, { name, arguments: args });
async function person(name, level, sites) {
  const id = Number((await pool.query("insert into people (name, passcode_hash) values ($1, 'x') returning id", [name])).rows[0].id);
  for (const s of sites) await pool.query('insert into grants (person_id, business_slug, level) values ($1, $2, $3)', [id, s, level]);
  return { personId: id, name, isAdmin: false, businesses: sites, levels: Object.fromEntries(sites.map((s) => [s, level])), viaAssistant: true };
}

before(async () => { await pool.query(SCHEMA); });
beforeEach(async () => { await pool.query('truncate brain_docs, brain_doc_versions, brain_seen, dot_requests, todos, people, audit restart identity cascade'); });
after(async () => { await pool.query('truncate brain_docs, brain_doc_versions, brain_seen, dot_requests, todos, notifications, people restart identity cascade'); await pool.end(); });

test('owners write the brain and keep each version; Tom edits too; a surveyor reads only what is for everyone and writes nothing', async () => {
  const me = await owners();
  const tom = await person('Tom', 'manage', ['dampscan', 'ati-london']);
  const ben = await person('Ben', 'work', ['dampscan']);
  assert.equal((await call(me, 'brain_save', { slug: 'master-plan', title: 'Master plan', text: '# Plan\n\n## Targets\n\n5 a week a town.\n' })).isError, false);
  assert.equal((await call(me, 'brain_save', { slug: 'Dot prompt', title: 'Dot prompt', audience: 'everyone', text: '# Dot\n\nBe kind.\n' })).isError, false);
  const saved = await call(tom, 'brain_save', { slug: 'master-plan', section: 'Targets', text: '10 a week a town.' });
  assert.equal(saved.structuredContent.version, 2, 'Tom\'s assistant edits as an owner');
  const plan = (await call(me, 'brain_read', { slug: 'master-plan', section: 'targets' })).structuredContent;
  assert.match(plan.text, /^## Targets\n\n10 a week a town\./);
  assert.equal((await pool.query("select count(*)::int as n from brain_doc_versions where slug = 'master-plan'")).rows[0].n, 1, 'the old version is kept');
  assert.equal((await call(me, 'brain_save', { slug: 'master-plan', section: 'Timeline', text: 'BH live.' })).structuredContent.version, 3, 'a new section is added');

  const list = (await call(ben, 'brain_read')).structuredContent.docs.map((d) => d.slug);
  assert.deepEqual(list, ['dot-prompt'], 'a surveyor sees only what is for everyone');
  assert.equal((await call(ben, 'brain_read', { slug: 'master-plan' })).isError, true, 'never the plan with money in it');
  assert.equal((await call(ben, 'brain_save', { slug: 'dot-prompt', text: 'x' })).isError, true, 'a surveyor writes nothing');
  const mgr = await person('Vera', 'manage', ['dampscan']);
  assert.equal((await call(mgr, 'brain_save', { slug: 'dot-prompt', text: 'x' })).isError, true, 'nor a manager of one brand');
  assert.equal((await call(me, 'brain_versions', { slug: 'master-plan' })).structuredContent.versions.length, 2);
  assert.equal((await call(ben, 'brain_versions', { slug: 'master-plan' })).isError, true);
});

test('my_setup marks what changed since you last looked, gives where we are now, and owners see Dot\'s open requests', async () => {
  const me = await owners();
  await call(me, 'brain_save', { slug: 'master-plan', title: 'Master plan', text: '# Plan\n' });
  const first = (await call(me, 'my_setup')).structuredContent;
  assert.equal(first.you.canEditBrain, true);
  assert.equal(first.brain[0].changedSinceYouLastLooked, true);
  assert.ok(Array.isArray(first.whereWeAre.towns) && first.whereWeAre.towns.some((t) => t.site === 'bh'));
  assert.ok(first.whereWeAre.uncovered.length >= 0);
  assert.equal((await call(me, 'my_setup')).structuredContent.brain[0].changedSinceYouLastLooked, false, 'seen once, not changed again');
  await call(me, 'brain_save', { slug: 'master-plan', text: '# Plan v2\n' });
  assert.equal((await call(me, 'my_setup')).structuredContent.brain[0].changedSinceYouLastLooked, true, 'a new version shows as changed');
  await call(me, 'ask_for_more', { what: 'Send email from each brand mailbox', why: 'Outreach needs it' });
  assert.equal((await call(me, 'my_setup')).structuredContent.openRequests.length, 1);
  const ben = await person('Ben', 'work', ['dampscan']);
  const his = (await call(ben, 'my_setup')).structuredContent;
  assert.equal(his.you.role, 'surveyor');
  assert.equal(his.openRequests, undefined, 'a surveyor never sees the owners\' requests');
  assert.deepEqual(his.brain, []);
});

test('two Dots on the owners\' login are two assistants: each sees a change once, and each goes by its own name', async () => {
  await pool.query("insert into mcp_clients (id, redirect_uris) values ('one-gpt', '{}') on conflict do nothing");
  await pool.query("insert into mcp_signins (id, client_id, shared) values ('scott-gpt', 'one-gpt', true), ('tom-gpt', 'one-gpt', true)");
  const base = await owners();
  const scottDot = { ...base, agentKey: 'scott-gpt' };
  const tomDot = { ...base, agentKey: 'tom-gpt' };
  assert.match((await call(scottDot, 'my_setup')).structuredContent.you.nameYourself, /name_me/);
  await call(scottDot, 'name_me', { name: 'Scott\'s Dot' });
  await call(scottDot, 'brain_save', { slug: 'master-plan', title: 'Master plan', text: '# Plan\n' });
  assert.equal((await call(scottDot, 'my_setup')).structuredContent.brain[0].changedSinceYouLastLooked, true);
  assert.equal((await call(tomDot, 'my_setup')).structuredContent.brain[0].changedSinceYouLastLooked, true, 'Scott\'s Dot looking never hides it from Tom\'s');
  assert.equal((await call(tomDot, 'my_setup')).structuredContent.brain[0].changedSinceYouLastLooked, false);
  assert.equal((await pool.query("select agent_name from mcp_signins where id = 'scott-gpt'")).rows[0].agent_name, 'Scott\'s Dot');
  assert.equal((await call(base, 'name_me', { name: 'x' })).isError, true, 'a browser session has no assistant to name');
  await pool.query("delete from mcp_clients where id = 'one-gpt'");
});
