/**
 * The damp booking form on every kind of page it sits on (the owner, 18 Dec 2026: "a lot of
 * people say it squishes"; a customer could not pick his survey on /pricing and
 * /services/damp-surveys). On the prices, service and area pages the form lives in the side
 * column, and step 2 used to keep its side-by-side layout inside those 390px: tiles 68px wide,
 * the prices on top of their labels. Now it grows across the page and lays itself out by its
 * own width. Each page, desktop and phone: a first line like "Flat 2A, Rose Court" passes,
 * step 2 has room, two issues and a price are picked with real taps (nothing covering them),
 * the picks survive Back, and the issues reach the enquiry. Any page error fails it.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'pages-e2e-secret-long-enough-xxxxxxxxxxx', IP_SALT: 'pages-e2e-salt-long-enough' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => '' });
let chromium = null;
/* E2E_ENGINE=webkit (Safari's engine) or firefox runs the same checks there; CI uses Chromium. */
const ENGINE = process.env.E2E_ENGINE || 'chromium';
try { chromium = createRequire(import.meta.url)('playwright')[ENGINE]; } catch { /* CI installs it */ }
/* Firefox has no phone mode in Playwright: the size and touch are kept, the mobile flag left out. */
const mobile = (on) => (ENGINE === 'firefox' ? {} : { isMobile: on });

const lead = (await import('../api/lead.js')).default;
const root = new URL('../public', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.woff2': 'font/woff2' };
let server, base, browser;

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query('truncate jobs, leads, todos, notifications, sms_outbox, surveyor_hours restart identity cascade');
  await pool.query(`insert into lab_flags (key, enabled) values ('booking_slots', true), ('survey_quiz', true) on conflict (key) do update set enabled = true`);
  if (!chromium) return;
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x'); req.query = Object.fromEntries(u.searchParams);
    if (u.pathname === '/api/lead') return lead(req, res);
    if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    const p = u.pathname === '/' ? '/index.html' : decodeURIComponent(u.pathname);
    try { const body = await readFile(join(root, p)); res.writeHead(200, { 'content-type': TYPES[extname(p)] || 'application/octet-stream' }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); await pool.end(); });

/* Each kind of page the form is on, for both brands (the home page grows across its hero; the rest from the side column). */
const PAGES = [['ATi home', '/london.html'], ['ATi prices', '/pricing/ati.html'], ['ATi service', '/service-pages/ati/damp-surveys.html'], ['ATi area', '/areas/ati/woolwich.html'],
  ['DampScan home', '/index.html'], ['DampScan prices', '/pricing/dampscan.html'], ['DampScan service', '/service-pages/dampscan/damp-surveys.html'], ['DampScan area', '/areas/dampscan/aylesford.html'],
  ['BH home', '/bh.html'], ['BH prices', '/pricing/bh.html'], ['BH area', '/areas/bh/poole.html']];
const SIZES = [['desktop', 1280, 800], ['phone', 390, 844]];
/* The widths the customer reported, on the page he used. */
const WIDE = [['ATi prices', '/pricing/ati.html', 1440], ['ATi service', '/service-pages/ati/damp-surveys.html', 1920]];

async function run(path, width, height, label, touch = false) {
  /* Every visit here comes from one address: its allowance (lib/ratelimit.js) starts afresh each run. */
  await pool.query('delete from rate_hits');
  const phone = width < 500;
  const ctx = await browser.newContext({ viewport: { width, height }, ...mobile(phone), hasTouch: phone || touch, locale: 'en-GB', timezoneId: 'Europe/London' });
  /* Nothing leaves the test machine: the form's backup email went to FormSubmit from 127.0.0.1 (the owner, 18 Dec 2026). */
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1[:/])/, (r) => r.abort());
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  await p.goto(base + path); await p.waitForSelector('#ht-next');
  /* The cookie note would sit over the form's foot on a phone; a visitor taps it away first. */
  await p.evaluate(() => { const c = document.querySelector('.cookie, .ads-ask'); if (c) c.remove(); });
  const email = `${label.replace(/\W+/g, '').toLowerCase()}.${width}@example.com`;
  await p.fill('#f-name', 'Rosa Diaz'); await p.fill('#f-phone', '07700 900456'); await p.fill('#f-email', email);
  /* A postcode in the page's own brand's region (its booking card says which), so the times step follows. */
  const bh = (await p.getAttribute('#book', 'data-areas') || '').split(' ').includes('BH');
  await p.fill('#f-postcode', bh ? 'BH8 8AA' : 'SE18 3NJ'); await p.fill('#f-addr1', 'Flat 2A, Rose Court'); await p.fill('#f-town', bh ? 'Bournemouth' : 'London');
  await p.click('#ht-next');
  await p.waitForSelector('.ht-tile', { timeout: 15000 }); await p.waitForTimeout(700);

  const room = await p.evaluate(() => {
    const els = [...document.querySelectorAll('.ht-tile, .ht-cell, .ht-add')].filter((e) => e.offsetParent);
    const r = els.map((e) => e.getBoundingClientRect());
    let overlaps = 0;
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) if (r[i].left < r[j].right - 1 && r[j].left < r[i].right - 1 && r[i].top < r[j].bottom - 1 && r[j].top < r[i].bottom - 1) overlaps++;
    const tile = document.querySelector('.ht-tile').getBoundingClientRect();
    return { pane: Math.round(document.querySelector('.ht-pane--need').getBoundingClientRect().width), tile: Math.round(tile.width), overlaps,
      sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth };
  });
  assert.equal(room.overlaps, 0, `${label}: nothing sits on anything else`);
  assert.equal(room.sideways, false, `${label}: no sideways scroll`);
  /* The page's width less its margins: 900px and more on a desktop, nearly the whole screen on an iPad. */
  if (!phone) assert.ok(room.pane >= Math.min(900, width - 120), `${label}: step 2 has the page's width (${room.pane}px)`);
  assert.ok(room.tile >= 140, `${label}: each tile has room (${room.tile}px)`);

  /* Real taps: Playwright refuses if anything is over the button. */
  if (process.env.SHOT_DIR) await p.screenshot({ path: `${process.env.SHOT_DIR}/${label.replace(/\W+/g, '-')}.png` });
  for (const issue of ['Damp', 'Mould']) {
    const t = p.locator(`.ht-tile[data-issue="${issue}"]`);
    await t.click();
    assert.equal(await t.getAttribute('aria-pressed'), 'true', `${label}: ${issue} shows as picked`);
  }
  await p.locator('.ht-cell[data-service="damp"][data-size="full-house"]').click();
  assert.equal(await p.innerText('.ht-pane--need .ht-total .btn'), 'Choose a time');
  await p.click('.ht-pane--need .ht-total .btn');
  await p.waitForFunction(() => !document.querySelector('.ht-pane--need'), null, { timeout: 15000 });
  /* Back to step 2: the picks are still there. */
  await p.click('.ht-back');
  await p.waitForSelector('.ht-tile', { timeout: 15000 });
  assert.equal(await p.getAttribute('.ht-tile[data-issue="Damp"]', 'aria-pressed'), 'true', `${label}: kept after Back`);
  assert.equal(await p.getAttribute('.ht-tile[data-issue="Mould"]', 'aria-pressed'), 'true', `${label}: kept after Back`);
  /* The enquiry is saved behind the times step (it opens at once), so wait for it rather than read once. */
  let row;
  for (let i = 0; i < 50; i++) {
    row = (await pool.query('select issues, address_line1 from leads where lower(email) = $1 order by id desc limit 1', [email])).rows[0];
    if ((row?.issues || []).length >= 2) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  assert.deepEqual([...(row?.issues || [])].sort(), ['Damp', 'Mould'], `${label}: the issues reach the enquiry`);
  assert.equal(row.address_line1, 'Flat 2A, Rose Court');
  assert.deepEqual(errors, []);
  await ctx.close();
}

for (const [name, path] of PAGES) {
  for (const [size, width, height] of SIZES) {
    test(`${name} at ${size} size: step 2 has room, issues and a survey picked, kept after Back, saved`, { skip: !chromium && 'no browser' }, () => run(path, width, height, `${name} ${size}`));
  }
}
/* iPads, both ways round, by touch: the page's columns stack below 1080 wide. */
const TABLETS = [['iPad portrait', 820, 1180], ['iPad landscape', 1180, 820], ['iPad Pro landscape', 1366, 1024]];
for (const [size, width, height] of TABLETS) {
  for (const [name, path] of [PAGES[1], PAGES[6]]) {
    test(`${name} on an ${size} (${width} x ${height}): the same`, { skip: !chromium && 'no browser' }, () => run(path, width, height, `${name} ${size}`, true));
  }
}
for (const [name, path, width] of WIDE) {
  test(`${name} at ${width} wide: the same`, { skip: !chromium && 'no browser' }, () => run(path, width, 900, `${name} ${width}`));
}

test('the whole address typed into the town box is taken as the first line', { skip: !chromium && 'no browser' }, async () => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, ...mobile(true), hasTouch: true });
  /* Nothing leaves the test machine: the form's backup email went to FormSubmit from 127.0.0.1 (the owner, 18 Dec 2026). */
  await ctx.route(/^https?:\/\/(?!127\.0\.0\.1[:/])/, (r) => r.abort());
  const p = await ctx.newPage();
  await p.goto(base + '/pricing/ati.html'); await p.waitForSelector('#ht-next');
  await p.fill('#f-name', 'Sam Lee'); await p.fill('#f-phone', '07700 900789'); await p.fill('#f-email', 'sam.town@example.com');
  await p.fill('#f-postcode', 'SE18 3NJ'); await p.fill('#f-town', 'The Old Rectory, Church Lane, London');
  await p.click('#ht-next');
  await p.waitForSelector('.ht-tile', { timeout: 15000 });
  assert.deepEqual(await p.evaluate(() => [document.getElementById('f-addr1').value, document.getElementById('f-town').value]), ['The Old Rectory, Church Lane, London', ''], 'through to step 2, the address as the first line');
  await ctx.close();
});
