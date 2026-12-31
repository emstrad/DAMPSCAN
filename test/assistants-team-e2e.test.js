/**
 * Assistants and Team (the owner, 31 Dec 2026): what each assistant did, by its own name and never a person's; what runs;
 * their limits, changed only here; and the team, then its applicants, each under the one menu. A real browser, phone size.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
process.env.SESSION_SECRET = 'assist-secret-long-enough-xxxxxxxxxxxxx'; process.env.IP_SALT = 'assist-salt-long-enough-xxx';
for (const k of ['NTFY_TOPIC', 'STRIPE_SECRET_KEY', 'ALERT_SMS_TO']) delete process.env[k];
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL }), q = (t, p = []) => pool.query(t, p);
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await q(t, p)).rows, queryOne: async (t, p = []) => (await q(t, p)).rows[0] || null, ping: async () => true } });
const { staffPage, skip } = await import('./helpers/staff-page.js');
const { assistantsDid } = await import('../lib/assistants-did.js');
const { SURVEY_SITES } = await import('../lib/survey-brands.js');
const RESET = 'truncate people, grants, jobs, leads, audit, notifications, recruits, mcp_clients restart identity cascade';
const owners = { personId: null, name: 'Owners', isAdmin: true, businesses: [...SURVEY_SITES], levels: {} };
const did = (who, said, ago = '1 minute') => q(`insert into audit (business_slug, entity, action, after_json, actor_key, actor_name, at) values ('ati-london', 'note', 'log', $2::jsonb, 'owners', $1, now() - $3::interval)`, [who, JSON.stringify({ said }), ago]);
let s, p;
before(async () => {
  await q(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); await q(RESET);
  await q("insert into mcp_clients (id, name, redirect_uris) values ('c1', 'ChatGPT', '{}')"); await q("insert into mcp_signins (client_id, shared, agent_name, owner_side) values ('c1', true, 'Charvis', 'owners'), ('c1', true, 'Jarvis', null)");
  await q("insert into mcp_tokens (token_hash, kind, client_id, signin_id, expires_at) select 'h' || id, 'refresh', 'c1', id, now() + interval '1 day' from mcp_signins");
  await did('Charvis', 'logged a call with Kim, SE3'); await did('Charvis', 'filed an email from Lee, BR1', '3 days'); await did('Tom', 'moved Ann, E17'); await did('Charvis', 'did something long ago', '9 days'); await did('ChatGPT via Tom', 'added a note for Ruth, DA5');
  const id = (await q("insert into people (name, passcode_hash, surveyor_key) values ('Ronnie', 'x', 'ronnie') returning id")).rows[0].id; await q("insert into grants (person_id, business_slug, level) values ($1, 'dampscan', 'work')", [id]);
  s = await staffPage(); p = s.p;
});
after(async () => { await s.close(); await q(RESET); await pool.end(); });

test('each assistant by its own name, this week only, and never what a person did', async () => {
  const d = await assistantsDid(owners), by = Object.fromEntries(d.people.map((w) => [w.name, w]));
  assert.deepEqual(by.Charvis.items.map((i) => i.what), ['logged a call with Kim, SE3', 'filed an email from Lee, BR1']); assert.equal(by.Charvis.today, 1); assert.equal(by.Charvis.owner, 'Scott');
  assert.deepEqual([by.Jarvis.items.length, by.Jarvis.owner], [0, null], 'one with nothing done still shows, and is nobody\u2019s until approved');
  assert.ok(Object.keys(by).every((n) => n !== 'Tom')); assert.equal(by['ChatGPT, Tom\u2019s sign in'].items.length, 1); assert.ok(d.switches.length >= 4);
});

test('What they did: open Charvis, then pause outreach from the same page', skip, async () => {
  await s.go('company.html?area=damp#did', '[data-tile="did-Charvis"]'); assert.ok(await s.fits()); await s.shot('as-did');
  await p.click('[data-tile="did-Charvis"]'); await p.waitForSelector('#tl-pop[open]'); assert.match(await p.locator('#tl-pop').innerText(), /Today[^]*Logged a call with Kim, SE3[^]*Filed an email from Lee/); await s.shot('as-list');
  await p.click('#tl-pop .cd-pop-x'); await p.waitForFunction(() => !document.querySelector('#tl-pop').open);
  await p.click('[data-tile="limits"]'); await p.waitForSelector('#tl-pop [name="paused"]'); await p.selectOption('#tl-pop [name="paused"]', 'yes'); await p.click('#tl-pop button[type="submit"]'); await p.waitForSelector('#tl-pop .panel-note:has-text("Saved")');
  await s.go('settings.html', '#dot-sum:has-text("paused")'); await p.click('#dot-sum'); await p.selectOption('#dot-form [name="paused"]', 'no'); await p.click('#dot-form button[type="submit"]'); await p.waitForSelector('#dot-form .panel-note:has-text("Saved")');
  assert.deepEqual(p.errors, []);
});

test('Team opens on the surveyors, then Applicants, and stays in this company', skip, async () => {
  await s.go('recruits.html?area=damp&view=team', '#tm-list .c-row'); const on = () => p.locator('.sub-tab[aria-current]').innerText();
  assert.equal(await on(), 'Surveyors'); assert.ok(!(await p.locator('#rc-view').isVisible())); assert.ok(await s.fits()); await s.shot('as-team');
  await p.click('.sub-tab:has-text("Applicants")'); await p.waitForSelector('#v-applicants:not([hidden])'); assert.equal(await on(), 'Applicants'); assert.match(p.url(), /area=damp/);
  await p.click('.c-link:has-text("missing")'); await p.waitForSelector('#v-team:not([hidden])'); assert.equal(await on(), 'Surveyors', 'the menu follows');
  await p.click('#tm-list .c-row'); await p.waitForSelector('dialog[open]'); assert.deepEqual(p.errors, []);
});
