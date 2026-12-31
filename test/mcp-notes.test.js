/**
 * Scott's notes reach only the person they are for, through their own
 * assistant, and never a page (the owner, 14 Dec 2026); the house style is
 * in the playbook.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'mcp-notes-secret-long-enough-xxxxxxxxx';
process.env.IP_SALT = 'mcp-notes-salt-long-enough';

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

const owners = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true });
async function person(name) {
  const id = Number((await pool.query("insert into people (name, passcode_hash) values ($1, 'x') returning id", [name])).rows[0].id);
  await pool.query("insert into grants (person_id, business_slug, level) values ($1, 'dampscan', 'manage'), ($1, 'ati-london', 'manage')", [id]);
  return { personId: id, name, isAdmin: false, businesses: ['dampscan', 'ati-london'], levels: { dampscan: 'manage', 'ati-london': 'manage' }, viaAssistant: true };
}
const notes = async (scope, tool = 'whoami') => (await callTool(scope, { name: tool, arguments: {} })).structuredContent.notes_from_scott || [];

/* The house style is put in once and another test empties the playbook: put in afresh, so the order never matters. */
before(async () => { await pool.query(SCHEMA); await pool.query("delete from playbook_notes where added_by = 'The owners'"); await pool.query("delete from cron_beats where name = 'playbook_house_style_2026_12_14'"); await pool.query(SCHEMA); });
beforeEach(async () => {
  await pool.query('truncate owner_notes, people, audit restart identity cascade');
  await pool.query("delete from cron_beats where name = 'owner_note_tom_brief_2026_12_14'");
});
after(async () => { await pool.end(); });

test('Tom\'s note is seeded once, read only by Tom\'s own assistant, and gone once answered', async () => {
  const tom = await person('Tom');
  const ben = await person('Ben');
  await pool.query(SCHEMA);
  await pool.query(SCHEMA);
  const mine = await notes(tom);
  assert.equal(mine.length, 1, 'once, however often the schema runs');
  assert.match(mine[0].text, /^Message from Scott, the almighty creator/);
  for (const t of ['catch_up', 'whats_next', 'brief_me', 'what_needs_doing']) assert.equal((await notes(tom, t)).length, 1, t);
  assert.deepEqual(await notes(ben), [], 'never another person\'s');
  assert.deepEqual(await notes(await owners()), [], 'not even the owners\' code');
  const tried = await callTool(ben, { name: 'dismiss_note', arguments: { id: mine[0].id, answer: 'yes' } });
  assert.equal(tried.isError, true, 'Ben cannot answer Tom\'s note');

  assert.equal((await callTool(tom, { name: 'dismiss_note', arguments: { id: mine[0].id, answer: 'later' } })).isError, false);
  assert.deepEqual(await notes(tom), [], 'later hides it');
  await pool.query("update owner_notes set snoozed_until = now() - interval '1 minute'");
  assert.equal((await notes(tom)).length, 1, 'and it shows once more after 24 hours');
  await callTool(tom, { name: 'dismiss_note', arguments: { id: mine[0].id, answer: 'no' } });
  assert.deepEqual(await notes(tom), []);
  await pool.query(SCHEMA);
  assert.deepEqual(await notes(tom), [], 'a merge never brings it back');
});

test('only Scott adds and removes notes; everyone\'s notes reach everyone', async () => {
  const tom = await person('Tom');
  assert.equal((await callTool(tom, { name: 'add_owner_note', arguments: { for_person: 'everyone', text: 'x' } })).isError, true);
  const add = await callTool(await owners(), { name: 'add_owner_note', arguments: { for_person: 'everyone', text: 'Christmas lunch Friday' } });
  assert.equal(add.isError, false, JSON.stringify(add.content));
  assert.ok((await notes(tom)).some((n) => n.text === 'Christmas lunch Friday'));
  await callTool(await owners(), { name: 'remove_owner_note', arguments: { id: add.structuredContent.id } });
  assert.ok(!(await notes(tom)).some((n) => n.text === 'Christmas lunch Friday'));
});

test('no page, route or export reads the notes: only the connector\'s own files', async () => {
  const hits = [];
  const walk = async (dir) => {
    for (const e of await readdir(new URL(dir, import.meta.url), { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const rel = `${dir}${e.name}`;
      if (e.isDirectory()) await walk(`${rel}/`);
      else if (/\.(js|html|mjs)$/.test(e.name) && (await readFile(new URL(rel, import.meta.url), 'utf8')).includes('owner_notes')) hits.push(rel.replace('../', ''));
    }
  };
  for (const d of ['../lib/', '../api/', '../public/', '../scripts/']) await walk(d);
  assert.deepEqual(hits.sort(), ['lib/mcp/note-tools.js']);
});

test('the house style is in the playbook: prices, the rules, a sign-off per brand and the VAT words', async () => {
  const pb = (await callTool(await owners(), { name: 'get_playbook', arguments: {} })).structuredContent;
  const all = JSON.stringify(pb);
  for (const w of ['Localised Damp £215', 'Full House Damp and Timber £445', 'FODCS', 'dampscan.co.uk', 'atidampsurvey.co.uk', 'the full amount, all included', 'Epoxy and resin floors', 'free_slots']) assert.ok(all.includes(w), w);
});
