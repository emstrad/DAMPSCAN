/**
 * Checks (lib/audits.js, the owner, 1 Jan 2027): anyone puts what is wrong with how they know, the one checked gives their
 * side, and only an owner answers, on the page. And replies_to_check, which reads a reply and marks nothing.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
process.env.SESSION_SECRET = 'audits-secret-long-enough-xxxxxxxxxxxxx'; process.env.IP_SALT = 'audits-salt-long-enough-xxx';
for (const k of ['NTFY_TOPIC', 'STRIPE_SECRET_KEY', 'ALERT_SMS_TO']) delete process.env[k];
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL }), q = (t, p = []) => pool.query(t, p);
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await q(t, p)).rows, queryOne: async (t, p = []) => (await q(t, p)).rows[0] || null, ping: async () => true } });
const { staffPage, skip } = await import('./helpers/staff-page.js');
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const { answerAudit } = await import('../lib/audits.js');
const RESET = 'truncate people, grants, jobs, leads, audit, audit_checks, notifications, checked_replies, todos restart identity cascade';
let owners, atlas, charvis, s;
const run = async (scope, name, args = {}) => callTool(scope, { name, arguments: args });
const GOOD = { kind: 'wrong', about: 'charvis', what: 'The reply to Kim, SE3 gives the wrong price', evidence: 'Opened reply 4 and Kim\'s file: it says £215, the rules say £295.', suggest: 'Check the price against the file before it goes.' };
before(async () => {
  await q(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); await q(RESET);
  owners = await scopeFor({ person: false, name: 'Owners' }); atlas = { ...owners, viaAssistant: true, readOnly: true, agentKey: 'a', agentName: null }; charvis = { ...owners, viaAssistant: true, readOnly: false, agentKey: 'c', agentName: 'Charvis' };
  s = await staffPage();
});
beforeEach(() => q(RESET));
after(async () => { await s.close(); await q(RESET); await pool.end(); });

test('Atlas puts one on with how it knows, Charvis gives its side, and neither can answer it', async () => {
  const r = await run(atlas, 'audit_add', GOOD); assert.equal(r.isError, false, r.content[0].text);
  assert.equal((await q("select count(*)::int as n from notifications where kind = 'check'")).rows[0].n, 1, 'something wrong tells the owners once');
  const list = (await run(charvis, 'audits')).structuredContent; assert.deepEqual([list.open.length, list.open[0].by, list.open[0].about], [1, 'Atlas', 'charvis']);
  assert.equal((await run(charvis, 'my_setup')).structuredContent.checksAboutYou, 1);
  assert.equal((await run(atlas, 'audit_side', { id: 1, side: 'I think so too' })).isError, true, 'it only adds');
  assert.equal((await run(charvis, 'audit_side', { id: 1, side: 'Right: I used the old file. I will read it again.' })).isError, false);
  assert.equal((await run(charvis, 'my_setup')).structuredContent.checksAboutYou, undefined);
  const row = (await q('select * from audit_checks')).rows[0]; assert.deepEqual([row.status, row.side_by], ['open', 'Charvis'], 'a side closes nothing');
  const { TOOLS } = await import('../lib/mcp/tools.js'); assert.ok(!TOOLS.some((t) => /audit_(answer|close|done)/.test(t.name)), 'no tool answers one');
});

test('nothing private, nothing without proof, nothing twice, and no flood', async () => {
  for (const bad of [{ evidence: 'It looks wrong' .slice(0, 5) }, { what: 'Wrong number for kim@home.com' }, { evidence: 'Rang 07700 900123 and it was not them' }, { suggest: 'Go to SE5 7LP and look' }, { evidence: 'See https://dampscan.co.uk/m/abc for it' }, { kind: 'nonsense' }, { about: 'kim' }])
    assert.equal((await run(atlas, 'audit_add', { ...GOOD, ...bad })).isError, true, JSON.stringify(bad));
  assert.equal((await q('select count(*)::int as n from todos')).rows[0].n, 0, 'a refusal is not put on the to-do list');
  assert.equal((await run(atlas, 'audit_add', GOOD)).structuredContent.added, true); assert.equal((await run(charvis, 'audit_add', { ...GOOD, what: GOOD.what.toUpperCase() })).structuredContent.added, false);
  for (let i = 0; i < 9; i += 1) assert.equal((await run(atlas, 'audit_add', { ...GOOD, kind: 'better', what: `Idea number ${i}` })).isError, false);
  assert.match((await run(atlas, 'audit_add', { ...GOOD, what: 'One too many' })).content[0].text, /10 in a day/);
  assert.equal((await run({ ...owners, isAdmin: false, personId: 9, businesses: ['dampscan'], levels: { dampscan: 'work' }, viaAssistant: true }, 'audits')).isError, true, 'a surveyor sees none of it');
});

test('a reply is read beside their email, first those nobody has marked, and reading it changes nothing', async () => {
  const id = (await q("insert into leads (site, stage, session_id, first_name, email, postcode) values ('ati-london', 'complete', gen_random_uuid(), 'Kim Jones', 'kim@home.com', 'SE3 0LP') returning id")).rows[0].id;
  const add = (status, mark, words) => q("insert into checked_replies (site, lead_id, to_email, subject, words, their_words, verdict, status, mark, by_name) values ('ati-london', $1, 'kim@home.com', 'Damp', $2, 'How much is it?', 'send', $3, $4, 'Charvis')", [id, words, status, mark]);
  await add('practice', null, 'It is £215. See https://atidampsurvey.co.uk/b/abcdefghij0123456789'); await add('practice', 'right', 'Marked already'); await add('dropped', null, 'Dropped');
  const before = JSON.stringify((await q('select * from checked_replies order by id')).rows), r = (await run(atlas, 'replies_to_check')).structuredContent;
  assert.deepEqual(r.replies.map((x) => x.ownerSaid), [null, 'right']); assert.deepEqual([r.replies[0].customer, r.replies[0].district, r.replies[0].theyWrote], ['Kim', 'SE3', 'How much is it?']);
  assert.match(r.replies[0].reply, /\[private link\]/); assert.doesNotMatch(JSON.stringify(r), /kim@home/);
  assert.equal(JSON.stringify((await q('select * from checked_replies order by id')).rows), before);
});

test('on the page: open one, say yes, then done, and put it back', skip, async () => {
  await run(atlas, 'audit_add', GOOD); await run(charvis, 'audit_side', { id: 1, side: 'Right, I used the old file.' }); await run(atlas, 'audit_add', { kind: 'fine', about: 'jarvis', what: 'Five of Jarvis\'s follow-ups read', evidence: 'Opened five cards: each matched what was logged.' });
  const { p } = s; await s.go('company.html?area=damp#checks', '[data-check="1"]'); assert.ok(await s.fits()); await s.shot('au-list');
  assert.equal(await p.locator('.sub-tab[aria-current]').innerText(), 'Checks');
  await p.click('[data-check="1"]'); await p.waitForSelector('#tl-pop[open]'); assert.match(await p.locator('#tl-pop').innerText(), /How they know[^]*the rules say £295[^]*Charvis\u2019s side[^]*old file/); await s.shot('au-open');
  await p.fill('#tl-pop .au-note', 'Please do'); await p.click('#tl-pop button:has-text("Yes, put it right")'); await p.waitForSelector('.tl-panel:has-text("Being put right") [data-check="1"]');
  let row = (await q('select status, answer, answered_by from audit_checks where id = 1')).rows[0]; assert.deepEqual([row.status, row.answer], ['yes', 'Please do']); assert.ok(row.answered_by);
  await p.click('[data-check="1"]'); await p.click('#tl-pop button:has-text("Done")'); await p.waitForSelector('summary:has-text("Answered (2)")'); await p.click('summary:has-text("Answered")'); await p.click('[data-check="1"]'); await p.click('#tl-pop button:has-text("Put back")');
  await p.waitForSelector('.tl-panel:has-text("For you to answer") [data-check="1"]'); row = (await q('select status from audit_checks where id = 1')).rows[0]; assert.equal(row.status, 'open');
  assert.match((await answerAudit(1, 'open', '', 'Scott')).error, /already/); assert.deepEqual(p.errors, []);
});
