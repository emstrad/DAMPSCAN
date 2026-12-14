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
  await pool.query('truncate jobs, leads, todos, audit, notifications, events, estate_agents restart identity cascade');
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
  assert.deepEqual(out.structuredContent.changed, { ref: `lead:${l.id}`, name: 'Joe', postcode: 'ME17 4NG', changed: { address: ['(none)', '4 Oak Road, Headcorn'] } });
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
    assert.deepEqual(out.structuredContent.changed.changed.email.length, 2, 'old and new');
    assert.match(out.structuredContent.changed.ref, /^job:\d+$/);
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

test('a ref names the card once: lookups give it, every change takes it, before any words', async () => {
  const { rows: [l] } = await joe();
  const found = await callTool(await owners(), { name: 'find_client', arguments: { text: 'Joe' } });
  const refs = found.structuredContent.clients.flatMap((c) => [...c.jobs, ...c.enquiries].map((x) => x.ref));
  assert.ok(refs.includes(`lead:${l.id}`) && refs.some((r) => /^job:/.test(r)));
  const out = await callTool(await owners(), { name: 'update_client', arguments: { ref: `lead:${l.id}`, id: 'Joel DA6 8AQ', postcode: 'TN9 1TR', address: '5 Danvers Road, Tonbridge' } });
  assert.equal(out.isError, false, JSON.stringify(out.content));
  assert.deepEqual(out.structuredContent.changed.changed, { address: ['(none)', '5 Danvers Road, Tonbridge'], postcode: ['ME17 4NG', 'TN9 1TR'] });
  assert.equal((await pool.query('select customer_postcode from jobs')).rows[0].customer_postcode, 'DA6 8AQ', 'the ref wins over the words');
  const tool = (await import('../lib/mcp/tools.js')).TOOLS.find((t) => t.name === 'set_survey');
  assert.ok(tool.inputSchema.properties.ref && !tool.inputSchema.required.includes('id'));
  assert.match((await callTool(await owners(), { name: 'set_survey', arguments: { ref: `lead:${l.id}`, price_pounds: 1 } })).content[0].text, /does not change an enquiry/);
  const none = await callTool(await owners(), { name: 'update_client', arguments: { id: 'Nobody AB1 2CD', name: 'x' } });
  assert.equal(none.structuredContent.code, 'no_exact_match');
});

test('a change that fails inside its one statement leaves every row as it was', async () => {
  await pool.query(`create or replace function boom() returns trigger language plpgsql as $$ begin if new.customer_address = 'BOOM' then raise exception 'boom'; end if; return new; end $$`);
  await pool.query('drop trigger if exists boom_t on jobs; create trigger boom_t before update on jobs for each row execute function boom()');
  try {
    const was = await everything();
    await assert.rejects(callTool(await owners(), { name: 'update_client', arguments: { id: 'Joel DA6 8AQ', name: 'Changed Name', email: 'new@example.com', address: 'BOOM' } }));
    assert.equal(await everything(), was, 'the name and email did not save before the address failed');
  } finally {
    await pool.query('drop trigger if exists boom_t on jobs; drop function if exists boom()');
  }
});

test('an email is filed only on the sender exactly: their email or phone, or their agent with the buyer named', async () => {
  const s = await owners();
  const m = async (args) => (await callTool(s, { name: 'match_email', arguments: args })).structuredContent;
  assert.match((await m({ from_email: 'joel@example.com', text: 'About my survey' })).fileOn, /^job:\d+$/);
  assert.match((await m({ from_email: 'someone@else.com', text: 'Call me on 07814 663729' })).fileOn, /^job:/, 'their phone in the signature');
  const pc = await m({ from_email: 'someone@else.com', text: 'The house at DA6 8AQ' });
  assert.equal(pc.fileOn, null, 'a postcode alone files nothing');
  assert.equal(pc.jobs[0].matchedBy, 'candidate');
  const { rows: [a] } = await pool.query("insert into estate_agents (name, email) values ('Kent Homes', 'sales@kenthomes.co.uk') returning id");
  await pool.query('update jobs set estate_agent_id = $1', [a.id]);
  assert.equal((await m({ from_email: 'sales@kenthomes.co.uk', text: 'Joel is keen to get in' })).fileOn, null, 'a first name alone is not the buyer named');
  assert.match((await m({ from_email: 'sales@kenthomes.co.uk', text: 'Your buyer Joel Kevin Saldanha can do Thursday' })).fileOn, /^job:/);
  const unfile = (await import('../lib/mcp/tools.js')).TOOLS.find((t) => t.name === 'unfile_email');
  assert.match(unfile.description, /only records/, 'the sweep puts its own wrong filings right without asking');
});
