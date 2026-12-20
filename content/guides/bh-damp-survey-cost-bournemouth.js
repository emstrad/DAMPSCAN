/* What a damp survey costs in Bournemouth and Poole, bh. The figures are read
   from the prices page (content/pricing-bh.js), so the guide and the prices
   page cannot drift apart. No price in the title or description: the owners
   want none in search results. */
import { bh } from '../pricing-bh.js';

const band = (key) => bh.bands.find((b) => b.key === key).price;

export default {
  slug: 'damp-survey-cost-bournemouth',
  site: 'bh',
  name: 'How much does a damp survey cost in Bournemouth?',
  title: 'Damp Survey Cost in Bournemouth | BH Damp Survey',
  metaDescription:
    'What sets the price of a damp survey in Bournemouth and Poole, why some firms charge nothing, and what a paid survey should give you in return.',
  h1: 'How much does a damp survey cost in Bournemouth?',
  published: '2026-12-20',
  intro:
    'Ask around Bournemouth, Poole and Christchurch and you will be quoted anything from nothing at all to a few hundred pounds for a damp survey. The spread says more about the business doing the survey than about the work involved. This guide covers what pushes the price up or down, what a fair fee should buy, and why the free option usually carries a cost further down the line. Our own fees are fixed before the visit and listed below.',
  sections: [
    {
      h2: 'Why some surveys are free and others are not',
      paras: [
        'When a damp survey costs nothing, the firm offering it nearly always sells treatment, and it earns its money back from whatever it recommends. Some of those recommendations are sound. The difficulty is that the person taking the readings has a commercial reason to find a problem, and the visit is often brief and ends with a quote rather than an explanation.',
        'An independent survey works the other way round. The fee covers the surveyor\'s time on site, the measurements, the diagnosis and the written report, and the surveyor earns nothing more whatever the answer turns out to be. That is how we work: BH Damp Survey carries out no remedial work, so we have no reason to find damp that is not there.'
      ]
    },
    {
      h2: 'What moves the fee',
      paras: [
        'The biggest factors are the size of the home and how much of it needs looking at. One mouldy bedroom in a seafront flat is a much shorter job than a whole Edwardian villa before a purchase. The type of building matters as well: a Victorian terrace in Boscombe, a converted flat with shared walls, a chalet bungalow with rooms in the roof or a house with a cellar each take longer to read than a recent build.'
      ],
      list: [
        'The number of rooms and outside walls that need inspecting',
        'Whether the home is period, listed or extended in several stages',
        'Whether there is a cellar, a basement flat or a void under a suspended floor',
        'Whether timber decay and woodworm need checking alongside the damp',
        'Whether anything has to be opened up, which should only ever happen with your agreement'
      ]
    },
    {
      h2: 'Our fees',
      paras: [
        `A localised survey covering one or two rooms is ${band('localised')}. A full survey of a home with up to three bedrooms is ${band('full-house')}. Houses with four or five bedrooms start at ${band('large-property')}, and very large, listed or much extended homes start at ${band('premium')}. We confirm the fee in writing before the visit, and it stays the same whatever we find. Travel is never added anywhere in our BH coverage.`,
        'The one optional extra on the day is an invasive check, such as lifting a floorboard or making a small opening in plaster, and we only do that once you have agreed to it. Each band, and what comes with it, is on our <a href="/pricing">prices page</a>.'
      ]
    },
    {
      h2: 'What a paid survey should give you',
      paras: [
        'Whoever you choose, a survey worth the money looks at the outside of the building as carefully as the inside, maps readings across a wall rather than quoting one number, explains why other causes were ruled out, and ends in a written report with photographs. It should also be direct about anything that does not need work.'
      ],
      list: [
        'A look outside at ground levels, gutters and downpipes, pointing, render and flashings',
        'Readings taken across every affected wall, not a single headline figure',
        'Humidity and surface temperature measurements wherever condensation could be involved',
        'A written report with photographs, delivered promptly after the visit',
        'A specification that any builder could price, if repairs are needed'
      ]
    },
    {
      h2: 'When the fee earns its keep',
      paras: [
        'The result we see most often is that a treatment quote turns out to be unnecessary, or far larger than the problem calls for. Clearing a blocked gully, fixing a split downpipe, lowering a raised flower bed, sorting out failed render on an exposed gable or fitting an extractor that actually vents outside will often do the job that an injection and replastering quote was meant to do, for a fraction of the money.',
        'Buyers can put the report to work too. A survey that names the defect and costs a proportionate repair gives you far firmer ground for a price discussion than a passing line about damp in a mortgage valuation.'
      ]
    }
  ],
  faq: [
    { q: 'Is a free survey worth having?', a: 'It can be, as long as you read it as a quote rather than a diagnosis. If it recommends substantial work, an independent survey before you sign anything is the cheapest way to test it.' },
    { q: 'Do you charge more for Poole or Christchurch than Bournemouth?', a: 'No. The fee depends on the property, not where it is, and nothing is added for travel anywhere in our BH coverage.' },
    { q: 'Is a flat cheaper to survey than a house?', a: 'Often, because there are fewer rooms to inspect. A small flat with one problem area usually fits the localised band, and a whole flat of up to three bedrooms falls within the full survey band.' },
    { q: 'Are evening or weekend visits more expensive?', a: 'No. We arrange visits around you, tenants or guests at the same fee.' },
    { q: 'What if the survey finds nothing?', a: 'You pay the same fee and get a report that says so, with the readings to back it up. For a lot of people that is exactly the answer they needed.' },
    { q: 'Is woodworm and rot included?', a: 'Accessible timbers are looked at during the survey. A full timber assessment can be added to the same visit, and its price is on the prices page.' }
  ],
  related: ['damp-surveys', 'damp-proofing', 'rising-damp']
};
