/* Each damp site's "Our independence" page stands alone: its own brand only,
   the promises and the schema present, and the footer linking it everywhere. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { renderIndependence } from '../scripts/independence-page.js';
import { SITES } from '../scripts/sites.js';

const OTHER = { dampscan: /\bATi\b|atidampsurvey/, ati: /DampScan|dampscan\.co/i };

for (const key of ['dampscan', 'ati']) {
  test(`${key}: independence page names only its own brand`, () => {
    const html = renderIndependence(SITES[key]);
    assert.ok(html.includes(SITES[key].brand));
    assert.doesNotMatch(html, OTHER[key]);
    assert.match(html, /"@type":"AboutPage"/);
    assert.match(html, /"@type":"FAQPage"/);
    assert.match(html, /We do no remedial work/);
    assert.match(html, /<link rel="canonical" href="[^"]+\/our-independence"/);
    assert.doesNotMatch(html, /\u2014/);
  });
}

test('every damp page footer and both home pages link the independence page', () => {
  for (const key of ['dampscan', 'ati']) {
    assert.ok(SITES[key].footerLinks.some((l) => l.href === '/our-independence'));
  }
  for (const file of ['public/index.html', 'public/london.html']) {
    assert.match(readFileSync(file, 'utf8'), /href="\/our-independence"/);
  }
});
