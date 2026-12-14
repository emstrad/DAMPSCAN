/**
 * Changes only ever reach the card exactly named (the owner, 14 Dec 2026:
 * "Joe ME17 4NG" changed Joel Saldanha's card, and a failed change had
 * already saved the address). Nothing else moves when the name is not there.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'mcp-exact-secret-long-enough-xxxxxxxxx';
process.env.IP_SALT = 'mcp-exact-salt-long-enough';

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
const { parseWho, nameFits } = await import('../lib/mcp/exact.js');

const owners = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true });
const JOEL = { site: 'ati-london', customer_name: 'Joel Kevin Saldanha', postcode: 'DA6 8AQ', phone: '07814 663729', email: 'joel@example.com',
  status: 'booked', job_date: '2027-01-20', job_time: '10:00', price_pounds: 215, survey_type: 'localised', surveyor: 'Tom', force: true };
const everything = async () => JSON.stringify([(await pool.query('select * from jobs order by id')).rows, (await pool.query('select * from leads order by id')).rows]);
const joe = () => pool.query(`insert into leads (session_id, site, stage, first_name, phone, email, postcode) values (gen_random_uuid(), 'dampscan', 'complete', 'Joe', '07700 900111', 'joe@example.com', 'ME17 4NG') returning id`);

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query(`insert into job_rates (key, label, price_pence, surveyor_fee_pence, position) values ('localised', 'Localised', 21500, 11000, 1) on conflict (key) do nothing`);
});
beforeEach(async () => {
  await pool.query('truncate jobs, leads, todos, audit, notifications, events restart identity cascade');
  const out = await callTool(await owners(), { name: 'create_job', arguments: JOEL });
  assert.equal(out.isError, false, JSON.stringify(out.content));
});
after(async () => { await pool.end(); });

test('words are read for an email, a phone, a postcode and the name', () => {
  assert.deepEqual(parseWho('Joe ME17 4NG'), { email: null, phone: null, postcode: 'ME174NG', name: ['joe'] });
  assert.equal(parseWho('+44 7814 663729').phone, '7814663729');
  assert.equal(parseWho('Joel@Example.com').email, 'joel@example.com');
  assert.equal(nameFits(['joe'], 'Joel Kevin Saldanha'), false, 'Joe is not Joel');
  assert.equal(nameFits(['joel'], 'Joel Kevin Saldanha'), true, 'the first name at the postcode');
  assert.equal(nameFits(['joel', 'smith'], 'Joel Kevin Saldanha'), false);
});

test('Joe ME17 4NG updates Joe\'s enquiry and never Joel', async () => {
  const { rows: [l] } = await joe();
  const out = await callTool(await owners(), { name: 'update_client', arguments: { id: 'Joe ME17 4NG', address: '4 Oak Road, Headcorn' } });
  assert.equal(out.isError, false, JSON.stringify(out.content));
  assert.match(out.content[0].text, /Joe, ME17 4NG/);
  assert.match(out.content.map((c) => c.text).join(' '), /address \(none\) to 4 Oak Road, Headcorn/, 'each field before and after');
  assert.equal((await pool.query('select address_line1 from leads where id = $1', [l.id])).rows[0].address_line1, '4 Oak Road, Headcorn');
  assert.equal((await pool.query('select customer_address from jobs')).rows[0].customer_address, null, 'Joel untouched');
});

test('a name that is not there is refused, with the near match, and nothing anywhere changes', async () => {
  const was = await everything();
  for (const id of ['Joe ME17 4NG', 'Joe', 'Joel', 'Saldanha DA6']) {
    const out = await callTool(await owners(), { name: 'update_client', arguments: { id, address: '1 Wrong Street', phone: '07700 900999' } });
    assert.equal(out.isError, true, id);
    assert.match(out.content[0].text, /exactly\. Nothing was changed/, id);
  }
  const near = await callTool(await owners(), { name: 'set_survey', arguments: { id: 'Joe DA6 8AQ', price_pounds: 999 } });
  assert.match(near.content[0].text, /Did you mean Joel Kevin Saldanha, DA6 8AQ/);
  assert.equal(await everything(), was);
});

test('the right card by its name and postcode, phone or email; the say-back names it', async () => {
  for (const [n, id] of ['Joel Kevin Saldanha DA6 8AQ', 'joel da68aq', '07814663729', 'JOEL+3@example.com'].entries()) {
    const out = await callTool(await owners(), { name: 'update_client', arguments: { id, email: `joel+${n + 1}@example.com` } });
    assert.equal(out.isError, false, id + JSON.stringify(out.content));
    assert.match(out.content.map((c) => c.text).join(' '), /Joel Kevin Saldanha, DA6 8AQ/);
    assert.ok(out.structuredContent.changed.fields.some((f) => f.field === 'email'));
  }
});

test('two cards exactly matching are refused, and an enquiry is not a job', async () => {
  await callTool(await owners(), { name: 'create_job', arguments: { ...JOEL, job_date: '2027-02-03' } });
  const two = await callTool(await owners(), { name: 'update_client', arguments: { id: 'Joel DA6 8AQ', name: 'J' } });
  assert.match(two.content[0].text, /More than one card matches exactly/);
  await joe();
  const out = await callTool(await owners(), { name: 'set_survey', arguments: { id: 'Joe ME17 4NG', price_pounds: 300 } });
  assert.match(out.content[0].text, /Joe, ME17 4NG \(enquiry\) is an enquiry with no survey booked; set_survey only changes/);
});

test('a change that fails saves nothing: a bad email with a new address leaves the address as it was', async () => {
  const was = await everything();
  const out = await callTool(await owners(), { name: 'update_client', arguments: { id: 'Joel DA6 8AQ', address: '9 New Road', email: 'not an email' } });
  assert.equal(out.isError, true);
  assert.equal(await everything(), was);
  const moved = await callTool(await owners(), { name: 'update_client', arguments: { id: 'Joel DA6 8AQ', address: '9 New Road', postcode: 'DA6 8AR' } });
  assert.equal(moved.isError, false, 'an address and postcode never run the diary check');
});
