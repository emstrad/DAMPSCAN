/**
 * Survey brands in one place (the owner, 20 Dec 2026: BH Damp Survey, a third damp brand run as its own
 * business). No file names the damp brands as a list again; each screen reads one business; BH's split
 * is Scott and Tom, half each, however a BH survey is made.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import pg from 'pg';
import { SURVEY_SITES, SURVEY_IN, DAMP_GROUP, sitesOf, siblingsOf, brandName, businessOf, ownsBusiness } from '../lib/survey-brands.js';
import { surveySites } from '../lib/access.js';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
after(async () => { await pool.end(); });

async function files(dir) {
  const out = [];
  for (const e of await readdir(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true })) {
    if (e.isDirectory()) out.push(...await files(`${dir}/${e.name}`));
    else if (e.name.endsWith('.js')) out.push(`${dir}/${e.name}`);
  }
  return out;
}

test('no file lists the damp brands itself: it reads lib/survey-brands.js', async () => {
  const bad = [];
  for (const f of [...await files('lib'), ...await files('api')]) {
    if (f === 'lib/survey-brands.js' || f.startsWith('lib/generated/')) continue;
    const s = await readFile(new URL(`../${f}`, import.meta.url), 'utf8');
    if (/\[\s*'dampscan',\s*'ati-london'\s*\]|\(\s*'dampscan',\s*'ati-london'\s*\)|'dampscan'\s*\|\|\s*\w+\s*===\s*'ati-london'/.test(s)) bad.push(f);
  }
  assert.deepEqual(bad, []);
});

test('no code names a survey company after ATi and DampScan itself: it reads the registry', async () => {
  const { KIT_SITES, SURVEY_BRANDS } = await import('../lib/survey-brands.js');
  const keys = [...new Set(KIT_SITES.flatMap((k) => [k, SURVEY_BRANDS[k].build]))];
  const hosts = KIT_SITES.map((k) => SURVEY_BRANDS[k].host);
  const bad = [];
  const skip = (f) => f === 'lib/survey-brands.js' || f.startsWith('lib/generated/') || f === 'scripts/new-company.js';
  for (const f of [...await files('lib'), ...await files('api'), ...await files('scripts'), ...await files('public/staff'), 'middleware.js']) {
    if (skip(f)) continue;
    /* The registry block brand-kit.js writes into area.js is the registry itself. */
    const s = (await readFile(new URL(`../${f}`, import.meta.url), 'utf8')).replace(/brand-kit:start[\s\S]*?brand-kit:end/g, '');
    for (const k of keys) if (new RegExp(`'${k}'|"${k}"|[{,]\\s*${k}:\\s`).test(s)) bad.push(`${f}: ${k}`);
    for (const h of hosts) if (s.includes(h)) bad.push(`${f}: ${h}`);
  }
  assert.deepEqual(bad, []);
});

test('the brands and businesses', () => {
  /* ATi and DampScan first, then BH Damp Survey, then any company added after it. */
  assert.deepEqual(SURVEY_SITES.slice(0, 3), ['dampscan', 'ati-london', 'bh']);
  assert.equal(SURVEY_IN, `(${SURVEY_SITES.map((s) => `'${s}'`).join(', ')})`);
  assert.deepEqual(DAMP_GROUP, ['dampscan', 'ati-london']);
  assert.deepEqual(sitesOf('bh'), ['bh']);
  assert.deepEqual(siblingsOf('ati-london'), ['dampscan', 'ati-london']);
  assert.deepEqual(siblingsOf('bh'), ['bh']);
  assert.equal(brandName('bh'), 'BH Damp Survey');
  assert.equal(businessOf('dampscan'), 'damp');
  const tom = { isAdmin: false, businesses: ['dampscan', 'ati-london', 'bh'], levels: { dampscan: 'manage', 'ati-london': 'manage', bh: 'manage' } };
  assert.ok(ownsBusiness(tom, 'bh') && ownsBusiness(tom, 'damp'));
  assert.ok(!ownsBusiness({ isAdmin: false, businesses: ['ati-london'], levels: { 'ati-london': 'work' } }, 'damp'));
});

test('a screen reads one business: ATi and DampScan unless it asks for BH', () => {
  const owners = { isAdmin: true, businesses: ['dampscan', 'ati-london', 'roofing', 'ac', 'bh'], levels: {} };
  const p = (q) => new URLSearchParams(q);
  assert.deepEqual(surveySites(owners, p('')), ['dampscan', 'ati-london']);
  assert.deepEqual(surveySites(owners, p('area=damp')), ['dampscan', 'ati-london']);
  assert.deepEqual(surveySites(owners, p('area=bh')), ['bh']);
  assert.deepEqual(surveySites(owners, p('site=bh')), ['bh']);
  assert.deepEqual(surveySites(owners, p('area=roofing')), ['dampscan', 'ati-london']);
  assert.deepEqual(surveySites({ isAdmin: false, businesses: ['ati-london'], levels: {} }, p('area=bh')), []);
});

test('every BH survey is split Scott and Tom, half each, after 20% tax, whatever made it', async () => {
  const j = (await pool.query(`insert into jobs (site, status, customer_name, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date,
      tax_bp, lead_bp, lead_earner, partner_a, partner_b, shares)
    values ('bh', 'booked', 'Kim Lee', 'full-house', 29500, 'tom', 13000, true, current_date + 3, 1000, 1500, 'scott', 'tom', 'ben', '{"ben": 10000}') returning shares, tax_bp, lead_bp`)).rows[0];
  assert.deepEqual(j, { shares: { scott: 5000, tom: 5000 }, tax_bp: 2000, lead_bp: 0 });
  const d = (await pool.query(`insert into jobs (site, status, customer_name, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, date_set, job_date,
      tax_bp, lead_bp, lead_earner, partner_a, partner_b, shares)
    values ('ati-london', 'booked', 'Kim Lee', 'full-house', 29500, 'tom', 13000, true, current_date + 3, 2000, 0, 'scott', 'tom', 'ben', '{"scott": 4000, "tom": 4000, "ben": 2000}') returning shares`)).rows[0];
  assert.deepEqual(d.shares, { scott: 4000, tom: 4000, ben: 2000 }, 'ATi keeps its own split');
  assert.equal((await pool.query("select name, payout_model from businesses where slug = 'bh'")).rows[0].payout_model, 'damp');
});

test('each company with its own split in lib/survey-brands.js has the same split, its business row and its own text sender in the database', async () => {
  const { OWN_BUSINESSES, SURVEY_BUSINESSES, SURVEY_BRANDS } = await import('../lib/survey-brands.js');
  for (const b of OWN_BUSINESSES) {
    const biz = SURVEY_BUSINESSES[b];
    for (const site of biz.sites) {
      const row = (await pool.query('select shares, tax_bp, lead_bp from company_splits where site = $1', [site])).rows[0];
      assert.ok(row, `company_splits has no row for ${site}: run npm run new-company or add it to db/schema.sql`);
      assert.deepEqual(row, { shares: biz.shares, tax_bp: biz.taxBp, lead_bp: 0 });
      assert.ok((await pool.query('select 1 from businesses where slug = $1', [site])).rows.length, `businesses has no row for ${site}`);
      assert.match(SURVEY_BRANDS[site].textFrom, /^TWILIO_FROM_[A-Z]+$/);
    }
  }
});

test('the staff screens, the colours and the host routing are in step with the registry', async () => {
  const { writeBrandKit } = await import('../scripts/brand-kit.js');
  assert.deepEqual(await writeBrandKit(undefined, { check: true }), [], 'run node scripts/brand-kit.js (npm run build:pages does)');
});
