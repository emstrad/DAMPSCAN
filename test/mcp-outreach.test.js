/**
 * The outreach engine (the owner, 21 Dec 2026: "limit estate agent outreach to 2 a day"; "the experiments are done
 * on agents and outreach for surveyors", never on customer enquiries): one gate for every send, limits Dot can only
 * lower, a pause only the owners lift, mailboxes warmed up and paused when they bounce, a reply's outcome applied the
 * same way every time, experiments counted by the server, and a yes becoming a partner with their own booking link.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'mcp-outreach-secret-long-enough-xxxxxxx';
process.env.IP_SALT = 'mcp-outreach-salt-long-enough';
process.env.OUTREACH_HOURS = 'off';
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
const { warmCap, londonNow } = await import('../lib/outreach.js');
const { setControls } = await import('../lib/dot-controls.js');
const SCHEMA = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const owners = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true });
const call = async (scope, name, args = {}) => callTool(scope, { name, arguments: args });
const RESET = `truncate outreach_contacts, outreach_domains, outreach_events, outreach_mailboxes, outreach_experiments, leads, jobs, estate_agents, todos, notifications, audit restart identity cascade;
  update dot_controls set value = '{"agents": 2, "surveyors": 10, "other": 5, "buyers": 0}' where key = 'caps';
  update dot_controls set value = '{"on": false}' where key = 'paused'`;
const prospect = (email, kind = 'estate agent', extra = {}) => ({ email, kind, town: 'Poole', brand: 'bh', source: 'agency team page', organisation: 'Agency', ...extra });

before(async () => { await pool.query(SCHEMA); });
beforeEach(async () => { await pool.query(RESET); });
after(async () => { await pool.query(RESET); await pool.end(); });

test('the clock: weekdays 8 to 6 in London, and a mailbox warms up from ten a day', () => {
  delete process.env.OUTREACH_HOURS;
  assert.equal(londonNow(new Date('2026-12-21T10:00:00Z')).working, true, 'Monday 10am');
  assert.equal(londonNow(new Date('2026-12-21T19:00:00Z')).working, false, 'Monday 7pm');
  assert.equal(londonNow(new Date('2026-12-19T10:00:00Z')).working, false, 'Saturday');
  assert.equal(londonNow(new Date('2026-07-01T07:30:00Z')).working, true, 'summer time: 8:30 London');
  process.env.OUTREACH_HOURS = 'off';
  assert.equal(warmCap('2026-12-21', 40, '2026-12-21'), 10);
  assert.equal(warmCap('2026-12-21', 40, '2026-12-29'), 20);
  assert.equal(warmCap('2026-11-01', 40, '2026-12-21'), 40);
  assert.equal(warmCap('2026-11-01', 25, '2026-12-21'), 25);
});

test('estate agents two a day across every mailbox; surveyors their own limit; never a customer, an opt-out or a firm another brand has', async () => {
  const me = await owners();
  await call(me, 'outreach_mailbox', { address: 'hello@bhdampsurvey.co.uk', brand: 'bh', started_on: '2026-01-01' });
  await call(me, 'outreach_mailbox', { address: 'team@bhdampsurvey.co.uk', brand: 'bh', started_on: '2026-01-01' });
  await pool.query(`insert into leads (site, first_name, email, postcode, stage, session_id) values ('bh', 'Kim', 'kim@agency.co.uk', 'BH8 8DL', 'complete', gen_random_uuid())`);
  const added = (await call(me, 'outreach_prospect', { prospects: [prospect('a@one.co.uk'), prospect('b@two.co.uk'), prospect('c@three.co.uk'), prospect('kim@agency.co.uk'),
    prospect('sam@gmail.com', 'surveyor'), prospect('x@y.co.uk', 'estate agent', { source: '' })] })).structuredContent;
  assert.deepEqual(added.added, ['a@one.co.uk', 'b@two.co.uk', 'c@three.co.uk', 'sam@gmail.com']);
  assert.deepEqual(added.skipped.map((s) => s.why), ['one of our customers: never a sales email', 'say where it came from']);

  const q = (await call(me, 'outreach_queue_today', { mailbox: 'hello@bhdampsurvey.co.uk' })).structuredContent;
  assert.equal(q.send.filter((s) => s.kind === 'estate agent').length, 2, 'two agents offered, not three');
  assert.equal(q.send.filter((s) => s.kind === 'surveyor').length, 1);
  assert.equal((await call(me, 'outreach_sent', { email: 'a@one.co.uk', mailbox: 'hello@bhdampsurvey.co.uk' })).isError, false);
  assert.equal((await call(me, 'outreach_sent', { email: 'b@two.co.uk', mailbox: 'team@bhdampsurvey.co.uk' })).isError, false);
  const third = await call(me, 'outreach_sent', { email: 'c@three.co.uk', mailbox: 'team@bhdampsurvey.co.uk' });
  assert.match(third.structuredContent.error, /agents outreach is done: 2 a day/, 'the cap is across mailboxes');
  assert.equal((await call(me, 'outreach_sent', { email: 'sam@gmail.com', mailbox: 'hello@bhdampsurvey.co.uk' })).isError, false, 'surveyors have their own');
  assert.match((await call(me, 'outreach_sent', { email: 'nobody@else.co.uk', mailbox: 'nope@x.co.uk', kind: 'surveyor' })).structuredContent.error, /Register/);
  assert.match((await call(me, 'outreach_sent', { email: 'kim@agency.co.uk', mailbox: 'hello@bhdampsurvey.co.uk', kind: 'surveyor' })).structuredContent.error, /our customers/);

  /* One brand per firm: a firm BH is talking to is left to BH. */
  await call(me, 'outreach_mailbox', { address: 'hi@dampscan.co.uk', brand: 'dampscan', started_on: '2026-01-01' });
  assert.match((await call(me, 'outreach_sent', { email: 'boss@one.co.uk', mailbox: 'hi@dampscan.co.uk', kind: 'surveyor' })).structuredContent.error, /another of our brands/);
  const a = (await pool.query(`select touches, next_touch_on::text from outreach_contacts where email = 'a@one.co.uk'`)).rows[0];
  assert.equal(a.touches, 1);
  assert.ok(a.next_touch_on, 'a follow-up is due in four days');
});

test('Dot may pause and lower; only the owners, in Settings, lift a pause or raise a limit', async () => {
  const me = await owners();
  await call(me, 'outreach_mailbox', { address: 'hello@bhdampsurvey.co.uk', brand: 'bh', started_on: '2026-01-01' });
  await call(me, 'outreach_prospect', { prospects: [prospect('a@one.co.uk', 'surveyor')] });
  assert.match((await call(me, 'dot_limits', { caps: { agents: 5 } })).structuredContent.error, /Only the owners raise/);
  assert.equal((await call(me, 'dot_limits', { caps: { surveyors: 3 } })).isError, false);
  assert.equal((await call(me, 'dot_limits', { pause: true, why: 'a complaint came in' })).isError, false);
  assert.match((await call(me, 'outreach_sent', { email: 'a@one.co.uk', mailbox: 'hello@bhdampsurvey.co.uk' })).structuredContent.error, /paused by the owners: a complaint came in/);
  assert.deepEqual((await call(me, 'outreach_queue_today', { mailbox: 'hello@bhdampsurvey.co.uk' })).structuredContent.send, []);
  const c = (await call(me, 'dot_controls')).structuredContent;
  assert.equal(c.paused, true);
  assert.equal(c.caps.surveyors, 3);
  assert.match(c.customerReplies, /never limited/);
  assert.match((await setControls({ paused: false }, 'Dot', { safeOnly: true })).error, /Only the owners lift/);
  assert.equal((await setControls({ paused: false, caps: { agents: 4 } }, 'Scott')).paused, false, 'Settings lifts it');
  assert.equal((await call(me, 'outreach_sent', { email: 'a@one.co.uk', mailbox: 'hello@bhdampsurvey.co.uk' })).isError, false);
});

test('a reply is applied the same way every time; bounces pause the mailbox; a complaint stops the firm', async () => {
  const me = await owners();
  await call(me, 'outreach_mailbox', { address: 'hello@bhdampsurvey.co.uk', brand: 'bh', started_on: '2026-01-01' });
  const list = ['a@one.co.uk', 'b@two.co.uk', 'c@three.co.uk', 'd@four.co.uk', 'e@five.co.uk', 'f@six.co.uk'];
  await call(me, 'outreach_prospect', { prospects: list.map((e) => prospect(e, 'surveyor')) });
  for (const e of list) await call(me, 'outreach_sent', { email: e, mailbox: 'hello@bhdampsurvey.co.uk' });
  await call(me, 'outreach_log_reply', { email: 'a@one.co.uk', outcome: 'unsubscribe' });
  assert.match((await call(me, 'outreach_sent', { email: 'a@one.co.uk', mailbox: 'hello@bhdampsurvey.co.uk' })).structuredContent.error, /opted out/);
  await call(me, 'outreach_log_reply', { email: 'b@two.co.uk', outcome: 'complaint', note: 'Angry' });
  assert.equal((await pool.query(`select count(*)::int as n from outreach_domains where domain = 'two.co.uk'`)).rows[0].n, 1);
  assert.equal((await pool.query(`select count(*)::int as n from todos where text like 'Outreach complaint%'`)).rows[0].n, 1);
  await call(me, 'outreach_log_reply', { email: 'c@three.co.uk', outcome: 'wrong_person', referral_email: 'boss@three.co.uk' });
  assert.equal((await pool.query(`select status from outreach_contacts where email = 'boss@three.co.uk'`)).rows[0].status, 'prospect');
  await call(me, 'outreach_log_reply', { email: 'd@four.co.uk', outcome: 'bounce' });
  await call(me, 'outreach_log_reply', { email: 'e@five.co.uk', outcome: 'bounce' });
  const third = (await call(me, 'outreach_log_reply', { email: 'f@six.co.uk', outcome: 'bounce' })).structuredContent;
  assert.match(third.said, /is now paused: 3 bounces from 6 sent/);
  assert.match((await call(me, 'outreach_sent', { email: 'boss@three.co.uk', mailbox: 'hello@bhdampsurvey.co.uk' })).structuredContent.error, /paused: 3 bounces/);
  assert.match((await call(me, 'outreach_log_reply', { email: 'never@x.co.uk', outcome: 'interested' })).structuredContent.error, /never written to/);
});

test('experiments on outreach only, each variant in turn, counted by the server; a yes becomes a partner', async () => {
  const me = await owners();
  assert.match((await call(me, 'outreach_experiment', { name: 'x', audience: 'customers', variants: ['a', 'b'] })).structuredContent.error, /never experimented on/);
  const id = (await call(me, 'outreach_experiment', { name: 'Subject line', audience: 'surveyors', variants: ['short', 'case study'] })).structuredContent.id;
  assert.match((await call(me, 'outreach_experiment', { name: 'Two', audience: 'surveyors', variants: ['a', 'b'] })).structuredContent.error, /one at a time/);
  await call(me, 'outreach_mailbox', { address: 'hello@bhdampsurvey.co.uk', brand: 'bh', started_on: '2026-01-01' });
  const list = ['a@one.co.uk', 'b@two.co.uk', 'c@three.co.uk', 'd@four.co.uk'];
  await call(me, 'outreach_prospect', { prospects: list.map((e) => prospect(e, 'surveyor')) });
  const got = [];
  for (const e of list) got.push((await call(me, 'outreach_sent', { email: e, mailbox: 'hello@bhdampsurvey.co.uk', experiment: id })).structuredContent.variant);
  assert.deepEqual(got.sort(), ['case study', 'case study', 'short', 'short'], 'each variant in turn');
  const sentA = (await pool.query(`select variant from outreach_events where email = 'a@one.co.uk'`)).rows[0].variant;
  await call(me, 'outreach_log_reply', { email: 'a@one.co.uk', outcome: 'interested' });
  const r = (await call(me, 'outreach_results', { experiment: id })).structuredContent.experiments[0];
  const winner = r.variants.find((v) => v.variant === sentA);
  assert.deepEqual([winner.sent, winner.replied, winner.interested, winner.replyRate], [2, 1, 1, 50]);
  assert.match((await call(me, 'outreach_experiment', { stop: id, winner: 'nope' })).structuredContent.error, /one of/);
  assert.equal((await call(me, 'outreach_experiment', { stop: id, winner: sentA, learned: 'Shorter subjects get replies' })).isError, false);

  /* A yes from an agent: their own booking link and page, and the scorecard from first email to money. */
  await call(me, 'outreach_prospect', { prospects: [prospect('lettings@agency.co.uk', 'estate agent', { organisation: 'Poole Homes' })] });
  await call(me, 'outreach_sent', { email: 'lettings@agency.co.uk', mailbox: 'hello@bhdampsurvey.co.uk' });
  assert.match((await call(me, 'partner_onboard', { email: 'b@two.co.uk' })).structuredContent.error, /Only estate and letting agents/);
  const p = (await call(me, 'partner_onboard', { email: 'lettings@agency.co.uk' })).structuredContent;
  assert.match(p.bookingLink, /^https:\/\/bhdampsurvey\.co\.uk\/\?ag=[a-z0-9]{6}$/);
  const again = (await call(me, 'partner_onboard', { email: 'lettings@agency.co.uk' })).structuredContent;
  assert.equal(again.bookingLink, p.bookingLink, 'the same agent, never a second one');
  const card = (await call(me, 'partner_scorecard', { brand: 'bh' })).structuredContent.partners;
  assert.deepEqual(card.map((c) => [c.name, c.sent, c.quiet]), [['Poole Homes', 0, 'never sent anyone yet']]);
});

test('a sole trader or a personal address is never emailed unless they agreed; an interested agent comes back to ring (28 Dec 2026)', async () => {
  const me = await owners();
  await call(me, 'outreach_mailbox', { address: 'hello@bhdampsurvey.co.uk', brand: 'bh', started_on: '2026-01-01' });
  const r = (await call(me, 'outreach_prospect', { prospects: [prospect('jo@jolettings.co.uk', 'letting agent', { business_type: 'sole trader' }), prospect('jo@gmail.com'), prospect('ann@annlettings.co.uk', 'letting agent', { business_type: 'sole trader', agreed: true }), prospect('sam@ltdhomes.co.uk', 'estate agent', { business_type: 'company' })] })).structuredContent;
  assert.deepEqual(r.added, ['ann@annlettings.co.uk', 'sam@ltdhomes.co.uk']);
  assert.match((await call(me, 'outreach_sent', { email: 'jo@gmail.com', mailbox: 'hello@bhdampsurvey.co.uk', kind: 'estate agent' })).content[0].text, /personal address/);
  await call(me, 'outreach_sent', { email: 'sam@ltdhomes.co.uk', mailbox: 'hello@bhdampsurvey.co.uk' });
  await call(me, 'outreach_log_reply', { email: 'sam@ltdhomes.co.uk', outcome: 'interested' });
  const due = (await pool.query(`select call_on > current_date as ahead from outreach_contacts where email = 'sam@ltdhomes.co.uk'`)).rows[0];
  assert.equal(due.ahead, true, 'never lost');
});
