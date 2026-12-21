/**
 * Adds a survey company (the owner, 20 Dec 2026: "we plan to add many, so it needs to be a quick add-on").
 * Copies BH Damp Survey's set-up, the first company built this way, under the new name, so the new
 * company has everything BH has the moment the build runs: its website on DampScan's template, its
 * staff area with the same survey systems, its own books and split, Payouts, its patch and texts.
 *
 *   npm run new-company -- --key=sw --name="SW Damp Survey" --host=swdampsurvey.co.uk --town=Exeter \
 *     --region=Devon --postcodes=EX,TQ,PL --phone="01392 000000" --accent=#d9a441 --bg=#13233a
 *
 * What it writes (each a copy of BH's, its name, host and town swapped in):
 *   lib/survey-brands.js       the brand and its business (split: Scott and Tom, half each, after 20% tax)
 *   db/schema.sql              its businesses row, its split, one survey per enquiry, its managers
 *   middleware.js              its files in the matcher
 *   public/<key>.html          its home page, robots-<key>.txt, llms-<key>.txt, assets/<key>-logo.svg
 *   content/pricing-<key>.js   its prices page, content/area-groups-<key>.js its Areas page
 * Then runs the brand kit. What it cannot write is the words: see docs/new-company.md for the list
 * (area pages, services, guides, the home page's own copy), which the build's checks hold it to.
 */
import { readFile, writeFile, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { SURVEY_BRANDS, SURVEY_BUSINESSES } from '../lib/survey-brands.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const FROM = 'bh';
const args = Object.fromEntries(process.argv.slice(2).map((a) => a.replace(/^--/, '').split(/=(.*)/s).slice(0, 2)));
const need = ['key', 'name', 'host', 'town', 'region', 'postcodes'];
const missing = need.filter((k) => !args[k]);
if (missing.length) {
  console.error(`Give ${missing.map((k) => `--${k}`).join(', ')}. See docs/new-company.md.`);
  process.exit(1);
}
const key = args.key.toLowerCase();
if (!/^[a-z]{2,12}$/.test(key)) { console.error('--key is a few lower case letters, like sw.'); process.exit(1); }
if (SURVEY_BRANDS[key] || SURVEY_BUSINESSES[key] || ['damp', 'roofing', 'ac', 'ati'].includes(key)) { console.error(`${key} is taken.`); process.exit(1); }
const name = args.name, host = args.host.replace(/^https?:\/\//, '').replace(/\/$/, ''), town = args.town, region = args.region;
const postcodes = args.postcodes.toUpperCase().split(',').map((p) => p.trim()).filter(Boolean);
const word = name.split(' ')[0], rest = name.slice(word.length);
const codes = Object.values(SURVEY_BRANDS).map((b) => Number(b.code.slice(1)));
const code = `s${Math.max(...codes) + 1}`;
const accent = args.accent || '#e8b85c', bg = args.bg || '#0b2125';
const hex = (h) => h.replace('#', '').match(/../g).map((x) => parseInt(x, 16));
const shade = (h, f) => `#${hex(h).map((c) => Math.max(0, Math.min(255, Math.round(c * f))).toString(16).padStart(2, '0')).join('')}`;
const phone = args.phone || null;
const e164 = phone ? `+44${phone.replace(/\D/g, '').replace(/^0/, '')}` : null;
const q = (t) => `'${String(t).replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;

async function edit(file, fn) {
  const path = join(ROOT, file);
  const before = await readFile(path, 'utf8');
  const after = fn(before);
  if (after === before) throw new Error(`${file}: nothing changed, is its marker still there?`);
  await writeFile(path, after, 'utf8');
  console.log(`  ${file}`);
}
async function copy(from, to, swap) {
  const path = join(ROOT, to);
  try { await access(path); console.log(`  ${to} (kept, already there)`); return; } catch { /* write it */ }
  await writeFile(path, swap(await readFile(join(ROOT, from), 'utf8')), 'utf8');
  console.log(`  ${to}`);
}
/* BH's own words, swapped for the new company's. The places BH names are left for the words to be rewritten. */
const swap = (t) => t.replaceAll('BH Damp Survey', name).replaceAll('bhdampsurvey.co.uk', host)
  .replaceAll('Bournemouth, Poole and Dorset', `${town} and ${region}`).replaceAll('Bournemouth', town).replaceAll('Dorset', region)
  .replaceAll('-bh.', `-${key}.`).replaceAll('/bh-logo.svg', `/${key}-logo.svg`).replaceAll('data-site="s3"', `data-site="${code}"`).replaceAll("'s3-", `'${code}-`).replaceAll("dataLayerEvent: 's3'", `dataLayerEvent: '${code}'`)
  .replaceAll('020 3432 4559', phone || '').replaceAll('+442034324559', e164 || '');

const palette = { bg, bg2: shade(bg, 0.78), card: shade(bg, 1.45), card2: shade(bg, 1.25), accent, accentHi: shade(accent, 1.12),
  accentRgb: hex(accent).join(','), text: '#f3efe6', muted: '#b4c7c4', muted2: '#86a3a0', onAccent: shade(bg, 1.1), headRgb: hex(bg).join(',') };

const brand = `  /* ${name}, ${town} (npm run new-company). */
  ${key}: {
    name: ${q(name)}, short: ${q(word)}, label: ${q(town)}, business: ${q(key)}, build: ${q(key)}, code: ${q(code)},
    origin: ${q(`https://${host}`)}, host: ${q(host)}, phone: ${e164 ? q(e164) : 'null'}, phoneLabel: ${phone ? q(phone) : 'null'}, textFrom: ${q(`TWILIO_FROM_${key.toUpperCase()}`)}, review: ${q(`REVIEW_URL_${key.toUpperCase()}`)},
    place: ${q(`GOOGLE_PLACE_ID_${key.toUpperCase()}`)}, landline: ${q(args.landline || phone || '01234 567890')},
    patch: ${q(town.toLowerCase())}, postcodes: ${JSON.stringify(postcodes).replace(/"/g, "'")}, region: { name: ${q(`${town} and ${region}`)}, areas: ${JSON.stringify(postcodes).replace(/"/g, "'")} },
    mark: { word: [${q(word)}, ${q(rest.trim().split(' ')[0] || 'Damp')}], tag: 'Independent Damp Surveys' },
    files: { home: '/${key}.html', robots: '/robots-${key}.txt', sitemap: '/sitemap-${key}.xml', llms: '/llms-${key}.txt' },
    form: ['Book your survey', 'Takes about 30 seconds.'], where: ${q(`${town} and ${region}`)}, tourBar: ${q(`${bg};--yp-ink:#f3efe6`)},
    site: { img: '/assets/${key}-logo.svg', word: [${q(word)}, ${q(rest)}], tag: ${q(`${town} & ${region}`)}, strap: ${q(`Independent damp, mould and timber surveys across ${town} and ${region}`)},
      locality: ${q(`${town}, ${region}`)}, served: ${q(`${town} and ${region}`)}, areasServed: [${q(town)}, ${q(region)}] },
    palette: ${JSON.stringify(palette).replace(/"([a-zA-Z0-9]+)":/g, '$1: ').replace(/"/g, "'").replace(/,(?=[a-z])/g, ', ')},
    leadEmail: { to: 'tom@atidampsurvey.co.uk', subjectPrefix: ${q(`${word} Damp, `)} },
    seo: { region: ${q(region)}, lead: 'Survey and report only, no treatment sold, so nothing to push.' }
  },
  /* new-company:brands */`;
const business = `  ${key}: { name: ${q(name)}, sites: [${q(key)}], taxBp: 2000, shares: { scott: 5000, tom: 5000 }, payouts: true, recruits: false,
    accent: ${q(accent)}, onAccent: ${q(palette.onAccent)}, logo: { img: '/assets/${key}-logo.svg', word: [${q(word)}, ' Damp'] } },
  /* new-company:businesses */`;

console.log(`Adding ${name} (${key}, page code ${code}):`);
await edit('lib/survey-brands.js', (t) => t.replace('  /* new-company:brands */', brand).replace('  /* new-company:businesses */', business));
await edit('db/schema.sql', (t) => `${t.trimEnd()}

-- ${name} (npm run new-company): its business, its split (Scott and Tom, half each, after 20% tax and the
-- surveyor's fee), one survey per enquiry, and whoever manages ATi manages it too, once.
insert into businesses (slug, name, payout_model, tax_reserve_bp) values ('${key}', ${q(name)}, 'damp', 2000) on conflict (slug) do nothing;
insert into company_splits (site, shares, tax_bp, lead_bp) values ('${key}', '{"scott": 5000, "tom": 5000}', 2000, 0) on conflict (site) do nothing;
create unique index if not exists jobs_lead_unique_${key}_idx on jobs (lead_id) where lead_id is not null and site = '${key}';
do $$
begin
  if not exists (select 1 from cron_beats where name = '${key}_grants') then
    insert into grants (person_id, business_slug, level)
      select person_id, '${key}', 'manage' from grants where business_slug = 'ati-london' and level = 'manage'
    on conflict do nothing;
    insert into cron_beats (name) values ('${key}_grants');
  end if;
end $$;
`);
await edit('middleware.js', (t) => t.replace("    /* new-company:matcher */", `    '/${key}.html', '/robots-${key}.txt', '/sitemap-${key}.xml', '/llms-${key}.txt',\n    /* new-company:matcher */`));
const files = SURVEY_BRANDS[FROM].files;
await copy(`public${files.home}`, `public/${key}.html`, swap);
await copy(`public${files.robots}`, `public/robots-${key}.txt`, swap);
await copy(`public${files.llms}`, `public/llms-${key}.txt`, swap);
await copy('content/pricing-bh.js', `content/pricing-${key}.js`, (t) => swap(t).replace('export const bh = {', `export const ${key} = {`).replace("site: 'bh'", `site: '${key}'`));
await copy('content/area-groups-bh.js', `content/area-groups-${key}.js`, () => `/** ${name}'s area groups for its Areas page (content/area-groups.js reads it). */
export const groups = {
  groups: [],
  top: []
};
`);
await copy('public/assets/bh-logo.svg', `public/assets/${key}-logo.svg`, () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="${name}">
  <rect width="64" height="64" rx="14" fill="${palette.onAccent}"/>
  <path d="M14 33 L32 18 L50 33" fill="none" stroke="${accent}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M19 31 V47 H45 V31" fill="none" stroke="#f3efe6" stroke-width="3.5" stroke-linejoin="round"/>
</svg>
`);
console.log(`\nNext: npm run build:pages, then the words and the set-up in docs/new-company.md.`);
