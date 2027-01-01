/**
 * Privacy and cookies, for a site that runs adverts (scripts/ads-tag.js): what we keep and why, who
 * sees it, and the advertising cookie choice, which can be changed here at any time
 * (public/assets/consent.js). Served at /privacy on the brand's own host (middleware.js), linked
 * from the cookie question and every footer. Every line has to stay true of how the business works:
 * change what we keep or who we use, and change it here in the same pull request.
 */
import { shell, orCall } from './page-shell.js';
import { SITES, bookScripts } from './area-template.js';
import { bookForm } from './book-form.js';
import { esc, schemaJson } from './town-template.js';
import { taggedSites } from './ads-tag.js';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const PATH = '/privacy';

export function renderPrivacy(site) {
  const url = `${site.origin}${PATH}`;
  const description = `What ${site.brand} keeps about you and why, who sees it, how to have it changed or deleted, and your choice about advertising cookies.`;
  const body = `
  <p class="crumb"><a href="/">Home</a> / Privacy and cookies</p>

  <div class="hero">
    <h1>Privacy and cookies</h1>
    <p class="lede">${esc(site.brand)} is a trading name of Damp Surveying Limited, registered in England and Wales, company number 17574155, which is responsible for the details you give us.</p>
  </div>

  <section class="sec" id="cookies">
    <h2>Advertising cookies</h2>
    <p>If you accept, Google sets cookies that tell us and Google which advert you came from, whether you tapped our phone number or email, started or sent the booking form, or booked a survey, and what it cost. We do not use them to show you personalised adverts, and we send no name, email, phone number or address with them. If you came from an advert, the number you see may be a Google one that rings our phone: Google then records that you called, from which number, when and for how long. If you reject, nothing from Google Ads is loaded. The site works the same either way.</p>
    <p id="ads-now"></p>
    <div class="ads-choice"><button type="button" data-ads="no">Reject</button><button type="button" data-ads="yes">Accept</button></div>
    <p>We also keep a few things in your browser so the site works: your answer above, and your place in the booking form until you close the tab. Our own count of visits uses a random number, not your name, and we never store your internet address in a form that can be read.</p>
  </section>

  <section class="sec">
    <h2>What we keep and why</h2>
    <p>Your name, phone number, email, the address of the property, what you tell us about the problem, and any photos or reports you send. We use them to answer you, book and carry out the survey, write your report, take payment and keep in touch about it. If you start the form and stop, we may contact you to ask whether you need help.</p>
    <p>We keep them to do the work you ask for, because the law asks us to keep records of payments, and because we need to be able to stand behind our reports.</p>
  </section>

  <section class="sec">
    <h2>Who sees it</h2>
    <p>Our own team and the surveyor who visits. If an estate agent, seller or tenant is letting us in, they are told the time of the visit. An agent who put you in touch with us, or who lets us in, can see how the booking is going, and sees your report only if you say yes or they are the one paying for the survey.</p>
    <p>We also use companies that run our website, email, texts and card payments, and software that helps us read and answer messages, including AI assistants. They may use your details only to do that for us, and some of them are outside the UK. We never see or keep your card number, we never sell your details, and we do not pass them to contractors.</p>
  </section>

  <section class="sec">
    <h2>How long, and your rights</h2>
    <p>We keep your details for as long as we need them for the reasons above. You can ask to see them, have them corrected or deleted, or object to how we use them${site.email ? `: email <a href="mailto:${site.email}">${esc(site.email)}</a>` : ''}. We will delete anything we are not required to keep.</p>
    <p>If you are not happy with how we have handled your details, you can complain to the Information Commissioner's Office at <a href="https://ico.org.uk" rel="noopener" target="_blank">ico.org.uk</a>.</p>
  </section>`;
  const aside = `
    <div class="booking">
      <h2>Book a survey</h2>
      <p>An independent survey and a written report.${orCall(site)}</p>
      ${bookForm(site.key)}
    </div>`;
  return shell({
    site, url, title: `Privacy and Cookies | ${site.brand}`, metaDescription: description,
    schemas: [schemaJson('WebPage', { name: `Privacy and cookies | ${site.brand}`, url, description })],
    body, aside, scripts: bookScripts(site)
  });
}

export async function writePrivacyPages(root) {
  for (const key of taggedSites) {
    const dir = join(root, 'public', 'hubs', key);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'privacy.html'), renderPrivacy(SITES[key]), 'utf8');
  }
}
