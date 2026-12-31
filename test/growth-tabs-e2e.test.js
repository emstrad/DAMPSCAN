/**
 * Growth as one story (the owner, 31 Dec 2026): the plan first, then a tile for each thing behind it, Insights retired
 * for the survey companies with nothing it held lost, and bank details on Settings. In a real browser at phone size.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
process.env.SESSION_SECRET = 'growth-secret-long-enough-xxxxxxxxxxxxx'; process.env.IP_SALT = 'growth-salt-long-enough-xxx';
for (const k of ['NTFY_TOPIC', 'STRIPE_SECRET_KEY', 'ALERT_SMS_TO']) delete process.env[k];
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL }), q = (t, p = []) => pool.query(t, p);
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await q(t, p)).rows, queryOne: async (t, p = []) => (await q(t, p)).rows[0] || null, ping: async () => true } });
const { staffPage, skip } = await import('./helpers/staff-page.js');
const RESET = 'truncate jobs, leads, paid_out, expenses, todos, audit restart identity cascade';
let s, p;
before(async () => {
  await q(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); await q(RESET);
  await q("insert into leads (site, stage, first_name, email, phone, postcode, session_id, created_at, issues) values ('ati-london', 'complete', 'Blerim', 'b@x.com', '07700900111', 'SE3 7AA', gen_random_uuid(), now(), '{Damp patches}')");
  await q(`insert into jobs (site, status, lead_id, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date, job_time, paid_at, tick_paid_pence, tax_bp, lead_bp, lead_earner, partner_a, partner_b, shares)
    values ('ati-london', 'completed', 1, 'Blerim', 'SE3 7AA', 'full-house', 29500, 'ronnie', 10000, true, current_date, '08:00', now(), 29500, 2000, 0, 'scott', 'tom', 'ben', '{"scott": 4000, "tom": 4000, "ben": 2000}')`);
  s = await staffPage(); p = s.p;
});
after(async () => { await s.close(); await q(RESET); await pool.end(); });

test('every tile on the plan opens and says something; last month\u2019s ads are logged where they are missing', skip, async () => {
  await s.go('company.html?area=damp#growth', '[data-tile="asks"]'); assert.ok(await s.fits()); await s.shot('gr-plan');
  for (const [k, words] of [['months', /Visitors/], ['sources', /enquir/], ['form', /None yet|Opened/], ['problems', /Problems|None/], ['agents', /./], ['year', /If every enquiry had booked[^]*\u00a3295/], ['ratings', /low ratings/], ['asks', /Damp patches[^]*SE3/]]) {
    await p.locator(`[data-tile="${k}"]`).click(); await p.waitForSelector('#tl-pop[open]'); await p.waitForFunction((n) => document.querySelector('#tl-pop .tl-body').innerText.length > n, 5); assert.match(await p.locator('#tl-pop .tl-body').innerText(), words, k); assert.ok(await s.fits(), k);
    if (k === 'year') await s.shot('gr-year');
    await p.click('#tl-pop .cd-pop-x'); await p.waitForFunction(() => !document.querySelector('#tl-pop').open);
  }
  await p.locator('[data-tile="ads"]').click(); await p.click('#tl-pop .btn--primary:has-text("Log what")'); await p.fill('.cd-do input', '120'); await p.click('.cd-do .cr-go');
  await p.waitForSelector('[data-tile="ads"]:has-text("\u00a3120")', { state: 'attached' });
  assert.equal((await q("select amount_pence from expenses where category = 'Google Ads'")).rows[0].amount_pence, '12000'); assert.deepEqual(p.errors, []);
});

test('last week shows the four figures, and never the dashboard\u2019s list again', skip, async () => {
  await s.go('company.html?area=damp#week', '#tab-week .tl-hero'); assert.equal(await p.locator('#tab-week .tl-hero').count(), 4); assert.doesNotMatch(await p.locator('#tab-week').innerText(), /Needs you now/); assert.ok(await s.fits());
});

test('old Insights links land right: Growth for a survey company, Settings for bank details, its own page for Verge', skip, async () => {
  await p.goto(`${s.base}/staff/insights.html?area=damp`); await p.waitForURL(/company\.html\?area=damp#growth$/); await p.waitForSelector('.tl-hero');
  await p.goto(`${s.base}/staff/insights.html?area=bh#p-business`); await p.waitForURL(/settings\.html#p-business$/); await p.waitForSelector('#p-business[open]');
  await p.locator('#business > details', { hasText: 'BH Damp Survey' }).locator('summary').first().click(); await p.fill('#b-pay-bh', 'Test Bank 00-00-00'); assert.ok(await s.fits()); await s.shot('gr-bank');
  await p.locator('#business > details[open] button[type="submit"]').click(); await p.waitForSelector('#business > details[open] [role="status"]:has-text("Saved")');
  assert.equal((await q("select payment_details from businesses where slug = 'bh'")).rows[0].payment_details, 'Test Bank 00-00-00'); await q("update businesses set payment_details = null where slug = 'bh'");
  await s.go('insights.html?area=roofing', '#content:not([hidden]) .chart-bars'); assert.match(p.url(), /insights\.html/); assert.deepEqual(p.errors, []);
});
