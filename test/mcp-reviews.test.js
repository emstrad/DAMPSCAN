/**
 * Reviews for Dot (the owner, 21 Dec 2026): every paid and reported customer asked once, the same way (never only
 * the happy ones), every Google review answered once, and stars per surveyor.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'mcp-reviews-secret-long-enough-xxxxxxxx';
process.env.IP_SALT = 'mcp-reviews-salt-long-enough';
process.env.GOOGLE_MAPS_API_KEY = 'test-key';
process.env.GOOGLE_PLACE_ID_DAMPSCAN = 'place-1';
process.env.REVIEW_URL_DAMPSCAN = 'https://g.page/r/dampscan/review';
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

const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const { setControls } = await import('../lib/dot-controls.js');
const SCHEMA = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const owners = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true });
const call = async (scope, name, args = {}) => callTool(scope, { name, arguments: args });
const RESET = `truncate jobs, leads, job_ratings, review_replies, audit, todos, notifications restart identity cascade;
  update dot_controls set value = '{"on": false}' where key = 'review_asks'`;
const realFetch = globalThis.fetch;
const job = async (name, extra = '') => Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, customer_email, surveyor, tax_bp, lead_bp, lead_earner, partner_a, partner_b, survey_price_pence, job_date, date_set ${extra ? ', ' + extra.split('=')[0] : ''})
  values ('dampscan', 'paid', $1, 'ME19 4AA', 'x@y.com', 'ben', 2000, 1500, 'scott', 'tom', 'ben', 29500, current_date - 10, true ${extra ? ', ' + extra.split('=')[1] : ''}) returning id`, [name])).rows[0].id);

before(async () => { await pool.query(SCHEMA); });
beforeEach(async () => { await pool.query(RESET); });
after(async () => { globalThis.fetch = realFetch; await pool.query(RESET); await pool.end(); });

test('every paid and reported customer is asked once, whatever they rated us', async () => {
  const me = await owners();
  const happy = await job('Kim Lane');
  const unhappy = await job('Jo Hart');
  await job('Al Wren');
  await pool.query(`update jobs set paid_at = now() - interval '2 days', survey_sent_at = now() - interval '3 days' where customer_name in ('Kim Lane', 'Jo Hart')`);
  await pool.query(`update jobs set paid_at = now() where customer_name = 'Al Wren'`);
  await pool.query('insert into job_ratings (job_id, stars) values ($1, 5), ($2, 1)', [happy, unhappy]);
  /* Off until the owners say so in Settings: nobody listed, nothing noted, and no assistant can switch it on. */
  const off = (await call(me, 'reviews_to_ask')).structuredContent;
  assert.deepEqual([off.on, off.toAsk], [false, []]);
  assert.match((await call(me, 'review_asked', { ref: `job:${happy}` })).structuredContent.error, /is off/);
  assert.match((await setControls({ reviewAsks: true }, 'Dot', { safeOnly: true })).error, /Only the owners/);
  assert.equal((await setControls({ reviewAsks: true }, 'Scott')).reviewAsks, true);
  assert.equal((await setControls({ caps: { agents: 2 } }, 'Scott')).reviewAsks, true, 'saving a limit leaves it as it was');
  const list = (await call(me, 'reviews_to_ask')).structuredContent;
  assert.deepEqual(list.toAsk.map((r) => r.first).sort(), ['Jo', 'Kim'], 'the one-star customer too; not one with no report yet');
  assert.equal(list.toAsk[0].reviewLink, 'https://g.page/r/dampscan/review');
  assert.equal((await call(me, 'review_asked', { ref: `job:${happy}`, how: 'email' })).isError, false);
  assert.match((await call(me, 'review_asked', { ref: `job:${happy}` })).structuredContent.said, /already asked/);
  assert.deepEqual((await call(me, 'reviews_to_ask')).structuredContent.toAsk.map((r) => r.first), ['Jo']);
  const log = (await pool.query('select sched_log from jobs where id = $1', [happy])).rows[0].sched_log;
  assert.match(log.at(-1).note, /Asked for a Google review by email/);
});

test('every Google review shows whether we answered it; stars per surveyor', async () => {
  const me = await owners();
  globalThis.fetch = async () => new Response(JSON.stringify({ displayName: { text: 'DampScan' }, rating: 4.8, userRatingCount: 30, reviews: [
    { rating: 5, text: { text: 'Ben was brilliant and thorough.' }, authorAttribution: { displayName: 'Sam P' }, publishTime: '2026-12-01T10:00:00Z' },
    { rating: 2, text: { text: 'Report took a while.' }, authorAttribution: { displayName: 'Lee K' }, publishTime: '2026-12-05T10:00:00Z' }] }));
  const g = (await call(me, 'google_reviews', { brand: 'dampscan' })).structuredContent;
  assert.equal(g.reviews.length, 2, 'every review, even under the website\'s minimum');
  assert.ok(g.reviews.every((r) => !r.answered));
  const lee = g.reviews.find((r) => r.author === 'Lee K');
  assert.equal((await call(me, 'review_replied', { brand: 'dampscan', author: 'Lee K', posted_at: lee.at, stars: 2, reply: 'Thank you Lee, sorry for the wait. We have sped this up.' })).isError, false);
  const again = (await call(me, 'google_reviews', { brand: 'dampscan' })).structuredContent.reviews.find((r) => r.author === 'Lee K');
  assert.equal(again.answered, true);
  assert.match(again.ourReply, /sped this up/);
  const j = await job('Kim Lane');
  await pool.query('insert into job_ratings (job_id, stars) values ($1, 3)', [j]);
  const ben = (await call(me, 'ratings_by_surveyor', { brand: 'dampscan' })).structuredContent.surveyors.find((s) => s.surveyor === 'ben');
  assert.deepEqual([ben.ratings, ben.average, ben.low, ben.googleMentions, ben.googleAverage], [1, 3, 1, 1, 5]);
});
