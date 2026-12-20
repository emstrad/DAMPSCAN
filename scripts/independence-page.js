/**
 * "Our independence" (the owner, 8 Dec 2026): one page on each damp site
 * saying plainly what the practice will not do, so a buyer, an AI answer or a
 * search result can see it in one place rather than picking it out of every
 * page. Each site's page stands alone and names only its own brand (the two
 * never mention each other), served at /our-independence on its own host
 * (middleware.js) and linked from every page's footer.
 */
import { shell, orCall } from './page-shell.js';
import { SITES, bookScripts, verifiedBadge } from './area-template.js';
import { bookForm } from './book-form.js';
import { esc, schemaJson, faqSchema } from './town-template.js';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { SURVEY_BRANDS, SURVEY_SITES, BUILD_KEYS } from '../lib/survey-brands.js';

export const PATH = '/our-independence';

/* What each brand covers, said in its own words. */
const WHERE = Object.fromEntries(SURVEY_SITES.map((s) => [SURVEY_BRANDS[s].build, SURVEY_BRANDS[s].where]));

/* The promises. Each one is true of both practices today; the page is only
   worth having if every line can be held to. */
const PROMISES = [
  ['We do no remedial work', 'We survey and we report. We never carry out the work the report describes, so nothing we find turns into a job for us.'],
  ['We sell no treatments or products', 'No damp proofing, no chemical injection, no membranes, no tanking, no dehumidifiers, no woodworm or rot treatment. There is nothing for us to sell you after the visit.'],
  ['We take no commission from contractors', 'No contractor pays us for a referral, a recommendation or a lead, and we do not pass your details to anyone to quote.'],
  ['One fee, whatever we find', 'You pay for the survey and the report. The price is agreed before we visit and does not change with what we find, so a clean report costs the same as a long one.'],
  ['Evidence, not a meter reading', 'A moisture meter on its own cannot diagnose damp. We take readings, check where the water is coming from and explain the cause with photographs, so you can see why we reached the conclusion.'],
  ['The least invasive fix first', 'Where something needs doing, we say what, in the order a sensible person would try it: repairs to gutters, ground levels and ventilation before anything drastic. Where nothing is needed, we say so.']
];

function faq(site) {
  return [
    { q: `Does ${site.brand} carry out damp proofing?`, a: `No. ${site.brand} carries out surveys and writes reports. We do no remedial work of any kind and sell no treatments, so the report has no reason to find a problem that is not there.` },
    { q: 'Then who does the work if something needs fixing?', a: 'Any builder, roofer or specialist you choose. The report sets out the cause and the fix clearly enough for any contractor to price it, and you are free to get as many quotes as you like.' },
    { q: 'Can you check a quote I have been given?', a: 'Yes. Once your report is ready you can send us a contractor\'s quote from your survey page and we will check it against what we found, free of charge.' },
    { q: 'Why does independence matter for a damp survey?', a: 'Many free damp surveys are carried out by companies that sell damp proofing, and the survey is how they find work. Rising damp in particular is often diagnosed when the real cause is a leak, high ground or condensation. An independent survey answers the question without a sale riding on it.' },
    { q: 'Is the report useful for a mortgage lender or a seller?', a: 'Yes. Because we have nothing to sell, a lender, a seller or an estate agent can read the report as an honest account of the property, which keeps a negotiation on the facts.' }
  ];
}

export function renderIndependence(site) {
  const url = `${site.origin}${PATH}`;
  const area = WHERE[site.key];
  const questions = faq(site);
  const description = `${site.brand}: independent damp surveys in ${area}, survey and report only. No remedial work, no treatments sold, no contractor commissions.`;

  const pageSchema = schemaJson('AboutPage', {
    name: `Our independence | ${site.brand}`,
    url,
    description,
    mainEntity: {
      '@type': 'ProfessionalService',
      name: site.brand,
      url: `${site.origin}/`,
      description,
      areaServed: area,
      knowsAbout: ['Damp surveys', 'Timber surveys', 'Condensation and mould', 'Penetrating damp', 'Rising damp'],
      slogan: 'Survey and report only. We sell no treatment.'
    }
  });
  const crumbSchema = schemaJson('BreadcrumbList', {
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: site.brand, item: `${site.origin}/` },
      { '@type': 'ListItem', position: 2, name: 'Our independence', item: url }
    ]
  });

  const body = `
  <p class="crumb"><a href="/">Home</a> / Our independence</p>

  <div class="hero">
    <h1>Our independence</h1>
    <p class="lede">${esc(site.brand)} surveys homes for damp, mould and timber decay across ${esc(area)}, and that is all we do. We do no remedial work and sell no treatments, so the only thing our report has to get right is the answer.</p>
  </div>

  <section class="sec">
    <h2>What we promise</h2>
    <ol class="yp-list">
      ${PROMISES.map(([h, p], i) => `<li><span class="yp-num">${i + 1}</span><div><strong>${esc(h)}</strong> <span>${esc(p)}</span></div></li>`).join('\n      ')}
    </ol>
  </section>

  <section class="sec">
    <h2>Why it matters</h2>
    <p>Most damp in homes is caused by something simple: a leaking gutter, a garden or path built up against the wall, a blocked airbrick, or condensation from a home that cannot breathe. These are cheap to put right. A survey paid for by the sale of damp proofing has a reason to find rising damp instead, and the answer is often a costly injection that does not cure the problem.</p>
    <p>Because we earn the same fee whatever we find, our report can tell you that the wall needs a new downpipe, or that nothing needs doing at all.</p>
  </section>

  <section class="sec" id="faq">
    <h2>Questions</h2>
    ${questions.map((f) => `<details class="qa"><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('\n    ')}
  </section>

  <section class="sec">
    <h2>See more</h2>
    <ul class="chips">
      <li><a href="/services/damp-surveys">Damp surveys</a></li>
      <li><a href="/pricing">Prices</a></li>
      <li><a href="/damp-survey">Areas we cover</a></li>
      <li><a href="/guides">Guides</a></li>
    </ul>
  </section>`;

  const aside = `
    <div class="booking">
      <h2>Get an honest answer</h2>
      <p>An independent survey and a written report, with nothing to sell you afterwards.${orCall(site)}</p>
      ${bookForm(site.key)}
      ${verifiedBadge(site)}
    </div>`;

  return shell({
    site, url,
    title: `Our Independence: Survey and Report Only | ${site.brand}`,
    metaDescription: description,
    schemas: [pageSchema, crumbSchema, faqSchema(questions)],
    body, aside, scripts: bookScripts(site), styles: ['/assets/tour.css']
  });
}

/** Both damp sites' pages, each under its own hubs folder. */
export async function writeIndependencePages(root) {
  for (const key of BUILD_KEYS) {
    const dir = join(root, 'public', 'hubs', key);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'independence.html'), renderIndependence(SITES[key]), 'utf8');
  }
}
