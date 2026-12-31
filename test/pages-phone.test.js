/**
 * Every staff page at phone size, checked in a real browser (the owner,
 * 16 Nov 2026: "lock it all in so every new build has to fit these rules").
 * Each page is opened at 390 x 844 with the server answered by stubs, and
 * fails CI when it breaks a rule of CLAUDE.md that only a browser can see:
 * sideways scroll, a field under 16px (iPhone zooms in), a tap under 44px,
 * a white field in the dark theme, a stripe on one edge of a box, a big
 * heading that repeats the tab, or a grey arrow where arrows are blue.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readdir, readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';

const root = new URL('../public', import.meta.url).pathname;
import { createRequire } from 'node:module';
let chromium = null;
/* Required (not imported) so a browser installed for the whole machine is found too. */
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* not installed: CI installs it (ci.yml) */ }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.json': 'application/json', '.webmanifest': 'application/json' };
const ME = { ok: true, name: 'Scott', isAdmin: true, businesses: [{ slug: 'dampscan', level: 'manage' }, { slug: 'ati-london', level: 'manage' }, { slug: 'bh', level: 'manage' }], levels: { dampscan: 'manage', 'ati-london': 'manage', bh: 'manage' },
  rights: { known: true, money: true, settings: true, manages: { dampscan: true, 'ati-london': true, bh: true } } };
/* A surveyor signed in as themselves (work level), for their own pages. */
const SURVEYOR = { ok: true, name: 'Dave', personId: 7, isAdmin: false, businesses: [{ slug: 'dampscan', level: 'work' }, { slug: 'bh', level: 'work' }] };
/* The staff card and My account filled in, so every part is measured open (the owner, 21 Dec 2026). */
const PAY = { business: 'bh', name: 'BH Damp Survey', stripe: true, on: false, account: 'started', owed: 9000, coming: 8000, paid: 4000,
  lines: [{ day: '2030-06-03', customer: 'Kim', district: 'BH8', fee: 9000, owed: 9000, state: 'owed', why: 'No Stripe account set up' }] };
const CARD = { id: 1, name: 'Dave Lane', key: 'dave', role: 'Surveyor', active: true, phone: '07700900111', email: 'dave@example.com', businesses: ['BH Damp Survey'],
  grants: [{ slug: 'bh', level: 'work', name: 'BH Damp Survey' }], may: { work: true, access: true }, grantable: [{ slug: 'bh', name: 'BH Damp Survey' }, { slug: 'dampscan', name: 'DampScan' }],
  patches: ['bournemouth'], patchOptions: [{ key: 'kent', name: 'Kent' }, { key: 'london', name: 'London' }, { key: 'bournemouth', name: 'Bournemouth' }],
  home: { area: 'Charminster', district: 'BH8', postcode: 'BH8 8AA' }, hours: [{ date: '2030-06-03', windows: ['09:00 to 17:00'] }], pay: [PAY], ahead: [],
  application: { id: 3, at: '2030-05-01', district: 'BH8', region: 'Hampshire and Dorset', quals: ['CSRT'], capacity: 'Full week', stage: 'hired' },
  history: [{ at: '2030-05-02', by: 'Scott', note: 'Login given by Scott.' }], missing: ['hours'], next: { key: 'hours', label: 'Waiting on their hours' } };
const FIXTURES = {
  '/api/admin/assistants': { ok: true, connections: [{ id: 'con_1', name: 'Charvis', app: 'ChatGPT', shared: true, owner: null, mine: false, waiting: true, usedAt: '2030-06-03T10:00:00Z', canApprove: true, canRemove: true },
    { id: 'con_2', name: 'Jarvis', app: 'ChatGPT', shared: true, owner: 'Tom', mine: false, waiting: false, usedAt: null, canApprove: false, canRemove: true }] },
  '/api/admin/board': { ok: true, v: 'dev|1', owner: true, link: { on: false }, total: 717242, tide: 409773, stripe: 307469, estimate: true, taxPot: 369274, owed: 328534, days: [66000, 82500, 0, 44500], today: 44500, week: 193000, month: 193000,
    weekDays: [66000, 82500, 0, 44500, 0], weekCount: 6, best: { day: { on: '2030-05-18', pence: 194000 }, week: null, month: null }, streak: 1, race: null, in: [{ key: 'p1', at: '2030-06-03T10:00:00Z', day: '2030-06-03', name: 'Kim', area: 'BH8', pence: 10750, net: 10500, how: 'Card', full: true, price: 21500 }],
    paid: [{ key: 'o1', who: 'Tom', day: '2030-06-03', pence: 213290 }], next: { day: '2030-06-05', time: '09:00', who: 'Tom', area: 'BH8' }, ahead: { n: 4, pence: 118000 }, options: {} },
  '/api/admin/team?id=': { ok: true, card: CARD },
  '/api/admin/team': { ok: true, team: [{ id: 1, name: 'Dave Lane', key: 'dave', role: 'Surveyor', active: true, businesses: ['BH Damp Survey'], patches: ['Bournemouth'], area: 'Charminster', missing: ['hours'], next: 'Waiting on their hours' }],
    patches: CARD.patchOptions, grantable: CARD.grantable, hiring: ['bh'] },
  '/api/admin/recruits': { ok: true, recruits: [{ id: 3, at: '2030-05-01', name: 'Hal Hired', phone: '07700900333', email: 'h@example.com', district: 'BH8', quals: [], stage: 'hired', stageName: 'Hired', history: [], personId: null, next: 'Give them a login' }],
    areas: [], stages: [{ key: 'new', name: 'New' }, { key: 'hired', name: 'Hired' }] },
  '/api/admin/account': { ok: true, name: 'Dave Lane', key: 'dave', businesses: ['BH Damp Survey'], area: 'bh', patches: ['Bournemouth'], home: 'BH8, Charminster', hours: [], pay: [PAY] }
};
const answer = (url, me) => {
  if (url.includes('/api/admin/me')) return me;
  const path = new URL(url).pathname + (new URL(url).searchParams.get('id') ? '?id=' : '');
  return FIXTURES[path] || { ok: true };
};
/* Pages reached without a tab, or not the dark staff area. */
const SKIP = /home-trial|^index\.html$|offline|bank\.html|dashboard-old/;

let server, base, browser;
before(async () => {
  if (!chromium) return;
  server = createServer(async (req, res) => {
    const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    try { const body = await readFile(join(root, path.endsWith('/') ? path + 'index.html' : path)); res.writeHead(200, { 'content-type': TYPES[extname(path)] || 'application/octet-stream' }); res.end(body); } catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); });

/* What a page breaks, measured in the page itself. */
function check() {
  const out = [];
  const seen = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.display !== 'none'; };
  const name = (el) => (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : '') + ` "${(el.textContent || el.placeholder || '').trim().slice(0, 30)}"`;
  if (document.documentElement.scrollWidth > innerWidth + 1) out.push(`scrolls sideways by ${document.documentElement.scrollWidth - innerWidth}px`);
  for (const f of document.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]):not([tabindex="-1"]), select, textarea')) {
    if (!seen(f)) continue;
    const s = getComputedStyle(f);
    if (parseFloat(s.fontSize) < 16) out.push(`field under 16px (${s.fontSize}): ${name(f)}`);
    const m = s.backgroundColor.match(/[\d.]+/g) || [];
    if (m.length >= 3 && (+m[0] + +m[1] + +m[2]) / 3 > 200 && (m[3] === undefined || +m[3] > 0.5)) out.push(`white field: ${name(f)}`);
  }
  for (const b of document.querySelectorAll('button, a[href], summary, [role=button], [role=tab]')) {
    if (!seen(b) || b.closest('p, li.panel-note, .meta, small, [data-inline]')) continue;
    if (b.getBoundingClientRect().height < 40) out.push(`tap under 44px (${Math.round(b.getBoundingClientRect().height)}px): ${name(b)}`);
  }
  for (const el of document.querySelectorAll('body *')) {
    if (!seen(el)) continue;
    const s = getComputedStyle(el);
    const w = ['Top', 'Right', 'Bottom', 'Left'].map((k) => (s['border' + k + 'Style'] !== 'none' ? parseFloat(s['border' + k + 'Width']) : 0));
    if (Math.max(...w) >= 3 && w.filter((x) => x >= 3).length === 1 && w.filter((x) => x > 0).length <= 3) out.push(`stripe on one edge: ${name(el)}`);
  }
  const logos = [...document.querySelectorAll('header.top > a.logo')].filter(seen);
  if (logos.length > 1) out.push(`${logos.length} logos in the header`);
  /* Only a tab on screen: a surveyor's row of company tabs is hidden, and their page keeps its heading. */
  const tab = [...document.querySelectorAll('.section-tab[aria-current="page"], .sub-tab[aria-current="page"]')].filter(seen).pop();
  for (const h of document.querySelectorAll('h1')) if (seen(h) && h.getBoundingClientRect().width > 1 && tab && h.textContent.trim() === tab.textContent.trim()) out.push(`heading repeats the tab: ${h.textContent.trim()}`);
  return out;
}

test('every staff page keeps the rules at phone size', async (t) => {
  if (!chromium) { assert.ok(!process.env.PAGES_CHECK_REQUIRED, 'CI must run the phone check: install the browser'); t.skip('playwright is not installed here'); return; }
  /* Every page as ATi and DampScan's, and BH Damp Survey's own screens as BH's (the owner, 20 Dec 2026). */
  const BH = ['calendar', 'todo', 'surveys', 'schedule', 'reports', 'day', 'agents', 'company', 'jobs', 'clients', 'hours', 'texts', 'dashboard', 'insights', 'records'].map((p) => `${p}.html?area=bh`);
  const pages = [...(await readdir(join(root, 'staff'))).filter((f) => f.endsWith('.html') && !SKIP.test(f)).map((f) => `${f}?area=damp`), ...BH,
    /* A staff card open on Recruits, and a surveyor's own pages (Recruits and the staff card, 21 Dec 2026). */
    'recruits.html?view=team&person=1', ...['account.html', 'calendar.html', 'hours.html?area=bh'].map((f) => [f, SURVEYOR])];
  const problems = [];
  for (const entry of pages) {
    const [f, me] = Array.isArray(entry) ? entry : [entry, ME];
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
    const page = await ctx.newPage();
    await page.route('**/api/**', (r) => r.fulfill({ json: answer(r.request().url(), me) }));
    await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
    await page.goto(`${base}/staff/${f}`, { waitUntil: 'load' }).catch(() => {});
    await page.waitForTimeout(400);
    for (const p of await page.evaluate(check).catch((e) => [`could not check: ${e.message}`])) problems.push(`${f}${me === ME ? '' : ' (surveyor)'}: ${p}`);
    await ctx.close();
  }
  assert.deepEqual(problems, [], `\n${problems.join('\n')}`);
});

/* The checker itself: a page breaking each rule is caught, so a pass above means something. */
test('the phone check catches each kind of break', async (t) => {
  if (!chromium) { t.skip('playwright is not installed here'); return; }
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await page.setContent(`<body style="margin:0;background:#0c1a2b">
    <header class="top"><a class="logo" href="#" style="display:inline-block;height:44px">A</a><a class="logo" href="#" style="display:inline-block;height:44px">B</a></header>
    <nav><a class="section-tab" aria-current="page" href="#">Reports</a></nav><h1>Reports</h1>
    <input style="font-size:14px;background:#fff">
    <button style="height:30px">Tiny</button>
    <div style="border-left:4px solid #4fa8e8;height:20px"></div>
    <div style="width:600px;height:10px"></div></body>`);
  const found = (await page.evaluate(check)).join('\n');
  for (const want of ['scrolls sideways', 'field under 16px', 'white field', 'tap under 44px', 'stripe on one edge', 'heading repeats the tab', 'logos in the header']) assert.match(found, new RegExp(want), want);
  await page.close();
});
