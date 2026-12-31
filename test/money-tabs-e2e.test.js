/**
 * Money in the dashboard's look (the owner, 31 Dec 2026): the parts of Money as tiles, each opening a pop-up where the
 * work is done. In a real browser at phone size against the real routes.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
process.env.SESSION_SECRET = 'money-secret-long-enough-xxxxxxxxxxxxxx'; process.env.IP_SALT = 'money-salt-long-enough-xxx';
for (const k of ['NTFY_TOPIC', 'STRIPE_SECRET_KEY', 'ALERT_SMS_TO']) delete process.env[k];
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL }), q = (t, p = []) => pool.query(t, p);
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await q(t, p)).rows, queryOne: async (t, p = []) => (await q(t, p)).rows[0] || null, ping: async () => true } });
const { staffPage, skip } = await import('./helpers/staff-page.js');
const RESET = "truncate jobs, leads, paid_out, expenses, todos, audit restart identity cascade; delete from cron_beats where name = 'bank_check_to'";
let s, p;
before(async () => {
  await q(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); await q(RESET);
  await q(`insert into jobs (site, status, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date, job_time, paid_at, tick_paid_pence, tax_bp, lead_bp, lead_earner, partner_a, partner_b, shares)
    values ('ati-london', 'completed', 'Pat Paid', 'SE3 7AA', 'full-house', 29500, 'ronnie', 10000, true, current_date - 1, '10:00', now(), 29500, 2000, 0, 'scott', 'tom', 'ben', '{"scott": 4000, "tom": 4000, "ben": 2000}')`);
  s = await staffPage(); p = s.p;
});
after(async () => { await s.close(); await q(RESET); await pool.end(); });
const tile = async (key) => { await p.locator(`[data-tile="${key}"]`).click(); await p.waitForSelector('#tl-pop[open]'); };

test('In and out: a cost is added in the pop-up, which stays open and counts it; a payment opens that customer', skip, async () => {
  await s.go('company.html?area=damp#money', '[data-tile="costs"]'); assert.ok(await s.fits()); await s.shot('mt-money');
  await tile('costs'); await p.fill('#tl-pop [aria-label="Amount in pounds"]', '12.50'); await p.selectOption('#tl-pop [aria-label="What for"]', 'Software'); await p.click('#tl-pop button[type="submit"]');
  await p.waitForSelector('#tl-pop[open] .pay-line-what:has-text("Software")'); await s.shot('mt-costs');
  assert.equal(Number((await q('select amount_pence from expenses')).rows[0].amount_pence), 1250);
  await p.click('#tl-pop .pay-line .pay-rm:has-text("Remove")'); await p.waitForFunction(() => !document.querySelector('#tl-pop .pay-line-what'));
  await p.goBack(); await p.waitForFunction(() => !document.querySelector('#tl-pop').open);
  await tile('payments'); await p.locator('#tl-pop .nu-money-row', { hasText: 'Pat Paid' }).click();
  await p.waitForFunction(() => { const d = document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('dialog'); return d && d.id !== 'tl-pop' && /Pat Paid/.test(d.innerText); });
  assert.deepEqual(p.errors, []);
});

test('each other tile opens, and Pay, Accountant and Bank check say where things stand', skip, async () => {
  await s.go('company.html?area=damp#money', '[data-tile="vat"]');
  for (const k of ['in', 'tax', 'cards', 'vat', 'ideas']) { await tile(k); assert.ok((await p.locator('#tl-pop .tl-body').innerText()).length > 20, k); await p.click('#tl-pop .cd-pop-x'); await p.waitForFunction(() => !document.querySelector('#tl-pop').open); }
  await s.go('company.html?area=damp#pay', '.pay-people .c-row'); assert.ok(await s.fits()); await p.locator('.tl-hero', { hasText: 'Tax to set aside' }).click(); await p.waitForSelector('#pay-dlg[open]');
  await s.go('company.html?area=damp#accountant', '[data-tile="dates"]'); await tile('dates'); assert.match(await p.locator('#tl-pop').innerText(), /Confirmation statement/);
  await s.go('company.html?area=damp#bank', '.tl-hero:has-text("Not yet")');
  await q("insert into cron_beats (name, at) values ('bank_check_to', current_date) on conflict (name) do update set at = excluded.at");
  await s.go('company.html?area=damp#bank', '.tl-hero:has-text("Up to date")'); assert.deepEqual(p.errors, []);
});

test('Prices: one tap changes a survey for new bookings only, and an old link to a job opens that survey', skip, async () => {
  const was = (await q("select * from job_rates where key = 'full-house'")).rows[0];
  await s.go('prices.html?area=damp', '.tl-panel .c-row'); assert.ok(await s.fits());
  await p.locator('.c-row', { hasText: was.label }).first().click(); await p.waitForSelector('#tl-pop[open]');
  const price = p.locator('#tl-pop .pay-field', { hasText: 'Price' }).locator('input'); await price.fill('abc'); await p.click('#tl-pop button[type="submit"]'); await p.waitForSelector('#tl-pop [role="status"]:has-text("must be numbers")');
  await price.fill('299'); await p.click('#tl-pop button[type="submit"]'); await p.waitForSelector('.c-row:has-text("\u00a3299")');
  const now = (await q("select * from job_rates where key = 'full-house'")).rows[0];
  assert.deepEqual([now.price_pence, now.label, now.surveyor_fee_pence, now.position, now.duration_min, now.active], [29900, was.label, was.surveyor_fee_pence, was.position, was.duration_min, true]);
  assert.equal((await q('select survey_price_pence from jobs')).rows[0].survey_price_pence, 29500);
  await q('update job_rates set price_pence = $1 where key = $2', [was.price_pence, 'full-house']);
  await s.go('prices.html?area=damp#job-1', '.bd-tile, #bd-seg'); await p.waitForURL(/surveys\.html\?area=damp/); assert.deepEqual(p.errors, []);
});
