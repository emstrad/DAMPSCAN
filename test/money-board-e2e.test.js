/**
 * The money board in a real browser (the owner, 24 Dec 2026): a payment lands
 * (in the list, on the number, green then gold), pay takes it down with the
 * payday tiles, what came in while it was off plays back, a tick that becomes a
 * bank line is not new money, and every Try it moment runs without an error.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';

let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }
const skip = { skip: !chromium && 'no browser' };
const root = new URL('../public', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.svg': 'image/svg+xml' };
let server, base, browser, posts = [];
const DAY = '2027-02-03', NOON = new Date(`${DAY}T12:00:00Z`);
const pays = (key, name, pence, extra = {}) => ({ key, at: `${DAY}T11:00:00Z`, day: DAY, name, area: 'SE4', pence, net: pence - 300, how: 'Card', full: false, price: 29500, ...extra });
const view = (extra = {}) => ({ ok: true, v: 'dev|' + Math.random(), owner: true, link: { on: false }, total: 717242, tide: 409773, tideAt: `${DAY}T08:00:00Z`, tideBy: 'Scott', stripe: 307469, estimate: false, taxPot: 369274, owed: 328534,
  days: [66000, 82500, 14750], today: 14750, week: 163250, month: 163250, weekDays: [0, 66000, 14750, 0, 0], weekCount: 4, best: { day: { on: '2027-01-18', pence: 194000 }, week: { on: '2027-01-04', pence: 400000 }, month: { on: '2027-01', pence: 1348400 } }, streak: 12,
  race: { month: '2027-01', then: 90000 }, in: [pays('p1', 'Kim', 14750)], paid: [{ key: 'o1', who: 'Tom', day: '2027-01-29', pence: 213290 }], next: { day: '2027-02-04', time: '09:00', who: 'Ronnie', area: 'CT10' }, ahead: { n: 4, pence: 118000 }, options: {}, ...extra });

before(async () => {
  if (!chromium) return;
  server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    try { const body = await readFile(join(root, path)); res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

/* The page at a fixed moment with its own clock, so nothing waits for real seconds. */
async function open(state, { at = NOON, width = 1920, height = 1080, seen = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, timezoneId: 'Europe/London', locale: 'en-GB' });
  const p = await ctx.newPage(); p.errors = []; p.posts = [];
  p.on('pageerror', (e) => p.errors.push(e.message)); p.on('console', (m) => { if (['error', 'warning'].includes(m.type())) p.errors.push(m.text()); });
  await p.clock.install({ time: at });
  await p.route('**/api/admin/board*', async (r) => {
    if (r.request().method() === 'POST') { posts.push(r.request().postDataJSON()); p.posts.push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true, path: '/staff/money-board.html#k=abc' } }); }
    return r.fulfill({ json: state.now });
  });
  if (seen) await p.addInitScript((s) => { if (!localStorage.getItem('mb-seen')) localStorage.setItem('mb-seen', JSON.stringify(s)); }, seen);
  await p.goto(`${base}/staff/money-board.html`);
  await p.clock.runFor(1500);
  return p;
}
/* The page's clock only moves when told to, so a wait nudges it. */
async function until(p, fn, step = 60) { for (let i = 0; i < 120; i += 1) { if (await p.evaluate(fn)) return; await new Promise((r) => setTimeout(r, 20)); await p.clock.runFor(step); } throw new Error('never happened: ' + fn); }
const number = (p) => p.locator('#big').getAttribute('aria-label');

test('a payment lands on the number, green while it counts; pay takes it down', skip, async () => {
  const state = { now: view() };
  const p = await open(state);
  assert.equal(await number(p), '£7,172.42');
  assert.match(await p.locator('#race').innerText(), /£733 ahead of January/);
  assert.match(await p.locator('#month').innerText(), /12 days in a row/);
  assert.match(await p.locator('#next').innerText(), /Next: Thursday 09:00, Ronnie, CT10/);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-rest.png' });

  state.now = view({ total: 738892, stripe: 329119, today: 37000, month: 185500, week: 185500, days: [66000, 82500, 37000], in: [pays('p2', 'Andrea', 22250, { full: true, price: 44500, net: 21650 }), pays('p1', 'Kim', 14750)] });
  await until(p, () => document.querySelector('#in-list .is-new'), 150);
  await until(p, () => document.querySelector('.mb-big.is-live')); /* green while it lands */
  assert.match(await p.locator('#note').innerText(), /\+£222\.50\s*Andrea, SE4, paid in full/);
  if (process.env.SHOT) { await p.clock.runFor(1100); await p.screenshot({ path: process.env.SHOT + '-lands.png' }); }
  await p.clock.runFor(12000);
  assert.equal(await p.locator('.mb-big.is-live').count(), 0, 'and gold again');
  assert.equal(await number(p), '£7,388.92');
  const faces = await p.evaluate(() => [...document.querySelectorAll('#big .fl')].map((t) => t.querySelector('.a').textContent + t.querySelector('.b').textContent).join(''));
  assert.equal(faces, '££77,,338888..9922', 'both halves of every tile settled');

  state.now = view({ total: 638892, tide: 309773, stripe: 329119, today: 37000, month: 185500, week: 185500, in: state.now.in, paid: [{ key: 'o2', who: 'Ronnie', day: DAY, pence: 100000 }, { key: 'o1', who: 'Tom', day: '2027-01-29', pence: 213290 }] });
  await until(p, () => /RONNIE PAID £1,000/.test(document.getElementById('big').getAttribute('aria-label')), 150);
  if (process.env.SHOT) { await p.clock.runFor(1200); await p.screenshot({ path: process.env.SHOT + '-payday.png' }); }
  for (let i = 0; i < 8; i += 1) await p.clock.runFor(2000);
  assert.equal(await number(p), '£6,388.92');
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

test('while you were out: only what is new plays back, and a tick that became a bank line does not', skip, async () => {
  const kim = pays('p1', 'Kim', 14750), seen = { at: NOON.getTime() - 14 * 3600000, day: '2027-02-02', paid: ['o1'], rows: [{ key: 't9-Deposit', name: 'Raj', area: 'SE4', pence: 10750, at: '2027-02-02T18:00:00Z' }] };
  const state = { now: view({ in: [kim, pays('p5', 'Raj', 10750, { how: 'Bank', at: `${DAY}T09:00:00Z` })] }) };
  const p = await open(state, { seen });
  assert.match(await p.locator('#note').innerText(), /While you were out\s*1 payment/);
  assert.equal(await number(p), '£7,027.92');
  for (let i = 0; i < 10; i += 1) await p.clock.runFor(1500);
  assert.equal(await number(p), '£7,172.42');
  /* Nothing new: the next look plays nothing. */
  state.now = view({ in: state.now.in });
  await p.clock.runFor(10500);
  assert.equal(await p.locator('.mb-big.is-live').count(), 0);
  assert.deepEqual(p.errors, []);
  await p.context().close();
});

test('it rests at night, sleeps at 9pm and never asks', skip, async () => {
  const state = { now: view() };
  const p = await open(state, { at: new Date(`${DAY}T22:30:00Z`) });
  let asked = 0; p.on('request', (r) => { if (r.url().includes('/api/admin/board')) asked += 1; });
  assert.equal(await p.locator('body.is-night').count(), 1);
  await p.clock.runFor(60000);
  assert.equal(asked, 0);
  await p.context().close();
});

test('Friday\'s round-up and the tumbleweed come once, on their day', skip, async () => {
  const p = await open({ now: view({ today: 0 }) }, { at: new Date('2027-02-05T14:59:50Z') });
  await p.clock.runFor(16000);
  assert.equal(await p.locator('.mb-weed').count(), 1);
  await p.context().close();
  const f = await open({ now: view() }, { at: new Date('2027-02-05T16:59:50Z') });
  await f.clock.runFor(16000);
  assert.match(await f.locator('#over').innerText(), /This week/);
  for (let i = 0; i < 16; i += 1) await f.clock.runFor(2000);
  assert.equal(await f.locator('#over').isVisible(), false);
  assert.deepEqual([...p.errors, ...f.errors], []);
  await f.context().close();
});

test('settings: the Tide balance, a switch, the wall link, and every Try it, on a phone too', skip, async () => {
  /* Both sizes at once: this is the longest test there is. */
  await Promise.all([{ width: 1366, height: 768 }, { width: 390, height: 844 }].map(async (size) => {
    const p = await open({ now: view() }, size);
    if (size.width === 390 && process.env.SHOT) await p.screenshot({ path: process.env.SHOT + '-phone.png' });
    const gear = async () => { await p.mouse.move(200, 200); await p.mouse.move(210, 210); await p.click('#gear'); await p.waitForSelector('#set[open]'); };
    await gear();
    if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT + `-settings-${size.width}.png` });
    await p.fill('#set input[inputmode=decimal]', '£4,097.73'); await p.click('#set form button');
    await until(p, () => !document.getElementById('set').open);
    await gear();
    await p.locator('#set .mb-sw', { hasText: 'Tumbleweed' }).locator('input').uncheck();
    await p.locator('#set button', { hasText: 'Make a link' }).click();
    await p.waitForSelector('#set input[readonly]');
    assert.match(await p.locator('#set input[readonly]').inputValue(), /money-board\.html#k=abc$/);
    assert.deepEqual(p.posts.map((b) => b.op), ['tide', 'options', 'link']); assert.equal(p.posts[0].pence, 409773);
    for (const name of ['Deposit', 'Paid in full', 'Big one', 'Record', 'Gold rain', 'Payday', 'Round-up', 'Tumbleweed']) {
      if (!(await p.locator('#set[open]').count())) await gear();
      await p.locator('#set .mb-try button', { hasText: name }).last().click();
      await p.clock.runFor(700);
      if (name === 'Gold rain' && process.env.SHOT && size.width > 400) { await p.clock.runFor(1500); await p.screenshot({ path: process.env.SHOT + '-rain.png' }); }
      if (name === 'Record' && process.env.SHOT && size.width > 400) await p.screenshot({ path: process.env.SHOT + '-record.png' });
      for (let i = 0; i < 20; i += 1) await p.clock.runFor(1500);
      assert.equal(await number(p), '£7,172.42', `${name} ends on the real number`);
    }
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    assert.deepEqual(p.errors, []);
    await p.context().close();
  }));
});
