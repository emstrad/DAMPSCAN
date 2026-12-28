/**
 * The free check on an estate agent's page (the owner, 28 Dec 2026), edge by edge: no tick from the buyer, no survey;
 * pasted words or a photo count; one of our own is opened, not checked; an owner sends every answer, never an
 * assistant; "no damp" is refused; something dangerous rings; a correction keeps what was said; two agents never hear
 * of each other; a late one warns once; and a clean-up never deletes what they sent.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'agent-checks-secret-long-enough-xxxxxxx', IP_SALT: 'agent-checks-salt-long' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const K = await import('../lib/agent-checks.js');
const A = await import('../lib/check-answers.js');
const S = await import('../lib/check-share.js');
const W = await import('../lib/working-days.js');
const { agentRows } = await import('../lib/agent-portal.js');
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const { signedFileOk, fileLink } = await import('../lib/report-file.js');

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => { await pool.query('truncate agent_checks, jobs, leads, estate_agents, todos, notifications, audit restart identity cascade'); });
after(async () => { await pool.end(); });

const agent = async (name = 'Harbour Homes') => (await pool.query(`insert into estate_agents (name, branch, site, phone, email, portal_token) values ($1, 'Woolwich', 'ati-london', '020 7946 0000', 'sam@harbour.example', $2) returning *`, [name, `tok_${name.replace(/\W/g, '')}_abcdefghijklmnop`])).rows[0];
const PATH = (n = 'survey.jpg') => `leads/2026-12-28/0a1b2c3d-1111-4222-8333-444455556666-${n}`;
const WORDS = 'E4 Main walls: high moisture readings to the rear wall, further investigation recommended (page 12).';
const FIVE = { says: 'High readings on the rear wall (page 12).', worry: 'check', missing: 'What is causing it.', ask: 'Has the gutter above been checked?', survey: true, why: 'The cause decides the cost.' };
const owners = async () => scopeFor({ person: false, name: 'Owners' });
const count = async (sql, p = []) => Number((await pool.query(sql, p)).rows[0].n);

test('working days: weekends and bank holidays skipped, five o\'clock in London', () => {
  assert.equal(W.addWorkingDays('2026-12-24', 1), '2026-12-29', 'Christmas, the weekend and the Boxing Day holiday');
  assert.equal(W.addWorkingDays('2027-03-25', 1), '2027-03-30', 'Good Friday to Easter Monday');
  assert.equal(K.dueAt(new Date('2026-07-03T16:30:00Z')).toISOString(), '2026-07-06T16:00:00.000Z', 'Friday to Monday, summer time');
  assert.equal(W.outreachDay('2026-12-30'), false); assert.equal(W.outreachDay('2027-01-04'), true);
});

test('the buyer has to agree, and there has to be something to read', async () => {
  const a = await agent();
  assert.equal((await K.sendCheck(a, { words: WORDS, agreed: false })).error, 'agree');
  assert.equal((await K.sendCheck(a, { words: 'damp', agreed: true })).error, 'nothing');
  assert.equal((await K.sendCheck(a, { paths: ['../../etc/passwd', 'leads/x.exe'], agreed: true })).error, 'nothing', 'only our own uploads');
  assert.equal(await count('select count(*) n from agent_checks'), 0, 'nothing half made');
  const ok = await K.sendCheck(a, { words: WORDS, address: '27 Charlton Lane', postcode: 'se7 8nq', agreed: true });
  assert.equal(ok.ok, true);
  const mine = await K.checksFor(a.id);
  assert.equal(mine[0].status, 'new'); assert.equal(mine[0].postcode, 'SE7 8NQ');
  assert.equal(await count(`select count(*) n from notifications where kind = 'agent_check'`), 1, 'the owners told');
  assert.equal((await K.sendCheck(a, { paths: [PATH()], agreed: true })).ok, true, 'a photo counts');
});

test('a scan or photo is flagged for a person to look at; our own report is opened, not checked', async () => {
  const a = await agent();
  await K.sendCheck(a, { paths: [PATH('page.jpg'), PATH('scan.pdf')], agreed: true }, { read: async () => ({ ok: false }) });
  const [c] = await A.checksList(['ati-london']);
  assert.deepEqual(c.unread, ['page.jpg', 'scan.pdf']);
  const id = c.id;
  await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, estate_agent_id, survey_price_pence, tax_bp, lead_bp, lead_earner, partner_a, partner_b, reserve_bp, fee_bp, fee_floor_pence, split_bp)
    values ('ati-london', 'completed', 'Dan', 'SE7 8NQ', $1, 29500, 2000, 0, 'scott', 'tom', 'ben', 0, 0, 0, 5000)`, [a.id]);
  const own = await K.sendCheck(a, { words: 'x'.repeat(30), paths: [PATH('ours.pdf')], postcode: 'SE7 8NQ', agreed: true }, { read: async () => ({ ok: true, stream: new Response('not a pdf').body }) });
  assert.equal(own.ok, true, 'unreadable is never called ours');
  const text = 'ATi Damp Survey. Damp Surveying Limited. Report for 27 Charlton Lane.';
  const stream = `BT /F1 12 Tf 40 700 Td (${text}) Tj ET`;
  const pdf = `%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj\n4 0 obj<</Length ${stream.length}>>stream\n${stream}\nendstream endobj\n5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>`;
  const before = await count('select count(*) n from agent_checks');
  const mine = await K.sendCheck(a, { paths: [PATH('ours.pdf')], postcode: 'SE7 8NQ', agreed: true }, { read: async () => ({ ok: true, stream: new Response(pdf).body }) });
  assert.deepEqual(mine, { own: true, job: 1 }, 'opened from the property\'s card');
  assert.equal(await count('select count(*) n from agent_checks'), before, 'and not kept as a check');
  assert.ok(id);
});

test('an owner sends each answer, never an assistant, with all five lines and never "no damp"', async () => {
  const a = await agent(), me = await owners();
  const { id } = await K.sendCheck(a, { words: WORDS, address: '27 Charlton Lane', agreed: true });
  const dot = { ...me, viaAssistant: true };
  const list = (await callTool(dot, { name: 'free_checks', arguments: { id } })).structuredContent;
  assert.equal(list.checks[0].words, WORDS);
  assert.equal((await callTool(dot, { name: 'draft_free_check', arguments: { id, ...FIVE } })).isError, false);
  assert.match((await A.sendAnswer(dot, id, FIVE)).error, /owner reads and sends/);
  assert.equal((await K.checksFor(a.id))[0].answer, null, 'a draft shows the agent nothing');
  for (const k of ['says', 'worry', 'missing', 'ask', 'why']) assert.ok((await A.sendAnswer(me, id, { ...FIVE, [k]: '' })).error, k);
  for (const w of ['There is no damp.', 'There\u2019s no damp here', 'The house is damp free']) assert.match((await A.sendAnswer(me, id, { ...FIVE, says: w })).error, /Never say there is no damp/);
  const out = await A.sendAnswer(me, id, FIVE);
  assert.equal(out.ok, true); assert.match(out.email.body, /\/a\/tok_/);
  assert.equal((await K.checksFor(a.id))[0].answer.says, FIVE.says);
  const tom = { ...me, isAdmin: false, personId: 9, levels: { 'ati-london': 'work' }, businesses: ['ati-london'] };
  assert.equal((await A.sendAnswer(tom, id, FIVE)).error, 'not_found', 'a surveyor cannot');
});

test('a correction keeps what was said, and something dangerous makes a to-do to ring', async () => {
  const a = await agent(), me = await owners();
  const { id } = await K.sendCheck(a, { words: WORDS, address: '27 Charlton Lane', agreed: true });
  await A.sendAnswer(me, id, FIVE);
  const fixed = await A.sendAnswer(me, id, { ...FIVE, says: 'It was the front wall (page 14).', worry: 'soon', urgent: 'Bare wiring in the cellar: call an electrician today.' });
  assert.equal(fixed.corrected, true);
  const c = (await K.checksFor(a.id))[0].answer;
  assert.equal(c.corrected, true); assert.equal(c.earlier[0].says, FIVE.says); assert.match(c.urgent, /electrician/);
  assert.match((await pool.query('select text from todos')).rows[0].text, /^Ring Harbour Homes on 020 7946 0000 now/);
  assert.equal(await count(`select count(*) n from audit where action = 'check_corrected'`), 1);
});

test('a clearer copy: asked on their page, sent back, and due afresh', async () => {
  const a = await agent(), b = await agent('Other Homes'), me = await owners();
  const { id } = await K.sendCheck(a, { paths: [PATH()], agreed: true });
  assert.ok((await A.askClearer(me, id, '')).error);
  assert.equal((await A.askClearer(me, id, 'Page 12 is blurred.')).ok, true);
  assert.equal((await K.checksFor(a.id))[0].need, 'Page 12 is blurred.');
  assert.equal((await K.addToCheck(b, id, { paths: [PATH()] })).error, 'not_found', 'only their own');
  assert.equal((await K.addToCheck(a, id, { paths: [PATH('better.jpg')] })).ok, true);
  const [c] = await A.checksList(['ati-london']);
  assert.equal(c.status, 'new'); assert.equal(c.files.length, 2); assert.equal(c.need, null);
});

test('the buyer\'s link: they send it themselves, then read the answer and nothing else', async () => {
  const a = await agent(), me = await owners();
  const l = await K.checkLink(a, { address: '27 Charlton Lane', postcode: 'SE7 8NQ' });
  assert.match(l.url, /^https:\/\/atidampsurvey\.co\.uk\/c\/[A-Za-z0-9_-]{20,40}$/);
  assert.equal((await K.checkLink(a, { address: '27 charlton lane', postcode: 'SE78NQ' })).url, l.url, 'the same house, the same link');
  assert.ok((await K.checkLink(a, { address: '', postcode: 'x' })).errors.address);
  const tok = l.url.split('/c/')[1];
  assert.equal((await S.shareSend(tok, { words: WORDS })).error, 'agree');
  assert.equal((await S.shareSend(tok, { words: WORDS, agreed: true })).ok, true);
  assert.equal((await S.shareSend(tok, { words: WORDS, agreed: true })).error, 'not_found', 'once');
  const id = (await K.checksFor(a.id))[0].id;
  assert.equal((await pool.query('select consent from agent_checks')).rows[0].consent, 'buyer');
  assert.equal((await S.shareView(tok)).answer, null);
  await A.sendAnswer(me, id, FIVE);
  const v = await S.shareView(tok);
  assert.equal(v.answer.says, FIVE.says); assert.match(v.book, /\?ag=/);
  assert.doesNotMatch(JSON.stringify(v), /SE7|sam@|7946 0000|leads\//, 'no file, postcode or agent contacts');
  await A.sendAnswer(me, id, { ...FIVE, survey: false });
  assert.equal((await S.shareView(tok)).book, null, 'no survey pushed when it isn\'t needed');
  assert.equal((await K.checkLink(a, { check: id })).answered, true);
  assert.equal((await S.stopShare(await agent('Other Homes'), id)).error, 'not_found');
  assert.equal((await S.stopShare(a, id)).ok, true); assert.equal(await S.shareView(tok), null);
});

test('two agents, the same survey: each their own, neither told; past ten in a month Tom rings, once', async () => {
  const a = await agent(), b = await agent('Other Homes');
  await K.sendCheck(a, { words: WORDS, postcode: 'SE7 8NQ', agreed: true }); await K.sendCheck(b, { words: WORDS, postcode: 'SE7 8NQ', agreed: true });
  assert.equal((await K.checksFor(a.id)).length, 1); assert.doesNotMatch(JSON.stringify(await K.checksFor(a.id)), /Other/);
  assert.equal((await A.checksList(['ati-london'])).every((c) => c.twin), true, 'the owners see it');
  for (let i = 0; i < 12; i += 1) assert.equal((await K.sendCheck(a, { words: WORDS, agreed: true })).ok, true, 'still answered');
  assert.equal(await count(`select count(*) n from todos where text like 'Ring Harbour Homes (Woolwich)%more than 10%'`), 1);
});

test('nearly due and not answered warns the owners once; the file is kept by the clean-up; a surveyor\'s link is signed', async () => {
  const a = await agent();
  const { id } = await K.sendCheck(a, { paths: [PATH()], agreed: true });
  assert.equal(await A.warnLate(new Date(Date.now())), 0);
  const due = (await pool.query('select due_at from agent_checks')).rows[0].due_at;
  assert.equal(await A.warnLate(new Date(due.getTime() - 3600000)), 1); assert.equal(await A.warnLate(due), 0, 'once');
  assert.match(await readFile(new URL('../lib/sweep.js', import.meta.url), 'utf8'), /unnest\(files\) from agent_checks/);
  const u = new URL(fileLink('https://x.example', id, 0)).searchParams;
  assert.equal(signedFileOk(u.get('check'), u.get('i'), u.get('exp'), u.get('sig')), true);
  assert.equal(signedFileOk(u.get('check'), '1', u.get('exp'), u.get('sig')), false);
});

test('a survey stays on their page for good', async () => {
  const a = await agent();
  await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, estate_agent_id, survey_price_pence, date_set, job_date, created_at, tax_bp, lead_bp, lead_earner, partner_a, partner_b, reserve_bp, fee_bp, fee_floor_pence, split_bp)
    values ('ati-london', 'completed', 'Dan', 'SE7 8NQ', $1, 29500, true, current_date - 900, now() - interval '900 days', 2000, 0, 'scott', 'tom', 'ben', 0, 0, 0, 5000)`, [a.id]);
  assert.equal((await agentRows(a.id, 'ati-london')).jobs.length, 1);
});
