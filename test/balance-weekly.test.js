/**
 * The balance chased by itself each week (the owner, 31 Dec 2026), and never
 * when a person should be dealing with it. The staff card's money panel after a
 * price rise, the fault that came up beside it. A pretend Twilio.
 */
process.env.SMS_QUIET_HOURS = 'off';
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'weekly-secret-long-enough-xxxxxxxxxxxx', IP_SALT: 'weekly-salt', SMS_AUTO: 'on', TWILIO_ACCOUNT_SID: 'AC1', TWILIO_AUTH_TOKEN: 'tok', TWILIO_FROM_ATI: 'ATi Damp' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
let texts = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, o = {}) => {
  if (!String(url).includes('api.twilio.com')) throw new Error('unexpected call ' + url);
  texts.push(new URLSearchParams(o.body).get('Body')); return { ok: true, json: async () => ({ sid: 'SM' + texts.length }) };
};
const { queueReminders } = await import('../lib/text-nudges.js');
const { flushDue } = await import('../lib/texts.js');
const { chaseBalance } = await import('../lib/balance-chase.js');
const { changeSurvey } = await import('../lib/survey-change.js');
const { jobFor } = await import('../lib/calendar-job.js');
const { surveyById } = await import('../lib/surveys.js');
const { scopeFor } = await import('../lib/access.js');

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => { await pool.query('truncate jobs, leads, todos, notifications, sms_outbox, job_payments restart identity cascade'); texts = []; });
after(async () => { await pool.end(); globalThis.fetch = realFetch; });

/* Visited, reported 12 days ago, a £107.50 deposit in on a £215 survey; the ready text and the 3 day reminder went. */
async function owing({ reminded = 8 } = {}) {
  const id = Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, customer_phone, survey_type, survey_price_pence, date_set, job_date, job_time, surveyor,
      tax_bp, lead_bp, lead_earner, partner_a, partner_b, reserve_bp, fee_bp, fee_floor_pence, split_bp, deposit_paid_at, survey_sent_at)
    values ('ati-london', 'completed', 'Kim Lee', 'SE4 2EB', '07700 900123', 'localised', 21500, true, current_date - 13, '09:00', 'tom', 0, 0, '', '', '', 0, 0, 0, 5000, now(), now() - interval '12 days') returning id`)).rows[0].id);
  await pool.query("insert into job_payments (job_id, amount_pence, label, paid_on) values ($1, 10750, 'deposit', current_date - 14)", [id]);
  await sent(id, 'ready', 'ready', 12);
  if (reminded) await sent(id, 'balance_reminder', 'balance', reminded);
  return id;
}
const sent = (id, kind, key, days) => pool.query("insert into sms_outbox (site, job_id, kind, dedupe, status, sent_at) values ('ati-london', $1, $2, $3, 'sent', now() - make_interval(days => $4))", [id, kind, key, days]);
const run = async () => { const n = await queueReminders({ hour: 11 }); await pool.query("update sms_outbox set send_after = now() where status = 'waiting'"); await flushDue(); return n; };
const weekOn = () => pool.query("update sms_outbox set sent_at = sent_at - interval '7 days 1 minute'");

test('a week after the last, by itself, with today\'s balance, three times at most', async () => {
  await owing();
  assert.equal(await queueReminders({ hour: 11 }), 1);
  assert.equal((await pool.query("select 1 from sms_outbox where status = 'waiting' and send_after > now() + interval '55 minutes'")).rowCount, 1, 'an hour to stop it first');
  assert.equal(await run(), 0, 'not a second one while it waits');
  assert.match(texts[0], /^Hi Kim, a reminder from ATi Damp Survey that the £107\.50 balance for your survey is still to pay\./);
  assert.equal(await run(), 0, 'not again this week');
  await weekOn(); assert.equal(await run(), 1);
  await weekOn(); assert.equal(await run(), 1);
  await weekOn(); assert.equal(await run(), 0, 'three, then a person');
  assert.equal(texts.length, 3);
});

test('one sent by hand counts: never the reminder on top, and the next is a week later', async () => {
  const id = await owing({ reminded: 0 });
  assert.ok((await chaseBalance(id, 'Tom')).ok);
  assert.equal(await run(), 0);
  assert.equal(texts.length, 1);
  await weekOn(); assert.equal(await run(), 1);
});

test('never when a person should be dealing with it', async () => {
  const cases = {
    'a question on their page': `sched_log = '[{"by":"Their page","how":"note","at":"2026-12-30T10:00:00Z","note":"They wrote on their page: page 4 looks wrong"}]'`,
    'a follow-up to come': "next_contact_on = current_date + 3",
    'the report held': 'report_held = true',
    'sent with no text': 'report_quiet = true',
    'settled': 'settled_pence = 10750',
    'out of texts': 'texts_off = true',
    'cancelled': "status = 'cancelled'",
    'paid': 'paid_at = now()'
  };
  for (const [why, set] of Object.entries(cases)) {
    const id = await owing();
    await pool.query(`update jobs set ${set} where id = $1`, [id]);
    assert.equal(await run(), 0, why);
    await pool.query('delete from jobs where id = $1', [id]);
  }
  const back = await owing();
  await pool.query("insert into job_payments (job_id, amount_pence, label, paid_on) values ($1, -5000, 'refund', current_date)", [back]);
  assert.equal(await run(), 0, 'money given back');
  await pool.query('delete from jobs'); await pool.query('delete from sms_outbox');
  const lost = await owing();
  await pool.query("update sms_outbox set delivery = 'undelivered' where job_id = $1 and kind = 'balance_reminder'", [lost]);
  assert.equal(await run(), 0, 'the last one never arrived');
  assert.equal(texts.length, 0);
});

test('checked again as it goes, and Stop ends them for good', async () => {
  const id = await owing();
  assert.equal(await queueReminders({ hour: 11 }), 1);
  await pool.query("update jobs set next_contact_on = current_date + 2 where id = $1", [id]);
  assert.equal(await run(), 0);
  assert.equal(texts.length, 0, 'a follow-up set in that hour stops it');
  await pool.query('update jobs set next_contact_on = null where id = $1', [id]);
  assert.equal(await queueReminders({ hour: 11 }), 1, 'and it goes once that is done');
  await pool.query("update sms_outbox set status = 'cancelled', error = 'Stopped by Tom.' where status = 'waiting'");
  await weekOn(); assert.equal(await run(), 0);
});

test('a price rise after the deposit: every staff figure says what came in and what is owed', async () => {
  const owners = await scopeFor({ person: false, name: 'Owners' }), id = await owing();
  assert.equal((await changeSurvey(owners, id, { pricePounds: 310 })).ok, true);
  const { money } = await jobFor(owners, ['ati-london'], id);
  assert.deepEqual([money.pricePence, money.depositPence, money.heldPence], [31000, 10750, 10750], 'the card');
  const s = await surveyById(id, ['ati-london']);
  assert.deepEqual([s.depositPence, s.balancePence], [10750, 20250], 'the day plan');
  await run(); assert.match(texts[0], /£202\.50 balance/, 'and the text agrees');
});

test('before any deposit: half today\'s price, then the rest', async () => {
  const id = await owing();
  await pool.query('delete from job_payments'); await pool.query('update jobs set deposit_paid_at = null, survey_price_pence = 31000 where id = $1', [id]);
  const s = await surveyById(id, ['ati-london']);
  assert.deepEqual([s.depositPence, s.balancePence], [15500, 15500]);
});
