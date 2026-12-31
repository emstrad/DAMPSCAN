/**
 * Dot answering customers itself (the owner, 21 Dec 2026): every attachment they email kept on their card, the
 * survey Dot judges right kept on the enquiry, our past replies with what each led to, and the brand's own HTML email.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'mcp-replies-secret-long-enough-xxxxxxxx';
process.env.IP_SALT = 'mcp-replies-salt-long-enough';
delete process.env.NTFY_TOPIC;

const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', {
  namedExports: {
    sql: () => { throw new Error('not used'); },
    query: async (t, p = []) => (await pool.query(t, p)).rows,
    queryOne: async (t, p = []) => { const { rows } = await pool.query(t, p); return rows[0] || null; },
    ping: async () => true
  }
});
let stored = 0;
const realBlob = { ...(await import('../lib/blob.js')) };
mock.module('../lib/blob.js', { namedExports: {
  ...realBlob, storeAttachment: async (name) => { stored += 1; return { ok: true, path: `leads/2026-12-21/${stored}-${name}` }; }
} });

const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const { safeUrl } = await import('../lib/mail-attach.js');
const { brandedEmail } = await import('../lib/email-html.js');
const SCHEMA = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const owners = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true });
const call = async (scope, name, args = {}) => callTool(scope, { name, arguments: args });
const RESET = 'truncate leads, jobs, audit, todos, notifications restart identity cascade';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const PDF = Buffer.from('%PDF-1.4\n% test');
const realFetch = globalThis.fetch;

before(async () => { await pool.query(SCHEMA); });
beforeEach(async () => { await pool.query(RESET); stored = 0; });
after(async () => { globalThis.fetch = realFetch; await pool.query(RESET); await pool.end(); });

const kim = () => pool.query(`insert into leads (site, first_name, email, postcode, stage, session_id, phone) values ('dampscan', 'Kim Lane', 'kim@home.com', 'ME19 4AA', 'complete', gen_random_uuid(), '07700900111') returning id`);

test('a link Dot gives is fetched only from a public https host', () => {
  for (const bad of ['http://files.example.com/a', 'https://localhost/a', 'https://127.0.0.1/a', 'https://10.0.0.4/a', 'https://192.168.1.2/a', 'https://172.20.0.1/a', 'https://[::1]/a', 'https://169.254.169.254/latest', 'https://metadata.internal/a', 'nonsense']) assert.equal(safeUrl(bad), null, bad);
  assert.ok(safeUrl('https://files.oaiusercontent.com/file-abc?sig=1'));
});

test('every attachment they email is kept on their card; a bad one is said back and never stops the rest', async () => {
  const me = await owners();
  await kim();
  globalThis.fetch = async (u) => {
    const s = String(u);
    if (s.includes('photo')) return new Response(JPEG);
    if (s.includes('plan')) return new Response(PDF);
    if (s.includes('virus')) return new Response(Buffer.from('MZ not a photo'));
    return new Response('gone', { status: 404 });
  };
  const r = await call(me, 'log_email', { enquiry: 'kim@home.com', direction: 'in', subject: 'Damp in the back bedroom', body: 'Photos attached.', sent_at: '2026-12-21T09:00:00Z',
    attachments: [{ download_url: 'https://files.example.com/photo1', name: 'IMG_001.JPG' }, { download_url: 'https://files.example.com/plan', name: 'floor plan.pdf' },
      { download_url: 'https://files.example.com/virus', name: 'photo.exe' }, { download_url: 'http://files.example.com/photo2', name: 'x.jpg' }] });
  assert.equal(r.isError, false);
  const said = r.structuredContent.said;
  assert.match(said, /2 attachments kept/);
  assert.match(said, /photo\.exe \(not a photo, PDF, Word document or email\)/);
  assert.match(said, /x\.jpg \(not a safe https link\)/);
  const files = (await pool.query('select files from leads')).rows[0].files;
  assert.deepEqual(files.map((f) => f.replace(/^leads\/2026-12-21\/\d+-/, '')), ['IMG_001.jpg', 'floor plan.pdf'], 'named by what they are, kept under leads/');
});

test('the survey Dot suggests is kept on the enquiry, priced from the one list, with why', async () => {
  const me = await owners();
  await kim();
  await call(me, 'save_reading', { enquiry: 'kim@home.com', findings: [{ kind: 'timber', status: 'found', what: 'Wet rot', place: 'kitchen', hidden: true, source: 'call' }, ...['hall', 'bay'].map((place) => ({ kind: 'damp', status: 'said', what: 'Damp', place, source: 'email' }))],
    home: [{ fact: 'bedrooms', value: 3, source: 'email' }, { fact: 'wooden_floor', value: true, source: 'email' }] });
  const r = (await call(me, 'suggest_survey', { enquiry: 'kim@home.com', why: 'Their old report found wet rot under the kitchen floor.' })).structuredContent;
  assert.equal(r.ok, true);
  assert.equal(r.survey.price, 445);
  assert.deepEqual(r.offers.map((o) => [o.key, o.price]), [['camera', 85]], 'offered, never added for them');
  const lead = (await pool.query('select survey_choice, sched_log from leads')).rows[0];
  assert.equal(lead.survey_choice.suggested, true);
  assert.equal(lead.survey_choice.key, 'dt-full-house');
  assert.match(lead.sched_log.at(-1).note, /Suggested Full house damp and timber survey \(£445\): Their old report.*their choice: underfloor camera check \(£85\)/);
  await pool.query(`update leads set survey_choice = '{"key":"localised","name":"Localised damp survey","price":215}'`);
  const own = (await call(me, 'suggest_survey', { enquiry: 'kim@home.com' })).structuredContent;
  assert.equal(own.kept, false); assert.match(own.said, /ask Scott or Tom first/);
  assert.equal((await pool.query('select survey_choice from leads')).rows[0].survey_choice.key, 'localised', 'what they picked online stays');
});

test('our past replies come with what each customer then did', async () => {
  const me = await owners();
  const out = (subject, body) => JSON.stringify([{ at: '2026-12-01T10:00:00Z', how: 'email', dir: 'out', subject, body }]);
  const a = (await kim()).rows[0].id;
  await pool.query('update leads set sched_log = $2::jsonb where id = $1', [a, out('Your survey', 'A full house survey is £295. Tom is free Tuesday at 10.')]);
  await pool.query(`insert into jobs (site, customer_name, customer_postcode, lead_id, date_set, job_date, status, surveyor, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('dampscan', 'Kim Lane', 'ME19 4AA', $1, true, '2026-12-10', 'booked', 'ben', 2000, 1500, 'scott', 'tom', 'ben')`, [a]);
  await pool.query(`insert into leads (site, first_name, email, postcode, stage, session_id, sched_log) values ('dampscan', 'Jo', 'jo@x.com', 'ME20 6AA', 'complete', gen_random_uuid(), $1::jsonb)`, [out('Hello', 'Thanks for getting in touch.')]);
  const r = (await call(me, 'reply_examples', { site: 'dampscan' })).structuredContent;
  assert.deepEqual(r.examples.map((e) => [e.first, e.then]).sort(), [['Jo', 'not booked'], ['Kim', 'booked']]);
  assert.deepEqual(r.sample, { replies: 2, booked: 1, rate: 50 });
  assert.deepEqual((await call(me, 'reply_examples', { outcome: 'booked' })).structuredContent.examples.map((e) => e.first), ['Kim']);
});

test('the brand\'s own HTML email: its name and colours, the words escaped, never another brand', () => {
  const e = brandedEmail({ site: 'bh', subject: 'Your survey', words: 'Hello Kim,\n\nThe <b>survey</b> is £295.\n\n- Tuesday 10am\n- Wednesday 2pm', button: { label: 'Book', url: 'https://bhdampsurvey.co.uk/m/abc' } });
  assert.match(e.html, /BH Damp Survey/);
  assert.match(e.html, /#1d5a3a/, 'BH green from its palette');
  assert.match(e.html, /&lt;b&gt;survey&lt;\/b&gt;/, 'escaped');
  assert.match(e.html, /<li[^>]*>Tuesday 10am<\/li>/);
  assert.ok(!/DampScan|ATi/.test(e.html + e.text), 'names no other brand');
  assert.match(e.text, /Book: https:\/\/bhdampsurvey\.co\.uk\/m\/abc/);
  assert.match(brandedEmail({ site: 'dampscan', words: 'x', button: { url: 'http://x.com' } }).error, /https/);
  assert.match(brandedEmail({ site: 'dampscan', words: 'Hi' }).html, /#0c1a2b/);
  assert.match(brandedEmail({ site: 'nope', words: 'x' }).error, /brand/);
});

test('a voicemail from a stranger is a card in New to ring back today, with no postcode; the same number again is one card', async () => {
  const me = await owners();
  const r = await call(me, 'add_enquiry', { site: 'bh', name: 'Caller 0222', phone: '07700 900222', how: 'voicemail', said: 'Damp in the hall, please ring.' });
  assert.equal(r.isError, false, JSON.stringify(r.structuredContent));
  const row = async () => (await pool.query(`select sched_stage, next_contact_on = (now() at time zone 'Europe/London')::date as today, next_contact_why, sched_log from leads`)).rows;
  const [a] = await row();
  assert.deepEqual([a.sched_stage, a.today, a.next_contact_why], ['new', true, 'Ring them back']);
  assert.match(a.sched_log[0].note, /nobody answered, and left a voicemail: Damp in the hall/);
  await call(me, 'add_enquiry', { site: 'bh', name: 'Caller 0222', phone: '+447700900222', how: 'voicemail', said: 'Me again.' });
  const all = await row();
  assert.equal(all.length, 1);
  assert.match(all[0].sched_log.at(-1).note, /rang again, nobody answered: Me again/);
  assert.equal((await call(me, 'add_enquiry', { site: 'bh', name: 'Al', phone: '07700900333', how: 'call' })).isError, true, 'a call we answered still wants the postcode');
});
