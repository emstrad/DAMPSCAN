/**
 * Replies to customers from checked to sent (lib/replies.js, the owner, 30 Dec
 * 2026): practice only until switched on, then 90% sure or more by themselves
 * and the rest waiting for an owner, a mistake putting that kind of fact back to asking, and
 * the yes never given through an assistant.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'replies-secret-long-enough-xxxxxxxxx', IP_SALT: 'replies-salt-long-enough' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const { callRoute } = await import('../lib/mcp/shared.js');
const { decide, replyState, replyBoard } = await import('../lib/replies.js');
const { sweepAlarm } = await import('../lib/sweep-alarm.js');
const { addEnquiry } = await import('../lib/mcp/add-enquiry.js');
const repliesRoute = (await import('../lib/routes/admin/replies.js')).default;
const SITES = ['ati-london', 'dampscan'];
const owners = async () => scopeFor({ person: false, name: 'Owners' });
const dot = async (key = 'a', name = 'Charvis') => ({ ...(await owners()), viaAssistant: true, agentKey: key, agentName: name });
const tap = async (b) => decide(await owners(), SITES, b, { owner: true });
const q = async (t, p) => (await pool.query(t, p)).rows;
let n = 0;
const ask = async (over = {}, who) => (await callTool(who || await dot(), { name: 'check_reply', arguments: { enquiry: 'Kim SE3 7AA', to: ['kim@x.com'], subject: 'Re: Damp', words: 'Hello Kim,\n\nOur Full House Damp Survey is £295 in total.\n\nTom', their_words: 'How much is a full house survey', files: [], message_id: `m${n += 1}`, ...over } }));
/* One that waits for a person: we cannot be as sure of a bedroom only seen in a photo. */
const unsure = () => pool.query("update customer_facts set source = 'photo' where key = 'bedrooms'");
const held = async (over = {}, who) => ask({ words: 'Hello Kim,\n\nOur Full House Damp Survey is £295 in total. There is nothing to worry about.\n\nTom', ...over }, who);

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => {
  await pool.query('truncate checked_replies, claims, customer_facts, file_reads, leads, jobs, todos, audit, notifications, check_runs, cron_beats restart identity cascade');
  await pool.query(`update dot_controls set value = '{"live": false, "asking": {}}' where key = 'replies'`);
  await pool.query("insert into leads (site, stage, first_name, email, phone, postcode, session_id) values ('ati-london', 'complete', 'Kim', 'kim@x.com', '07700900123', 'SE3 7AA', gen_random_uuid())");
  await pool.query(`update leads set survey_choice = '{"key": "full-house", "addOns": []}'`);
  /* What they told us is read and kept: damp in three rooms of a three bedroom home, so £295. */
  await pool.query("insert into customer_facts (lead_id, part, key, status, what, place, source, by_name) select 1, 'finding', 'damp', 'said', 'Damp patches', r, 'email', 'Charvis' from unnest(array['Kitchen', 'Hall', 'Bedroom']) r");
  await pool.query("insert into customer_facts (lead_id, part, key, value, source, by_name) values (1, 'home', 'bedrooms', '3', 'email', 'Charvis')");
});
/* Another email from them, a moment after anything already on the card. */
const wrote = (at = new Date(Date.now() + 1000)) => pool.query(`update leads set sched_log = coalesce(sched_log, '[]') || jsonb_build_array(jsonb_build_object('at', $1::text, 'how', 'email', 'dir', 'in', 'subject', 'Again')) where id = 1`, [at.toISOString()]);
const log = (e) => pool.query("update leads set sched_log = coalesce(sched_log, '[]') || jsonb_build_array($1::jsonb) where id = 1", [JSON.stringify({ at: new Date().toISOString(), ...e })]);
after(async () => { await pool.end(); });

test('practice: nothing live goes, and the owners mark it', async () => {
  assert.equal((await ask()).structuredContent.verdict, 'practice_only');
  assert.equal((await q('select 1 from checked_replies')).length, 0);
  const p = (await ask({ practice: true, at: '2026-12-10', we_sent: 'It is £295.' })).structuredContent;
  assert.equal(p.verdict, 'send'); assert.equal(p.send_now, undefined, 'practice never hands back an email to send');
  assert.equal((await tap({ op: 'mark', id: p.id })).error, 'Say what was wrong.');
  assert.ok((await tap({ op: 'mark', id: p.id, right: true })).ok);
  const s = await replyState(); assert.deepEqual([s.marked, s.right, s.live], [1, 1, false]);
});

test('practice goes five at a time, and going live is an owner\u2019s own tap', async () => {
  for (let i = 0; i < 5; i += 1) assert.ok((await ask({ practice: true, their_words: `Email ${i}` })).structuredContent.id);
  assert.equal((await ask({ practice: true, their_words: 'Email 6' })).structuredContent.verdict, 'enough');
  const ids = (await q('select id from checked_replies order by id')).map((r) => Number(r.id));
  await tap({ op: 'mark', id: ids[0], kinds: ['generic'], note: 'Could be anybody' });
  for (const id of ids.slice(1)) await tap({ op: 'mark', id, right: true });
  const s = await replyState(); assert.deepEqual([s.marked, s.right, s.live], [5, 4, false]);
  assert.ok((await tap({ op: 'live', on: true })).ok); assert.equal((await replyState()).live, true);
});

test('a reply rests on their file: read first, the page named, and every price it could be while something must be asked', async () => {
  await pool.query("update leads set files = '{leads/2026-12-31/old-report.docx}'"); await pool.query('delete from customer_facts');
  const files = [{ name: 'old-report.docx', opened: true, shows: 'Damp in the kitchen' }], p = { practice: true, files };
  assert.match((await ask({ ...p, their_words: 'a' })).structuredContent.put_right.join(), /Read old-report\.docx first/);
  const keep = async (findings) => (await callTool(await dot(), { name: 'save_reading', arguments: { enquiry: 'Kim SE3 7AA', reads: [{ name: 'old-report.docx', outcome: 'read' }], findings } })).structuredContent;
  const damp = (place, page) => ({ kind: 'damp', status: 'found', what: 'High readings', place, page, source: 'report', file: 'old-report.docx' });
  await keep([damp('kitchen', 7)]);
  assert.match((await ask({ ...p, their_words: 'b' })).structuredContent.put_right.join(), /which page.*kitchen \(page 7\)/);
  await keep([damp('kitchen'), damp('hall'), damp('bay')]);
  assert.match((await ask({ ...p, their_words: 'c' })).structuredContent.put_right.join(), /£295 for up to three bedrooms or £375 for four or five/);
  const both = 'Hello Kim,\n\nThe damp survey is a fixed price: £295 for up to three bedrooms or £375 for four or five bedrooms. Page 7 of your report has high readings in the kitchen.\n\nTom', said = (await ask({ ...p, their_words: 'd', words: both })).structuredContent;
  assert.doesNotMatch(JSON.stringify(said.put_right || []), /Tell them the price|which page/);
});

test('live: under 90% sure waits for an owner, then is given out once and kept on the card', async () => {
  assert.ok((await tap({ op: 'live', on: true })).ok);
  const r = (await held()).structuredContent;
  assert.equal(r.score, 85); assert.equal(r.verdict, 'ask'); assert.equal(r.send_now, undefined, 'under 90 waits');
  assert.match((await q("select message from notifications where kind = 'reply_waiting'"))[0].message, /Kim, SE3.*85% sure/);
  assert.equal((await callTool(await dot(), { name: 'replies_to_send', arguments: {} })).structuredContent.send.length, 0, 'not before a yes');
  await tap({ op: 'approve', id: r.id });
  const s = (await callTool(await dot(), { name: 'replies_to_send', arguments: {} })).structuredContent.send;
  assert.equal(s.length, 1); assert.match(s[0].html, /£295/); assert.equal(s[0].to, 'kim@x.com');
  assert.equal((await callTool(await dot('b', 'Jarvis'), { name: 'replies_to_send', arguments: {} })).structuredContent.send.length, 0, 'given out once');
  assert.equal((await callTool(await dot(), { name: 'reply_sent', arguments: { id: r.id } })).isError, false);
  assert.equal((await callTool(await dot(), { name: 'reply_sent', arguments: { id: r.id } })).isError, true);
  const l = (await q('select sched_log, sched_stage from leads where id = 1'))[0];
  assert.equal(l.sched_log.filter((e) => e.how === 'email' && e.dir === 'out').length, 1); assert.equal(l.sched_stage, 'contacted');
  assert.equal((await replyState()).sent, 1);
});

test('live: 90% sure or more goes by itself from the first, the rest wait, and a mistake puts that kind back', async () => {
  await tap({ op: 'live', on: true });
  const r = (await ask()).structuredContent;
  assert.equal(r.score, 100); assert.match(r.send_now.text, /£295/);
  assert.equal((await ask({ words: 'There is nothing to worry about.' })).structuredContent.verdict, 'ask');
  assert.equal((await ask({ their_words: 'I want a refund.' })).structuredContent.verdict, 'person');
  const wrong = (await ask({ words: 'The Full House Damp Survey is £215.' })).structuredContent;
  assert.equal(wrong.verdict, 'fix'); assert.match(wrong.put_right[0], /£295/);
  await callTool(await dot(), { name: 'reply_sent', arguments: { id: r.send_now.id } });
  await tap({ op: 'wrong', id: r.send_now.id, kinds: ['price'], note: 'Said full house, theirs is a flat' });
  await wrote();
  const again = (await ask()).structuredContent;
  assert.equal(again.send_now, undefined); assert.match(again.why.join(), /Prices: asking first/);
  assert.match(JSON.stringify((await callTool(await dot(), { name: 'reply_lessons', arguments: {} })).structuredContent.lessons), /theirs is a flat/);
  await tap({ op: 'trust', kinds: ['price'] });
  assert.ok((await ask()).structuredContent.send_now, 'trusted again');
});

test('not sure of the price, or a question our words never mention, waits and says why', async () => {
  await tap({ op: 'live', on: true });
  const m = (await ask({ their_words: 'How much is a full house survey. Could you bring a borescope to look behind the bench, and check for plumbing leaks.' })).structuredContent;
  assert.equal(m.send_now, undefined); assert.equal(m.score, 70); assert.match(m.why.join(), /a camera or borescope.*leaks or plumbing/);
  await unsure();
  const p = (await ask({ words: 'Hello Kim,\n\nThe damp survey is a fixed price: £295 for up to three bedrooms or £375 for four or five bedrooms.\n\nTom' })).structuredContent;
  assert.equal(p.send_now, undefined, JSON.stringify(p)); assert.match((p.why || p.put_right).join(), /Only 80% sure of the price/);
  assert.equal((await replyBoard(SITES)).waiting.find((x) => x.id === p.id).score, p.score);
});

test('one reply per email, words the owner changed are the ones sent, and a no comes back with why', async () => {
  await tap({ op: 'live', on: true });
  const a = (await held({ message_id: 'same' })).structuredContent;
  assert.equal((await ask({ message_id: 'same' }, await dot('b', 'Jarvis'))).structuredContent.verdict, 'already');
  await tap({ op: 'approve', id: a.id, words: 'Hello Kim, our Full House Damp Survey is £295. Scott' });
  assert.match((await callTool(await dot(), { name: 'replies_to_send', arguments: {} })).structuredContent.send[0].text, /Scott/);
  const b = (await held()).structuredContent;
  await tap({ op: 'back', id: b.id, note: 'Ask how many bedrooms' });
  assert.equal((await callTool(await dot(), { name: 'replies_to_send', arguments: {} })).structuredContent.back[0].put_right, 'Ask how many bedrooms');
});

test('a time taken after the yes is not offered: it comes back instead', async () => {
  await tap({ op: 'live', on: true });
  await pool.query(`insert into checked_replies (site, lead_id, live, message_id, to_email, words, their_words, verdict, status, decided_at) values ('ati-london', 1, true, 'z', 'kim@x.com', 'We can come on 4 March at 10am.', 'When?', 'ask', 'approved', now())`);
  const out = (await callTool(await dot(), { name: 'replies_to_send', arguments: {} })).structuredContent;
  assert.equal(out.send.length, 0); assert.match(out.back[0].put_right, /only ever on their booking page/);
});

test('nobody is answered twice: an email, a call, a text, or the same one practised again', async () => {
  await tap({ op: 'live', on: true });
  await log({ how: 'email', dir: 'in', at: new Date(Date.now() - 9e6).toISOString() });
  await log({ how: 'call', by: 'Scott' });
  assert.match((await ask()).structuredContent.why.join(), /Scott rang them/);
  await log({ how: 'email', dir: 'out', by: 'Tom' });
  const d = (await ask()).structuredContent;
  assert.equal(d.verdict, 'already'); assert.match(d.next, /Tom answered by email/);
  await wrote();
  assert.equal((await ask()).structuredContent.verdict, 'send', 'they wrote again');
  await pool.query("insert into sms_outbox (site, lead_id, kind, status, sent_at, send_after, body) values ('ati-london', 1, 'paid', 'delivered', now(), now(), 'x')");
  const t = (await ask({ words: 'Hello Kim, thank you for your deposit.', their_words: 'All paid now.' })).structuredContent;
  assert.equal(t.verdict, 'already'); assert.match(t.next, /our text .* already told them about their payment/);
  const p = { practice: true, their_words: 'Have you got my email' };
  assert.ok((await ask(p)).structuredContent.id); assert.match((await ask(p)).structuredContent.next, /already been practised/);
});

test('the card is read again as it goes: anything changed since the yes sends it back', async () => {
  await tap({ op: 'live', on: true });
  const go = async (change) => {
    const r = (await held()).structuredContent; await tap({ op: 'approve', id: r.id }); if (change) await change();
    return (await callTool(await dot(), { name: 'replies_to_send', arguments: {} })).structuredContent;
  };
  assert.equal((await go()).send.length, 1);
  for (const [change, re] of [[() => wrote(), /been in touch again/], [() => pool.query('update leads set closed_at = now()'), /where they are has changed/],
    [() => pool.query(`update leads set closed_at = null, survey_choice = '{"key": "localised", "addOns": []}'`), /survey or price has changed/]]) {
    const out = await go(change); assert.equal(out.send.length, 0); assert.match(out.back[0].put_right, re);
    await pool.query(`update leads set closed_at = null, survey_choice = '{"key": "full-house", "addOns": []}'`);
  }
  const taken = await go(() => pool.query("insert into claims (key, site, lead_id, holder, side, by_name, is_person, until) values ('lead-1', 'ati-london', 1, 'p9', 'p9', 'Tom', true, now() + interval '1 hour')"));
  assert.match(taken.back[0].put_right, /somebody has taken/);
});

test('a customer somebody else has is left alone, and no assistant can say yes', async () => {
  await tap({ op: 'live', on: true });
  await pool.query("insert into claims (key, site, lead_id, holder, side, by_name, until) values ('lead-1', 'ati-london', 1, 'c:b', 'p9', 'Jarvis', now() + interval '1 hour')");
  assert.equal((await ask()).isError, true);
  assert.equal((await callRoute(repliesRoute, await dot(), { method: 'POST', url: '/api/admin/replies', body: { op: 'live', on: true } })).status, 403);
  assert.match((await decide(await owners(), SITES, { op: 'live', on: true }, { owner: false })).error, /owner/);
  assert.equal((await replyBoard(SITES)).waiting.length, 0);
});

test('somebody new is the company they wrote to, wherever they live', async () => {
  const s = await owners(), site = async (o) => (await q('select site from leads where id = $1', [o.data.card.id]))[0].site;
  assert.equal(await site(await addEnquiry(s, { name: 'Ann Ray', postcode: 'ME19 4AA', email: 'a@x.com', wrote_to: 'tom@atidampsurvey.co.uk', said: 'Damp' })), 'ati-london');
  assert.equal(await site(await addEnquiry(s, { name: 'Bob Ray', postcode: 'ME19 5AA', email: 'b@x.com', said: 'Damp' })), 'dampscan', 'a caller still goes by postcode');
  assert.equal(await site(await addEnquiry(s, { name: 'Cat Ray', postcode: 'BH1 1AA', email: 'c@x.com', wrote_to: 'tom@atidampsurvey.co.uk', said: 'Damp' })), 'bh', 'a separate company keeps its own patch');
});

test('the inbox sweep stopping is said once', async () => {
  assert.equal(await sweepAlarm(9), 0, 'never ran, never set up');
  await pool.query("insert into check_runs (name, at, ok, said) values ('inbox_sweep', now() - interval '2 days', true, 'ok')");
  assert.equal(await sweepAlarm(7), 0); assert.equal(await sweepAlarm(9), 1); assert.equal(await sweepAlarm(10), 0);
  assert.match((await q("select message from notifications where kind = 'sweep_alarm'"))[0].message, /did not run/);
});
