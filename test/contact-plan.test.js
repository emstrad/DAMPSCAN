/**
 * Customers are answered the way they came, and nudged in order (lib/contact-plan.js, the owner, 2 Jan 2027: "if they
 * have emailed, we need to respond by email first"): a WhatsApp never answers an email, a Dot is refused one while the
 * email waits, and the list names the next way to try.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

Object.assign(process.env, { SESSION_SECRET: 'contact-secret-long-enough-xxxxxxxxx', IP_SALT: 'contact-salt-long-enough' });
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan', max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const { nextWay, wayWords, contactOf, emailFirst } = await import('../lib/contact-plan.js');
const { owedReply } = await import('../lib/owed-reply.js');
const { factsFor } = await import('../lib/reply-facts.js');
const { answered, otherPrice } = await import('../lib/reply-standing.js');
const { nextUp } = await import('../lib/next-up.js');
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');

const at = (h) => new Date(Date.parse('2027-01-01T09:00:00Z') + h * 3600000).toISOString();
const them = (h, how = 'email', more = {}) => ({ at: at(h), how, dir: 'in', body: how === 'email' ? 'How much is a survey?' : undefined, note: 'They wrote', ...more });
const us = (h, how = 'email', more = {}) => ({ at: at(h), how, by: 'Tom', ...(how === 'email' ? { dir: 'out' } : {}), note: 'Said hello', ...more });
const ways = { phone: '07700 900123', email: 'k@x.com' }, way = (events, more = {}) => nextWay(events, { ...ways, ...more }).way;

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => { await pool.query('truncate leads, jobs, todos, claims, audit, notifications, mail_items, sms_outbox, customer_facts, checked_replies restart identity cascade'); });
after(async () => { await pool.end(); });
const dot = async (name = 'Jarvis') => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true, agentKey: name, agentName: name, agentSide: 'owners', agentOwner: 'Tom' });
const lead = async (log, more = {}) => Number((await pool.query(`insert into leads (site, stage, first_name, postcode, phone, email, source_path, sched_stage, sched_log, next_contact_on, next_contact_why, session_id)
  values ('ati-london', 'complete', 'Kim Lee', 'SE3 7AA', $2, 'kim@x.com', $3, 'contacted', $1::jsonb, $4::date, 'Follow up', gen_random_uuid()) returning id`, [JSON.stringify(log), more.phone ?? '07700900123', more.source ?? 'email', more.on ?? '2026-12-01'])).rows[0].id);
const call = async (name, args, who) => (await callTool(who || await dot(), { name, arguments: args })).structuredContent;

test('a WhatsApp, a text or a call nobody picked up never answers an email; an email or a real call does', () => {
  assert.equal(owedReply([them(0), us(1, 'whatsapp')]).how, 'email');
  assert.equal(owedReply([them(0), us(1, 'text', { note: 'Owner-approved WhatsApp delivered' })]).how, 'email', 'one logged as a text before today');
  assert.equal(owedReply([them(0), us(1, 'call', { note: 'Rang, no answer' })]).how, 'email');
  assert.equal(owedReply([them(0), us(1, 'whatsapp'), us(2)]), null);
  assert.equal(owedReply([them(0), us(1, 'call', { note: 'Rang, happy with the price' })]), null);
  assert.equal(owedReply([them(0), us(1, 'whatsapp'), them(2, 'whatsapp'), us(3, 'whatsapp')]), null, 'they moved to WhatsApp, so it answers there');
  assert.equal(owedReply([them(0), us(1, 'whatsapp'), them(2, 'whatsapp')]).how, 'whatsapp');
  assert.equal(owedReply([them(0), us(1, 'text', { note: 'We replied: yes, Friday is fine' })]), null, 'a reply typed in the staff area is on their page too');
  assert.equal(owedReply([them(-48), us(-24, 'text')]), null, 'answered by text before the rule stays answered');
});

test('the next way: how they came, then the rest in order, skipping what we cannot use', () => {
  assert.equal(way([them(0), us(1)]), 'whatsapp'); assert.equal(way([them(0), us(1), us(50, 'whatsapp')]), 'call');
  assert.equal(way([them(0), us(1), us(50, 'whatsapp'), us(99, 'call', { note: 'no answer' })]), null);
  assert.equal(way([them(0), us(1)], { phone: '020 7946 0000' }), 'call', 'no WhatsApp on a landline');
  assert.equal(way([them(0), us(1)], { phone: null }), null);
  assert.equal(way([them(0, 'whatsapp'), us(1, 'whatsapp')]), 'call');
  assert.equal(way([us(1, 'call')], { source: '/damp-survey' }), 'email', 'a website form: the details by email');
  assert.equal(way([us(1, 'call')], { source: 'phone' }), 'whatsapp');
  assert.match(wayWords({ way: 'whatsapp', emailed: true }), /have they seen our email/); assert.match(wayWords({ way: null }), /Gone cold/);
});

test('a Dot is refused a WhatsApp while the email waits, and given the nudge once it is answered', async () => {
  const id = await lead([them(0)]);
  for (const a of [{ by: 'whatsapp' }, { what: 'sending a WhatsApp follow-up' }]) assert.match((await call('claim', { ref: `lead:${id}`, ...a })).error, /Email first/);
  assert.equal((await pool.query('select 1 from claims')).rowCount, 0);
  assert.ok((await call('claim', { ref: `lead:${id}`, by: 'email' })).ok);
  await pool.query('delete from claims');
  assert.ok((await call('claim', { ref: `lead:${id}`, by: 'whatsapp', for_person: true })).ok, 'their person may say otherwise');
  await pool.query('delete from claims');
  await pool.query('update leads set sched_log = $2::jsonb where id = $1', [id, JSON.stringify([them(0), us(1, 'email', { body: 'It is £215. Book: https://atidampsurvey.co.uk/b/abc' })])]);
  const ok = await call('claim', { ref: `lead:${id}`, by: 'whatsapp' });
  assert.match(ok.nudge, /^Hi Kim, it\u2019s ATi Damp Survey\. We\u2019ve emailed your quote and booking link\./); assert.doesNotMatch(ok.nudge, /£|\d/);
});

test('logged as a WhatsApp, the email still stays owed, on the list and for the email reply', async () => {
  const id = await lead([them(-20)], { on: '2027-12-01' });
  const r = await call('log_call', { ref: `lead:${id}`, how: 'whatsapp', note: 'Told them the localised damp survey is £215' });
  assert.match(r.said, /A WhatsApp with Kim/); assert.match(r.emailStillOwed, /Email first/);
  const log = (await pool.query('select sched_log from leads')).rows[0].sched_log; assert.equal(log[1].how, 'whatsapp');
  const row = (await nextUp(await scopeFor({ person: false, name: 'Owners' }), ['ati-london'], { persist: false })).rows[0];
  assert.equal(row.next, 'Reply to their email'); assert.equal(row.lastContact.how, 'whatsapp');
  const f = await factsFor({ kind: 'lead', id }, { live: false });
  assert.deepEqual(answered(f, { questions: [], theirWords: 'How much?' }), {}, 'the email reply is not blocked');
  assert.match(otherPrice(f, 'The survey is £295.'), /told them £215 by WhatsApp/); assert.equal(otherPrice(f, 'It is £215, or £295 for the whole home.'), null);
  await call('log_call', { ref: `lead:${id}`, how: 'whatsapp', from_them: true, note: 'Can you do Friday?' });
  const c = await contactOf({ kind: 'lead', id }); assert.equal(c.owed.how, 'whatsapp'); assert.equal(emailFirst(c), null);
  assert.equal((await pool.query('select next_contact_why as w from leads')).rows[0].w, 'Reply to their WhatsApp');
});

test('What\u2019s next and the 5pm list name the way that is due', async () => {
  const id = await lead([them(0), us(1)]), see = async () => (await nextUp(await scopeFor({ person: false, name: 'Owners' }), ['ati-london'], { persist: false })).rows[0];
  assert.match((await see()).next, /^WhatsApp them: have they seen our email/);
  assert.match((await call('todays_enquiries', {})).toGetBackTo[0].doNext, /^WhatsApp them/);
  await pool.query("update leads set next_contact_on = '2027-12-07' where id = $1", [id]);
  const later = await see(); assert.equal(later.next, 'Waiting to hear back'); assert.match(later.why, /WhatsApp them Tue 7 Dec/);
  await pool.query("update leads set next_contact_on = '2026-12-01', next_contact_why = 'Ask about the cellar' where id = $1", [id]);
  assert.match((await see()).next, /Ask about the cellar/, 'a follow-up in somebody\u2019s own words keeps them');
});
