/**
 * "What we've found" on the area pages (the owner, 16 Dec 2026): a survey counts for
 * every area page listing its district, an area is ready at three surveys and the owners
 * are told once, nothing reaches a page until they approve it, and three days unapproved
 * puts it on What's next. Never a name, a street or a price on the page.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const store = new Map();
mock.module('@vercel/blob', { namedExports: {
  put: async (path, body) => { store.set(path, body); return { pathname: path }; },
  get: async (path) => (store.has(path) ? { statusCode: 200, stream: new Response(store.get(path)).body } : null)
} });
mock.module('../lib/blob.js', { namedExports: { blobConfigured: () => true } });
const A = await import('../lib/area-findings.js');
const P = await import('../lib/area-page.js');

const F = (cause, rooms = []) => JSON.stringify({ mainCause: cause, rooms, by: 'Owners', at: new Date().toISOString() });
const KITCHEN = [{ name: 'Kitchen', floor: 'Ground', readingPct: 26 }, { name: 'Rear bedroom', floor: 'First', readingPct: 19 }];
const job = (pc, f, name = 'Kim Lee') => pool.query(`insert into jobs (site, status, customer_name, customer_postcode, job_date, survey_type, survey_price_pence, surveyor, tax_bp, lead_bp, lead_earner, partner_a, partner_b, findings)
  values ('ati-london', 'completed', $1, $2, '2026-12-01', 'full-house', 29500, 'tom', 2000, 0, 'scott', 'tom', 'ben', $3::jsonb)`, [name, pc, f]);

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => { await pool.query('truncate jobs, area_findings, notifications restart identity cascade'); });
after(async () => { await pool.end(); });

test('a district counts for every area page that lists it', () => {
  assert.equal(A.outcode('da6 8aq'), 'DA6');
  assert.equal(A.outcode('SE91SA'), 'SE9');
  const slugs = A.areasFor('DA6 8AQ').map((a) => a.slug);
  assert.ok(slugs.includes('bexley') && slugs.includes('bexleyheath'), slugs.join(' '));
  assert.ok(A.areasFor('ME15 6AA').some((a) => a.slug === 'maidstone' && a.site === 'dampscan'), 'the Kent town pages count too');
});

test('ready at three, told once, on the page only once approved, never a name or a street', async () => {
  await job('SE9 1SA', F('condensation', KITCHEN), 'Ann Street');
  await job('SE9 2AB', F('condensation', KITCHEN));
  let eltham = (await A.areaFigures()).find((a) => a.slug === 'eltham');
  assert.deepEqual([eltham.count, eltham.ready], [2, false]);
  assert.equal(await A.checkAreas(), 0);
  await job('SE9 3CD', F('rising damp'));
  eltham = (await A.areaFigures()).find((a) => a.slug === 'eltham');
  assert.deepEqual([eltham.count, eltham.ready, eltham.causes], [3, true, [{ name: 'condensation', n: 2 }, { name: 'rising damp', n: 1 }]]);
  assert.deepEqual(eltham.rooms.map((r) => r.name), ['kitchen', 'bedroom'], 'rooms that were damp or worth watching in two homes or more');

  const pages = A.areasFor('SE9 1SA').length;
  assert.equal(await A.checkAreas(), pages, 'one alert for each area page SE9 is on');
  assert.equal(await A.checkAreas(), 0, 'told once');
  const n = (await pool.query("select title from notifications where kind = 'area_ready' and title like 'Eltham:%'")).rows;
  assert.equal(n.length, 1);
  assert.match(n[0].title, /^Eltham: what we've found is ready/);

  assert.equal(await A.publicSection('eltham'), null, 'nothing on the page before approval');
  assert.deepEqual(await A.areasWaiting(), [], 'not on What\'s next for three days');
  await pool.query("update area_findings set notified_at = now() - interval '4 days' where slug = 'eltham'");
  assert.deepEqual((await A.areasWaiting()).map((a) => a.slug), ['eltham']);

  await A.setApproved('eltham', true, 'Scott');
  const s = await A.publicSection('eltham');
  assert.deepEqual([s.name, s.count, s.causes.map((c) => [c.label, c.n, c.pct])], ['Eltham', 3, [['condensation', 2, 67], ['rising damp', 1, 33]]]);
  assert.ok(!JSON.stringify(s).match(/Kim|Ann|Street|SE9 1SA|£/), 'no names, streets, postcodes or prices');
  assert.deepEqual(await A.areasWaiting(), [], 'approved: off What\'s next');
  assert.ok(JSON.parse(store.get(P.SNAPSHOT)).eltham, 'the copy the pages read has it');

  /* The page arrives with the section in its HTML, for search engines to read. */
  P.resetCache();
  const html = await P.areaPage('ati', 'eltham');
  assert.match(html, /<h2 id="af-h">Damp surveys in Eltham: what we’ve found<\/h2>/);
  assert.match(html, /2 of 3 homes \(67%\)/);
  assert.match(html, /most common cause of damp we found in Eltham homes was condensation/);
  assert.match(html, /href="\/guides\/condensation-or-rising-damp-london"/);
  assert.doesNotMatch(html, /id="area-findings"[^>]*hidden/);
  assert.doesNotMatch(html.slice(html.indexOf('id="area-findings"'), html.indexOf('</section>', html.indexOf('id="area-findings"'))), /Kim|Ann|SE9 1SA|£/);
  assert.doesNotMatch(await P.areaPage('ati', 'greenwich').then((h) => h.slice(h.indexOf('id="area-findings"') - 30, h.indexOf('id="area-findings"') + 80)), /af-h/, 'Greenwich not approved: still hidden');
  assert.equal(await P.areaPage('dampscan', 'eltham'), null, 'the other brand has no such page');
  assert.equal(await P.areaPage('ati', '../etc'), null);
  assert.equal(await A.publishAreas(), false, 'nothing changed, nothing written');

  await A.setApproved('eltham', false, 'Scott');
  assert.equal(await A.publicSection('eltham'), null, 'taken off the page');
  assert.equal(JSON.parse(store.get(P.SNAPSHOT)).eltham, undefined);
  P.resetCache();
  assert.match(await P.areaPage('ati', 'eltham'), /id="area-findings" data-area="eltham" hidden/);
});
