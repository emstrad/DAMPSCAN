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
/* Lines, shadows and warnings for a light page (ATi's look) or a dark one (DampScan's). */
/* The booking form's picked box: white on a dark page, the brand's own colour on a light one (public/assets/bf.css). */
const pick = (p) => (p.light ? `--pick-bg:${p.accent};--pick-ink:${p.onAccent};` : '');
const tone = (p) => (p.light
  ? { line: `rgba(${p.ink},.13)`, strong: `rgba(${p.ink},.24)`, shadow: `rgba(${p.ink},.28)`, warn: '#a3341a', warnSoft: 'rgba(163,52,26,.07)', scheme: 'light' }
  : { line: 'rgba(255,255,255,.08)', strong: 'rgba(255,255,255,.15)', shadow: 'rgba(0,0,0,.85)', warn: '#f0a08b', warnSoft: 'rgba(232,131,107,.06)', scheme: 'dark' });

/* The website, from DampScan's template: every colour role its pages use. */
function siteCss(site) {
  const b = SURVEY_BRANDS[site], p = b.palette, t = tone(p);
  return `/* ${b.name}: its own colours. */
:root[data-site="${b.code}"]{
  --bg:${p.bg};--bg-2:${p.bg2};--card:${p.card};
  --line:${t.line};--line-strong:${t.strong};
  --accent:${p.accent};--accent-hi:${p.accentHi};--accent-soft:${rgba(p, p.light ? '.08' : '.12')};
  --text:${p.text};--muted:${p.muted};--muted-2:${p.muted2};--on-accent:${p.onAccent};
  --card-2:${p.card2};--card-shadow:${t.shadow};
  --warn:${t.warn};--warn-soft:${t.warnSoft};
  --head-bg:rgba(${p.headRgb},${p.light ? '.9' : '.88'});--head-solid:${p.bg};
  ${pick(p)}
}`;
}

/* The customer's own page. */
function portalCss(site) {
  const b = SURVEY_BRANDS[site], p = b.palette;
  /* A light page keeps the customer page's own light colours for good, warn and bad, and its black pay button. */
  if (p.light) return `/* ${b.name}. */
:root[data-site="${b.code}"] { --bg:${p.bg}; --bg-2:${p.bg2}; --card:${p.card}; --card-2:${p.card2}; --line:rgba(${p.ink},.12); --line-strong:rgba(${p.ink},.24);
  --accent:${p.accent}; --accent-hi:${p.accentHi}; --accent-soft:${rgba(p, '.07')}; --text:${p.text}; --muted:${p.muted}; --muted-2:${p.muted2}; --on-accent:${p.onAccent};
  --link:var(--accent); --shadow:0 1px 2px rgba(${p.ink},.05),0 10px 26px -16px rgba(${p.ink},.3); color-scheme:light; }`;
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
  const pal = SURVEY_BRANDS[b.sites[0]].palette;
  if (!pal) return '';
  /* The staff area is dark: a light brand gives it a brighter version of its colour. */
  const p = pal.staff || pal;
  return `:root[data-area="${business}"]{--accent:${p.accent};--accent-hi:${p.accentHi};--accent-soft:${rgba(p, '.13')};--accent-ring:${rgba(p, '.4')}}
:root[data-area="${business}"] .btn--primary{color:${p.onAccent};box-shadow:0 6px 22px -8px ${rgba(p, '.7')}}
.logo--${business}{gap:8px}
.logo--${business} img{width:30px;height:30px;display:block}`;
}

/* The home page's own colours (its inline style, DampScan's template): the same palette. */
function homeCss(site) {
  const p = SURVEY_BRANDS[site].palette, t = tone(p);
  return `:root{--line:${t.line};--line-strong:${t.strong};color-scheme:${t.scheme};--navy:${p.bg};--navy-2:${p.bg2};--slate:${p.card};--slate-2:${p.raised || p.card};
--accent:${p.accent};--accent-hi:${p.accentHi};--accent-soft:${rgba(p, '.12')};--accent-ring:${rgba(p, '.38')};--accent-rgb:${p.accentRgb};
--text:${p.text};--muted:${p.muted};--muted-2:${p.muted2};--on-accent:${p.onAccent};--head-rgb:${p.headRgb};
--head-bg:rgba(${p.headRgb},.86);--head-solid:${p.bg2};
--bg:${p.bg};--card:${p.card};--card-2:${p.card2};${pick(p)}}`;
}

const FILES = {
  'public/assets/area.css': () => KIT_SITES.map(siteCss).join('\n\n'),
  'public/assets/portal.css': () => KIT_SITES.map(portalCss).join('\n'),
  'public/assets/header.css': () => KIT_SITES.map(headerCss).join('\n'),
  'public/staff/area.css': () => OWN_BUSINESSES.map(staffCss).filter(Boolean).join('\n'),
  'public/staff/area.js': () => `  var REGISTRY = ${JSON.stringify(staffRegistry())};`,
  ...Object.fromEntries(KIT_SITES.map((s) => [`public${SURVEY_BRANDS[s].files.home}`, () => homeCss(s)]))
};
/* The phone's address bar colour on a home page. */
const THEME = Object.fromEntries(KIT_SITES.map((s) => [`public${SURVEY_BRANDS[s].files.home}`, SURVEY_BRANDS[s].palette.bg]));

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
    let next = place(text, make(), file);
    if (THEME[file]) next = next.replace(/<meta name="theme-color" content="[^"]*" \/>/, `<meta name="theme-color" content="${THEME[file]}" />`);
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
