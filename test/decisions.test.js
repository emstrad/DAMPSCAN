/* What Scott and Tom need to decide (lib/decisions.js): added by either or an assistant, agreed only by an owner. */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const { decisions, addDecision, agreeDecision, reopenDecision } = await import('../lib/decisions.js');
const { DECISION_TOOLS } = await import('../lib/mcp/decision-tools.js');
const { scopeFor } = await import('../lib/access.js');
before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => { await pool.query('truncate owner_decisions restart identity'); });
after(async () => { await pool.query('truncate owner_decisions'); await pool.end(); });

test('one of each, agreed once, kept with what was agreed, and put back', async () => {
  assert.ok((await addDecision({ what: '  ' }, 'Scott')).error);
  assert.equal((await addDecision({ what: 'Who runs  the mailbox?', why: 'Charvis suggested it' }, 'Scott')).added, true);
  assert.equal((await addDecision({ what: 'who runs the mailbox?' }, 'Charvis')).added, false, 'the same one twice is one');
  let d = await decisions(); assert.equal(d.open.length, 1); assert.equal(d.open[0].what, 'Who runs the mailbox?');
  assert.equal((await agreeDecision(d.open[0].id, 'Charvis', 'Tom')).said, 'Agreed.');
  assert.ok((await agreeDecision(d.open[0].id, 'Jarvis', 'Scott')).error, 'the second tap never overwrites the first');
  d = await decisions(); assert.deepEqual([d.open.length, d.done[0].agreed, d.done[0].agreedBy], [0, 'Charvis', 'Tom']);
  await addDecision({ what: 'Who runs the mailbox?' }, 'Tom'); assert.ok((await reopenDecision(d.done[0].id)).error, 'never two of one');
});

test('an assistant reads and adds, never agrees; a surveyor sees none of it', async () => {
  const run = (n, a, s) => DECISION_TOOLS.find((t) => t.name === n).run(s, a);
  const owner = { ...(await scopeFor({ person: false, name: 'Owners' })), agentName: 'Charvis' }, ronnie = { person: true, name: 'Ronnie', role: 'work', businesses: [{ slug: 'dampscan', level: 'work' }], sites: ['dampscan'] };
  assert.match((await run('decision_add', { what: 'Go live with replies?' }, owner)).data.said, /Added/); assert.equal((await run('decisions', {}, owner)).data.open[0].by, 'Charvis');
  assert.notEqual((await run('decisions', {}, ronnie)).data.ok, true); assert.notEqual((await run('decision_add', { what: 'More pay?' }, ronnie)).data.ok, true);
  assert.deepEqual(DECISION_TOOLS.map((t) => t.name), ['decisions', 'decision_add']);
});
