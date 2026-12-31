/**
 * The to-do list and the one customer card (the owner, 31 Dec 2026: "really clean, really simple"; "maybe the client card
 * needs to be better"): the newest thing decides, five lines at first, what came before beneath, and the same card from
 * first email to report. In a real browser at phone size against the real routes.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
process.env.SESSION_SECRET = 'one-card-secret-long-enough-xxxxxxxxxxxx'; process.env.IP_SALT = 'one-card-salt-long-enough-xxx';
for (const k of ['NTFY_TOPIC', 'STRIPE_SECRET_KEY', 'ALERT_SMS_TO', 'SMS_AUTO']) delete process.env[k];
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL }), q = async (t, p = []) => (await pool.query(t, p)).rows;
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: q, queryOne: async (t, p = []) => (await q(t, p))[0] || null, ping: async () => true } });
const { staffPage, skip } = await import('./helpers/staff-page.js');
const { keepRead } = await import('../lib/customer-file.js');
const RESET = 'truncate jobs, leads, customer_facts, file_reads, customer_reports, todos, audit, notifications, claims, checked_replies restart identity cascade';
const ago = (d) => new Date(Date.now() - d * 86400000).toISOString();
let s, p, cecily, job;
const lead = async (name, days, log = [], more = {}) => Number((await q(`insert into leads (site, stage, first_name, email, phone, postcode, session_id, created_at, sched_log, from_partial, files, sched_stage) values ('ati-london', 'complete', $1, $2, $3, $4, gen_random_uuid(), $5, $6::jsonb, $7, $8, $9) returning id`,
  [name, more.email || `${name.split(' ')[0].toLowerCase()}@x.com`, more.phone || null, more.postcode || 'SE5 7LP', ago(days), JSON.stringify(log), Boolean(more.partial), more.files || [], more.stage || null]))[0].id);
before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); await q(RESET);
  cecily = await lead('Cecily', 8, [{ at: ago(8), by: 'Website', how: 'note', note: 'Didn\'t finish the website form' }, { at: ago(7.9), by: 'Charvis', how: 'email', dir: 'in', subject: 'Damp survey and quote', body: 'Can you do Monday 4 January?' }, { at: ago(2), by: 'Charvis', how: 'email', dir: 'in', subject: 'Re: Damp survey', body: 'Did you get this?' }], { partial: true, phone: '07700900111', files: ['leads/2026-12-31/old-report.docx'] });
  await keepRead({ kind: 'lead', id: cecily }, { reads: [{ name: 'old-report.docx', outcome: 'read' }], home: [{ fact: 'bedrooms', value: 4, source: 'email' }, { fact: 'buying', value: true, source: 'email' }],
    findings: [...['utility room', 'party wall', 'WC'].map((place) => ({ kind: 'damp', status: 'found', what: 'High readings', place, source: 'report', file: 'old-report.docx' })), { kind: 'timber', status: 'not_ruled_out', what: 'Hidden rot', place: 'floor', source: 'report', file: 'old-report.docx' }] }, { by: 'Charvis' });
  const michel = await lead('Michel', 1, [], { phone: '07700900222', postcode: 'SW7 1AA' });
  await keepRead({ kind: 'lead', id: michel }, { findings: [{ kind: 'urgent', status: 'said', what: 'Part of the ceiling came down', source: 'email' }] }, { by: 'Charvis' });
  for (const n of ['Una', 'Vic', 'Wim', 'Xan', 'Yve', 'Zed']) await lead(n, 3, [], { phone: '0770090033' + n.length + n.charCodeAt(0) % 10 });
  job = Number((await q(`insert into jobs (site, status, customer_name, customer_postcode, customer_email, customer_phone, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date, job_time, booked_at, deposit_paid_at, tick_deposit_pence, tax_bp, lead_bp, lead_earner, partner_a, partner_b, sched_log)
    values ('ati-london', 'booked', 'Cecily Bay', 'BR6 0AA', 'cecily@x.com', '07700900111', 'full-house', 29500, 'ben', 10000, true, current_date + 4, '10:00', now(), now(), 14750, 2000, 0, 'scott', 'tom', 'ben', '[]') returning id`))[0].id);
  s = await staffPage(); p = s.p;
});
after(async () => { await s.close(); await q(RESET); await pool.end(); });
const row = (n) => p.locator('#nu-list .nu-item', { hasText: n });

test('five lines, danger first, then whoever has waited and chased; one line for one person, the past beneath', skip, async () => {
  await s.go('todo.html?area=damp', '#nu-list .nu-item'); assert.ok(await s.fits()); await s.shot('oc-list');
  assert.equal(await p.locator('#nu-list .nu-item').count(), 5);
  const lines = await p.locator('#nu-list .nu-row').allInnerTexts();
  assert.match(lines[0], /Michel[^]*Call now: Part of the ceiling came down/);
  assert.match(lines[1], /Cecily[^]*Reply to their email[^]*Waiting 7 days, chased once/);
  assert.doesNotMatch(lines.join(), /didn't finish/i);
  assert.equal(await p.locator('#nu-list .nu-row', { hasText: 'Cecily' }).count(), 1, 'her booked survey is not a second line');
  await row('Cecily').locator('.nu-under > summary').click(); await s.shot('oc-under');
  assert.match(await row('Cecily').innerText(), /They emailed: Damp survey and quote[^]*Survey, BR6 0AA/);
  await p.getByRole('button', { name: /^And \d+ more$/ }).click(); assert.ok(await p.locator('#nu-list .nu-item').count() > 6);
});

test('the enquiry\'s card: one job, everything so far, what we know put right once for good, then answered', skip, async () => {
  await s.go('todo.html?area=damp', '#nu-list .nu-item'); await row('Cecily').locator('.nu-row').click();
  const card = p.locator('dialog.scc[open]'); await card.locator('.cp-survey').waitFor({ state: 'attached' }); await s.shot('oc-enquiry');
  assert.match(await card.innerText(), /Enquiry[^]*step 1 of 5[^]*Do this now[^]*Reply to their email/i);
  assert.equal(await card.locator('.c-ok:visible, .btn:not(.btn--ghost):visible').count(), 1, 'one blue button');
  assert.ok(await card.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
  await card.locator('summary', { hasText: 'Everything so far' }).click(); assert.match(await card.locator('.cp-past').innerText(), /Did you get this|Re: Damp survey/); await s.shot('oc-past');
  await card.locator('summary', { hasText: 'What we know' }).click(); assert.match(await card.locator('.cp-survey').innerText(), /Large property damp and timber survey/); await card.locator('.cp-facts').scrollIntoViewIfNeeded(); await s.shot('oc-known');
  /* Their own page before they book (lib/book-page.js): made on a tap, texted with two minutes to undo, never by itself. */
  await card.locator('summary', { hasText: 'Their booking page' }).click(); await card.getByRole('button', { name: 'Copy the link' }).click();
  await p.waitForFunction(() => /£525\. A time they tap is/.test(document.querySelector('dialog.scc[open]').innerText)); await s.shot('oc-page');
  assert.ok((await q('select book_token from leads where id = $1', [cecily]))[0].book_token); assert.equal((await q('select 1 from sms_outbox')).length, 0, 'nothing sent');
  await card.getByRole('button', { name: 'Text them the link' }).click(); await card.getByRole('button', { name: 'Undo' }).click(); await card.getByText('Stopped. Nothing sent.').waitFor();
  assert.deepEqual((await q('select status from sms_outbox')).map((r) => r.status), ['cancelled']);
  await card.getByRole('button', { name: 'Not right: Hidden rot' }).click();
  await p.waitForFunction(() => /Large property damp survey/.test((document.querySelector('.cp-survey') || {}).textContent || ''));
  await keepRead({ kind: 'lead', id: cecily }, { findings: [{ kind: 'timber', status: 'not_ruled_out', what: 'Hidden rot', place: 'floor', source: 'report', file: 'old-report.docx' }] }, { by: 'Charvis' });
  assert.equal((await q("select 1 from customer_facts where key = 'timber' and gone_at is null")).length, 0, 'read again, still gone');
  await card.getByRole('button', { name: 'Already answered' }).click();
  await p.waitForFunction(() => !/Reply to their email/.test((document.querySelector('dialog.scc[open]') || document.body).innerText)); await s.shot('oc-answered');
  assert.equal((await q('select sched_log from leads where id = $1', [cecily]))[0].sched_log.at(-1).note, 'Already answered');
  await card.locator('.scc-x').click(); await p.waitForFunction(() => !/Reply to their email/.test(document.querySelector('#nu-list').innerText));
});

test('the survey\'s card is the same card, and bedrooms from a person beat a report', skip, async () => {
  await q("update jobs set sched_log = $2::jsonb where id = $1", [job, JSON.stringify([{ at: ago(0.2), by: 'Charvis', how: 'email', dir: 'in', subject: 'Parking', body: 'Where can you park?' }])]);
  await keepRead({ kind: 'job', id: job }, { findings: [{ kind: 'damp', status: 'said', what: 'Damp patch', place: 'hall', source: 'email' }] }, { by: 'Charvis' });
  await s.go('todo.html?area=damp', '#nu-list .nu-item'); await p.evaluate((id) => window.DSPOP.open(id, {}), job);
  const card = p.locator('dialog[open]'); await card.locator('.cp-now').waitFor(); await s.shot('oc-job');
  assert.match(await card.innerText(), /Booked[^]*step 2 of 5[^]*Reply to their email[^]*Everything so far[^]*What we know[^]*Visit/i);
  await card.locator('summary', { hasText: 'What we know' }).click(); await card.locator('.cp-beds input').fill('3'); await card.locator('.cp-beds button').click();
  await p.waitForFunction(() => /Bedrooms: 3/.test(document.querySelector('dialog[open]').textContent));
  assert.equal((await q("select source from customer_facts where key = 'bedrooms' and job_id = $1", [job]))[0].source, 'person');
  assert.deepEqual(p.errors, []);
});
