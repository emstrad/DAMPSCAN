/**
 * Every survey brand, in one place (the owner, 20 Dec 2026: BH Damp Survey, a third damp brand run
 * as its own business). Each brand is a website and a set of customers; each business is a staff
 * area with its own books. ATi and DampScan are one business ("damp"), BH is its own ("bh").
 *
 * Everything the survey systems share (Scheduling, texts, the customer's page, reports, agents) works
 * on every survey brand: SURVEY_SITES. Everything about one business's money and figures works on
 * that business's sites only: sitesOf('damp'), sitesOf('bh'). Adding a brand is an entry here, its
 * row in businesses (db/schema.sql) and its pages; never a new list of site names in a file.
 */
export const SURVEY_BRANDS = {
  dampscan: {
    name: 'DampScan', short: 'DampScan', business: 'damp', build: 'dampscan', code: 's1',
    origin: 'https://dampscan.co.uk', phoneLabel: '07386 225526', textFrom: 'TWILIO_FROM_DAMPSCAN'
  },
  'ati-london': {
    name: 'ATi Damp Survey', short: 'ATi', business: 'damp', build: 'ati', code: 's2',
    origin: 'https://atidampsurvey.co.uk', phoneLabel: '020 3355 4944', textFrom: 'TWILIO_FROM_ATI'
  },
  /* BH Damp Survey, Bournemouth (the owner, 20 Dec 2026): CoolRight's number moved here. */
  bh: {
    name: 'BH Damp Survey', short: 'BH', business: 'bh', build: 'bh', code: 's3',
    origin: 'https://bhdampsurvey.co.uk', phoneLabel: '020 3432 4559', textFrom: 'TWILIO_FROM_BH'
  }
};

/* The businesses that run on the survey systems. `owners` hold the money (Pay's people): ATi and
   DampScan's split is in job_settings; BH is Scott and Tom, half each, after 20% tax (the owner). */
export const SURVEY_BUSINESSES = {
  damp: { name: 'ATi & DampScan', sites: ['dampscan', 'ati-london'] },
  bh: { name: 'BH Damp Survey', sites: ['bh'], taxBp: 2000, shares: { scott: 5000, tom: 5000 } }
};

export const SURVEY_SITES = Object.keys(SURVEY_BRANDS);
/** ATi and DampScan, the business the Company pages, Pay and the bank check were built for. */
export const DAMP_GROUP = SURVEY_BUSINESSES.damp.sites;

export const isSurveySite = (site) => Object.hasOwn(SURVEY_BRANDS, site);
export const surveyBrand = (site) => SURVEY_BRANDS[site] || null;
export const businessOf = (site) => (SURVEY_BRANDS[site] || {}).business || null;
export const sitesOf = (business) => (SURVEY_BUSINESSES[business] || {}).sites || [];
/** The brands one site's business holds, itself included: a customer, a gap or a time stays inside it. */
export const siblingsOf = (site) => sitesOf(businessOf(site));
/** A brand's name as the customer reads it, or the fallback. */
export const brandName = (site, fallback = 'Damp survey') => (SURVEY_BRANDS[site] || {}).name || fallback;
/** The page build's key for a site ("ati" for ati-london), and back. */
export const buildKey = (site) => (SURVEY_BRANDS[site] || {}).build || site;
export const siteOfBuild = (key) => Object.keys(SURVEY_BRANDS).find((s) => SURVEY_BRANDS[s].build === key) || null;
/** Whoever manages every brand of a business: its owner, who sees its money. */
export const ownsBusiness = (scope, business) => Boolean(scope && (scope.isAdmin || (sitesOf(business).length
  && sitesOf(business).every((s) => (scope.levels || {})[s] === 'manage'))));
/** SURVEY_SITES as an SQL list, for a where clause written as a literal: ('dampscan', 'ati-london', 'bh'). */
export const SURVEY_IN = `(${SURVEY_SITES.map((s) => `'${s}'`).join(', ')})`;
/** Each brand's text sender setting (TWILIO_FROM_ATI and the rest), by site. */
export const textFromKeys = () => Object.fromEntries(SURVEY_SITES.map((s) => [s, SURVEY_BRANDS[s].textFrom]));
