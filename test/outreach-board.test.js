/**
 * Outreach on the Agents page (the owner, 28 Dec 2026), edge by edge: Tom rings two working days after the first
 * email; any reply stops the next one; one person at a branch; nothing on a bank holiday or over Christmas; new
 * agents wait when Tom is behind or nobody is free; a listed number is never rung; a stop on the phone is for good;
 * a yes is the agency already on file, never a second; and the emails are the brand's own, with nothing unfilled.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'outreach-board-secret-long-enough-xxxx', IP_SALT: 'outreach-board-salt', OUTREACH_HOURS: 'off' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const O = await import('../lib/outreach.js');
const B = await import('../lib/outreach-board.js');
const { outreachEmail } = await import('../lib/outreach-emails.js');
const { SEQUENCES } = await import('../content/outreach-emails.js');
const { SURVEY_BRANDS } = await import('../lib/survey-brands.js');
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const { addWorkingDays, londonDay } = await import('../lib/working-days.js');

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => { process.env.OUTREACH_HOURS = 'off'; await pool.query(`truncate outreach_contacts, outreach_events, outreach_calls, outreach_domains, outreach_mailboxes, estate_agents, leads, jobs, todos, surveyor_hours, audit restart identity cascade;
  update dot_controls set value = '{"agents": 50, "surveyors": 10, "other": 5, "buyers": 0}' where key = 'caps'; update dot_controls set value = '{"on": false}' where key = 'paused'`); });
after(async () => { await pool.query(`update dot_controls set value = '{"agents": 2, "surveyors": 10, "other": 5, "buyers": 0}' where key = 'caps'`); await pool.end(); });
const me = async () => scopeFor({ person: false, name: 'Owners' });
const contact = (email, extra = {}) => { const c = { name: 'Sam Lee', organisation: 'Harbour Homes', kind: 'estate agent', town: 'Woolwich', site: 'ati-london', status: 'prospect', phone: '020 7946 0000', tps: 'clear', ...extra }; const k = Object.keys(c); return pool.query(`insert into outreach_contacts (email, ${k.join(', ')}) values ($1, ${k.map((_, i) => `$${i + 2}`).join(', ')})`, [email, ...Object.values(c)]); };
const get = async (email) => (await pool.query(`select *, call_on::text as call_on, next_touch_on::text as next_touch_on from outreach_contacts where email = $1`, [email])).rows[0];
const pill = async (key, now) => { const b = await B.outreachBoard(['ati-london'], now); return [...b.rows, ...b.known].find((r) => r.key === key).pill; };
const TODAY = londonDay();

test('emailed, then Tom rings two working days on; a listed number is never rung', async () => {
  await contact('sam@harbour.co.uk'); await contact('jo@listed.co.uk', { tps: 'listed' });
  await O.recordSent({ email: 'sam@harbour.co.uk', kind: 'estate agent', site: 'ati-london', subject: 'Hello', words: 'Hi Sam' });
  const c = await get('sam@harbour.co.uk');
  assert.equal(c.call_on, addWorkingDays(TODAY, 2)); assert.equal(c.touches, 1);
  assert.equal((await pill('c:sam@harbour.co.uk')).key, 'next');
  assert.equal((await pill('c:sam@harbour.co.uk', new Date(c.call_on + 'T10:00:00Z'))).key, 'call');
  assert.equal(await B.toRing(['ati-london'], new Date(c.call_on + 'T10:00:00Z')), 1);
  await O.recordSent({ email: 'jo@listed.co.uk', kind: 'estate agent', site: 'ati-london' });
  assert.equal((await get('jo@listed.co.uk')).call_on, null);
  const r = (await B.outreachBoard(['ati-london'])).rows.find((x) => x.email === 'sam@harbour.co.uk');
  assert.equal(r.log[0].body, 'Hi Sam', 'every email with its words');
  assert.equal((await B.setTps(await me(), 'c:sam@harbour.co.uk', 'listed')).ok, true);
  assert.equal((await get('sam@harbour.co.uk')).call_on, null);
});

test('any reply stops the next email and shows as waiting until somebody answers', async () => {
  const s = { ...(await me()), viaAssistant: true };
  await contact('sam@harbour.co.uk'); await O.recordSent({ email: 'sam@harbour.co.uk', kind: 'estate agent', site: 'ati-london' });
  await callTool(s, { name: 'outreach_log_reply', arguments: { email: 'sam@harbour.co.uk', outcome: 'other', note: 'Who are you?' } });
  assert.equal((await get('sam@harbour.co.uk')).next_touch_on, null);
  assert.equal((await pill('c:sam@harbour.co.uk')).key, 'reply');
  await B.logCall(await me(), 'c:sam@harbour.co.uk', { outcome: 'spoke' });
  assert.equal((await pill('c:sam@harbour.co.uk')).key, 'next', 'answered, and back in two weeks: never lost');
});

test('after a call: no answer twice more then left, call back holds the emails, not now comes back, stop is for good', async () => {
  const o = await me(), k = 'c:sam@harbour.co.uk';
  await contact('sam@harbour.co.uk'); await O.recordSent({ email: 'sam@harbour.co.uk', kind: 'estate agent', site: 'ati-london' });
  for (let i = 0; i < 2; i += 1) { await B.logCall(o, k, { outcome: 'no_answer' }); assert.equal((await get('sam@harbour.co.uk')).call_on, addWorkingDays(TODAY, 1)); }
  await B.logCall(o, k, { outcome: 'no_answer' }); assert.equal((await get('sam@harbour.co.uk')).call_on, null); assert.ok((await get('sam@harbour.co.uk')).next_touch_on, 'the next email still goes');
  const day = addWorkingDays(TODAY, 4);
  await B.logCall(o, k, { outcome: 'call_back', date: day }); assert.deepEqual([(await get('sam@harbour.co.uk')).call_on, (await get('sam@harbour.co.uk')).next_touch_on], [day, null]);
  await B.logCall(o, k, { outcome: 'not_now' }); assert.equal((await pill(k)).key, 'later');
  await B.logCall(o, k, { outcome: 'stop' }); assert.equal((await pill(k)).key, 'stopped');
  assert.match((await O.maySend({ email: 'sam@harbour.co.uk', kind: 'estate agent', site: 'ati-london' })).error, /opted out, for good/);
  assert.equal((await B.logCall(o, k, { outcome: 'yes' })).error, 'They asked us to stop.');
  const surveyor = { ...o, isAdmin: false, personId: 5, businesses: ['ati-london'], levels: { 'ati-london': 'work' } };
  await contact('b@b.co.uk'); assert.equal((await B.logCall(surveyor, 'c:b@b.co.uk', { outcome: 'yes' })).error, 'not_found', 'owners only');
});

test('a yes is the agency already on file, never a second one, with their page to send', async () => {
  await pool.query(`insert into estate_agents (name, branch, site, email) values ('Harbour Homes', 'Woolwich', 'ati-london', 'office@harbour.co.uk')`);
  await contact('sam@harbour.co.uk');
  const out = await B.logCall(await me(), 'c:sam@harbour.co.uk', { outcome: 'yes' });
  assert.match(out.links.theirPage, /atidampsurvey\.co\.uk\/a\//); assert.match(out.links.bookingLink, /\?ag=/);
  assert.equal(Number((await pool.query('select count(*) n from estate_agents')).rows[0].n), 1);
  assert.equal((await pill('c:sam@harbour.co.uk')).key, 'partner');
});

test('agents who already used us are there to ring first; a stop on the phone stops email too', async () => {
  const id = (await pool.query(`insert into estate_agents (name, site, email, phone) values ('Known Homes', 'ati-london', 'hi@known.co.uk', '020 7946 0001') returning id`)).rows[0].id;
  await pool.query(`insert into estate_agents (name, site) values ('Never Sent', 'ati-london')`);
  await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, estate_agent_id, survey_price_pence, tax_bp, lead_bp, lead_earner, partner_a, partner_b, reserve_bp, fee_bp, fee_floor_pence, split_bp) values ('ati-london', 'completed', 'Dan', 'SE7 8NQ', $1, 29500, 2000, 0, 'scott', 'tom', 'ben', 0, 0, 0, 5000)`, [id]);
  const b = await B.outreachBoard(['ati-london']);
  assert.deepEqual(b.known.map((a) => a.agency), ['Known Homes']); assert.equal(b.known[0].pill.key, 'knows');
  await B.logCall(await me(), `a:${id}`, { outcome: 'no_answer' }); assert.equal((await pill(`a:${id}`)).key, 'later');
  await B.logCall(await me(), `a:${id}`, { outcome: 'stop' });
  assert.match((await O.maySend({ email: 'hi@known.co.uk', kind: 'estate agent', site: 'ati-london' })).error, /opted out/);
});

test('one person at a branch at a time; another town\'s branch is its own', async () => {
  await contact('sam@harbour.co.uk'); await contact('ann@harbour.co.uk'); await contact('lee@harbour.co.uk', { town: 'Bromley' });
  await O.recordSent({ email: 'sam@harbour.co.uk', kind: 'estate agent', site: 'ati-london' });
  assert.match((await O.maySend({ email: 'ann@harbour.co.uk', kind: 'estate agent', site: 'ati-london' })).error, /one person at a time/);
  assert.equal((await O.maySend({ email: 'lee@harbour.co.uk', kind: 'estate agent', site: 'ati-london' })).ok, true);
});

test('nothing on a bank holiday or over Christmas; new agents wait when Tom is behind or nobody is free', async () => {
  delete process.env.OUTREACH_HOURS;
  assert.equal(O.londonNow(new Date('2027-01-01T11:00:00Z')).working, false); assert.equal(O.londonNow(new Date('2026-12-30T11:00:00Z')).working, false); assert.equal(O.londonNow(new Date('2027-05-03T11:00:00Z')).working, false, 'May bank holiday');
  assert.equal(O.londonNow(new Date('2027-01-05T11:00:00Z')).working, true);
  assert.match(await O.holdNewAgents('ati-london', TODAY), /Nobody has a free time/);
  await pool.query(`insert into surveyor_hours (surveyor, on_date, start_time, end_time) select 'tom', d::date, '09:00', '17:00' from generate_series(current_date, current_date + 12, '1 day') d`);
  assert.equal(await O.holdNewAgents('ati-london', TODAY), null);
  for (let i = 0; i < 5; i += 1) await contact(`p${i}@x${i}.co.uk`, { status: 'contacted', touches: 1, call_on: '2026-01-05' });
  assert.match(await O.holdNewAgents('ati-london', TODAY), /Tom has 5 calls to catch up on/);
});

test('the emails: every one filled, the brand\'s own, the first plain, and never another brand\'s name', () => {
  for (const [site, b] of Object.entries(SURVEY_BRANDS)) for (const [kind, role] of [['estate agent', 'Sales progressor'], ['estate agent', 'Property manager'], ['housing'], ['conveyancer']]) for (const touch of [1, 2, 3]) {
    const e = outreachEmail({ site, kind, role, touch, firstName: 'Sam', agency: 'A & B <Homes>' });
    assert.ok(e.subject && e.html && e.text, `${site} ${kind} ${touch}`);
    assert.doesNotMatch(e.html + e.text, /\{\{|undefined|null|<Homes>.*<\/p>/); assert.match(e.text, /Reply "stop"/); assert.match(e.text, /17574155/);
    for (const o of Object.values(SURVEY_BRANDS)) if (o !== b) assert.equal((e.html + e.text).includes(o.host), false, `${b.name} never names ${o.name}`);
    if (touch === 1) assert.doesNotMatch(e.html, /border-radius:99px|bgcolor="#1/, 'no pictures or button in the first');
  }
  assert.match(outreachEmail({ site: 'dampscan', kind: 'estate agent', touch: 1 }).html, />DAMP<span style="color:#1f6fae">SCAN<\/span><\/span><br><span[^>]*>SURVEY SPECIALISTS</, 'the site\'s own logo');
  assert.doesNotMatch(outreachEmail({ site: 'bh', kind: 'estate agent', touch: 1 }).html, />BH<|BHDAMP/, 'a name in three words stays as it is');
  assert.match(outreachEmail({ site: 'ati-london', kind: 'estate agent', role: 'Lettings manager', touch: 1 }).subject, /calls/, 'property managers hear about the calls');
  assert.doesNotMatch(JSON.stringify(SEQUENCES), /older housing|Victorian|\u2014/, 'never the area\'s housing');
});
