/**
 * Writes each survey company's look and staff menu from lib/survey-brands.js (the owner, 20 Dec 2026: a
 * new company is a quick add-on). Run by `npm run build:pages` before the assets are stamped, so a brand
 * added to the registry gets, with nothing else touched:
 *   its website colours, customer page colours and header lockup (public/assets/area.css, portal.css,
 *   header.css), its staff area's accent and logo (public/staff/area.css), and the registry the staff
 *   screens read (public/staff/area.js, DSSURVEY and the business tabs).
 * Each file keeps its own words outside the markers; only what sits between them is written here.
 * ATi and DampScan keep their hand-made styles; every brand with a `palette` is written.
 *
 *   node scripts/brand-kit.js          writes the blocks
 *   node scripts/brand-kit.js --check  fails if a block is not what the registry says
 */
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { SURVEY_BRANDS, SURVEY_BUSINESSES, KIT_SITES, OWN_BUSINESSES, staffRegistry } from '../lib/survey-brands.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const START = '/* brand-kit:start (scripts/brand-kit.js writes this from lib/survey-brands.js) */';
const END = '/* brand-kit:end */';
const rgba = (p, a) => `rgba(${p.accentRgb},${a})`;

/* The website, from DampScan's template: every colour role its pages use. */
function siteCss(site) {
  const b = SURVEY_BRANDS[site], p = b.palette;
  return `/* ${b.name}: its own colours. */
:root[data-site="${b.code}"]{
  --bg:${p.bg};--bg-2:${p.bg2};--card:${p.card};
  --line:rgba(255,255,255,.08);--line-strong:rgba(255,255,255,.15);
  --accent:${p.accent};--accent-hi:${p.accentHi};--accent-soft:${rgba(p, '.12')};
  --text:${p.text};--muted:${p.muted};--muted-2:${p.muted2};--on-accent:${p.onAccent};
  --card-2:${p.card2};--card-shadow:rgba(0,0,0,.85);
  --warn:#f0a08b;--warn-soft:rgba(232,131,107,.06);
  --head-bg:rgba(${p.headRgb},.88);--head-solid:${p.bg};
}`;
}

/* The customer's own page. */
function portalCss(site) {
  const b = SURVEY_BRANDS[site], p = b.palette;
  return `/* ${b.name}. */
:root[data-site="${b.code}"] { --bg:${p.bg}; --bg-2:${p.bg2}; --card:${p.card}; --card-2:${p.card2}; --line:rgba(255,255,255,.08); --line-strong:rgba(255,255,255,.16);
  --accent:${p.accent}; --accent-hi:${p.accentHi}; --accent-soft:${rgba(p, '.14')}; --text:${p.text}; --muted:${p.muted}; --muted-2:${p.muted2}; --on-accent:${p.onAccent};
  --good:#52d39a; --good-soft:rgba(82,211,154,.13); --warn:#f0b867; --warn-soft:rgba(240,184,103,.12); --bad:#f0a08b; --bad-soft:rgba(240,160,139,.12);
  --link:var(--accent-hi); --shadow:0 1px 0 rgba(255,255,255,.04) inset,0 12px 30px -16px rgba(0,0,0,.8); color-scheme:dark; }
:root[data-site="${b.code}"] .pt-btn.pay { background:#fff; color:${p.bg}; }`;
}

/* The website header's lockup: the mark beside the word and its tag line. */
function headerCss(site) {
  const c = SURVEY_BRANDS[site].code;
  return `[data-site="${c}"] .logo{--logo-size:20px;gap:10px}
[data-site="${c}"] .logo img{width:34px;height:34px;display:block;border-radius:8px}
[data-site="${c}"] .logo-type{display:flex;flex-direction:column;gap:calc(var(--logo-size) * .22)}
[data-site="${c}"] .logo-word{font-family:'Plus Jakarta Sans',system-ui,sans-serif;font-weight:800;font-size:var(--logo-size);letter-spacing:-.03em;text-transform:uppercase;white-space:nowrap}
[data-site="${c}"] .logo-word .scan{color:var(--accent)}
[data-site="${c}"] .logo-tag{font-size:max(9px,calc(var(--logo-size) * .38));letter-spacing:.14em;text-transform:uppercase;color:var(--muted-2);font-weight:600;white-space:nowrap}`;
}

/* The staff area of each company with its own books: its accent, so it is plain which business is on screen. */
function staffCss(business) {
  const b = SURVEY_BUSINESSES[business];
  const p = SURVEY_BRANDS[b.sites[0]].palette;
  if (!p) return '';
  return `:root[data-area="${business}"]{--accent:${p.accent};--accent-hi:${p.accentHi};--accent-soft:${rgba(p, '.13')};--accent-ring:${rgba(p, '.4')}}
:root[data-area="${business}"] .btn--primary{color:${p.onAccent};box-shadow:0 6px 22px -8px ${rgba(p, '.7')}}
.logo--${business}{gap:8px}
.logo--${business} img{width:30px;height:30px;display:block}`;
}

const FILES = {
  'public/assets/area.css': () => KIT_SITES.map(siteCss).join('\n\n'),
  'public/assets/portal.css': () => KIT_SITES.map(portalCss).join('\n'),
  'public/assets/header.css': () => KIT_SITES.map(headerCss).join('\n'),
  'public/staff/area.css': () => OWN_BUSINESSES.map(staffCss).filter(Boolean).join('\n'),
  'public/staff/area.js': () => `  var REGISTRY = ${JSON.stringify(staffRegistry())};`
};

function place(text, block, file) {
  const from = text.indexOf(START), to = text.indexOf(END);
  if (from === -1 || to === -1 || to < from) throw new Error(`${file}: brand-kit markers missing`);
  return text.slice(0, from + START.length) + '\n' + block + '\n' + text.slice(to);
}

/** Writes every block; with check, returns the files that are out of step instead. */
export async function writeBrandKit(root = ROOT, { check = false } = {}) {
  const stale = [];
  for (const [file, make] of Object.entries(FILES)) {
    const path = join(root, file);
    const text = await readFile(path, 'utf8');
    const next = place(text, make(), file);
    if (next === text) continue;
    if (check) stale.push(file); else await writeFile(path, next, 'utf8');
  }
  return stale;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const check = process.argv.includes('--check');
  const stale = await writeBrandKit(ROOT, { check });
  if (check && stale.length) { console.error(`Out of step with lib/survey-brands.js: ${stale.join(', ')}. Run node scripts/brand-kit.js.`); process.exit(1); }
  console.log(check ? 'Brand kit in step.' : 'Brand kit written.');
}
