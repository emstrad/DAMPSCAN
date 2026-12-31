/**
 * Booking a customer, clicked through in a real browser at phone size against
 * the real staff routes (the owner, 19 Nov 2026: Book it on an unbooked
 * survey's card did nothing and no test pressed it). A new caller to their
 * customer card, a time tapped and cancelled back to the card, booked from it
 * to the survey's card; an unbooked survey booked from its own card; the
 * phone's back closing what is on top. Any error in the page fails it.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'e2e-secret-long-enough-xxxxxxxxxxxxxxxx', IP_SALT: 'e2e-salt-long-enough' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }

const admin = (await import('../api/admin/[action].js')).default;
const { signSession, COOKIE_NAME } = await import('../lib/session.js');
const root = new URL('../public', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/json' };
let server, base, browser;

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query('truncate jobs, leads, todos, notifications, sms_outbox, surveyor_hours, audit, drive_times restart identity cascade');
  await pool.query(`insert into surveyor_hours (surveyor, on_date, start_time, end_time)
    select s, d::date, '09:00', '17:00' from unnest(array['tom','ben','ronnie']) s, generate_series(current_date, current_date + 21, '1 day') d where extract(isodow from d) < 6`);
  await pool.query(`insert into postcode_geo (postcode, lat, lon) values ('ME194AA', 51.29, 0.41), ('CT119LS', 51.335, 1.41), ('SE41PE', 51.469, -0.03)
    on conflict (postcode) do update set lat = excluded.lat, lon = excluded.lon`);
  await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, customer_phone, customer_address, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('dampscan', 'booked', 'Alex Krutnik', 'CT11 9LS', '07969112229', '63 Vale Road, Ramsgate', 'dt-full-house', 44500, 'ben', 13000, false, 2000, 1500, 'scott', 'tom', 'ben')`);
  if (!chromium) return;
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    req.query = Object.fromEntries(u.searchParams);
    if (u.pathname.startsWith('/api/admin/')) { req.query.action = u.pathname.split('/')[3]; return admin(req, res); }
    if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    try { const p = decodeURIComponent(u.pathname); const body = await readFile(join(root, p.endsWith('/') ? p + 'index.html' : p)); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); await pool.end(); });

async function page() {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-GB', timezoneId: 'Europe/London' });
  const n = Math.floor(Date.now() / 1000);
  await ctx.addCookies([{ name: COOKIE_NAME, value: signSession({ sub: 0, name: 'Owners', role: 'admin', person: false, jti: 'e2e', iat: n, exp: n + 3600 }), url: base }]);
  const p = await ctx.newPage();
  p.errors = [];
  p.on('pageerror', (e) => p.errors.push(e.message));
  return p;
}
const top = (p) => p.evaluate(() => { const d = [...document.querySelectorAll('dialog[open]')]; return d.length ? d[d.length - 1].innerText : ''; });

test('a caller: added, a time tapped and cancelled back to their card, then booked to the survey\'s card; back closes it', { skip: !chromium && 'no browser' }, async () => {
  const p = await page();
  await p.goto(base + '/staff/schedule.html?area=damp'); await p.waitForSelector('#newc-open');
  await p.click('#newc-open'); await p.fill('#nc-name', 'Jo Kent'); await p.fill('#nc-phone', '07700 900123'); await p.fill('#nc-postcode', 'me194aa');
  await p.click('#newc-form button[type=submit]');
  await p.waitForFunction(() => /Jo Kent/.test([...document.querySelectorAll('dialog[open]')].map((d) => d.innerText).join('')));
  assert.match(await top(p), /DampScan/, 'the brand from the postcode');
  await p.click('dialog[open] .scc-time >> nth=0'); await p.waitForSelector('#sched-book[open]');
  await p.click('#b-cancel'); await p.waitForTimeout(300);
  assert.match(await top(p), /Jo Kent/, 'Cancel goes back to their card');
  await p.click('dialog[open] .scc-time >> nth=0'); await p.selectOption('#b-type', 'full-house'); await p.click('#b-go');
  await p.waitForFunction(() => /Deposit to collect/.test([...document.querySelectorAll('dialog[open]')].map((d) => d.innerText).join('')), null, { timeout: 10000 });
  const job = (await pool.query(`select date_set, status from jobs where customer_name = 'Jo Kent'`)).rows[0];
  assert.deepEqual([job.date_set, job.status], [true, 'booked']);
  await p.goBack(); await p.waitForTimeout(300);
  assert.equal(await top(p), '', 'back closes the card');
  assert.match(p.url(), /schedule\.html/, 'and stays on Scheduling');
  assert.deepEqual(p.errors, []);
});

test('an unbooked survey books from its own card', { skip: !chromium && 'no browser' }, async () => {
  const p = await page();
  await p.goto(base + '/staff/calendar.html'); await p.waitForFunction(() => window.DSPOP);
  const id = Number((await pool.query(`select id from jobs where customer_name = 'Alex Krutnik'`)).rows[0].id);
  await p.evaluate((x) => window.DSPOP.open(x, {}), id);
  await p.waitForSelector('dialog[open] form.sheet-row');
  await p.evaluate(() => document.querySelectorAll('dialog[open] details').forEach((d) => { d.open = true; }));
  const day = new Date(Date.now() + 5 * 86400000); while ([0, 6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
  await p.$eval('dialog[open] form.sheet-row input[type=date]', (x, v) => { x.value = v; }, day.toISOString().slice(0, 10));
  await p.$eval('dialog[open] form.sheet-row input[type=time]', (x) => { x.value = '11:00'; });
  await p.selectOption('dialog[open] form.sheet-row select', 'ben');
  p.on('dialog', (d) => d.accept());
  await p.click('dialog[open] form.sheet-row button[type=submit]');
  await p.waitForFunction(() => /Deposit to collect/.test(document.querySelector('dialog[open]').innerText), null, { timeout: 10000 });
  const j = (await pool.query('select date_set, to_char(job_time, \'HH24:MI\') as t from jobs where id = $1', [id])).rows[0];
  assert.deepEqual([j.date_set, j.t], [true, '11:00']);
  assert.deepEqual(p.errors, []);
});

test('the Board: an enquiry opens its own card there, and New survey says why it will not book, with Book it anyway', { skip: !chromium && 'no browser' }, async () => {
  const day = new Date(Date.now() + 4 * 86400000); while ([0, 6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
  const d = day.toISOString().slice(0, 10);
  await pool.query(`insert into postcode_geo (postcode, lat, lon) values ('SE153PS', 51.47, -0.06), ('SW32QN', 51.49, -0.165), ('SE186ZG', 51.49, 0.07) on conflict (postcode) do update set lat = excluded.lat, lon = excluded.lon`);
  await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date, job_time, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('ati-london', 'booked', 'Andrew Turner', 'SE15 3PS', 'full-house', 29500, 'tom', 13000, true, $1, '09:00', 2000, 1500, 'scott', 'tom', 'ben')`, [d]);
  await pool.query(`insert into leads (site, stage, first_name, email, phone, postcode, session_id) values ('ati-london', 'complete', 'Daniela', 'd@x.com', '07943888051', 'SE18 6ZG', gen_random_uuid())`);
  const p = await page();
  const asked = [];
  p.on('dialog', (x) => { asked.push(x.message()); x[/Book it anyway/.test(x.message()) ? 'dismiss' : 'accept'](); });
  await p.goto(base + '/staff/surveys.html'); await p.locator('.bd-tile', { hasText: 'Daniela' }).click();
  await p.waitForFunction(() => /Daniela[^]*Book it in/i.test((document.querySelector('.scc[open]') || {}).innerText || '')); assert.match(p.url(), /surveys\.html/, 'over the board');
  await p.locator('.scc .scc-x').click(); await p.waitForTimeout(200);
  await p.locator('#bd-seg button', { hasText: 'Booked' }).click(); await p.locator('.bd-tile', { hasText: 'Andrew' }).click(); await p.waitForFunction(() => /Andrew/.test(document.querySelector('dialog[open]').innerText));
  await p.goBack(); await p.waitForTimeout(200);
  await p.click('#sv-new'); await p.waitForSelector('#bk-name');
  await p.fill('#bk-name', 'Amanda Culhane'); await p.fill('#bk-postcode', 'SW3 2QN');
  await p.selectOption('#bk-surveyor', 'tom');
  await p.$eval('#bk-date', (x, v) => { x.value = v; }, d); await p.$eval('#bk-time', (x) => { x.value = '11:00'; });
  await p.click('text=Book it');
  await p.waitForFunction(() => /Not booked:/.test(document.querySelector('dialog[open] .err').textContent), null, { timeout: 10000 });
  assert.match(asked[0], /Book it anyway\?/, 'the clash is said, with the choice');
  assert.equal((await pool.query(`select count(*)::int as n from jobs where customer_name = 'Amanda Culhane'`)).rows[0].n, 0, 'nothing booked without a yes');
  await p.fill('#bk-email', 'not an email'); await p.click('text=Book it');
  assert.match(await p.$eval('dialog[open] .err', (x) => x.textContent), /email address is not right/, 'the phone\'s own checks are said, never silent');
  assert.deepEqual(p.errors, []);
});

test('what to check: written on the card by an owner, ticked, kept', { skip: !chromium && 'no browser' }, async () => {
  const p = await page();
  await p.goto(base + '/staff/calendar.html'); await p.waitForFunction(() => window.DSPOP);
  const id = Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date, job_time, tax_bp, lead_bp, lead_earner, partner_a, partner_b, extras)
    values ('ati-london', 'booked', 'Ana Check', 'SE9 1SA', 'dt-full-house', 44500, 'tom', 13000, true, current_date + 3, '12:00', 2000, 0, 'scott', 'tom', 'ben', array['camera']) returning id`)).rows[0].id);
  await p.evaluate((x) => window.DSPOP.open(x, {}), id);
  await p.waitForSelector('dialog[open] .ck-fold', { state: 'attached' });
  await p.evaluate(() => document.querySelectorAll('dialog[open] details').forEach((d) => { d.open = true; }));
  await p.click('dialog[open] .ck-fold button.c-link');
  await p.fill('dialog[open] .ck-edit textarea', 'Rear reception wall\nRoof timbers by the party wall');
  await p.click('dialog[open] .ck-edit button[type=submit]');
  /* Saved, the card redraws with Visit folded again: the list's count reads in its summary. */
  await p.waitForFunction(() => /3 to check/.test(document.querySelector('dialog[open]').innerText), null, { timeout: 10000 });
  await p.evaluate(() => document.querySelectorAll('dialog[open] details').forEach((d) => { d.open = true; }));
  await p.click('dialog[open] .ck-fold .td-row:first-child .td-tick');
  await p.waitForFunction(() => /2 left/.test(document.querySelector('dialog[open] .ck-fold').textContent), null, { timeout: 10000 });
  const s = (await pool.query('select site_checks from jobs where id = $1', [id])).rows[0].site_checks;
  assert.deepEqual([s.items, Object.keys(s.ticked)], [['Rear reception wall', 'Roof timbers by the party wall'], ['Rear reception wall']]);
  assert.deepEqual(p.errors, []);
});

test('getting in: keys from the agent set on the card, with the times, and shown', { skip: !chromium && 'no browser' }, async () => {
  const p = await page();
  await p.goto(base + '/staff/calendar.html'); await p.waitForFunction(() => window.DSPOP);
  const agent = Number((await pool.query(`insert into estate_agents (name, branch) values ('Foxtons', 'Brockley') on conflict do nothing returning id`)).rows[0]?.id
    || (await pool.query(`select id from estate_agents where name = 'Foxtons'`)).rows[0].id);
  const id = Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date, job_time, tax_bp, lead_bp, lead_earner, partner_a, partner_b, estate_agent_id)
    values ('ati-london', 'booked', 'Kim Keys', 'SE4 1PE', 'full-house', 29500, 'tom', 13000, true, current_date + 3, '12:00', 2000, 0, 'scott', 'tom', 'ben', $1) returning id`, [agent])).rows[0].id);
  await p.evaluate((x) => window.DSPOP.open(x, {}), id);
  await p.waitForSelector('dialog[open] .ga-change');
  await p.click('dialog[open] .ga-change');
  await p.click('dialog[open] .ga-way[data-way=agent]');
  await p.fill('dialog[open] .ga-edit input[aria-label="Collect from"]', '09:00');
  await p.fill('dialog[open] .ga-edit input[aria-label="Back by"]', '17:30');
  await p.click('dialog[open] .ga-edit button[type=submit]');
  await p.waitForFunction(() => /Keys from Foxtons, Brockley/.test(document.querySelector('dialog[open]').innerText), null, { timeout: 10000 });
  const r = (await pool.query('select agent_access, access_info from jobs where id = $1', [id])).rows[0];
  assert.deepEqual([r.agent_access, r.access_info], ['agent', { collect: '09:00', back: '17:30' }]);
  /* Who sees the report: one tap when the agent is the one paying (lib/agent-share.js). */
  await p.click('dialog[open] >> text="The agent pays us"');
  await p.waitForFunction(() => /Agent pays us: sees it/.test(document.querySelector('dialog[open]').innerText), null, { timeout: 10000 });
  assert.equal((await pool.query('select agent_instructs from jobs where id = $1', [id])).rows[0].agent_instructs, true);
  assert.deepEqual(p.errors, []);
});

test('change surveyor: everyone who surveys offered, a clash asked first, then saved with the date left alone', { skip: !chromium && 'no browser' }, async () => {
  const day = new Date(Date.now() + 11 * 86400000); while ([0, 6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
  const d = day.toISOString().slice(0, 10);
  const id = Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date, job_time, tax_bp, lead_bp, lead_earner, partner_a, partner_b, surveyor_told)
    values ('ati-london', 'booked', 'Ruth Swap', 'SE4 1PE', 'full-house', 29500, 'tom', 13000, true, $1::date, '12:00', 2000, 0, 'scott', 'tom', 'ben', 'tom|' || $1 || '|12:00') returning id`, [d])).rows[0].id);
  const p = await page();
  const asked = []; let yes = false;
  p.on('dialog', (x) => { asked.push(x.message()); x[yes ? 'accept' : 'dismiss'](); });
  await p.goto(base + '/staff/calendar.html'); await p.waitForFunction(() => window.DSPOP);
  const openIt = async () => {
    await p.waitForFunction(() => [...document.querySelectorAll('dialog[open] summary')].some((s) => s.textContent === 'Change surveyor'));
    await p.evaluate(() => document.querySelectorAll('dialog[open] details').forEach((x) => { x.open = true; }));
    await p.waitForFunction(() => document.querySelectorAll('select[aria-label="Who is going now"] option').length > 1);
  };
  /* The Visit line itself, never the picker, whose options name everyone. */
  const reads = (name) => p.waitForFunction((n) => [...document.querySelectorAll('dialog[open] .j-group summary small')].some((x) => x.textContent.includes('12:00') && x.textContent.endsWith(n)), name, { timeout: 10000 });
  await p.evaluate((x) => window.DSPOP.open(x, {}), id);
  await openIt();
  const who = p.locator('dialog[open] select[aria-label="Who is going now"]');
  const names = await who.locator('option').allTextContents();
  assert.ok(['Scott', 'Ben', 'Ronnie'].every((n) => names.includes(n)) && !names.includes('Tom'), 'everyone but whoever has it: ' + names);
  const tap = await who.evaluate((x) => [x.offsetHeight, parseFloat(getComputedStyle(x).fontSize), document.documentElement.scrollWidth <= 390]);
  assert.ok(tap[0] >= 44 && tap[1] >= 16 && tap[2], 'a full tap, no zoom, no sideways scroll: ' + tap);
  /* Scott has no hours that day: said, and nothing saved on a no. */
  await who.selectOption('scott'); await who.locator('xpath=..').locator('button').click();
  await p.waitForFunction(() => document.querySelector('dialog[open] select[aria-label="Who is going now"]').closest('details').querySelector('.panel-note').textContent);
  assert.match(asked[0], /Scott.*Change it anyway\?/);
  assert.equal((await pool.query('select surveyor from jobs where id = $1', [id])).rows[0].surveyor, 'tom');
  await who.selectOption('ben'); await who.locator('xpath=..').locator('button').click();
  await reads('Ben');
  const j = (await pool.query('select surveyor, job_date::text as d, to_char(job_time, \'HH24:MI\') as t from jobs where id = $1', [id])).rows[0];
  assert.deepEqual([j.surveyor, j.d, j.t], ['ben', d, '12:00']);
  assert.equal(asked.length, 1, 'no clash, nothing asked');
  yes = true; await openIt();
  await who.selectOption('scott'); await who.locator('xpath=..').locator('button').click();
  await reads('Scott');
  assert.equal((await pool.query('select surveyor from jobs where id = $1', [id])).rows[0].surveyor, 'scott', 'past the clash on a yes');
  assert.deepEqual(p.errors, []);
});

test('postpone: tapped on the card, off the diary, and the card says so', { skip: !chromium && 'no browser' }, async () => {
  const p = await page();
  await p.goto(base + '/staff/calendar.html'); await p.waitForFunction(() => window.DSPOP);
  const id = Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date, job_time, tax_bp, lead_bp, lead_earner, partner_a, partner_b, deposit_paid_at, tick_deposit_pence)
    values ('ati-london', 'booked', 'Toby Hold', 'SE18 3RS', 'full-house', 29500, 'tom', 13000, true, current_date + 5, '10:00', 2000, 0, 'scott', 'tom', 'ben', now() - interval '5 days', 14750) returning id`)).rows[0].id);
  await p.evaluate((x) => window.DSPOP.open(x, {}), id);
  await p.waitForFunction(() => /Postpone(?!d)/.test(document.querySelector('dialog[open]').textContent), null, { timeout: 10000 });
  await p.evaluate(() => document.querySelectorAll('dialog[open] details').forEach((d) => { d.open = true; }));
  p.on('dialog', (d) => d.accept());
  await p.click('dialog[open] button.pill:text-is("Postpone")');
  await p.waitForFunction(() => /Postponed: £147\.50 deposit held/.test(document.querySelector('dialog[open]').innerText), null, { timeout: 10000 });
  const r = (await pool.query('select date_set, status, postponed_at is not null as held from jobs where id = $1', [id])).rows[0];
  assert.deepEqual([r.date_set, r.status, r.held], [false, 'booked', true]);
  assert.deepEqual(p.errors, []);
});

test('Today at phone size: a survey with every tag keeps its name readable', { skip: !chromium && 'no browser' }, async () => {
  const p = await page();
  const id = Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date, job_time, tax_bp, lead_bp, lead_earner, partner_a, partner_b, agent_access, site_checks)
    values ('ati-london', 'booked', 'Alexandra Wolstenholme', 'W14 9AA', 'full-house', 29500, 'tom', 13000, true, current_date + 1, '11:00', 2000, 0, 'scott', 'tom', 'ben', 'agent', '{"items":["Rear wall","Loft"]}') returning id`)).rows[0].id);
  await pool.query(`insert into todos (site, job_id, text, set_by_name) values ('ati-london', $1, 'Ring the agent', 'Scott')`, [id]);
  await p.goto(base + '/staff/calendar.html');
  await p.waitForFunction(() => /Alexandra/.test(document.body.innerText), null, { timeout: 10000 });
  const w = await p.evaluate(() => { const n = [...document.querySelectorAll('.tl-who')].find((x) => /Alexandra/.test(x.textContent)); return n.getBoundingClientRect().width; });
  assert.ok(w > 120, `the name has ${w}px`);
  assert.deepEqual(p.errors, []);
});

test('My hours: a day picked and Remove hours leaves it off', { skip: !chromium && 'no browser' }, async () => {
  const p = await page();
  await p.goto(base + '/staff/hours.html?surveyor=tom');
  await p.waitForSelector('.cal-day.is-on');
  const day = await p.$eval('.cal-day.is-on', (b) => b.getAttribute('aria-label'));
  await p.click('.cal-day.is-on >> nth=0');
  await p.click('#bar-times button:has-text("Remove hours")');
  await p.waitForFunction((l) => { const b = [...document.querySelectorAll('.cal-day')].find((x) => x.getAttribute('aria-label').split(':')[0] === l.split(':')[0]); return b && /not available/.test(b.getAttribute('aria-label')); }, day, { timeout: 10000 });
  assert.deepEqual(p.errors, []);
});

test('New survey: a new caller pencilled in becomes a Scheduling card holding the time', { skip: !chromium && 'no browser' }, async () => {
  const p = await page();
  await p.goto(base + '/staff/surveys.html?area=damp#new');
  await p.waitForSelector('#bk-name');
  await p.fill('#bk-name', 'Pat Pencil'); await p.fill('#bk-phone', '07700 900456'); await p.fill('#bk-postcode', 'ME19 4AA');
  const day = new Date(Date.now() + 5 * 86400000); while ([0, 6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
  await p.$eval('#bk-date', (x, v) => { x.value = v; }, day.toISOString().slice(0, 10));
  await p.$eval('#bk-time', (x) => { x.value = '11:00'; });
  await p.selectOption('#bk-surveyor', 'ben');
  p.on('dialog', (d) => d.accept());
  await p.click('button:has-text("Pencil in (48h)")');
  await p.waitForFunction(() => /Pencilled in/.test(document.body.innerText), null, { timeout: 10000 });
  const l = (await pool.query(`select pencil_date::text as d, to_char(pencil_time, 'HH24:MI') as t, pencil_surveyor as s from leads where first_name ilike 'Pat%'`)).rows[0];
  assert.deepEqual([l.d, l.t, l.s], [day.toISOString().slice(0, 10), '11:00', 'ben']);
  assert.deepEqual(p.errors, []);
});

test('Money: Text them the link queues the text from the brand, with Undo', { skip: !chromium && 'no browser' }, async () => {
  const p = await page();
  await p.goto(base + '/staff/calendar.html'); await p.waitForFunction(() => window.DSPOP);
  const id = Number((await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, customer_phone, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date, job_time, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('ati-london', 'booked', 'Lin Link', 'SE4 1PE', '07700 900789', 'full-house', 29500, 'tom', 13000, true, current_date + 4, '10:00', 2000, 0, 'scott', 'tom', 'ben') returning id`)).rows[0].id);
  await p.evaluate((x) => window.DSPOP.open(x, {}), id);
  await p.waitForSelector('dialog[open] button:has-text("Text them the link")', { state: 'attached', timeout: 10000 });
  await p.evaluate(() => document.querySelectorAll('dialog[open] details').forEach((d) => { d.open = true; }));
  await p.click('dialog[open] button:has-text("Text them the link")');
  await p.waitForFunction(() => /Undo stops it/.test(document.querySelector('dialog[open]').innerText), null, { timeout: 10000 });
  const t = (await pool.query(`select kind, status, body from sms_outbox where job_id = $1`, [id])).rows[0];
  assert.deepEqual([t.kind, t.status], ['reply', 'waiting']);
  assert.match(t.body, /^Hi Lin, here is your ATi Damp Survey page/);
  assert.deepEqual(p.errors, []);
});

test('a visit that didn\'t happen: opened on its card, sent back to wait for a new time', { skip: !chromium && 'no browser' }, async () => {
  const { rows: [j] } = await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, customer_phone, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, job_date, job_time, date_set, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('dampscan', 'completed', 'Nora Bell', 'ME19 4AA', '07700900555', 'localised', 21500, 'tom', 10000, current_date - 1, '10:00', true, 2000, 1500, 'scott', 'tom', 'ben') returning id`);
  const p = await page();
  p.on('dialog', (d) => d.accept());
  await p.goto(base + '/staff/surveys.html?area=damp#job-' + j.id);
  const fold = p.locator('dialog[open] summary', { hasText: 'Visit didn\'t happen' });
  await fold.click();
  await p.waitForFunction(() => { const t = [...document.querySelectorAll('dialog[open]')].pop().innerText; return /Postpone/.test(t) && /Not going ahead/.test(t); });
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  const b = p.locator('dialog[open] button', { hasText: 'Wait for a new time' });
  assert.ok((await b.boundingBox()).height >= 44);
  await b.click();
  await p.waitForFunction(() => /Waiting for time|Not booked in yet/.test([...document.querySelectorAll('dialog[open]')].pop().innerText));
  assert.deepEqual((await pool.query('select status, date_set from jobs where id = $1', [j.id])).rows[0], { status: 'booked', date_set: false });
  assert.deepEqual(p.errors, []);
  await p.context().close();
});
