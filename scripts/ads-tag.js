/**
 * The Google Ads tag, per site.
 *
 * One place rather than pasted into a head, because there are two sites and
 * about eighty pages, and a measurement tag that is on some of them and not
 * others reports numbers nobody can trust. Keyed by site so DampScan can have
 * its own without touching anything but this map, and so that ATi's tag can
 * never end up on a DampScan page.
 *
 * Nothing of Google's loads until the visitor says yes (the owner, 1 Jan 2027: a proper cookie
 * choice). The head only carries the settings; public/assets/consent.js asks, remembers the answer
 * in their browser, and on a yes loads Google's tag with advertising measurement allowed and
 * personalised ads not. The privacy page (scripts/privacy-page.js) changes the answer at any time.
 */
import { SITES } from './sites.js';

/* Site key to Google Ads account, and the conversion action a booking counts
   as. A site with no entry gets no tag, and that is the whole opt in: nothing
   is added anywhere by default.

   `conversion` is the send_to from the conversion action's event snippet. It
   is deliberately not pasted into the head where Google's dialog suggests.
   That dialog offers "page load" or "click", and neither describes this form:
   it never navigates to a confirmation page, it submits in place and swaps to
   a success panel. A page load snippet in the head would count every visitor
   to every page as a booking. So the id travels to the browser as a value and
   bf-live.js fires the event at the point a booking actually succeeds.

   `calls` is the send_to of the "Calls from a number on your website" action. Once it is here,
   somebody who came from an advert sees a Google number that rings our own phone; empty, every
   number stays ours.

   `phoneClick`, `emailClick` and `partialLead` (1 Jan 2027): a phone number or email address tapped
   (visit.js), and a form left after the contact details (bf-live.js). `conversion` is "Completed
   enquiry" in the account. */
const TAGS = {
  ati: {
    id: 'AW-18439115177',
    conversion: 'AW-18439115177/BEE7CIGjvPIcEKmjuthE',
    calls: 'AW-18439115177/F9ZDCLS4qNodEKmjuthE',
    phoneClick: 'AW-18439115177/hFJmCLe4qNodEKmjuthE',
    emailClick: 'AW-18439115177/Wg2LCLq4qNodEKmjuthE',
    partialLead: 'AW-18439115177/mIENCL24qNodEKmjuthE'
  }
};

/**
 * @param {string} siteKey 'ati' or 'dampscan'
 * @returns {string} the script tags, or '' for a site with no tag configured
 */
export function adsTag(siteKey) {
  const tag = TAGS[siteKey];
  if (!tag) return '';
  const ads = { id: tag.id, calls: tag.calls || '', phoneClick: tag.phoneClick || '', emailClick: tag.emailClick || '', partialLead: tag.partialLead || '', phone: SITES[siteKey].phoneLabel, tel: SITES[siteKey].phone };
  return `<!-- Google Ads, only once the visitor accepts (public/assets/consent.js) -->
<script>window.DS_ADS = ${JSON.stringify(ads)}; window.DS_ADS_CONVERSION = ${JSON.stringify(tag.conversion || '')};</script>
<link rel="stylesheet" href="/assets/consent.css" />
<script src="/assets/consent.js" defer></script>`;
}

export const taggedSites = Object.keys(TAGS);
