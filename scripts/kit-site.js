/**
 * A survey company's website settings, from its lib/survey-brands.js entry (scripts/sites.js lists it
 * beside DampScan's and ATi's). BH Damp Survey first, the owner, 20 Dec 2026.
 */
import { leadEmailFor } from '../lib/lead-email.js';
import { SURVEY_BRANDS } from '../lib/survey-brands.js';

const esc = (t) => String(t).replace(/&/g, '&amp;');
/* A survey company's website from the registry: DampScan's pages, never naming or linking another damp
   brand. No email until it has one (contact opens the form); the backup copy goes from the server. */
export function kitSite(site) {
  const b = SURVEY_BRANDS[site], w = b.site, key = b.build;
  return {
    key, code: b.code, brand: b.name, origin: b.origin, logo: w.img,
    phone: b.phone, phoneLabel: b.phoneLabel, email: null, schemaType: 'LocalBusiness',
    served: w.served, areasServed: w.areasServed, strap: w.strap, locality: w.locality,
    legal: `${b.name} is a trading name of Damp Surveying Limited. Registered in England and Wales, company number 17574155.`,
    surveyMateSlug: null, barLabel: 'Book a survey', areasPath: '/damp-survey', sitemapFile: b.files.sitemap.slice(1),
    ctaLabel: 'Book a Survey', headBg: `rgba(${b.palette.headRgb},.88)`, headSolid: b.palette.bg,
    lockup: `<span class="logo">${w.noMark ? '' : `<img src="${w.img}" alt="" width="34" height="34" />`}<span class="logo-type"><span class="logo-word"><span class="scan">${esc(w.word[0])}</span>${esc(w.word[1])}</span><span class="logo-tag">${esc(w.tag)}</span></span></span>`,
    nav: [
      { label: 'Services', href: '/services' },
      { label: 'Prices', href: '/pricing' },
      { label: 'Areas', href: '/damp-survey' },
      { label: 'Guides', href: '/guides' },
      { label: 'FAQs', href: 'FAQ' },
      { label: 'How It Works', href: '/#how', extra: true },
      { label: 'What you get', href: '/#reviews', extra: true },
      { label: 'Landlords', href: '/#landlords', extra: true }
    ],
    footerLinks: [
      { href: '/services', label: 'Services' },
      { href: '/damp-survey', label: 'Areas' },
      { href: '/guides', label: 'Guides' },
      { href: '/pricing', label: 'Prices' },
      { href: '/seasonal', label: 'Seasonal advice' },
      { href: '/our-independence', label: 'Our independence' }
    ],
    /* The Business Profile share link, once it is issued. */
    profileUrl: null,
    og: null,
    /* Keyed by the page code, the same on the home page and every other page, naming no brand. */
    book: { sessionKey: `${b.code}-session`, attrKey: `${b.code}-attr`, notify: '', subjectPrefix: leadEmailFor(key).subjectPrefix, dataLayerEvent: b.code }
  };
}
