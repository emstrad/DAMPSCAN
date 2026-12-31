/**
 * The draft stage after the inbox sweep (the owner, 14 Dec 2026): a reply is
 * queued on the card, shown on What's next under Needs you now as plain words
 * with the checks it proposes, approved by a person, never sent from here.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'mcp-drafts-secret-long-enough-xxxxxxxxx';
process.env.IP_SALT = 'mcp-drafts-salt-long-enough';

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
const SCHEMA = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');

const { nextUp } = await import('../lib/next-up.js');
const owners = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true });

before(async () => { await pool.query(SCHEMA); });
beforeEach(async () => { await pool.query('truncate reply_drafts, leads, jobs, audit restart identity cascade'); });
after(async () => { await pool.end(); });

test('a reply is queued on the card, read on What\'s next as plain words, approved, and nothing is sent', async () => {
  const { rows: [l] } = await pool.query(`insert into leads (session_id, site, stage, first_name, email, postcode) values (gen_random_uuid(), 'dampscan', 'complete', 'Joe', 'joe@example.com', 'TN9 1TR') returning id`);
  const s = await owners();
  const q = await callTool(s, { name: 'queue_draft', arguments: { ref: `lead:${l.id}`, subject: 'Re: your survey', body_html: '<p>Hello Joe,</p><p>Thanks <b>for</b> the report.</p><script>alert(1)</script>', proposed_site_checks: ['Check the rear wall', ''], reply_to_message_id: 'AAMk123' } });
  assert.equal(q.isError, false, JSON.stringify(q.content));
  assert.match(q.content[0].text, /Joe, TN9 1TR queued .* Nothing is sent/);
  const list = (await callTool(s, { name: 'drafts_to_review', arguments: {} })).structuredContent.drafts;
  assert.equal(list.length, 1);
  assert.equal(list[0].replyTo, 'AAMk123');
  const row = (await nextUp(s, ['dampscan', 'ati-london'], { persist: false })).rows.find((r) => r.leadId === Number(l.id));
  assert.equal(row.lane, 'now');
  assert.equal(row.next, 'Read the reply drafted');
  assert.equal(row.draft.text, 'Hello Joe,\nThanks for the report.\nalert(1)', 'plain words, never markup');
  assert.deepEqual(row.draft.siteChecks, ['Check the rear wall']);
  const a = await callTool(s, { name: 'approve_draft', arguments: { id: list[0].id } });
  assert.equal(a.isError, false);
  assert.equal((await callTool(s, { name: 'drafts_to_review', arguments: {} })).structuredContent.drafts.length, 0);
  assert.ok(!(await nextUp(s, ['dampscan'], { persist: false })).rows.some((r) => r.draft), 'off Needs you now once approved');
  assert.equal((await callTool(s, { name: 'queue_draft', arguments: { ref: 'Joe TN9', body_html: 'x' } })).isError, true, 'a ref, never words');
});

test('a payment thank-you set off by a tick answers nobody; a reply typed by one of us does, however many texts went after', async () => {
  const s = await scopeFor({ person: false, name: 'Owners' });
  const id = Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, tax_bp, lead_bp, lead_earner, partner_a, partner_b, date_set, job_date, job_time, sched_log)
    values ('ati-london', 'booked', 'Tess Text', 'SE1 1AA', 'full-house', 29500, 'tom', 2000, 0, 'scott', 'tom', 'ben', true, current_date + 5, '10:00', jsonb_build_array(jsonb_build_object('at', (now() - interval '5 hours')::text, 'by', 'Charvis', 'how', 'email', 'dir', 'in', 'body', 'Can you bring a ladder?'))) returning id`)).rows[0].id);
  const text = (kind, hours, by) => pool.query(`insert into sms_outbox (site, job_id, kind, dedupe, status, body, created_by, sent_at) values ('ati-london', $1, $2, $3, 'sent', 'Hi', $4, now() - make_interval(hours => $5::int))`, [id, kind, `${kind}${hours}`, by, hours]);
  const row = async () => (await nextUp(s, ['ati-london'], { persist: false })).rows.find((r) => r.jobId === id);
  await text('paid', 4, 'Staff'); assert.equal((await row()).next, 'Reply to their email');
  await text('reply', 4, 'Scott'); for (const h of [3, 2, 1]) await text('morning', h, null);
  assert.notEqual((await row()).next, 'Reply to their email');
});
