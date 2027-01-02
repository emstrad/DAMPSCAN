/**
 * What a reply is written from (lib/reply-brief.js, the owner, 2 Jan 2027: "give the actual price. It needs to have a
 * confidence score"): one price when we are sure of it, every price beside its answer when only they can say, their own
 * page instead of typed dates, and the same lines known to the check. Each case here went wrong on a real email once.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

Object.assign(process.env, { SESSION_SECRET: 'brief-secret-long-enough-xxxxxxxxxxx', IP_SALT: 'brief-salt-long-enough' });
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan', max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
globalThis.fetch = async () => { throw new Error('offline'); };
const { priceOffer, NEED } = await import('../lib/price-offer.js');
const { chooseSurvey } = await import('../lib/survey-rules.js');
const { answersFor, withoutAnswers, ANSWERS } = await import('../content/answers.js');
const { daysAsked, checkPrices, checkDates } = await import('../lib/reply-figures.js');
const { wantsNothing, personFirst } = await import('../lib/reply-lines.js');
const { checkReply } = await import('../lib/reply-check.js');
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const q = async (t, p) => (await pool.query(t, p)).rows;

const fact = (place, over = {}) => ({ kind: 'damp', status: 'said', source: 'email', what: 'Damp', place, ...over });
const offer = (findings, home = {}) => { const h = Object.fromEntries(Object.entries(home).map(([k, v]) => [k, v && typeof v === 'object' ? { clash: null, unsure: false, source: 'email', ...v } : { value: v, clash: null, unsure: false, source: 'email' }])); return priceOffer({ started: true, findings, home: h, files: [], decided: chooseSurvey({ home: h, findings }) }); };

test('one price when it is sure, every price beside its answer when only they can say', () => {
  const one = offer([fact('Living room')], { buying: true });
  assert.deepEqual([one.state, one.price, one.score >= NEED], ['price', 215, true]); assert.equal(one.say, 'We recommend the localised damp survey, which covers one or two rooms, at £215, a fixed price. If you\u2019d like the full house covered, it\u2019s £295 for up to three bedrooms or £375 for four or five bedrooms.');
  assert.match(offer([fact('Living room')], { bedrooms: 3, kind: 'flat' }).say, /whole flat covered/);
  assert.match(offer([fact('Living room')], { bedrooms: 3 }).say, /full house covered, it\u2019s £295\.$/); assert.match(offer([fact('Kitchen'), fact('Hall'), fact('Lounge')], { bedrooms: 3 }).say, /at £295, .*timbers checked as well, the damp and timber survey is £445\.$/);
  assert.equal(offer([fact('Flank wall, room not named')]).price, 215, 'one wall is one place');
  const three = offer([fact('Kitchen'), fact('Hall'), fact('Lounge')], { bedrooms: 4 }); assert.deepEqual([three.price, three.score], [375, 100]);
  const beds = offer([fact('Kitchen'), fact('Hall'), fact('Lounge')]); assert.equal(beds.state, 'options'); assert.equal(beds.say, 'The damp survey is a fixed price: £295 for up to three bedrooms or £375 for four or five bedrooms.');
  const rooms = offer([fact('Subfloor, rooms not named', { kind: 'timber' })]); assert.deepEqual([rooms.state, rooms.options.map((x) => x.price)], ['options', [310, 445, 525]], 'nobody knows the room, so never one price');
  assert.equal(offer([fact('Hall', { source: 'photo', status: 'found' })]).state, 'options', 'a picture alone is not enough');
  const report = { status: 'found', source: 'report', page: 40 }, home = { bedrooms: { value: 4, source: 'report', unsure: true }, buying: true };
  assert.equal(offer([fact('WC', report), fact('Utility', report), fact('Kitchen', report)], home).price, 375, 'bedrooms their report counts, nobody disagreeing, stand');
  assert.equal(offer([fact('WC', report), fact('Utility', report), fact('Kitchen', report)], { ...home, bedrooms: { value: 4, source: 'report', clash: 3 } }).state, 'options');
  assert.equal(offer([fact('Ceiling', { kind: 'urgent' })]).state, 'none'); assert.equal(offer([fact('Hall'), fact('Shed', { kind: 'urgent', page: 9, source: 'report' })]).price, 215, 'a socket in an old report never stopped a price');
});

test('our own price sentences always pass the check, one price or several', () => {
  for (const o of [offer([fact('Kitchen'), fact('Hall'), fact('Lounge')]), offer([fact('Joists, rooms not known', { kind: 'timber' })]), offer([fact('Kitchen')])]) assert.deepEqual(checkPrices(o.say, null).filter((p) => !p.ok), [], o.say);
  assert.ok(checkPrices('The damp survey is £295 for up to three bedrooms or £345 for four or five bedrooms.', null).some((p) => p.fix), 'a wrong one is still caught');
});

test('answers: only what they asked, and never a thing nobody asked', () => {
  const keys = (t) => answersFor(t).map((a) => a.key);
  assert.deepEqual(keys('There is a chalky white deposit at the corner.'), []); assert.deepEqual(keys('Is VAT included?'), ['vat']);
  assert.deepEqual(keys('What are your qualifications?'), ['skills'], 'memberships we lack are only said when asked'); assert.ok(keys('Are you PCA members?').includes('pca'));
  assert.ok(keys('Could you confirm who would carry out the survey?').includes('who')); assert.deepEqual(keys('How much is it?'), []);
  assert.deepEqual(keys('Does it include thermal imaging, and is it JPS22-aligned?'), ['thermal', 'jps22']); assert.equal(keys('Does it include thermal imaging and ventilation checks, and a written report?')[0], 'standard', 'said once'); assert.ok(keys('Have you experience of disputed damp between neighbours?').includes('dispute'));
  for (const a of ANSWERS) assert.equal(withoutAnswers(a.say).trim(), '', a.key);
});

test('days: one they ask about, never one long gone, and never a day of ours', () => {
  const days = (t) => daysAsked(t, '2027-01-02').map((d) => d.date);
  assert.deepEqual(days('Could you do Monday 4 or Tuesday 5 January?'), ['2027-01-04', '2027-01-05']); assert.deepEqual(days('I first wrote on 21 December and 13 December'), []);
  assert.deepEqual(days('On the 5th January we will replace the heater. Can we make an appointment for the 6th January'), ['2027-01-06'], 'their own plans are not a day for us');
  const say = (w, over = {}) => checkDates(w, { today: '2027-01-02', page: true, asked: ['2027-01-04'], free: [{ date: '2027-01-04', times: ['12:00'] }], ...over });
  assert.ok(say('Monday 4 January has times free at the moment.')[0].ok); assert.ok(say('We can come on Thursday 7 January.')[0].fix, 'only ever on their page');
  assert.ok(say('Monday 4 January at 12pm is free.')[0].fix); assert.ok(say('Monday 4 January has times free.', { free: [] })[0].fix);
  assert.match(say('Monday 4 January has times free.', { placed: false })[0].say, /no postcode/);
});

test('false alarms: a tenant\'s complaint, a cancellation slot, "reliable", a cheaper survey, their own house number', () => {
  const f = { site: 'ati-london', brand: 'ATi Damp Survey', host: 'atidampsurvey.co.uk', emails: ['k@x.com'], customerEmails: ['k@x.com'], mailboxes: [], phones: [], free: [], today: '2027-01-02', postcode: 'SE3 7AA', address: '', subjects: ['23 Example Close'], toBook: true };
  const run = (theirs, words = 'Hello Kim,\n\nThank you for writing about 23 Example Close.\n\nTom') => checkReply(f, { to: ['k@x.com'], words, theirWords: theirs }, {}).checks.filter((c) => c.level);
  for (const t of ['My tenant complained of damp, can you help', 'Even a cancellation slot would do, please', 'The only reliable tests are invasive, please help', 'Is there a cheaper option for a single area, please']) assert.deepEqual(run(t).map((c) => c.say), [], t);
  for (const t of ['I want to complain about your surveyor', 'Please cancel my survey', 'Can you do it cheaper', 'We are looking at who is responsible, can you help']) assert.ok(run(t).some((c) => c.level === 'person'), t);
  assert.ok(run('Please help', 'Hello, your report is on your survey page.').some((c) => c.kind === 'report'), 'a report that is not there');
  assert.ok(run('There is a wet streak near the light fitting, please help').some((c) => /near electrics/.test(c.say)));
  assert.ok(run('Please help', 'We have times free next week.').some((c) => c.level === 'fix'));
});

test('nothing asked gets no reply, and a few things are always a person\'s', () => {
  assert.ok(wantsNothing('Thank you, I will let you know after the second viewing.')); assert.ok(!wantsNothing('Thank you. How much is it')); assert.ok(!wantsNothing('I would like a survey'));
  assert.match(personFirst('Sadly the seller has died.', {}), /died/); assert.match(personFirst('Thank you for the survey. Was it the ivy?', { toBook: true }), /already surveyed/); assert.equal(personFirst('Thank you for your email', { toBook: true }), null);
});

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => {
  await q('truncate checked_replies, claims, customer_facts, file_reads, customer_reports, leads, jobs, todos, surveyor_hours restart identity cascade');
  await q("insert into lab_flags (key, enabled) values ('instant_booking', true), ('booking_page', true) on conflict (key) do update set enabled = true");
  await q("insert into surveyor_hours (surveyor, on_date, start_time, end_time) select 'ben', d::date, '09:00', '17:00' from generate_series(current_date, current_date + 40, '1 day') d");
  await q("insert into leads (site, stage, first_name, email, postcode, source_path, session_id) values ('ati-london', 'complete', 'Kim Lee', 'kim@x.com', 'SE3 7AA', 'email', gen_random_uuid())");
  await q(`update dot_controls set value = '{"live": true, "asking": {}}' where key = 'replies'`);
});
after(async () => { await pool.end(); });
const dot = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true, agentKey: 'a', agentName: 'Charvis' });
const tool = async (name, args) => (await callTool(await dot(), { name, arguments: { enquiry: 'Kim Lee SE3 7AA', ...args } })).structuredContent;
const ASK = 'Hi, I am buying a house with damp in the living room. How much is a survey, and how soon could you come?';
const keep = () => tool('save_reading', { findings: [{ kind: 'mould', status: 'said', what: 'Damp on the wall', place: 'Living room', source: 'email' }], home: [{ fact: 'buying', value: true, source: 'email' }] });

test('from their email to a reply that is cleared: read, priced, their page made, and word for word passes', async () => {
  assert.equal((await tool('prepare_reply', { their_words: ASK })).do, 'read', 'their own email is kept first');
  await keep(); const b = await tool('prepare_reply', { their_words: ASK });
  assert.equal(b.do, 'write'); assert.equal(b.price.say.slice(0, 38), 'We recommend the localised damp survey'); assert.match(b.page.say, /^Your page shows the times that are free right now, some within the next week\. .*it\u2019s booked, or if an estate agent lets us in.*: https:\/\/atidampsurvey\.co\.uk\/b\//); assert.equal(b.days, undefined);
  const [l] = await q('select survey_choice, book_token from leads'); assert.equal(l.survey_choice.key, 'localised'); assert.ok(b.page.url.endsWith(l.book_token));
  const words = ['Hello Kim,', 'We would take readings on the living room wall and check the outside of it.', b.price.say, b.page.say, 'Kind regards,\nTom\nATi Damp Survey'].join('\n\n');
  const r = await tool('check_reply', { to: ['kim@x.com'], subject: 'Re: Damp', words, their_words: ASK, files: [], message_id: 'm1', questions: [{ asked: 'How much', answered: true }, { asked: 'How soon', answered: true }] });
  assert.equal(r.verdict, 'send', JSON.stringify(r));
  const [row] = await q('select checks from checked_replies'); assert.ok(row.checks.some((c) => /90% sure/.test(c.say)));
});

test('a picture of a room their email names too gives one price, once kept from the email', async () => {
  await q("insert into customer_facts (lead_id, part, key, status, what, place, source, by_name) values (1, 'finding', 'damp', 'found', 'High readings', 'Ground-floor WC', 'photo', 'Charvis')");
  const w = 'High readings in the ground-floor WC. How much for a single area?', b = await tool('prepare_reply', { their_words: w, nothing_more: true });
  assert.deepEqual([b.do, /names it too/.test(b.why)], ['read', true]);
  await tool('save_reading', { findings: [{ kind: 'damp', status: 'said', what: 'High readings', place: 'Ground-floor WC', source: 'email' }] });
  assert.equal((await tool('prepare_reply', { their_words: w })).price.say.slice(0, 38), 'We recommend the localised damp survey');
});

test('no postcode is asked for once, in the page line', async () => {
  await q("update leads set postcode = ''"); await callTool(await dot(), { name: 'save_reading', arguments: { enquiry: '1', findings: [{ kind: 'damp', status: 'said', what: 'Damp', place: 'Hall', source: 'email' }] } });
  const b = (await callTool(await dot(), { name: 'prepare_reply', arguments: { enquiry: '1', their_words: 'Damp in the hall. When could you come?' } })).structuredContent;
  assert.match(b.page.say, /^Put your postcode in on your page and it shows the first times free near you\. Pick one/); assert.equal(b.days, undefined);
});

test('it says when not to write, and a price once told is never quietly changed', async () => {
  assert.equal((await tool('prepare_reply', { their_words: 'Thank you, I will let you know.' })).do, 'nothing');
  assert.match((await tool('prepare_reply', { their_words: 'Please see the attached report.pdf, can you help?' })).why, /file them first/);
  assert.equal((await tool('prepare_reply', { their_words: 'Please see report.pdf, can you help?', nothing_attached: true })).do, 'person', 'it names the file, so something was sent');
  await keep();
  assert.match((await tool('prepare_reply', { their_words: `${ASK} You said £215 on the phone.` })).price.stands, /^The £215 you mention still stands/);
  await q(`update leads set sched_log = jsonb_build_array(jsonb_build_object('at', now() - interval '3 days', 'how', 'email', 'dir', 'out', 'body', 'Our survey is £295.'), jsonb_build_object('at', now(), 'how', 'email', 'dir', 'in', 'body', 'x'))`);
  const b = await tool('prepare_reply', { their_words: ASK }); assert.equal(b.do, 'person'); assert.match(b.why, /told them £295.*now gives £215/);
  const [f] = await q("select id from customer_facts where part = 'finding'"); await tool('save_reading', { take_back: [Number(f.id)] });
  assert.equal((await q("select 1 from customer_facts where part = 'finding' and gone_at is null")).length, 0, 'a fact kept badly is taken back');
});

test('leaks, the roof and behind fitted units have answers, and a question nobody answered is found', async () => {
  const { answersFor } = await import('../content/answers.js'), { missed, scoreOf } = await import('../lib/reply-score.js');
  const say = (t) => answersFor(t).map((a) => a.say).join(' ');
  const roof = 'What is checked, just the wall or also the bathroom, roof and gutters?', bench = 'Could you bring a borescope camera to look behind the bench?', leak = 'Would you check for plumbing leaks?';
  assert.match(say(roof), /from the ground.*drone roof check can be added for £149/); assert.match(say(bench), /small camera/); assert.match(say(leak), /signs of plumbing leaks/);
  for (const t of [roof, bench, leak]) { assert.equal(missed(t, 'We recommend the damp survey.').length, 1, t); assert.deepEqual(missed(t, say(t)), []); }
  assert.deepEqual(missed('We had a roof leak last year and it was fixed. How much is it?', 'It is £215.'), [], 'only what they ask');
  assert.deepEqual(missed('Will you use a thermal camera?', 'It is £215.'), []);
  const ok = { kind: 'price', ok: true, say: '90% sure of the one price (90 or more gives it)' }, ask = { kind: 'other', ok: false, level: 'ask', say: 'x' };
  assert.deepEqual([scoreOf([]), scoreOf([ok]), scoreOf([ask]), scoreOf([ok, ask]), scoreOf([{ ...ask, level: 'person' }])], [100, 90, 85, 75, 40]);
});
