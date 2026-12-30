/**
 * Every survey brand and business, in one place (the owner, 20 Dec 2026: "we plan to add many like
 * this, so it needs to be a quick add-on"). Each brand is a website and its customers; each business
 * is a staff area with its own books. ATi and DampScan are one business ("damp", the company's main
 * books); BH Damp Survey is its own ("bh"). Everything else reads from here: the server, the page
 * build, the host routing (middleware.js), the staff screens (written into public/staff/area.js by
 * scripts/brand-kit.js) and each brand's colours (also brand-kit.js). Adding a company is an entry
 * here plus its own words: see docs/new-company.md and `npm run new-company`.
 * test/survey-brands.test.js fails if any other file names a brand itself.
 */

/* A brand's colours, the same roles on its website, its customer's page and its staff area. */
/* BH Damp Survey (the owner, 20 Dec 2026): white and green, ATi's light look with green where ATi has navy.
   `light` pages draw their lines and shadows in `ink`; the dark staff area takes the brighter `staff` green. */
/* The booking form's "is this ours?" check: postcode areas a brand works in, and what it calls them. Outside,
   the form says so softly and the time is confirmed by phone (the owner, 16 Nov 2026: "anywhere in the
   southeast is okay for us"). London, Kent, Essex, Herts, Beds, Bucks, Berks, Oxon, Surrey, Sussex, Hampshire. */
const SOUTH_EAST = { name: 'the South East', areas: ['E', 'EC', 'N', 'NW', 'SE', 'SW', 'W', 'WC', 'BR', 'CR', 'DA', 'EN', 'HA', 'IG', 'KT', 'RM', 'SM', 'TW', 'UB', 'WD',
  'ME', 'TN', 'CT', 'CM', 'CO', 'SS', 'AL', 'SG', 'HP', 'LU', 'MK', 'SL', 'RG', 'OX', 'GU', 'RH', 'BN', 'PO', 'SO', 'SP'] };

const BH_PALETTE = { light: true, ink: '16,38,26', bg: '#f4f6f2', bg2: '#e8ede5', card: '#ffffff', card2: '#ffffff', raised: '#ffffff',
  accent: '#1d5a3a', accentHi: '#2b7a50', accentRgb: '29,90,58', text: '#10261a', muted: '#4a5d52', muted2: '#5b6c62', onAccent: '#ffffff',
  headRgb: '244,246,242', staff: { accent: '#4cc38a', accentHi: '#7ad6a8', accentRgb: '76,195,138', onAccent: '#06180f' } };

export const SURVEY_BRANDS = {
  dampscan: {
    name: 'DampScan', short: 'DampScan', label: 'Kent', business: 'damp', build: 'dampscan', code: 's1',
    origin: 'https://dampscan.co.uk', host: 'dampscan.co.uk', phoneLabel: '07386 225526', textFrom: 'TWILIO_FROM_DAMPSCAN', review: 'REVIEW_URL_DAMPSCAN', place: 'GOOGLE_PLACE_ID_DAMPSCAN', landline: '01732 123456',
    patch: 'kent', mark: { word: ['Damp', 'Scan'], tag: 'Survey Specialists' },
    files: { home: '/index.html', robots: '/robots.txt', sitemap: '/sitemap.xml', llms: '/llms.txt' },
    form: ['Book your survey', 'Takes about 30 seconds.'], where: 'Kent and the South East', tourBar: '#0c1a2b;--yp-ink:#f5f8fc',
    findingsGuide: '/guides/rising-damp-or-condensation', region: SOUTH_EAST,
    mail: { head: '#0c1a2b', onHead: '#f5f8fc', accent: '#1f6fae' }
  },
  'ati-london': {
    name: 'ATi Damp Survey', short: 'ATi', label: 'London', business: 'damp', build: 'ati', code: 's2',
    origin: 'https://atidampsurvey.co.uk', host: 'atidampsurvey.co.uk', phoneLabel: '020 3355 4944', textFrom: 'TWILIO_FROM_ATI', review: 'REVIEW_URL_ATI', place: 'GOOGLE_PLACE_ID_ATI', landline: '020 7946 0123',
    patch: 'london', mark: { img: '/assets/ati-mark.png', alt: 'ATi Damp Survey', tag: 'Independent Damp Surveys & Reports' },
    files: { home: '/london.html', robots: '/robots-london.txt', sitemap: '/sitemap-london.xml', llms: '/llms-london.txt' },
    form: ['Request your survey', ''], where: 'London', tourBar: '#f5f5f3;--yp-ink:#11213c',
    findingsGuide: '/guides/condensation-or-rising-damp-london', region: SOUTH_EAST, agentsPage: true,
    /* The only survey mailbox there is (the owner, 30 Dec 2026): every brand's replies go out from it, and anyone who
       writes to it first is this brand's customer. A brand with its own mailbox one day gets its own line here. */
    mailbox: 'tom@atidampsurvey.co.uk',
    mail: { head: '#17325a', onHead: '#ffffff', accent: '#17325a' }
  },
  /* BH Damp Survey, Bournemouth (the owner, 20 Dec 2026): CoolRight's number moved here. */
  bh: {
    name: 'BH Damp Survey', short: 'BH', label: 'Bournemouth', business: 'bh', build: 'bh', code: 's3',
    origin: 'https://bhdampsurvey.co.uk', host: 'bhdampsurvey.co.uk', phone: '+442034324559', phoneLabel: '020 3432 4559', textFrom: 'TWILIO_FROM_BH', review: 'REVIEW_URL_BH', place: 'GOOGLE_PLACE_ID_BH', landline: '01202 123456',
    /* Its patch: every BH postcode (lib/patches.js). Nobody covers it until a Bournemouth surveyor has hours. */
    patch: 'bournemouth', postcodes: ['BH'], region: { name: 'Bournemouth, Poole and Dorset', areas: ['BH', 'DT'] },
    mark: { word: ['BH', 'Damp'], tag: 'Independent Damp Surveys' },
    files: { home: '/bh.html', robots: '/robots-bh.txt', sitemap: '/sitemap-bh.xml', llms: '/llms-bh.txt' },
    form: ['Book your survey', 'Takes about 30 seconds.'], where: 'Bournemouth and Poole', tourBar: '#0b2125;--yp-ink:#f3efe6',
    /* Its website (scripts/sites.js kitSite): the header lockup, the strap line and where it works. */
    site: { img: '/assets/bh-logo.svg', noMark: true, word: ['BH', ' Damp Survey'], tag: 'Bournemouth, Poole & Dorset', strap: 'Independent damp, mould and timber surveys across Bournemouth, Poole and Dorset',
      locality: 'Bournemouth, Dorset', served: 'Bournemouth, Poole and Dorset', areasServed: ['Bournemouth', 'Poole', 'Christchurch', 'Dorset', 'New Forest'] },
    palette: BH_PALETTE,
    /* The backup copy of each enquiry, from the server only, until the brand has its own address. */
    leadEmail: { to: 'tom@atidampsurvey.co.uk', subjectPrefix: 'BH Damp, ' },
    seo: { region: 'Dorset', lead: 'Survey and report only, no treatment sold, so nothing to push.' }
  },
  /* new-company:brands */
};

/* The businesses that run on the survey systems. "damp" is the company's main books (Pay, Money, the
   bank check, the accountant); every other business has its own split (a trigger on jobs sets it on
   every survey), its own Company of Growth, Week and Payouts, and its shares paid out
   through Stripe (lib/payouts.js). */
export const SURVEY_BUSINESSES = {
  damp: { name: 'ATi & DampScan', sites: ['dampscan', 'ati-london'], main: true },
  bh: { name: 'BH Damp Survey', sites: ['bh'], taxBp: 2000, shares: { scott: 5000, tom: 5000 }, recruits: true,
    /* Its surveyors are paid their fee through Stripe the moment the customer has paid in full; Scott's and
       Tom's halves stay in its own bank account, split by hand (the owner, 20 Dec 2026). */
    payouts: 'surveyor', logo: { word: ['BH', ' Damp'] } },
  /* new-company:businesses */
};

export const SURVEY_SITES = Object.keys(SURVEY_BRANDS);
/** ATi and DampScan, the business the Company pages, Pay and the bank check were built for. */
export const DAMP_GROUP = SURVEY_BUSINESSES.damp.sites;
/** The businesses with their own books beside the main one (BH and the companies after it). */
export const OWN_BUSINESSES = Object.keys(SURVEY_BUSINESSES).filter((k) => !SURVEY_BUSINESSES[k].main);
/** Every brand's page build key ('dampscan', 'ati', 'bh'...). */
export const BUILD_KEYS = SURVEY_SITES.map((s) => SURVEY_BRANDS[s].build);
/** The brands built from DampScan's template with their own colours (every brand after ATi and DampScan). */
export const KIT_SITES = SURVEY_SITES.filter((s) => SURVEY_BRANDS[s].palette);

export const isSurveySite = (site) => Object.hasOwn(SURVEY_BRANDS, site);
export const surveyBrand = (site) => SURVEY_BRANDS[site] || null;
export const businessOf = (site) => (SURVEY_BRANDS[site] || {}).business || null;
export const sitesOf = (business) => (SURVEY_BUSINESSES[business] || {}).sites || [];
export const isOwnBusiness = (business) => OWN_BUSINESSES.includes(business);
/** The brands one site's business holds, itself included: a customer, a gap or a time stays inside it. */
export const siblingsOf = (site) => sitesOf(businessOf(site));
/** A brand's name as the customer reads it, or the fallback. */
export const brandName = (site, fallback = 'Damp survey') => (SURVEY_BRANDS[site] || {}).name || fallback;
/** The page build's key for a site ("ati" for ati-london), and back. */
export const buildKey = (site) => (SURVEY_BRANDS[site] || {}).build || site;
export const siteOfBuild = (key) => Object.keys(SURVEY_BRANDS).find((s) => SURVEY_BRANDS[s].build === key) || null;
export const brandOfBuild = (key) => SURVEY_BRANDS[siteOfBuild(key)] || null;
/** The site a host serves, or null. */
export const siteOfHost = (host) => Object.keys(SURVEY_BRANDS).find((s) => SURVEY_BRANDS[s].host === host) || null;
/** The brand a customer wrote to, by the address they used ("tom@atidampsurvey.co.uk" is ATi), or null. */
export const siteOfMailbox = (email) => siteOfHost(String(email || '').trim().toLowerCase().split('@')[1] || '');
/** The brand of somebody new who emailed: the one they wrote to, never one they have not heard of (30 Dec 2026), unless
    their postcode is a separate company's own patch (its own surveyors and books); then the postcode. */
export const siteOfEmailer = (wroteTo, patch) => { const p = siteOfPatch(patch), to = siteOfMailbox(wroteTo); return (p && !SURVEY_BUSINESSES[businessOf(p)].main ? p : to) || p; };
/** The site whose patch this is ('bournemouth' gives bh). */
export const siteOfPatch = (patch) => Object.keys(SURVEY_BRANDS).find((s) => SURVEY_BRANDS[s].patch === patch) || null;
/** Whoever manages every brand of a business: its owner, who sees its money. */
export const ownsBusiness = (scope, business) => Boolean(scope && (scope.isAdmin || (sitesOf(business).length
  && sitesOf(business).every((s) => (scope.levels || {})[s] === 'manage'))));
/** Whoever owns any business with its own books. */
export const ownsAnyOwnBusiness = (scope) => OWN_BUSINESSES.some((b) => ownsBusiness(scope, b));
/** SURVEY_SITES as an SQL list, for a where clause written as a literal: ('dampscan', 'ati-london', 'bh'). */
export const SURVEY_IN = `(${SURVEY_SITES.map((s) => `'${s}'`).join(', ')})`;
/** Each brand's text sender setting (TWILIO_FROM_ATI and the rest), by site. */
export const textFromKeys = () => Object.fromEntries(SURVEY_SITES.map((s) => [s, SURVEY_BRANDS[s].textFrom]));
/** The business that takes surveyor applications from the jobs site (the first with recruits). */
export const RECRUITING = OWN_BUSINESSES.find((b) => SURVEY_BUSINESSES[b].recruits) || 'damp';

/** What the staff screens need, written into public/staff/area.js by scripts/brand-kit.js. */
export function staffRegistry() {
  return {
    brands: Object.fromEntries(SURVEY_SITES.map((s) => { const b = SURVEY_BRANDS[s]; return [s, { name: b.name, short: b.short, label: b.label, business: b.business }]; })),
    businesses: Object.fromEntries(Object.entries(SURVEY_BUSINESSES).map(([k, b]) => [k, { name: b.name, sites: b.sites, main: Boolean(b.main),
      origin: SURVEY_BRANDS[b.sites[0]].origin, logo: b.logo || null, recruits: Boolean(b.recruits), payouts: Boolean(b.payouts) }]))
  };
}
