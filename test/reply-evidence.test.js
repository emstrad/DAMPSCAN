/**
 * Whether a reply really read what the customer sent (lib/reply-evidence.js,
 * lib/page-numbers.js, the owner, 31 Dec 2026): pages checked against the
 * report on the card, what was only read by eye or not opened waiting for a
 * person, forwarded emails kept, and a second try after a Not right.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'evidence-secret-long-enough-xxxxxxxx', IP_SALT: 'evidence-salt-long-enough' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const real = await import('../lib/blob.js?real');
mock.module('../lib/blob.js', { namedExports: { ...real, blobConfigured: () => true, storeAttachment: async (name) => ({ ok: true, path: `leads/2026-12-31/${name.replace(/ /g, '-').replace(/(\.\w+)$/, '-uAoym7U7eiB0KPGRwL3BUxltNDG1oT$1')}` }) } });
const { numberPages } = await import('../lib/page-numbers.js');
const { evidence } = await import('../lib/reply-evidence.js');
const { reportsFor } = await import('../lib/customer-report.js');
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const { decide, replyState, replyBoard } = await import('../lib/replies.js');
const owners = async () => scopeFor({ person: false, name: 'Owners' });

/* Pages 1 and 2 print nothing; the rest run their number into the footer. Page 6 is a picture. */
const TEXT = Array.from({ length: 8 }, (_, i) => (i === 5 ? '' : i < 2 ? 'Cover' : `${i === 3 ? 'We found high readings and\nstains in the utility room.' : 'Nothing here'}\nPage ${i + 1}RICS Home Survey - Level 3`));
const REPORT = { name: 'Their survey.pdf', path: 'leads/r.pdf', pages: numberPages(TEXT).map((printed, i) => ({ page: i + 1, printed, text: TEXT[i], ...(TEXT[i] ? {} : { blank: true }) })) };
const file = (o = {}) => ({ name: 'Their survey.pdf', opened: true, shows: 'Damp in the utility room', ...o });
const run = (o, kept = [REPORT]) => { const c = evidence({ words: 'Thank you.', their_words: 'Survey attached.', files: [file()], ...o }, kept).checks; return { fix: c.filter((x) => x.level === 'fix').map((x) => x.say).join('|'), ask: c.filter((x) => x.level === 'ask').map((x) => x.say).join('|'), ok: c.filter((x) => x.ok).length }; };

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => {
  await pool.query('truncate checked_replies, customer_reports, claims, leads, jobs, todos, audit, notifications restart identity cascade');
  await pool.query(`update dot_controls set value = '{"live": false, "asking": {}}' where key = 'replies'`);
  await pool.query(`insert into leads (site, stage, first_name, email, postcode, session_id, survey_choice) values ('ati-london', 'complete', 'Kim', 'kim@x.com', 'SE3 7AA', gen_random_uuid(), '{"key": "full-house", "addOns": []}')`);
});
after(async () => { await pool.end(); });

test('page numbers: run into the footer, never a fraction or a mention, and only when the pages count along', () => {
  assert.deepEqual(numberPages(TEXT), [null, null, 3, 4, 5, null, 7, 8]);
  assert.deepEqual(numberPages(['Letter', 'Use a mist coat of 50/50 paint', 'See page 12', 'Photos on page 12', 'Bye', '']), [null, null, null, null, null, null]);
  assert.deepEqual(numberPages(['Damp noted\nPage 7 of 30']), [7], 'one page alone, said in full');
  assert.deepEqual(numberPages(['A\n12', 'B\n13', 'C\n14']), [12, 13, 14]);
  assert.deepEqual(numberPages(['A\n- 1 -', 'B\n- 2 -']), [1, 2]);
  assert.deepEqual(numberPages(['A\n3 / 5', 'B\nReading 9']), [null, null]);
  assert.deepEqual(numberPages(['Page 1', 'x', 'Page 1', 'y']), [null, null, null, null], 'two that disagree are neither');
});

test('a report kept before is put right as it is read', async () => {
  await pool.query('insert into customer_reports (lead_id, path, name, pages) values (1, $1, $2, $3::jsonb)', ['leads/r.pdf', 'r.pdf', JSON.stringify(TEXT.map((text, i) => ({ page: i + 1, printed: i === 1 ? 50 : null, text })))]);
  const [r] = await reportsFor({ kind: 'lead', id: 1 });
  assert.deepEqual(r.pages.map((p) => p.printed), [null, null, 3, 4, 5, null, 7, 8]); assert.equal(r.pages[5].blank, true);
});

test('a page is only right when the report says those words there', () => {
  const page = (p, quote, words = `Page ${p} notes damp.`) => run({ words, files: [file({ pages: [{ page: p, quote }] })] });
  assert.equal(page(4, 'high readings and stains').fix, ''); assert.equal(page(4, 'We found ... the utility room').ok, 1);
  assert.match(page(5, 'high readings and stains').fix, /Page 5 of Their survey.pdf does not say/);
  assert.match(page(44, 'high readings').fix, /has no page 44/);
  assert.match(page(4, 'damp').fix, /few words/);
  assert.match(page(6, 'something on it').ask, /no words we can check/);
  assert.match(run({ words: 'Page 4 notes damp.' }).fix, /Page 4 is in nothing you listed/);
  assert.match(run({ words: 'Page 4 notes damp.', their_words: 'Page 4 says damp' }).fix, /the page you mention/);
  assert.match(run({ words: 'The damp on page 4, which you mention, matters.', their_words: 'Page 4 says damp' }).ask, /Page 4 is from their email/);
});

test('every file is listed, opened and kept, or a person looks', () => {
  assert.match(run({ files: undefined }).fix, /List every file/);
  assert.match(run({ files: [] }).fix, /card also holds Their survey.pdf/);
  assert.match(run({ files: [] }, []).ask, /speaks of attachments/);
  assert.match(run({ files: [file({ opened: false, shows: 'Would not open' })] }).ask, /Not opened: Their survey.pdf \(Would not open\)/);
  const pic = [{ name: 'IMG_1665.png', path: 'leads/x/IMG_1665.png', pages: null }];
  assert.match(run({ files: [file({ name: 'IMG_1665.png' })] }, pic).ask, /Read by eye.*IMG_1665/);
  assert.equal(run({ files: [file({ name: 'IMG_1665.png', used: false })] }, pic).ask, '');
  assert.match(run({ files: [file({ name: 'IMG_1666.png' })] }, pic).ask, /Not kept on their card: IMG_1666/);
  assert.match(run({ files: [file({ name: 'Drains.docx', pages: [{ page: 2, quote: 'a crack in the pipe' }] })] }, []).fix, /Word file with no fixed pages/);
  assert.match(run().ask, /no words we can read on page 6/);
  for (const w of ['Could you send us your report?', 'Please forward the survey.']) assert.match(run({ words: w }).fix, /already sent their report/, w);
  for (const w of ['We send the report within 24 hours.', 'Please note we email your report.', 'We can send the report quickly.']) assert.equal(run({ words: w }).fix, '', w);
});

test('a forwarded email is kept on the card, and one that only says it is one is not', async () => {
  const was = globalThis.fetch;
  globalThis.fetch = async (u) => new Response(String(u).endsWith('good') ? 'From: Sam <s@x.com>\r\nSubject: Findings\r\n\r\nNo rising damp.' : 'just words');
  try {
    const out = await callTool({ ...(await owners()), viaAssistant: true }, { name: 'log_email', arguments: { enquiry: 'Kim SE3 7AA', direction: 'in', subject: 'Survey', body: 'Attached', sent_at: '2026-12-23T10:00:00Z',
      attachments: [{ download_url: 'https://files.example.com/good', name: 'FW Findings.eml' }, { download_url: 'https://files.example.com/bad', name: 'Other.eml' }] } });
    assert.match(out.content[0].text, /1 attachment kept.*Not kept: Other\.eml/);
  } finally { globalThis.fetch = was; }
  assert.match((await pool.query('select files from leads where id = 1')).rows[0].files[0], /FW-Findings.*\.eml$/);
});

test('practice shows the files, and is tried again only after a Not right, counting once', async () => {
  const ask = async (words, over = {}) => (await callTool({ ...(await owners()), viaAssistant: true, agentKey: 'a', agentName: 'Charvis' }, { name: 'check_reply', arguments: { enquiry: 'Kim SE3 7AA', to: ['kim@x.com'], subject: 'Re: Damp', words, their_words: 'Survey attached. How much is a full house survey', practice: true, files: [{ name: 'S.pdf', opened: false, shows: 'Would not open' }], ...over } })).structuredContent;
  await pool.query("insert into customer_facts (lead_id, part, key, status, what, place, source) select 1, 'finding', 'damp', 'said', 'Damp patches', r, 'email' from unnest(array['Kitchen', 'Hall', 'Bedroom']) r");
  await pool.query("insert into customer_facts (lead_id, part, key, value, source) values (1, 'home', 'bedrooms', '3', 'email')");
  const tap = async (b) => decide(await owners(), ['ati-london'], b, { owner: true }), GOOD = 'Hello Kim,\n\nOur Full House Damp Survey is £295 in total.\n\nTom';
  assert.equal((await ask(GOOD, { files: undefined })).verdict, 'fix');
  const one = await ask(GOOD); assert.equal(one.verdict, 'ask'); assert.match(one.why.join(), /Not opened: S\.pdf/);
  assert.match((await ask(GOOD)).next, /waiting to be marked/);
  await tap({ op: 'mark', id: one.id, kinds: ['files'], note: 'Open it' });
  const two = await ask(GOOD, { files: [{ name: 'S.pdf', opened: true, shows: 'Damp in the hall' }] }); assert.ok(two.id);
  const [r] = (await replyBoard(['ati-london'])).practice;
  assert.equal(r.files[0].opened, true); assert.deepEqual([r.before.length, r.before[0].note], [1, 'Open it']);
  await tap({ op: 'mark', id: two.id, right: true });
  const s = await replyState(); assert.deepEqual([s.marked, s.right], [1, 1]);
  assert.match((await ask(GOOD)).next, /already been practised/, 'not after a Right');
});
