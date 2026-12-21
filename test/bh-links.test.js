/**
 * Every staff link the server builds carries its business (the audit, 21 Dec 2026: a BH enquiry's alert
 * opened ATi and DampScan's Scheduling, which had no card for it). The survey pages go through page(),
 * jobPage() or leadPage() in lib/alert-words.js, which add ?area= for a business beside the main one.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { page, jobPage, leadPage } from '../lib/alert-words.js';
import { enquiryAlert } from '../lib/alert-enquiry.js';
import { enquiryText, pickText } from '../lib/staff-sms.js';
import { DAMP_GROUP, OWN_BUSINESSES, sitesOf } from '../lib/survey-brands.js';

async function files(dir) {
  const out = [];
  for (const e of await readdir(new URL(`../${dir}/`, import.meta.url), { withFileTypes: true })) {
    if (e.isDirectory()) out.push(...await files(`${dir}/${e.name}`));
    else if (e.name.endsWith('.js')) out.push(`${dir}/${e.name}`);
  }
  return out;
}

const own = sitesOf(OWN_BUSINESSES[0])[0];

test('an enquiry link opens Scheduling in its own business', () => {
  assert.equal(leadPage(DAMP_GROUP[0], 5), '/schedule.html?area=damp#lead-5');
  assert.equal(leadPage(own, 7), `/schedule.html?area=${OWN_BUSINESSES[0]}#lead-7`);
  assert.equal(jobPage(own, 9), `/surveys.html?area=${OWN_BUSINESSES[0]}#job-9`);
  assert.equal(page('day.html', own), `/day.html?area=${OWN_BUSINESSES[0]}`);
});

test("an own business's enquiry alert and owners' text open its own Scheduling", () => {
  const lead = { first_name: 'Kim', postcode: 'BH1 1AA', phone: '07700900123', issues: ['Mould'], site: own, id: 7 };
  const a = enquiryAlert(own, 7, lead);
  assert.equal(a.path, `/schedule.html?area=${OWN_BUSINESSES[0]}#lead-7`);
  assert.ok(a.actions.find((x) => x.label === 'Open').url.endsWith(a.path));
  assert.ok(enquiryText(own, 7, lead).endsWith(`/schedule.html?area=${OWN_BUSINESSES[0]}#lead-7`));
  assert.ok(pickText(lead, 'Mon 4 Jan 10:00', 'Tom').endsWith(`/schedule.html?area=${OWN_BUSINESSES[0]}#lead-7`));
});

test('no file under lib/ builds a survey staff path by hand: it goes through page(), jobPage() or leadPage()', async () => {
  const bare = /['"`]\/(schedule|day|surveys)\.html(?=['"`#?])|['"`]\/staff\/(schedule|day|surveys|lab)\.html/;
  const bad = [];
  for (const f of await files('lib')) {
    if (f === 'lib/alert-words.js' || f.startsWith('lib/generated/')) continue;
    const s = await readFile(new URL(`../${f}`, import.meta.url), 'utf8');
    s.split('\n').forEach((line, i) => { if (bare.test(line)) bad.push(`${f}:${i + 1}`); });
  }
  assert.deepEqual(bad, []);
});
