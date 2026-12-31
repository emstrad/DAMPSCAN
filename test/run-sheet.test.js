/**
 * The Run sheet (the owner, 31 Dec 2026): each run done, to come, late or not
 * seen, worked out from real marks; every scheduled job on it; the old name
 * for the Dots' rules still opening them; and owners only.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

Object.assign(process.env, { SESSION_SECRET: 'runs-secret-long-enough-xxxxxxxxx', IP_SALT: 'runs-salt-long-enough' });
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan', max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const { runSheet, slotState, loopState, cadence } = await import('../lib/run-sheet.js');
const { RUNS } = await import('../content/run-sheet.js');
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { callRoute } = await import('../lib/mcp/shared.js');
const route = (await import('../lib/routes/admin/run-sheet.js')).default;
const { scopeFor } = await import('../lib/access.js');
const me = async (o = {}) => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true, agentKey: 'c', agentName: 'Charvis', ...o });
const schema = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const RESET = 'truncate run_log, check_runs, cron_beats, team_board, seo_sites, seo_changes, todos, brain_docs, brain_doc_versions, brain_seen restart identity cascade';
/* Wed 6 Jan 2027, London time is UTC. */
const at = (t, d = '2027-01-06') => new Date(`${d}T${t}:00Z`);
const run = (key) => RUNS.find((r) => r.key === key);

before(async () => { await pool.query(schema); });
beforeEach(async () => { await pool.query(RESET); process.env.SMS_AUTO = 'on'; });
after(async () => { await pool.query(RESET); await pool.end(); });

test('one time of a run: done, to come, late, and an assistant\'s own never called late', () => {
  const s = run('inbox_sweep'), mark = (t, ok = true, d) => ({ at: at(t, d), ok, said: '9 emails read' });
  assert.equal(slotState(s, '05:48', [mark('05:49')], at('07:00')).state, 'done');
  assert.equal(slotState(s, '14:48', [mark('05:49')], at('13:00')).state, 'due');
  assert.equal(slotState(s, '14:48', [mark('05:49')], at('15:10')).state, 'due', 'given time to finish');
  const late = slotState(s, '14:48', [mark('05:49')], at('17:00')); assert.equal(late.state, 'late'); assert.match(late.said, /today 5:49am/);
  assert.equal(slotState(s, '05:48', [mark('05:49', true, '2027-01-05')], at('09:00')).state, 'late', 'yesterday\'s is not today\'s');
  assert.equal(slotState(s, '05:48', [mark('05:49', false)], at('07:00')).state, 'problem');
  assert.equal(slotState(s, '05:48', [], at('17:00'), at('15:50')).state, 'quiet', 'the day the log began is no false alarm');
  assert.equal(slotState(s, '05:48', [], at('17:00'), at('15:50', '2027-01-05')).state, 'late');
  assert.equal(slotState(run('jarvis_outcome'), '18:30', [], at('22:00')).state, 'quiet');
});

test('one that keeps going: running, stopped, resting overnight', () => {
  const h = run('hourly'), t = run('texts');
  assert.equal(loopState(h, [{ at: at('10:07') }], at('11:00')).state, 'on');
  assert.equal(loopState(h, [{ at: at('06:07') }], at('11:00')).state, 'late');
  assert.equal(loopState(h, [], at('11:00')).state, 'late');
  assert.equal(loopState(t, [{ at: at('20:59', '2027-01-05') }], at('06:00')).said, 'Resting until 8:15am');
  assert.equal(loopState(t, [{ at: at('09:00') }], at('09:30')).state, 'late');
  assert.equal(loopState(run('jarvis_board'), [{ at: at('10:00', '2027-01-04') }], at('11:00')).state, 'quiet', 'not seen for days is not running');
  assert.equal(cadence(run('charvis_seo')), 'Mondays at 9am'); assert.equal(cadence(run('ai_check')), 'The 2nd of each month at 11:23am');
});

test('the sheet from the marks each run leaves; nothing assumed', async () => {
  const now = at('11:00'), beat = (n, t) => pool.query('insert into cron_beats (name, at) values ($1, $2)', [n, at(t)]);
  await beat('hourly', '10:07'); await beat('morning', '06:31'); await beat('texts', '10:59');
  await pool.query("insert into check_runs (name, at, ok, said) values ('inbox_sweep', $1, true, '8 emails read')", [at('05:49')]);
  await pool.query("insert into run_log (run, at, said) values ('morning_texts', $1, '2 customers texted'), ('morning', $2, 'Nothing to chase')", [at('09:07'), at('06:31')]);
  await pool.query("insert into seo_sites (site, at) values ('dampscan', $1)", [at('02:07')]);
  const d = await runSheet(now), of = (k) => [...d.day, ...d.always].find((r) => r.key === k);
  assert.equal(d.bad, 0, d.badNames.join()); assert.equal(of('inbox_sweep').said, '8 emails read'); assert.equal(of('morning_texts').state, 'done');
  assert.equal(of('morning').said, 'Nothing to chase'); assert.equal(of('round_up').state, 'due'); assert.equal(of('jarvis_board').state, 'quiet');
  assert.ok(d.later.some((r) => r.key === 'charvis_seo') && !d.day.some((r) => r.key === 'charvis_seo'), 'not a Monday');
  assert.equal(d.switches.find((s) => /Charvis/.test(s.name)).on, false); assert.equal(d.log[0].said, '2 customers texted');
  assert.deepEqual((await runSheet(at('15:00'))).badNames, ['Customer texts', 'Hourly checks']);
  assert.equal((await runSheet(at('10:00', '2027-01-04'))).day.some((r) => r.key === 'charvis_seo'), true);
});

test('an assistant says its own run is done, never another\'s; owners only', async () => {
  const call = (name, args, who) => callTool(who, { name, arguments: args });
  assert.equal((await call('run_done', { run: 'charvis_board', said: 'Read the board, nothing new' }, await me())).isError, false);
  assert.match((await call('run_done', { run: 'jarvis_board', said: 'x' }, await me())).content[0].text, /Jarvis's/);
  assert.equal((await call('run_done', { run: 'hourly', said: 'x' }, await me())).isError, true);
  const s = (await call('run_sheet', {}, await me())).structuredContent;
  assert.equal(s.always.find((r) => r.key === 'charvis_board').did, 'Read the board, nothing new');
  const ben = { personId: 1, name: 'Ben', isAdmin: false, businesses: ['dampscan'], levels: { dampscan: 'work' } };
  assert.equal((await callRoute(route, ben, { url: '/api/admin/run-sheet' })).status, 403);
  assert.equal((await callRoute(route, await me(), { url: '/api/admin/run-sheet' })).status, 200);
});

test('the standing orders carry over under the new name, and the old name still opens and saves them', async () => {
  await pool.query("insert into brain_docs (slug, title, audience, body) values ('standing-orders', 'Standing orders', 'owners', 'Read this first')");
  await pool.query(schema); await pool.query(schema);
  const call = async (name, args) => (await callTool(await me(), { name, arguments: args })).structuredContent;
  const d = await call('brain_read', { slug: 'standing-orders' });
  assert.equal(d.slug, 'run-sheet'); assert.match(d.title, /Run sheet/); assert.equal(d.text, 'Read this first');
  await call('brain_save', { slug: 'standing-orders', text: 'Two' });
  assert.equal((await pool.query('select 1 from brain_docs')).rowCount, 1);
  assert.equal((await callRoute(route, await me(), { url: '/api/admin/run-sheet?rules=1' })).data.rules.body, 'Two');
});

test('every scheduled job in the code is on the sheet', async () => {
  const jobs = JSON.parse(await readFile(new URL('../vercel.json', import.meta.url), 'utf8')).crons.map((c) => c.path.split('?')[0]);
  assert.deepEqual([...new Set(jobs)].sort(), ['/api/cron/digest', '/api/cron/evening'], 'a new schedule needs a line in content/run-sheet.js');
  assert.ok(RUNS.every((r) => r.name && r.does.length && (r.every || r.at)));
});
