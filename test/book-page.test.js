/**
 * A customer's own page before they book (lib/book-page.js, the owner, 31 Dec 2026), against the real routes and in a real
 * browser at phone size: what their report found, the survey and price, a time booked there and then; and every case
 * where it holds the time for a person instead. Never the report, contact details or their payment page.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'book-page-secret-long-enough-xxxxxxxxxx', IP_SALT: 'book-page-salt-long-enough' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
const q = (t, p = []) => pool.query(t, p).then((r) => r.rows);
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: q, queryOne: async (t, p) => (await q(t, p))[0] || null, ping: async () => true } });
globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => '' });
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }

const quote = (await import('../api/quote.js')).default;
const { bookLinkFor, bookView, bookTimes, bookPick, bookWhere, bookLeave, bookAnswer } = await import('../lib/book-page.js');
const { mergeDuplicates } = await import('../lib/merge-dupes.js');
const { flushDue } = await import('../lib/texts.js');
const { queueBookLink } = await import('../lib/text-reply.js');
const { factsFor } = await import('../lib/reply-facts.js');
const { checkReply } = await import('../lib/reply-check.js');
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const root = new URL('../public', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
let server, base, browser;

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await q(`insert into postcode_geo (postcode, lat, lon) values ('SE57LP', 51.47, -0.09) on conflict (postcode) do update set lat = excluded.lat, lon = excluded.lon`);
  if (!chromium) return;
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); req.query = Object.fromEntries(u.searchParams);
    if (u.pathname === '/api/quote') return quote(req, res);
    const p = u.pathname.startsWith('/b/') ? '/book.html' : decodeURIComponent(u.pathname);
    try { const body = await readFile(join(root, p)); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); base = `http://127.0.0.1:${server.address().port}`; browser = await chromium.launch();
});
beforeEach(async () => {
  await q('truncate jobs, leads, todos, notifications, sms_outbox, surveyor_hours, estate_agents, portal_events, drive_times, customer_facts, file_reads, customer_reports, rate_hits restart identity cascade');
  await q(`insert into surveyor_hours (surveyor, on_date, start_time, end_time) select s, d::date, '09:00', '17:00' from unnest(array['tom','ben']) s, generate_series(current_date, current_date + 40, '1 day') d`);
  await q("insert into lab_flags (key, enabled) values ('booking_slots', true), ('survey_quiz', true), ('instant_booking', true), ('booking_page', true) on conflict (key) do update set enabled = true");
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); await pool.end(); });

/* An enquiry by email with an 80 page report read: damp in three places, rot not ruled out, four bedrooms. */
let made = 0;
async function cecily(more = {}) {
  const REPORT = `leads/2026-12-23/0b0c2f0e-1111-4222-8333-44445555${1000 + (made += 1)}-level-3.pdf`;
  const l = { phone: '07700 900111', postcode: 'SE5 7LP', address_line1: '52 Vicarage Grove', source_path: 'email', agent_access: 'customer', files: [REPORT], ...more };
  const k = Object.keys(l), [{ id }] = await q(`insert into leads (site, stage, session_id, first_name, email, ${k.join(', ')}) values ('ati-london', 'complete', gen_random_uuid(), 'Cecily', 'cecily@example.com', ${k.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, Object.values(l));
  await q("insert into file_reads (lead_id, path, name, state, pages) values ($1, $2, 'level-3.pdf', 'read', 80)", [id, REPORT]);
  const fact = (key, status, what, place, page, extra = {}) => q(`insert into customer_facts (lead_id, part, key, status, what, place, hidden, source, path, page, quote, checked) values ($1, 'finding', $2, $3, $4, $5, $6, $7, $8, $9, 'x', $10)`,
    [id, key, status, what, place, extra.hidden || false, extra.source || 'report', REPORT, page, extra.checked !== false]);
  await fact('damp', 'found', 'High moisture readings', 'left party wall', 40); await fact('damp', 'found', 'High moisture readings', 'solid floor', 42);
  await fact('timber', 'not_ruled_out', 'Hidden rot in the floor timbers', 'floor timbers', 42, { hidden: true }); await fact('outside', 'found', 'The ground is too high at the rear', 'rear', 25);
  await fact('damp', 'found', 'Damp caused by the seller\'s bad work, ring 07700900999', 'WC', 41); await fact('damp', 'found', 'A dark stain', 'bedroom ceiling', 39, { checked: false });
  await q("insert into customer_facts (lead_id, part, key, value, source) values ($1, 'home', 'bedrooms', '4', 'report'), ($1, 'home', 'buying', 'true', 'email'), ($1, 'home', 'wooden_floor', 'true', 'report')", [id]);
  return Number(id);
}
const tokenOf = async (id) => { const r = await bookLinkFor(id); assert.ok(r.ok, r.error); return r.url.split('/b/')[1]; };
const slot = async (t, survey) => { const r = await bookTimes(t, survey, 28); assert.ok(r.days && r.days.length, JSON.stringify(r)); return r.days[0].times[0]; };
const leadRow = async (id) => (await q('select * from leads where id = $1', [id]))[0], jobsOf = () => q('select * from jobs order by id');

test('what it shows: the findings with their pages, the survey and the site price; never contact details, a cause, a photo read by eye or the report', async () => {
  const id = await cecily(), v = await bookView(await tokenOf(id)), all = JSON.stringify(v);
  assert.equal(v.state, 'open'); assert.deepEqual([v.survey.name, v.survey.price, v.books], ['Large property damp and timber survey', 525, true]);
  assert.deepEqual(v.findings.map((f) => [f.place, f.page, f.open]), [['Left party wall', 40, false], ['Solid floor', 42, false], [null, 42, true], [null, 25, false]]);
  for (const no of ['07700', 'cecily@', 'Cecily', 'seller', 'stain', '.pdf', 'leads/']) assert.ok(!all.includes(no), no);
  assert.deepEqual(v.extras.filter((x) => x.suggested).map((x) => [x.key, x.on]), [['camera', false]], 'offered with its reason, never ticked');
  assert.ok(!v.extras.some((x) => x.key === 'invasive'), 'an opening is only ever suggested by a person');
  const l = await leadRow(id); assert.equal(l.book_opens, 1); assert.match(l.sched_log.at(-1).note, /^Opened their booking page/); assert.equal(l.sched_stage, null, 'opening is not contact');
  await bookView(l.book_token); assert.equal((await leadRow(id)).book_opens, 1, 'once in ten minutes');
});

test('a time tapped is booked with that survey, its price and extras; then the page shows only the booking', async () => {
  const id = await cecily(), t = await tokenOf(id), s = await slot(t, { extras: ['camera'] });
  const r = await bookPick(t, { ...s, survey: { extras: ['camera', 'invasive', 'nonsense'] } });
  assert.deepEqual([r.ok, r.booked], [true, true], JSON.stringify(r)); assert.match(r.page, /my\.html|\/m\//);
  const [j] = await jobsOf(); assert.deepEqual([j.survey_type, j.survey_price_pence, j.extras], ['dt-large-property', 61000, ['camera']]);
  const v = await bookView(t); assert.equal(v.state, 'booked'); assert.ok(!JSON.stringify(v).includes(j.portal_token || '/m/'), 'never their payment page');
  assert.equal((await bookPick(t, { ...s })).error, 'finished', 'nobody books twice');
  assert.equal((await bookLinkFor(id)).error, 'They already have a survey: send their own page instead.');
});

test('held for a person, never booked: a changed survey, the agent letting us in, or a file sent since', async () => {
  const a = await cecily(), ta = await tokenOf(a), sa = await slot(ta, { service: 'damp', size: 'localised' });
  assert.equal((await bookPick(ta, { ...sa, survey: { service: 'damp', size: 'localised' } })).booked, false);
  let l = await leadRow(a); assert.ok(l.pencil_date); assert.match(JSON.stringify(l.sched_log), /changed the survey on the page from the Large property damp and timber survey/); assert.equal((await jobsOf()).length, 0);
  assert.equal((await bookView(ta)).state, 'held');
  await q("update leads set pencil_date = null, pencil_time = null, closed_at = now()");
  const b = await cecily({ agent_access: null, phone: null }), tb = await tokenOf(b), v = await bookView(tb), sb = await slot(tb);
  assert.deepEqual(v.needs, { where: false, phone: true, access: true });
  assert.deepEqual(Object.keys((await bookPick(tb, { ...sb, phone: '123', access: 'agent' })).fields), ['phone', 'agent']);
  const rb = await bookPick(tb, { ...sb, phone: '07700 900222', access: 'agent', agent: 'Foxtons', agentPhone: '' });
  assert.deepEqual([rb.ok, rb.booked, rb.agent], [true, false, true]); l = await leadRow(b);
  assert.deepEqual([l.phone, l.agent_access, Boolean(l.estate_agent_id)], ['07700900222', 'agent', true]);
  await q("update leads set pencil_date = null, pencil_time = null, closed_at = now()");
  const c = await cecily(), tc = await tokenOf(c); await q("update leads set files = files || 'leads/2026-12-31/0b0c2f0e-1111-4222-8333-444455556669-new.pdf'::text, survey_choice = '{\"service\":\"timber\",\"size\":\"large-property\",\"key\":\"dt-large-property\",\"suggested\":true}' where id = $1", [c]);
  assert.equal((await bookView(tc)).books, false); assert.equal((await bookPick(tc, { ...(await slot(tc)) })).booked, false);
  assert.equal((await jobsOf()).length, 0);
});

test('no page until it is settled, a gone time keeps the card as it was, and a forged ticket books nothing', async () => {
  const id = await cecily(); await q("update file_reads set state = 'part', read_to = 20");
  assert.match((await bookLinkFor(id)).error, /not been read yet/);
  await q("update file_reads set state = 'read'"); await q("update customer_facts set gone_at = now() where key = 'bedrooms'");
  const ask = await bookLinkFor(id); assert.deepEqual([ask.survey, ask.asks], [null, ['bedrooms']]); assert.deepEqual(ask.prices.map((p) => p.price), [445, 525]);
  await q('update customer_facts set gone_at = null');
  await q("update leads set survey_choice = '{\"service\":\"damp\",\"size\":\"localised\",\"key\":\"localised\",\"name\":\"Localised damp survey\"}'");
  assert.match((await bookLinkFor(id)).error, /they chose the Localised damp survey online/, 'their own choice is never written over');
  await q('update leads set survey_choice = null'); const t = await tokenOf(id), s = await slot(t);
  assert.equal((await bookPick(t, { ...s, ticket: 'tom.' + 'a'.repeat(32) })).error, 'taken');
  await q('delete from surveyor_hours'); assert.equal((await bookPick(t, { ...s })).error, 'taken');
  assert.equal((await leadRow(id)).survey_choice, null); assert.equal((await jobsOf()).length, 0);
  assert.deepEqual((await bookTimes(t, {}, 28)).days, []); assert.equal((await bookLeave(t)).ok, true); await bookLeave(t);
  const l = await leadRow(id); assert.equal(l.next_contact_why, 'Find them a time'); assert.equal(l.sched_log.filter((e) => /find them a time/.test(e.note)).length, 1, 'asked once');
  await q("update lab_flags set enabled = false where key = 'booking_page'"); assert.equal((await bookView(t)).state, 'finished'); assert.match((await bookLinkFor(id)).error, /switched off/);
});

test('no address yet is asked first; two cards made one keep the link; a wrong link says nothing', async () => {
  const id = await cecily({ postcode: '', address_line1: null }), t = await tokenOf(id);
  assert.equal((await bookTimes(t, {}, 28)).error, 'where'); assert.deepEqual(Object.keys((await bookWhere(t, { address: '', postcode: 'x' })).fields), ['address', 'postcode']);
  assert.ok((await bookWhere(t, { address: '52 Vicarage Grove', postcode: 'se57lp' })).ok); assert.ok((await slot(t)).time);
  assert.equal((await bookWhere(t, { address: 'Somewhere else', postcode: 'E1 1AA' })).ok, true); assert.equal((await leadRow(id)).postcode, 'SE5 7LP', 'what we hold is never changed from the link');
  const [{ id: newer }] = await q("insert into leads (site, stage, session_id, first_name, email, postcode) values ('ati-london', 'complete', gen_random_uuid(), 'Cecily', 'cecily@example.com', 'SE5 7LP') returning id");
  await mergeDuplicates(Number(newer)); assert.equal((await bookView(t)).state, 'open');
  assert.equal(await bookView('x'.repeat(24)), null); assert.equal(await bookView('../..'), null);
});

test('a suggestion what was found no longer gives: no price on the page, nothing to book, and off the card', async () => {
  const id = await cecily(), t = await tokenOf(id);
  const offered = '{"service":"damp","size":"localised","key":"localised","name":"Localised damp survey","price":215,"suggested":true}';
  await q('update leads set survey_choice = $1::jsonb', [offered]);
  await q("update customer_facts set gone_at = now() where key in ('damp', 'timber', 'air', 'bedrooms')");
  await q("insert into customer_facts (lead_id, part, key, status, what, place, source, checked, by_name) values ($1, 'finding', 'damp', 'found', 'High readings', 'Ground floor', 'report', true, 'Charvis')", [id]);
  const s = { date: '2027-06-01', time: '10:00', ticket: 'tom.' + 'a'.repeat(32) };
  const v = await bookView(t); assert.equal(v.state, 'asking'); assert.equal(v.survey, undefined); assert.deepEqual(v.asks, ['rooms', 'bedrooms']);
  assert.equal((await bookPick(t, s)).error, 'asking'); assert.deepEqual(v.prices.map((p) => p.price), [215, 295, 375], 'every price it could be, beside its answer');
  const { settleSuggestions } = await import('../lib/suggested-survey.js');
  assert.equal(await settleSuggestions(), 1); assert.equal(await settleSuggestions(), 0);
  let l = await leadRow(id); assert.equal(l.survey_choice, null); assert.match(l.sched_log.at(-1).note, /Took off the suggested Localised damp survey \(£215\)/);
  await q("update leads set survey_choice = $1::jsonb - 'suggested'", [offered]);
  assert.equal(await settleSuggestions(), 0); l = await leadRow(id); assert.equal(l.survey_choice.key, 'localised', 'what they picked themselves is never touched');
});

test('what only they can say is asked on the page, and their answer gives the price', async () => {
  const id = await cecily(), t = await tokenOf(id);
  await q("update customer_facts set gone_at = now() where key in ('damp', 'timber', 'air', 'bedrooms', 'buying')");
  await q("insert into customer_facts (lead_id, part, key, status, what, place, source, checked, by_name) values ($1, 'finding', 'damp', 'found', 'High readings', 'Ground floor', 'report', true, 'Charvis')", [id]);
  assert.deepEqual(Object.keys((await bookAnswer(t, { rooms: ['Nonsense'], beds: 0 })).fields), ['rooms', 'beds']);
  assert.ok((await bookAnswer(t, { rooms: ['Kitchen', 'Hall or stairs', 'Living room'], beds: 4 })).ok);
  const v = await bookView(t); assert.equal(v.state, 'open'); assert.equal(v.survey.price, 375, JSON.stringify(v.survey));
  assert.ok((await leadRow(id)).sched_log.some((e) => /Told us on their booking page: kitchen, hall or stairs, living room; 4 bedrooms/.test(e.note)));
  assert.ok((await bookAnswer(t, { rooms: [], beds: 1 })).ok); assert.equal((await bookView(t)).survey.price, 375, 'answered once: nothing more to change from the link');
});

test('a fuller survey than we recommend books like ours; a smaller one is checked first', async () => {
  const set = async () => { const id = await cecily(); await q("update customer_facts set gone_at = now() where lead_id = $1 and (key in ('timber', 'air', 'outside', 'buying') or (key = 'damp' and page <> 40))", [id]); return tokenOf(id); };
  const t = await set(), v = await bookView(t); assert.equal(v.survey.price, 215); assert.deepEqual(v.more, [{ service: 'damp', size: 'large-property' }]);
  const big = { service: 'damp', size: 'large-property', extras: [] }, r = await bookPick(t, { ...(await slot(t, big)), survey: big }); assert.equal(r.booked, true, JSON.stringify(r)); assert.equal((await jobsOf())[0].survey_price_pence, 37500);
  await q('truncate jobs, leads restart identity cascade'); const t2 = await set(), odd = { service: 'damp', size: 'full-house', extras: [] };
  assert.equal((await bookPick(t2, { ...(await slot(t2, odd)), survey: odd })).booked, false, 'not the size for four bedrooms');
});

test('our own notes and a finding said twice never reach their page', async () => {
  const id = await cecily(), t = await tokenOf(id), was = (await bookView(t)).findings.length, [f] = await q("select * from customer_facts where key = 'damp' and page = 40 limit 1");
  const add = (what, page, quote) => q("insert into customer_facts (lead_id, part, key, status, what, place, source, path, page, quote, checked, by_name) values ($1, 'finding', 'damp', 'found', $2, $3, 'report', $4, $5, $6, true, 'Charvis')", [id, what, f.place, f.path, page, quote]);
  await add('High readings, do not assume cause', 41, 'one'); await add('Outside requested scope', 41, 'two'); await add('Customer to confirm', 41, 'three'); await add(f.what, 88, 'again');
  const v = await bookView(t); assert.equal(v.findings.length, was, JSON.stringify(v.findings)); assert.doesNotMatch(JSON.stringify(v.findings), /assume|scope|confirm/i);
});

test('the assistants and the team: made, never sent; only this customer\'s own link passes; texted with two minutes to undo', async () => {
  const id = await cecily(), me = { ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true };
  const r = (await callTool(me, { name: 'booking_page', arguments: { ref: `lead:${id}` } })).structuredContent;
  assert.match(r.url, /^https:\/\/atidampsurvey\.co\.uk\/b\//); assert.match(r.tip, /booked there and then/);
  const f = await factsFor({ kind: 'lead', id }), links = (words) => checkReply(f, { words, to: ['cecily@example.com'], theirWords: 'Can you help?' }).checks.filter((c) => c.kind === 'links');
  assert.ok(links(`Pick a time here: ${r.url}`).every((c) => c.ok !== false || !c.level), JSON.stringify(links(`Pick a time here: ${r.url}`)));
  assert.ok(links(`Pick a time here: ${r.url.slice(0, -4)}zzzz`).some((c) => c.level === 'fix'));
  const x = await queueBookLink(id, 'Scott'); assert.ok(x.ok); const [row] = await q('select * from sms_outbox');
  assert.match(row.body, /\/b\/.+\nScott, ATi Damp Survey/); assert.equal(row.status, 'waiting');
  Object.assign(process.env, { SMS_AUTO: 'on', SMS_QUIET_HOURS: 'off', TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 't', TWILIO_FROM: 'ATi' }); await q('update sms_outbox set send_after = now()');
  const went = []; await flushDue({ fetchImpl: async (u, o) => { went.push(String(o.body)); return { ok: true, json: async () => ({ sid: 'S1' }) }; } }); delete process.env.SMS_AUTO;
  assert.equal(went.length, 1); assert.match(went[0], /To=%2B447700900111/); const l = await leadRow(id);
  assert.match(l.sched_log.at(-1).note, /^Texted them their booking page/); assert.equal(l.sched_stage, 'contacted'); assert.ok(l.next_contact_on, 'back on the list in two working days');
});

const noScroll = (p) => p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1);
const asking = async () => {
  const id = await cecily(), t = await tokenOf(id);
  await q("update customer_facts set gone_at = now() where key in ('damp', 'timber', 'air', 'bedrooms', 'buying')");
  await q("insert into customer_facts (lead_id, part, key, status, what, place, source, checked, by_name) values ($1, 'finding', 'damp', 'found', 'High readings', 'Ground floor', 'report', true, 'Charvis')", [id]);
  return t;
};
test('in a real browser, a phone: two quick questions, then their price and the times', { skip: !chromium && 'no browser' }, async () => {
  const t = await asking(), ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'en-GB', timezoneId: 'Europe/London' });
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1[:/])/, (r) => r.abort());
  const p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(e.message));
  const shot = async (n) => { if (process.env.SHOT) { await mkdir(process.env.SHOT, { recursive: true }); await p.screenshot({ path: join(process.env.SHOT, `book-${n}.png`), fullPage: true }); } };
  await p.goto(`${base}/b/${t}`); await p.waitForSelector('.bk-chip'); await shot('ask');
  const words = (await p.innerText('main')).replace(/\s+/g, ' '); for (const n of [215, 295, 375]) assert.ok(words.includes(`£${n}`), words);
  await p.click('button:has-text("See free times")'); await p.waitForSelector('.bk-err'); assert.equal(await p.locator('.bk-err').count(), 2);
  for (const r of ['Kitchen', 'Living room', 'Bathroom or WC']) await p.click(`.bk-chip:text-is("${r}")`);
  await p.click('.bk-chip:text-is("3")'); assert.equal(await p.locator('.bk-chip[aria-pressed="true"]').count(), 4); assert.equal(await p.locator('.bk-err').count(), 0, 'answering clears the message'); await p.waitForTimeout(400); await shot('told');
  assert.ok(await noScroll(p)); const small = await p.evaluate(() => [...document.querySelectorAll('main button, main a')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.textContent)); assert.deepEqual(small, [], 'taps of 44px');
  await p.click('button:has-text("See free times")'); await p.waitForSelector('.pt-times button'); assert.match(await p.innerText('main'), /£295/); await shot('priced');
  assert.deepEqual(errors, []); await ctx.close();
});
for (const [name, width, height] of [['phone', 390, 844], ['desktop', 1280, 900]]) {
  test(`in a real browser, ${name}: read it, add the camera, pick a time, book`, { skip: !chromium && 'no browser' }, async () => {
    const id = await cecily({ phone: null }), t = await tokenOf(id), ctx = await browser.newContext({ viewport: { width, height }, locale: 'en-GB', timezoneId: 'Europe/London' });
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1[:/])/, (r) => r.abort());
    const p = await ctx.newPage(), errors = []; p.on('pageerror', (e) => errors.push(e.message));
    const shot = async (n) => { if (process.env.SHOTS) { await mkdir(process.env.SHOTS, { recursive: true }); await p.screenshot({ path: join(process.env.SHOTS, `book-${name}-${n}.png`), fullPage: true }); } };
    await p.goto(`${base}/b/${t}`); await p.waitForSelector('.pt-times button');
    const words = (await p.innerText('main')).replace(/\s+/g, ' ');
    assert.match(words, /Left party wall: high moisture readings Page 40/i); assert.match(words, /£525/); assert.match(words, /Not ruled out: hidden rot in the floor timbers/); await shot('1');
    await p.click('.pt-svc button:has-text("Underfloor camera")'); await p.waitForSelector('.pt-times button');
    await p.click('.pt-times button >> nth=0'); await p.waitForSelector('.bk-go .pt-btn'); assert.match(await p.innerText('.bk-go'), /£610 in total.*£305 deposit next/s);
    assert.ok(await noScroll(p)); const small = await p.evaluate(() => [...document.querySelectorAll('main button, main a')].filter((b) => b.offsetParent && b.getBoundingClientRect().height < 43.5).map((b) => b.textContent)); assert.deepEqual(small, [], 'taps of 44px');
    await p.click('.bk-go .pt-btn'); await p.waitForSelector('.bk-err'); await p.fill('#bk-phone', '07700 900333'); await shot('2');
    await p.click('.bk-go .pt-btn'); await p.waitForFunction(() => /booked/.test(document.querySelector('h1').textContent)); assert.match(await p.innerText('main'), /Pay the £305 deposit/); await shot('3');
    const [j] = await jobsOf(); assert.equal(j.survey_price_pence, 61000); await p.reload(); await p.waitForSelector('.tn-when'); assert.equal(await p.locator('a:has-text("deposit")').count(), 0);
    assert.deepEqual(errors, []); await ctx.close();
  });
}
