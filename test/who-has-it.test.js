/**
 * Two Dots, Scott and Tom, and nobody contacted twice (lib/claims.js, the
 * owner, 29 Dec 2026): the first claim wins however close together, the next
 * is told who, a Dot leaves another's customer alone, claims run out and
 * follow the customer; the 5pm round-up goes once with who is still waiting.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'claims-secret-long-enough-xxxxxxxxx';
process.env.IP_SALT = 'claims-salt-long-enough';
delete process.env.NTFY_TOPIC;
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 8 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });

const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const { callRoute } = await import('../lib/mcp/shared.js');
const todosRoute = (await import('../lib/routes/admin/todos.js')).default;
const calendar = (await import('../lib/routes/admin/calendar.js')).default;
const scheduling = (await import('../lib/routes/admin/scheduling.js')).default;
const { roundUp, todaysEnquiries, roundUpWords } = await import('../lib/end-of-day.js');
const { mergeDuplicates } = await import('../lib/merge-dupes.js');
const RESET = 'truncate claims, leads, jobs, todos, people, grants, audit, notifications, cron_beats, team_board restart identity cascade';

let scott, tom, scottDot, jarvis;
before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => {
  await pool.query(RESET);
  const id = Number((await pool.query("insert into people (name, passcode_hash, surveyor_key) values ('Tom M', 'x', 'tom') returning id")).rows[0].id);
  await pool.query("insert into grants (person_id, business_slug, level) values ($1, 'dampscan', 'manage'), ($1, 'ati-london', 'manage')", [id]);
  scott = await scopeFor({ person: false, name: 'Owners' });
  tom = await scopeFor({ person: true, sub: id });
  /* On the owners' shared code, and said to be Scott's on Settings (test/assistant-owners.test.js has the whole of that). */
  scottDot = { ...scott, viaAssistant: true, agentKey: 's1', agentName: 'Charvis', agentShared: true, agentSide: 'owners', agentOwner: 'Scott' };
  jarvis = { ...tom, viaAssistant: true, agentKey: 't1', agentName: 'Jarvis' };
});
after(async () => { await pool.query(RESET); await pool.end(); });

const lead = async (name = 'Kim', { ago = '1 hour', postcode = 'BR6 0AA', email = null } = {}) => Number((await pool.query(
  `insert into leads (site, stage, first_name, postcode, email, session_id, created_at) values ('dampscan', 'complete', $1, $2, $4, gen_random_uuid(), now() - $3::interval) returning id`, [name, postcode, ago, email || `${name}${Math.random()}@x.com`.toLowerCase()])).rows[0].id);
const post = (scope, body) => callRoute(todosRoute, scope, { method: 'POST', url: '/api/admin/todos', body });
const dot = async (scope, name, args) => callTool(scope, { name, arguments: args });
const text = (r) => r.content.map((c) => c.text).join(' ');

test('of claims at the same moment only one holds, and every other is told who has it', async () => {
  const id = await lead();
  const got = await Promise.all([scottDot, jarvis, scott, tom, scottDot, jarvis].map((s) => post(s, { op: 'claim', kind: 'lead', id })));
  const holders = (await pool.query('select by_name from claims')).rows;
  assert.equal(holders.length, 1);
  const refused = got.filter((r) => r.status === 409);
  assert.ok(refused.length >= 2);
  assert.ok(refused.every((r) => / has this/.test(r.data.error) && r.data.claim.by));
});

test('a person taps I\'ve got this: the other is told, their own Dot may still act, the other\'s Dot may not', async () => {
  const id = await lead();
  assert.equal((await post(tom, { op: 'claim', kind: 'lead', id })).data.claim.mine, true);
  const told = (await pool.query("select title, message from notifications where kind = 'claim'")).rows;
  assert.deepEqual(told, [{ title: 'DampScan', message: 'Tom has Kim, BR6. No need to call.' }]);
  assert.equal((await pool.query('select sched_log from leads where id = $1', [id])).rows[0].sched_log?.length || 0, 0, 'claiming is not contact');
  const no = await dot(scottDot, 'move_on_board', { ref: `lead:${id}`, to: 'waiting' });
  assert.equal(no.isError, true);
  assert.match(text(no), /Tom has this customer.*Nothing was changed/);
  assert.equal((await pool.query('select count(*)::int as n from todos')).rows[0].n, 0, 'not a failure to chase');
  const yes = await dot(jarvis, 'move_on_board', { ref: `lead:${id}`, to: 'waiting' });
  assert.ok(!yes.isError, text(yes));
  assert.equal(yes.structuredContent.whoHasIt.name, 'Tom');
  /* Over from Tom only when asked for; then Tom is told. */
  assert.equal((await dot(scottDot, 'claim', { ref: `lead:${id}` })).isError, true);
  assert.equal((await dot(scottDot, 'claim', { ref: `lead:${id}`, take_over: true, for_person: true })).structuredContent.claim.by, 'Scott');
  assert.match((await pool.query("select message from notifications where kind = 'claim' order by id desc limit 1")).rows[0].message, /^Scott has taken over Kim, BR6 from Tom/);
});

test('a Dot claims in its own name, its person takes it straight over, and it runs out by itself', async () => {
  const id = await lead();
  const took = await dot(jarvis, 'claim', { ref: `lead:${id}`, what: 'replying to their email' });
  assert.match(text(took), /Jarvis has Kim, BR6 until/);
  assert.equal((await pool.query("select count(*)::int as n from notifications where kind = 'claim'")).rows[0].n, 0, 'a Dot\'s claim buzzes nobody');
  assert.equal((await post(scott, { op: 'claim', kind: 'lead', id })).status, 409);
  assert.equal((await post(tom, { op: 'claim', kind: 'lead', id })).status, 200, 'over from his own Dot with no question');
  assert.equal((await dot(jarvis, 'let_go', { ref: `lead:${id}` })).isError, true, 'Tom has it now');
  await pool.query("update claims set until = now() - interval '1 minute'");
  assert.equal((await post(scott, { op: 'claim', kind: 'lead', id })).status, 200, 'run out, so free');
  const unnamed = await dot({ ...tom, viaAssistant: true, agentKey: 'n1', agentName: null }, 'claim', { ref: `lead:${id}` });
  assert.match(text(unnamed), /name_me/);
  /* On the owners' shared login a name proves nothing: one nobody has approved never claims for a person, whatever it is called. */
  const todos = async () => (await pool.query('select count(*)::int as n from todos')).rows[0].n, had = await todos();
  for (const agentName of ['Jarvis', 'Charvis', "Scott's Dot"]) {
    const lost = await dot({ ...scott, viaAssistant: true, agentKey: 'j2', agentName, agentShared: true }, 'claim', { ref: `lead:${id}`, for_person: true, take_over: true });
    assert.match(text(lost), /has no owner yet.*connection_code.*This is mine/);
  }
  assert.equal(await todos(), had, 'not a failure to chase');
});

test('the claim follows the customer once booked or folded into a second form, and shows on every list', async () => {
  const id = await lead();
  await post(tom, { op: 'claim', kind: 'lead', id });
  await pool.query("insert into todos (site, lead_id, text) values ('dampscan', $1, 'Ask about the cellar')", [id]);
  const next = (await callRoute(todosRoute, scott, { url: '/api/admin/todos?view=next' })).data;
  assert.equal(next.rows.find((r) => r.leadId === id).claim.by, 'Tom');
  assert.equal(next.enquiries.rows[0].claim.by, 'Tom');
  assert.equal((await callRoute(todosRoute, scott, { url: '/api/admin/todos?view=open' })).data.todos[0].claim.by, 'Tom');
  assert.equal((await callRoute(scheduling, scott, { url: '/api/admin/scheduling' })).data.cards.find((c) => c.id === id).claim.by, 'Tom');
  assert.equal((await dot(scottDot, 'whats_next', {})).structuredContent.rows[0].whoHasIt, 'Tom');
  const job = Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, lead_id, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('dampscan', 'booked', 'Kim', 'BR6 0AA', $1, 'full-house', 29500, 'ben', 13000, 2000, 1500, 'scott', 'tom', 'ben') returning id`, [id])).rows[0].id);
  assert.equal((await callRoute(calendar, scott, { url: `/api/admin/calendar?view=job&id=${job}` })).data.job.claim.by, 'Tom');
  assert.equal((await post(scott, { op: 'claim', kind: 'job', id: job })).status, 409, 'the same customer');
  assert.equal((await post(tom, { op: 'unclaim', kind: 'job', id: job })).status, 200);

  const old = await lead('Joe', { email: 'joe@x.com' });
  await post(tom, { op: 'claim', kind: 'lead', id: old });
  const fresh = await lead('Joe', { ago: '1 minute', email: 'joe@x.com' });
  await mergeDuplicates(fresh);
  assert.equal((await post(scott, { op: 'claim', kind: 'lead', id: fresh })).status, 409);
});

test('a to-do about nobody can be taken; a surveyor can take nothing', async () => {
  const t = Number((await pool.query("insert into todos (site, text) values ('dampscan', 'Order meters') returning id")).rows[0].id);
  assert.equal((await dot(jarvis, 'claim', { todo_id: t })).structuredContent.claim.by, 'Jarvis');
  assert.equal((await callRoute(todosRoute, tom, { url: '/api/admin/todos?view=open' })).data.todos[0].claim.yourDot, true);
  const ben = Number((await pool.query("insert into people (name, passcode_hash) values ('Ben', 'x') returning id")).rows[0].id);
  await pool.query("insert into grants (person_id, business_slug, level) values ($1, 'dampscan', 'work')", [ben]);
  const b = await scopeFor({ person: true, sub: ben });
  assert.equal((await post(b, { op: 'claim', kind: 'lead', id: await lead() })).status, 404);
  assert.equal((await dot({ ...b, viaAssistant: true, agentKey: 'b1', agentName: "Ben's" }, 'claim', { todo_id: t })).isError, true);
});

test('a card\'s history names the Dot that acted', async () => {
  const id = await lead();
  await dot(jarvis, 'log_call', { ref: `lead:${id}`, note: 'Wants Thursday' });
  assert.equal((await pool.query('select sched_log from leads where id = $1', [id])).rows[0].sched_log.at(-1).by, 'Jarvis');
  assert.equal((await pool.query("select actor_name from audit where action = 'call_logged'")).rows[0].actor_name, 'Jarvis');
});

test('5pm: who is waiting and who has them, once a day, never before five', async () => {
  const kim = await lead('Kim', { ago: '1 minute' }), joe = await lead('Joe', { ago: '1 minute', postcode: 'SE3 7AA' });
  await lead('Old', { ago: '6 days', postcode: 'ME1 1AA' });
  await lead('Ancient', { ago: '20 days' });
  await dot(jarvis, 'log_call', { ref: `lead:${joe}`, note: 'Booked in his head' });
  await post(tom, { op: 'claim', kind: 'lead', id: kim });
  const t = await todaysEnquiries(['dampscan'], scott);
  assert.deepEqual(t.rows.map((r) => [r.name, r.state, r.contactedBy]), [['Old', 'not', null], ['Kim', 'not', null], ['Joe', 'contacted', 'Jarvis']]);
  assert.equal(roundUpWords(t, 2), 'Not contacted: Old, ME1; Kim, BR6 (Tom has this). 1 contacted. 2 to get back to.');
  assert.equal(await roundUp(16), 0);
  assert.equal(await roundUp(17), 1, 'BH has nothing, so says nothing');
  assert.equal(await roundUp(18), 0, 'once a day');
  const n = (await pool.query("select title, message from notifications where kind = 'round_up'")).rows;
  assert.equal(n.length, 1);
  assert.match(n[0].message, /^Not contacted: Old, ME1; Kim, BR6 \(Tom has this\)\. 1 contacted\./);
  await pool.query("update cron_beats set at = now() - interval '1 day'");
  assert.equal(await roundUp(17), 1, 'and again tomorrow');
  assert.match(text(await dot(scottDot, 'todays_enquiries', {})), /not contacted/);
});
