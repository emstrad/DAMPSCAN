/**
 * Diary, Hours and Day plan (the owner, 31 Dec 2026): everyone's hours side by side with a tap to change one person's; a day
 * with a column per surveyor, a name opening their card in place; and the words of each text reached from Settings.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
process.env.SESSION_SECRET = 'diary-secret-long-enough-xxxxxxxxxxxxxx'; process.env.IP_SALT = 'diary-salt-long-enough-xxx';
for (const k of ['NTFY_TOPIC', 'STRIPE_SECRET_KEY', 'ALERT_SMS_TO']) delete process.env[k];
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL }), q = (t, p = []) => pool.query(t, p);
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await q(t, p)).rows, queryOne: async (t, p = []) => (await q(t, p)).rows[0] || null, ping: async () => true } });
const { staffPage, skip } = await import('./helpers/staff-page.js');
const RESET = 'truncate jobs, leads, todos, audit, surveyor_hours, surveyor_usual, surveyor_day_set restart identity cascade';
let s, p;
const job = (name, who, time) => q(`insert into jobs (site, status, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date, job_time, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
  values ('ati-london', 'booked', $1, 'SE3 7AA', 'full-house', 29500, $2, 10000, true, (now() at time zone 'Europe/London')::date + 1, $3, 2000, 0, 'scott', 'tom', 'ben')`, [name, who, time]);
before(async () => {
  await q(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); await q(RESET);
  await job('Kim Lee', 'tom', '10:00'); await job('Pat Roe', 'ronnie', '11:00'); await job('Ann Fox', 'tom', '14:00');
  await q("insert into surveyor_hours (surveyor, on_date, start_time, end_time) values ('tom', current_date + 2, '09:00', '17:00'), ('ben', current_date + 2, '13:00', '17:30')");
  s = await staffPage(); p = s.p;
});
after(async () => { await s.close(); await q(RESET); await pool.end(); });

test('Hours: everyone side by side, a tap opens one person, and a change shows in both', skip, async () => {
  await s.go('hours.html?area=damp', '.hrs-grid td.is-on'); assert.ok(await s.fits()); assert.equal(await p.locator('.hrs-grid tr').count(), 15); assert.deepEqual(await p.locator('.hrs-grid td.is-on').allInnerTexts(), ['9-5', '1-5:30']);
  assert.ok(!(await p.locator('#one').isVisible()), 'nobody picked yet'); await s.shot('di-hours');
  await p.click('.hrs-who:has-text("Ronnie")'); await p.waitForSelector('#one:not([hidden]) .cal-day'); await p.locator('.cal-day:not([disabled])').first().click(); await p.click('#bar-times button:has-text("Morning")');
  await p.waitForFunction(() => document.querySelectorAll('.hrs-grid td.is-on').length === 3); assert.equal((await q("select count(*)::int as n from surveyor_hours where surveyor = 'ronnie'")).rows[0].n, 1); assert.deepEqual(p.errors, []);
});

test('Day plan: a column per surveyor, one picked alone, and a name opens their card here', skip, async () => {
  await s.go('day.html?area=damp', '#day-surveyor'); await p.waitForSelector('#day-surveyor option[value="ronnie"]', { state: 'attached' }); await p.click('#day-next'); await p.waitForSelector('.day-lane'); assert.deepEqual((await p.locator('.day-lane h2').allInnerTexts()).sort(), ['Ronnie, 1', 'Tom, 2']); assert.ok(await s.fits()); await s.shot('di-day');
  await p.click('.day-open:has-text("Pat Roe")'); await p.waitForFunction(() => { const d = document.elementFromPoint(innerWidth / 2, innerHeight / 2).closest('dialog'); return d && /Pat Roe/.test(d.innerText); }); assert.match(p.url(), /day\.html/); await p.goBack();
  await p.selectOption('#day-surveyor', 'tom'); await p.waitForFunction(() => !document.querySelector('.day-lane') && document.querySelectorAll('.day-item').length === 2); assert.deepEqual(p.errors, []);
});

test('Settings: the words of each text open from there, a company at a time, and nothing is asked for in code', skip, async () => {
  await s.go('settings.html', '#ready-todo li'); assert.ok((await p.locator('#ready-todo b + span').allInnerTexts()).every((t) => !/^[^\n]*\([A-Z0-9_]+_[A-Z0-9_]+/.test(t))); assert.ok(await s.fits()); await s.shot('di-settings');
  await p.click('summary:has-text("What each text says")'); await p.click('#wording a >> nth=0'); await p.waitForSelector('.tx-words-list li'); assert.match(p.url(), /texts\.html\?area=damp#wording/);
  await s.go('texts.html?area=damp', '#tab-waiting'); assert.ok(!(await p.locator('#tab-wording').isVisible())); assert.deepEqual(p.errors, []);
});
