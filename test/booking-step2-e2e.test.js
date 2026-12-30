/**
 * Step 2 of the damp booking form in a real browser (the owner, 1 Dec 2026:
 * Mario found it squashed on his desktop). At laptop, small desktop and phone
 * sizes: nothing scrolls sideways, every price sits inside the card, one tap
 * on a price picks the survey and its size ("Choose a time"), a second tap
 * takes it off again ("Not sure, continue", never greyed out), and the choice
 * reaches the enquiry; and the tiles never draw tall while the card grows.
 * Any error in the page fails it.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'step2-e2e-secret-long-enough-xxxxxxxxxxx', IP_SALT: 'step2-e2e-salt-long-enough' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
globalThis.fetch = async () => ({ ok: false, status: 503, json: async () => ({}), text: async () => '' });
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }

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

const SIZES = [['laptop', 1366, 768], ['small desktop', 1280, 720], ['old screen', 1024, 768], ['phone', 390, 844]];

for (const [name, width, height] of SIZES) {
  test(`step 2 at ${name} size (${width} x ${height}): fits, one tap picks, a second takes it off`, { skip: !chromium && 'no browser' }, async () => {
    const phone = width < 500;
    const ctx = await browser.newContext({ viewport: { width, height }, isMobile: phone, hasTouch: phone, locale: 'en-GB', timezoneId: 'Europe/London' });
    /* Nothing leaves the test machine: the form's backup email went to FormSubmit from 127.0.0.1 (the owner, 18 Dec 2026). */
    await ctx.route(/^https?:\/\/(?!127\.0\.0\.1[:/])/, (r) => r.abort());
    const p = await ctx.newPage(); const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    await p.goto(base + '/'); await p.waitForSelector('#ht-next');
    const email = `mario.${width}@example.com`;
    await p.fill('#f-name', 'Mario Rossi'); await p.fill('#f-phone', '07700 900123'); await p.fill('#f-email', email);
    await p.fill('#f-postcode', 'SE18 3NJ'); await p.fill('#f-addr1', '12 Shooters Hill'); await p.fill('#f-town', 'London');
    /* Every frame of the grow: the tiles never draw taller than they settle (the owner, 1 Dec 2026). */
    await p.evaluate(() => { window.tallest = 0; const t0 = performance.now(); (function f() { const t = document.querySelector('.ht-tile'); if (t) window.tallest = Math.max(window.tallest, t.getBoundingClientRect().height); if (performance.now() - t0 < 2000) requestAnimationFrame(f); })(); });
    await p.click('#ht-next');
    await p.waitForSelector('.ht-cell', { timeout: 15000 }); await p.waitForTimeout(2100);
    const [tallest, settled] = await p.evaluate(() => [window.tallest, document.querySelector('.ht-tile').getBoundingClientRect().height]);
    assert.ok(tallest <= settled + 1, `the tiles drew ${Math.round(tallest)}px tall while the card grew, ${Math.round(settled)}px once settled`);

    const fit = await p.evaluate(() => {
      const card = document.querySelector('.ht-pane--need').getBoundingClientRect();
      const out = [...document.querySelectorAll('.ht-cell, .ht-add, .ht-tile')].filter((c) => { const r = c.getBoundingClientRect(); return r.left < card.left - 1 || r.right > card.right + 1; });
      return { sideways: document.documentElement.scrollWidth > document.documentElement.clientWidth, outside: out.length, cells: document.querySelectorAll('.ht-cell').length };
    });
    assert.deepEqual(fit, { sideways: false, outside: 0, cells: 8 }, 'eight prices, all inside the card, no sideways scroll');
    const bar = () => p.innerText('.ht-pane--need .ht-total .btn');
    assert.equal(await bar(), 'Not sure, continue');
    assert.equal(await p.isDisabled('.ht-pane--need .ht-total .btn'), false, 'never greyed out');

    const cell = p.locator('.ht-cell[data-service="damp"][data-size="full-house"]');
    await cell.click();
    assert.equal(await bar(), 'Choose a time');
    assert.match(await p.innerText('.ht-pane--need .ht-total'), /£295/);
    await cell.click();
    assert.equal(await bar(), 'Not sure, continue', 'a second tap takes it off');

    await p.locator('.ht-cell[data-service="timber"][data-size="localised"]').click();
    assert.match(await p.innerText('.ht-pane--need .ht-total'), /£310/);
    await p.click('.ht-pane--need .ht-total .btn');
    await p.waitForFunction(() => !document.querySelector('.ht-cell') || document.querySelector('.ht-pane--need').offsetParent === null, null, { timeout: 15000 });
    /* The enquiry and its survey are saved behind the times step, never before it, so a slow machine is given time. */
    let row;
    for (let i = 0; i < 40 && !row?.survey_choice; i += 1) {
      await p.waitForTimeout(250);
      row = (await pool.query(`select survey_choice from leads where lower(email) = $1 order by id desc limit 1`, [email])).rows[0];
    }
    assert.equal(row?.survey_choice?.service, 'timber', 'the choice reaches the enquiry');
    assert.deepEqual(errors, []);
    await ctx.close();
  });
}
