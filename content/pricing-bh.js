/**
 * Published survey prices for BH Damp Survey (Bournemouth, Poole and the BH
 * postcode area). The same shape as the other damp brands' prices pages in
 * content/pricing.js, and the same figures, because every figure comes from
 * the one price list (content/prices.js). The words are this brand's own:
 * two domains carrying the same sentences compete for one search and Google
 * keeps one of them.
 *
 * Survey and report only. Nothing on this page may offer, price or hint at
 * remedial work, because none is sold.
 */
import { SIZES, EXTRAS, pounds } from './prices.js';

/* The figures come from the one price list (content/prices.js). */
const at = (key) => SIZES.find((x) => x.key === key);
const bandPrice = (key) => pounds(at(key).damp, at(key).from);
const timberPrice = (key) => pounds(at(key).damp + at(key).timber, at(key).from);
/* The invasive check's add-on price, read from the list so a change there
   reaches this page too. */
const invasive = pounds(EXTRAS.find((x) => x.key === 'invasive').withSurvey);

export const bh = {
  site: 'bh',
  slug: 'pricing',
  title: 'Damp Survey Prices in Bournemouth and Poole | BH Damp Survey',
  metaDescription:
    'Independent damp survey fees for Bournemouth, Poole and the BH area: four fixed bands, what each one covers, and why nothing is added after the visit.',
  h1: 'Survey fees, and what sets them',

  /* Why pay along the coast, where treatment firms will look for nothing:
     we sell no treatment, so the fee is our only interest in the answer. */
  intro:
    'Around Bournemouth and Poole it is easy to find a damp company that will come out for nothing and leave a quote for treatment behind. Our arrangement is simpler. You pay a published fee for the inspection and the written report, and that is all we sell, because we carry out no remedial work of any kind. With nothing to install afterwards, the report can tell you just as clearly when a wall needs leaving alone as when it needs attention.',

  priceLead: 'The figure on this page is the figure you pay.',
  fixedFee: 'We confirm the survey fee in writing before the visit, and it stays the same whatever the survey turns up. Optional extras, such as a timber assessment or an invasive check, are priced on this page, and none of them is added without your agreement beforehand.',

  bands: [
    {
      key: 'localised',
      name: 'Localised damp survey',
      price: bandPrice('localised'), timber: timberPrice('localised'),
      fixed: true,
      scope: 'One or two rooms',
      best: 'A single problem you can point to: a damp patch under a window, a mouldy bedroom corner, a stain spreading across one ceiling.',
      note: 'We look at the affected rooms and the outside of the building that serves them, not the whole home. If the evidence points to a cause somewhere else, we tell you what a wider inspection would cost and leave the decision with you, rather than extending the visit and charging for it.'
    },
    {
      key: 'full-house',
      name: 'Full house survey',
      price: bandPrice('full-house'), timber: timberPrice('full-house'),
      fixed: true,
      scope: 'Up to three bedrooms',
      best: 'Most flats, bungalows and family houses. Every room and every elevation inspected, including the ones where nothing looks wrong yet.',
      note: 'The usual choice for buyers, for landlords answering a tenant complaint, and for anyone with damp in several rooms who wants to know whether one cause sits behind all of it.'
    },
    {
      key: 'large-property',
      name: 'Large property survey',
      price: bandPrice('large-property'), timber: timberPrice('large-property'),
      fixed: false,
      scope: 'Four to five bedrooms',
      best: 'Bigger houses, where the extra fee reflects the extra hours on site rather than any added difficulty.',
      note: 'The final figure depends on the size of the house and how much of it we can get to. You have it in writing before we arrive, and it does not change once we are there.'
    },
    {
      key: 'premium',
      name: 'Very large or period property',
      price: bandPrice('premium'), timber: timberPrice('premium'),
      fixed: false,
      scope: 'Six or more bedrooms, or period',
      best: 'Homes where the fabric is the hard part: Victorian and Edwardian villas, several phases of extension, cellars, or newer work built against older walls.',
      note: 'Priced for the building once we know what it is. Tell us about it and you will get one figure, not a range, before you agree to anything.'
    }
  ],

  invasiveLine: `Invasive checks, where they are needed: from ${invasive} on the same visit. Some questions are only answered by looking behind the surface, so we bring what it takes: a small cut into plaster, a section of skirting eased off, a floorboard lifted. We agree it with you first, every time.`,

  included: [
    'A qualified surveyor who stays as long as the property needs, rather than working to a set slot',
    'Calibrated moisture readings taken into the wall, not a quick surface reading from a pin meter',
    'Air humidity and surface temperature readings, so condensation is measured rather than guessed at',
    'An inspection outside: ground levels, drains, gutters and downpipes, pointing, render and the junctions where the roof meets the walls',
    'A written report the day after the visit, with photographs and the readings behind each conclusion',
    'A plain statement of what does not need doing, and of any part of a quote you hold that goes further than the defect',
    'A specification clear enough for builders to price on the same basis. We never quote for the work ourselves'
  ],

  notIncluded: [
    {
      h: 'No charge for travel',
      p: 'Anywhere within our BH postcode coverage, from Poole Harbour to Christchurch and up into the edge of the New Forest, the agreed fee is all you pay. Fuel, parking and ferry queues are ours to worry about.'
    },
    {
      h: 'No extra for evenings or weekends',
      p: 'Visits fit around tenants, guests and working hours as a matter of routine, and there is no out of hours premium.'
    },
    {
      h: 'A return visit only if you want one',
      p: 'If you would like us back once works are finished to check what was done, that is a shorter visit with its own smaller fee. It is never assumed and never added by default.'
    }
  ],

  faq: [
    {
      q: 'Local damp companies will survey for free. Why pay for yours?',
      a: 'A free survey is paid for by the treatment that tends to follow it. We sell no treatment at all, so a long list of defects earns us nothing and a clean bill of health costs us nothing. Each conclusion in our report comes with the readings and photographs behind it, the report spells out what can be left alone, and if a quote you have been given goes beyond the defect, it says that as well.'
    },
    {
      q: 'There is damp in one room of a four bedroom house. Which survey do I need?',
      a: `Begin with the localised survey at ${bandPrice('localised')}. If the cause is right there in that room, that answers the question for the smallest fee. If the readings lead elsewhere in the house, we will tell you on the spot what a full survey would cost, and you can choose there and then whether to go ahead.`
    },
    {
      q: 'What happens if you find nothing wrong?',
      a: 'You pay the same fee, and you get a report that is often more useful than one full of defects. A written finding that a home is not suffering from damp is what lets a purchase go ahead, or lets you turn down a treatment quote with confidence. The fee buys the inspection and the conclusion, whichever way it falls.'
    },
    {
      q: 'Could the price go up once you are on site?',
      a: `Not the survey fee, even if the property is bigger or harder to get around than we were told. Your total only rises above the band price if you agree on the day to an invasive check, from ${invasive} on the same visit. We only suggest one when opening up would change the answer, and when it would not, we say so.`
    }
  ]
};
