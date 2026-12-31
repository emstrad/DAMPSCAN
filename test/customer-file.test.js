/**
 * One file per customer, read once (lib/customer-file.js, the owner, 31 Dec 2026): what they sent opened as words,
 * pictures and a link, what it says kept with every page checked, and the survey worked out from it.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { Writable } from 'node:stream';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'customer-file-secret-long-enough-xxxxxxxx';
process.env.IP_SALT = 'customer-file-salt-long-enough';
delete process.env.NTFY_TOPIC;
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows,
  queryOne: async (t, p = []) => { const { rows } = await pool.query(t, p); return rows[0] || null; }, ping: async () => true } });

const { createCanvas, PDFDocument } = await import('@napi-rs/canvas');
const jpeg = (() => { const c = createCanvas(1600, 900), x = c.getContext('2d'); x.fillStyle = '#7a4a22'; x.fillRect(0, 0, 1600, 900); return c.toBuffer('image/jpeg'); })();
const pdf = (() => { const d = new PDFDocument(); for (const t of [['Survey of 1 Test Road', 'Page 1'], ['High readings in the utility room and WC', 'Page 2'], ['Three bedrooms. Floor vents part blocked', 'Page 3']]) { const x = d.beginPage(600, 800); x.font = '20px sans-serif'; x.fillText(t[0], 40, 80); x.fillText(t[1], 40, 760); d.endPage(); } return d.close(); })();
const store = {};
const realBlob = { ...(await import('../lib/blob.js')) };
mock.module('../lib/blob.js', { namedExports: { ...realBlob, readAttachment: async (p) => (store[p] ? { ok: true, stream: new Response(store[p]).body, contentType: 'application/pdf', size: store[p].length } : { ok: false, reason: 'not_found' }) } });

const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const { mergeDuplicates } = await import('../lib/merge-dupes.js');
const { pathLink, pathSignedOk } = await import('../lib/report-file.js');
const admin = (await import('../api/admin/[action].js')).default;
const SCHEMA = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const RESET = 'truncate leads, jobs, audit, todos, notifications, customer_facts, file_reads, customer_reports restart identity cascade';
let me;
const call = async (name, args = {}, scope = me) => callTool(scope, { name, arguments: args });
const data = async (...a) => (await call(...a)).structuredContent;
before(async () => { await pool.query(SCHEMA); me = { ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true }; });
beforeEach(async () => { await pool.query(RESET); for (const k of Object.keys(store)) delete store[k]; });
after(async () => { await pool.query(RESET); await pool.end(); });

const REPORT = 'leads/2026-12-31/0b0c2f0e-1111-4222-8333-444455556666-old-survey.pdf', PHOTO = 'leads/2026-12-31/0b0c2f0e-1111-4222-8333-444455556667-wall.jpg';
const kim = async (files = [REPORT, PHOTO], more = {}) => {
  store[REPORT] = pdf; store[PHOTO] = jpeg;
  return Number((await pool.query(`insert into leads (site, first_name, email, postcode, stage, session_id, files) values ('ati-london', 'Kim', $2, $3, 'complete', gen_random_uuid(), $1) returning id`, [files, more.email || 'kim@home.com', more.postcode || 'SE5 7LP'])).rows[0].id);
};
const wet = (place, more = {}) => ({ kind: 'damp', status: 'found', what: 'High readings', place, source: 'report', file: 'old-survey.pdf', page: 2, quote: 'High readings in the utility room and WC', ...more });
const READ = [{ name: 'old-survey.pdf', outcome: 'read', postcode: 'SE5 7LP' }, { name: 'wall.jpg', outcome: 'read' }];

test('what is unread is listed, and a file opens as words, pictures and a link to the whole of it', async () => {
  const id = await kim();
  const w = (await data('customer_files')).waiting;
  assert.deepEqual([w.length, w[0].ref, w[0].files], [1, `lead:${id}`, ['old-survey.pdf', 'wall.jpg']]);
  const words = await data('customer_files', { ref: `lead:${id}`, file: 'old-survey.pdf' });
  assert.equal(words.totalPages, 3); assert.match(words.pages[1].text, /High readings/); assert.match(words.link, /sig=/);
  assert.equal((await pool.query('select 1 from customer_reports')).rowCount, 1, 'the words are kept, once');
  const seen = await call('customer_files', { ref: `lead:${id}`, file: 'old-survey.pdf', pictures: [2, 9] });
  const pics = seen.content.filter((c) => c.type === 'image');
  assert.equal(pics.length, 1); assert.equal(pics[0].mimeType, 'image/jpeg'); assert.ok(pics[0].data.length > 2000);
  assert.match(seen.structuredContent.pictures[1].error, /no page 9/);
  assert.equal((await call('customer_files', { ref: `lead:${id}`, file: 'wall.jpg' })).content.filter((c) => c.type === 'image').length, 1);
  assert.deepEqual((await data('customer_files', { ref: `lead:${id}` })).files.map((f) => f.name), ['old-survey.pdf', 'wall.jpg'], 'never listed twice');
});

test('two photos with one name are told apart, so each can be read', async () => {
  const id = await kim([PHOTO, PHOTO.replace('6667', '6668')]);
  assert.deepEqual((await data('customer_files', { ref: `lead:${id}` })).files.map((f) => f.name), ['wall.jpg', 'wall (2).jpg']);
  await data('save_reading', { ref: `lead:${id}`, reads: [{ name: 'wall.jpg', outcome: 'read' }, { name: 'wall (2).jpg', outcome: 'same' }] });
  assert.equal((await data('customer_files')).waiting.length, 0);
});

test('a page that does not say it keeps nothing at all', async () => {
  const id = await kim();
  const bad = await data('save_reading', { ref: `lead:${id}`, reads: READ, findings: [wet('utility room'), wet('loft', { quote: 'Damp in the loft' })] });
  assert.equal(bad.ok, false); assert.match(bad.error, /does not say "Damp in the loft"/);
  assert.equal((await pool.query('select 1 from customer_facts')).rowCount + (await pool.query('select 1 from file_reads')).rowCount, 0);
  assert.match((await data('save_reading', { ref: `lead:${id}`, findings: [{ kind: 'damp', status: 'found', what: 'Wet', place: 'x', source: 'report', file: 'nope.pdf' }] })).error, /Name the file/);
});

test('the survey waits for every file, then comes from what was found, whatever was picked', async () => {
  const id = await kim(), ref = `lead:${id}`;
  assert.match((await data('suggest_survey', { ref })).said, /nothing has been read/);
  const part = await data('save_reading', { ref, reads: [{ name: 'old-survey.pdf', outcome: 'part', read_to: 2 }], findings: [wet('utility room')] });
  assert.equal(part.survey.state, 'wait'); assert.match(part.said, /2 of 3 pages read/);
  const done = await data('save_reading', { ref, reads: READ, findings: [wet('utility room'), wet('WC'), { kind: 'damp', status: 'said', what: 'Musty', place: 'hall', source: 'email' }, { kind: 'air', status: 'found', what: 'Vents part blocked', source: 'report', file: 'old-survey.pdf', page: 3, quote: 'Floor vents part blocked' }],
    home: [{ fact: 'bedrooms', value: 3, source: 'report', file: 'old-survey.pdf', page: 3, quote: 'Three bedrooms' }, { fact: 'buying', value: true, source: 'email' }] });
  assert.equal(done.survey.state, 'survey', done.said);
  assert.equal((await pool.query('select 1 from customer_facts where gone_at is null and place = \'utility room\'')).rowCount, 1, 'read again, not kept twice');
  const s = await data('suggest_survey', { ref, service: 'damp', size: 'localised' });
  assert.match(s.said, /Full house damp and timber survey \(£445\)/); assert.match(s.said, /what was found decides/);
  assert.equal((await pool.query('select survey_choice from leads')).rows[0].survey_choice.key, 'dt-full-house');
  const file = await data('customer_file', { ref });
  assert.equal(file.findings.find((f) => f.place === 'WC').checked, true); assert.equal(file.home.bedrooms.page, 3);
});

test('a report for another address, and a report and a customer who disagree, stop for a person or a question', async () => {
  const id = await kim([REPORT]), ref = `lead:${id}`;
  const away = await data('save_reading', { ref, reads: [{ ...READ[0], postcode: 'BR6 0AA' }], findings: [wet('utility room')] });
  assert.equal(away.survey.state, 'person'); assert.match(away.said, /BR6 0AA/);
  await data('save_reading', { ref, reads: [READ[0]], findings: [wet('utility room'), wet('WC'), wet('hall')],
    home: [{ fact: 'bedrooms', value: 3, source: 'report', file: 'old-survey.pdf', page: 3, quote: 'Three bedrooms' }, { fact: 'bedrooms', value: 5, source: 'email' }] });
  assert.match((await data('customer_file', { ref })).survey.ask[0], /3 bedrooms or 5/);
  assert.equal((await data('suggest_survey', { ref })).kept, false);
});

test('a second form keeps both lots of files, and the reading goes with them; a booked customer keeps the same file', async () => {
  const first = await kim([REPORT]);
  await data('save_reading', { ref: `lead:${first}`, reads: [READ[0]], findings: [wet('utility room')] });
  const second = await kim([PHOTO]);
  await mergeDuplicates(second);
  const f = await data('customer_file', { ref: `lead:${second}` });
  assert.deepEqual(f.files.map((x) => [x.name, x.state]), [['old-survey.pdf', 'read'], ['wall.jpg', 'waiting']]);
  assert.equal(f.findings.length, 1);
  const job = (await pool.query(`insert into jobs (site, status, lead_id, customer_name, customer_postcode, job_date, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, tax_bp, lead_bp, lead_earner, partner_a, partner_b) values ('ati-london', 'booked', $1, 'Kim', 'SE5 7LP', current_date + 5, 'full-house', 29500, 'ben', 0, 2000, 0, 'tom', 'scott', 'tom') returning id`, [second])).rows[0].id;
  assert.equal((await data('customer_file', { ref: `job:${job}` })).findings.length, 1);
});

test('the link opens only the file it was made for, for a day; a surveyor cannot open what customers send', async () => {
  await kim();
  const u = new URL(pathLink('https://x.test', REPORT));
  assert.equal(pathSignedOk(PHOTO, u.searchParams.get('exp'), u.searchParams.get('sig')), false);
  assert.equal(pathSignedOk(REPORT, '1000', u.searchParams.get('sig')), false);
  /* Through the real front door, with nobody signed in. */
  const get = (url) => new Promise((done, bad) => {
    const parts = [], res = new Writable({ write(c, e, next) { parts.push(Buffer.from(c)); next(); } });
    Object.assign(res, { headers: {}, setHeader(k, v) { this.headers[k] = v; }, getHeader(k) { return this.headers[k]; } });
    res.on('finish', () => done({ status: res.statusCode, body: Buffer.concat(parts) }));
    admin({ method: 'GET', url, query: { action: 'attachment' }, headers: { host: 'x.test' } }, res).catch(bad);
  });
  const good = await get(`${u.pathname}${u.search}`);
  assert.equal(good.status, 200); assert.equal(good.body.subarray(0, 5).toString(), '%PDF-');
  assert.notEqual((await get(`${u.pathname}${u.search.replace('old-survey', 'other')}`)).status, 200);
  assert.equal((await get(`${u.pathname}?path=${encodeURIComponent(REPORT)}`)).status, 401);
  const worker = { personId: 9, name: 'Ronnie', isAdmin: false, businesses: ['ati-london'], levels: { 'ati-london': 'work' }, viaAssistant: true };
  assert.equal((await call('customer_files', { ref: 'lead:1' }, worker)).isError, true);
  assert.deepEqual(((await call('customer_files', {}, worker)).structuredContent || {}).waiting || [], []);
});
