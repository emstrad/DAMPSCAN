/** Where a customer came from (lib/found-us.js, the owner, 1 Jan 2027): the visit first, then what they said, never a guess. */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import vm from 'node:vm';
import pg from 'pg';
process.env.SESSION_SECRET = 'found-secret-long-enough-xxxxxxxxxxxxxx'; process.env.IP_SALT = 'found-salt-long-enough-xxxx';
for (const k of ['NTFY_TOPIC', 'ALERT_SMS_TO', 'STRIPE_SECRET_KEY']) delete process.env[k];
const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL }), q = (t, p = []) => pool.query(t, p);
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await q(t, p)).rows, queryOne: async (t, p = []) => (await q(t, p)).rows[0] || null, ping: async () => true } });
const { staffPage, skip } = await import('./helpers/staff-page.js');
const SCHEMA = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const { growth } = await import('../lib/company-growth.js');
const { channelFor } = await import('../lib/attribution.js');
const { saveFound, FOUND } = await import('../lib/found-us.js');
const { createCard } = await import('../lib/sched-create.js');
const { mergeDuplicates } = await import('../lib/merge-dupes.js');
const RESET = 'truncate leads, jobs, events, expenses, audit, notifications restart identity cascade';
let st;
before(async () => { await q(SCHEMA); st = await staffPage(); }); beforeEach(() => q(RESET)); after(async () => { await st.close(); await q(RESET); await pool.end(); });
const lead = async (o = {}, channel = null) => {
  const r = { site: 'ati-london', stage: 'complete', session_id: randomUUID(), first_name: 'Kim', email: `${randomUUID()}@home.com`, postcode: 'SE3 0LP', ...o }, k = Object.keys(r);
  const id = Number((await q(`insert into leads (${k.join(', ')}) values (${k.map((_, i) => `$${i + 1}`).join(', ')}) returning id`, Object.values(r))).rows[0].id);
  if (channel) await q("insert into events (session_id, type, channel, site) values ($1, 'page_view', $2, 'ati-london')", [r.session_id, channel]);
  return { id, session: r.session_id };
};
const sources = async () => Object.fromEntries((await growth()).sources.map((s) => [s.name, s.enquiries]));

test('the visit first, their own words next, and nobody is guessed', async () => {
  await lead({ utm: JSON.stringify({ gclid: 'x' }), found_us: 'friend' }); await lead({ found_us: 'friend' }, 'ai');
  await lead({ found_us: 'google_ad' }, 'direct'); await lead({ source_path: 'phone', found_us: 'ai' }); await lead({ source_path: 'email', found_us: 'before' });
  await lead({ source_path: 'phone' }); await lead({ source_path: 'email' }); await lead({}, 'direct');
  assert.deepEqual(await sources(), { 'Google Ads': 2, 'AI assistant': 2, 'Used us before': 1, 'Phone call': 1, Email: 1, 'Typed in or bookmarked': 1 });
});

test('a survey booked by hand with no enquiry counts, by what was said', async () => {
  const job = (found, status = 'booked') => q("insert into jobs (site, status, survey_price_pence, surveyor, tax_bp, lead_bp, lead_earner, partner_a, partner_b, found_us) values ('ati-london', $2, 21500, 'tom', 2000, 0, 'scott', 'tom', 'ben', $1)", [found, status]);
  await job('google_ad'); await job(null); await job(null, 'cancelled');
  const g = await growth(), by = Object.fromEntries(g.sources.map((s) => [s.name, [s.enquiries, s.booked]]));
  assert.deepEqual(by, { 'Google Ads': [1, 1], 'Added by hand, not said': [2, 1] }); assert.equal(g.year.booked, 2);
});

test('a link shared on Facebook is not an ad, and the ones already counted are put right once', async () => {
  assert.equal(channelFor({ utm: { fbclid: 'x' }, landingPage: '/damp-survey/hounslow?googsrc=ai-uk&fbclid=x' }), 'social');
  assert.equal(channelFor({ utm: { fbclid: 'x', utm_medium: 'paid' } }), 'paid'); assert.equal(channelFor({ utm: { fbclid: 'x', gclid: 'y' } }), 'paid');
  for (const [utm, n] of [[{ fbclid: 'a' }, 1], [{ fbclid: 'a', gclid: 'b' }, 2], [{ fbclid: 'a', utm_medium: 'cpc' }, 3]]) await q("insert into events (session_id, type, channel, utm, path, site) values (gen_random_uuid(), 'page_view', 'paid', $1, $2, 'ati-london')", [JSON.stringify(utm), String(n)]);
  await q(SCHEMA); assert.deepEqual((await q('select channel from events order by path')).rows.map((r) => r.channel), ['social', 'paid', 'paid']);
});

test('only their own visit can answer, with an answer on the list, and it is carried when two cards are made one', async () => {
  const a = await lead({ email: 'kim@home.com' });
  for (const bad of [{ found: 'nonsense' }, { found: 'constructor' }, { sessionId: randomUUID() }, { sessionId: 'x' }]) assert.ok((await saveFound({ leadId: a.id, sessionId: a.session, found: 'ai', ...bad })).error, JSON.stringify(bad));
  assert.ok((await saveFound({ leadId: a.id, sessionId: a.session, found: 'ai' })).ok); assert.ok((await saveFound({ leadId: a.id, sessionId: a.session, found: 'friend' })).ok);
  const b = await lead({ email: 'kim@home.com' }); await mergeDuplicates(b.id);
  assert.equal((await q('select found_us from leads where id = $1', [b.id])).rows[0].found_us, 'friend');
});

test('added by hand keeps what they said, and every list offers the same answers', async () => {
  const scope = { isAdmin: true, businesses: ['ati-london', 'dampscan'], levels: {} };
  const c = await createCard(scope, { site: 'ati-london', name: 'Ann', postcode: 'SE3 0LP', phone: '07700900111', foundUs: 'agent' }, 'Scott'); assert.ok(c.ok);
  const d = await createCard(scope, { site: 'ati-london', name: 'Lee', postcode: 'SE3 0LP', phone: '07700900222', foundUs: 'rubbish' }, 'Scott');
  assert.deepEqual((await q('select found_us from leads where id = any($1) order by id', [[c.id, d.id]])).rows.map((r) => r.found_us), ['agent', null]);
  const keys = (src) => [...src.matchAll(/\['(\w*)', '[^']+'\]/g)].map((m) => m[1]).filter((k) => k && Object.hasOwn(FOUND, k));
  for (const f of ['public/staff/found-us.js', 'public/assets/bf-done.js']) { const src = await readFile(new URL(`../${f}`, import.meta.url), 'utf8'); new vm.Script(src); assert.deepEqual(keys(src), Object.keys(FOUND), f); }
});

test('staff: New customer with how they found us, saved on their card', skip, async () => {
  const { p } = st; await st.go('schedule.html?area=damp', '#newc-open'); await p.waitForSelector('#nc-site option:nth-child(2)', { state: 'attached' }); await p.click('#newc-open'); await p.waitForSelector('#newc[open]');
  await p.fill('#nc-name', 'Joan'); await p.fill('#nc-phone', '07700900333'); await p.fill('#nc-postcode', 'SE3 0LP'); await p.selectOption('#nc-foundUs', 'google_ad'); await p.locator('#nc-foundUs').scrollIntoViewIfNeeded(); await st.shot('fu-new'); assert.ok(await st.fits());
  await p.click('#newc-form button[type="submit"]'); await p.waitForFunction(() => !document.querySelector('#newc').open);
  assert.equal((await q("select found_us from leads where first_name = 'Joan'")).rows[0].found_us, 'google_ad'); assert.deepEqual(p.errors, []);
});

test('the customer: one tap after booking, said thank you, and a second tap changes it', skip, async () => {
  const { p } = st; const css = await readFile(new URL('../public/assets/bf.css', import.meta.url), 'utf8'), home = await readFile(new URL('../public/london.html', import.meta.url), 'utf8');
  await p.goto('about:blank'); await p.setContent(`<html lang="en-GB"><head><style>${/<style>([^]*?)<\/style>/.exec(home)[1]}</style><style>${css}</style></head><body><div class="ht-card ht-done" id="pane" style="padding:16px"></div></body></html>`);
  await p.addScriptTag({ content: await readFile(new URL('../public/assets/bf-done.js', import.meta.url), 'utf8') });
  await p.evaluate(() => { window.sent = []; window.HTDONE.draw(document.getElementById('pane'), { name: 'Kim', address: '1 High St', phone: '07700 900111', notes: '', when: { date: '2027-01-08', time: '10:00' }, page: '#', pick: { service: 'damp', size: 'localised', extras: [], totalPounds: 215 } },
    { live: true, money: (n) => '£' + n, nice: (x) => x, clock: (x) => x, sizes: [{ key: 'localised', name: 'Localised' }], extras: () => Promise.resolve({ ok: true }), found: (d, k) => { window.sent.push(k); return Promise.resolve({ ok: window.sent.length > 1 }); } }); });
  await p.click('[data-found="ai"]'); await p.waitForSelector('.ht-found [role="status"]:has-text("did not save")'); await p.click('[data-found="friend"]'); await p.waitForSelector('.ht-found [role="status"]:has-text("Thank you")');
  assert.deepEqual(await p.evaluate(() => window.sent), ['ai', 'friend']); assert.equal(await p.locator('.ht-foundtile[aria-pressed="true"]').count(), 1);
  assert.ok((await p.locator('.ht-foundtile').evaluateAll((x) => x.map((b) => b.getBoundingClientRect().height))).every((h) => h >= 44)); assert.ok(await st.fits()); await p.locator('.ht-found').scrollIntoViewIfNeeded(); await st.shot('fu-done');
});
