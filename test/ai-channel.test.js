/**
 * AI assistants as their own channel (the owner, 19 Dec 2026): ChatGPT, Gemini, Perplexity, Copilot,
 * Claude and Google's AI answers (googsrc=ai), never an ad, the one-off backfill of past visits, and the
 * Monday briefing's line.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const { channelFor, aiToolFor } = await import('../lib/attribution.js');
const { aiVisits } = await import('../lib/ai-visits.js');
const { weekPush } = await import('../lib/company-week.js');
const SCHEMA = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');

before(async () => { await pool.query(SCHEMA); });
beforeEach(async () => { await pool.query('truncate jobs, leads, events restart identity cascade'); });
after(async () => { await pool.end(); });

test('AI assistants read as ai, each named', () => {
  const cases = [
    [{ utm: { utm_source: 'chatgpt.com' } }, 'ChatGPT'],
    [{ referrer: 'https://chatgpt.com/' }, 'ChatGPT'],
    [{ referrer: 'https://chat.openai.com/c/1' }, 'ChatGPT'],
    [{ referrer: 'https://gemini.google.com/app' }, 'Gemini'],
    [{ referrer: 'https://www.perplexity.ai/search?q=x' }, 'Perplexity'],
    [{ referrer: 'https://copilot.microsoft.com/' }, 'Copilot'],
    [{ referrer: 'https://claude.ai/' }, 'Claude'],
    [{ referrer: 'https://www.google.com/', landingPage: '/damp-survey/woolwich?googsrc=ai-uk' }, 'Google AI Mode']
  ];
  for (const [v, name] of cases) {
    assert.equal(channelFor(v), 'ai', JSON.stringify(v));
    assert.equal(aiToolFor(v), name, JSON.stringify(v));
  }
});

test('search, webmail and ads keep their channel', () => {
  assert.equal(channelFor({ referrer: 'https://www.google.com/' }), 'organic');
  assert.equal(channelFor({ referrer: 'https://www.google.com/', landingPage: '/?gclid=1' }), 'organic');
  assert.equal(channelFor({ referrer: 'https://mail.google.com/' }), 'email');
  assert.equal(channelFor({ utm: { gclid: 'x', utm_source: 'chatgpt.com' } }), 'paid');
  assert.equal(channelFor({ utm: { utm_medium: 'cpc' }, referrer: 'https://gemini.google.com/' }), 'paid');
  assert.equal(channelFor({ referrer: 'https://notchatgpt.example.com/' }), 'referral');
  assert.equal(aiToolFor({ referrer: 'https://www.bing.com/' }), null);
});

async function visit(channel, { referrer = null, utm = {}, landing = '/', lead = false, booked = false, site = 'ati-london', at = 'now()' } = {}) {
  const sid = randomUUID();
  await pool.query(`insert into events (session_id, type, channel, referrer, utm, landing_page, site, created_at) values ($1, 'page_view', $2, $3, $4, $5, $6, ${at})`,
    [sid, channel, referrer, JSON.stringify(utm), landing, site]);
  if (!lead) return;
  const id = (await pool.query(`insert into leads (session_id, stage, site, first_name, email, postcode, source_path) values ($1, 'complete', $2, 'Kim', $3, 'SE18 3AB', '/') returning id`,
    [sid, site, `${sid}@example.com`])).rows[0].id;
  if (booked) await pool.query(`insert into jobs (site, status, customer_name, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date, job_time, lead_id, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
      values ($1, 'booked', 'Kim Lee', 'full-house', 29500, 'tom', 10000, true, current_date + 3, '10:00', $2, 2000, 1500, 'scott', 'tom', 'ben')`, [site, id]);
}

test('the backfill moves past AI visits once, leaving ads and search alone', async () => {
  await visit('referral', { utm: { utm_source: 'chatgpt.com' } });
  await visit('organic', { referrer: 'https://gemini.google.com/' });
  await visit('organic', { referrer: 'https://www.google.com/', landing: '/?googsrc=ai-uk' });
  await visit('paid', { referrer: 'https://chatgpt.com/', utm: { gclid: 'x' } });
  await visit('organic', { referrer: 'https://www.google.com/' });
  await visit('email', { referrer: 'https://mail.google.com/' });
  await pool.query("delete from cron_beats where name = 'ai_channel_2026_12_19'");
  await pool.query(SCHEMA);
  const rows = (await pool.query('select channel, count(*)::int n from events group by 1 order by 1')).rows;
  assert.deepEqual(rows, [{ channel: 'ai', n: 3 }, { channel: 'email', n: 1 }, { channel: 'organic', n: 1 }, { channel: 'paid', n: 1 }]);
  await visit('referral', { utm: { utm_source: 'chatgpt.com' } });
  await pool.query(SCHEMA);
  assert.equal((await pool.query("select count(*)::int n from events where channel = 'referral'")).rows[0].n, 1, 'once only');
});

test('last week from AI assistants: visits, tools, enquiries, booked, and the Monday line', async () => {
  const day = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  await visit('ai', { utm: { utm_source: 'chatgpt.com' }, lead: true, booked: true });
  await visit('ai', { referrer: 'https://chatgpt.com/', lead: true });
  await visit('ai', { referrer: 'https://www.google.com/', landing: '/?googsrc=ai-uk' });
  await visit('organic', { referrer: 'https://www.google.com/', lead: true });
  await visit('ai', { referrer: 'https://chatgpt.com/', site: 'verge' });
  await visit('ai', { referrer: 'https://chatgpt.com/', at: "now() - interval '30 days'" });
  const ai = await aiVisits(day, day);
  assert.deepEqual(ai, { visits: 3, enquiries: 2, booked: 1, tools: [{ name: 'ChatGPT', n: 2 }, { name: 'Google AI Mode', n: 1 }] });
  const w = { last: { enquiries: 3, booked: 1, in: 0 }, before: { enquiries: 2 }, ahead: { total: 0 }, toBook: { n: 0 }, attention: [], ai };
  assert.match(weekPush(w), /AI assistants: 3 visits \(ChatGPT 2, Google AI Mode 1\), 2 enquiries, 1 booked\./);
  assert.doesNotMatch(weekPush({ ...w, ai: { visits: 0, enquiries: 0, booked: 0, tools: [] } }), /AI/);
});
