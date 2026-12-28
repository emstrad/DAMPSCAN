/**
 * The outreach emails' words (the owner, 28 Dec 2026: sales people hear about keeping the sale moving, property
 * managers about fewer phone calls; the free check opens the door; never the area's housing). Three each: the
 * problem, how it is solved, then a polite last one. {{first_name}}, {{agency}} and {{sender}} are filled in, and
 * {{line}} is one true sentence about the reader where we have one. Prices come from content/prices.js. Blocks:
 * a string is a paragraph (**bold**), { cards }, { steps }, { facts }, { points }, { times } are drawn as pictures
 * in plain tables, { button } a link on the brand's own site (left out where the page isn't there).
 */
import { SIZES } from './prices.js';

const damp = (k) => SIZES.find((s) => s.key === k).damp, both = (k) => damp(k) + SIZES.find((s) => s.key === k).timber;
const PRICE = `It's £${damp('localised')} for one or two rooms, or £${damp('full-house')} for a home up to three bedrooms.`;

export const SEQUENCES = {
  sales: [
    { subject: 'The survey says damp. Now what?', preview: 'Send me that paragraph and I\'ll tell you what it means, free.', body: ['Hi {{first_name}},', '{{line}}',
      'A buyer\'s survey comes back with "further investigation of damp". The buyer goes quiet, and the sale stops moving.',
      'Send me that survey and I\'ll tell you in plain English what it says about damp, how worried to be, and what to ask next. It\'s free, and if you don\'t need a damp survey I\'ll say so.',
      'If you do, you can book it in a minute from your own page, and see where every one is without chasing anybody.',
      '**Have you got one on your desk now? Reply with it, as long as your buyer\'s happy for you to.**'] },
    { subject: 'What you\'d see for each buyer', preview: 'Booked, visited, paid, report ready. All on one page.', body: ['Hi {{first_name}},', 'This is what {{agency}} would see for each buyer you send us:',
      { cards: [['27 Charlton Lane', 'You have the keys', 'Report ready, balance due', 'warn', [['Buyer', 'Dan'], ['Visit', 'Friday, 11:00'], ['To pay', '£147.50']]], ['3 Rectory Place', 'You have the keys', 'Booked', 'good', [['Buyer', 'Priya'], ['Visit', 'Thursday, 11:00'], ['Paid', 'Deposit in']]]], caption: 'Example properties and buyers.' },
      { points: [['You can see what\'s holding a sale up', 'An unpaid deposit or a visit waiting on access shows straight away.'], ['Free checks on any survey', 'Send one in and the damp points come back by the next working day.'], ['Buyers stop ringing you for updates', 'They get their own page, and texts from us at each step.']] },
      { button: ['See how it works', 'agents'] }, 'There\'s no login and no cost to {{agency}}. **Reply "yes" and I\'ll send your page today.**'] },
    { subject: 'Shall I leave it there?', preview: 'One thing to keep for the next survey that says damp.', body: ['Hi {{first_name}},', 'I won\'t keep emailing. But next time a survey flags damp on one of your sales, send it to me and I\'ll tell you what it means, free.',
      `If a damp survey is worth having, ${PRICE.charAt(0).toLowerCase()}${PRICE.slice(1)} The buyer pays us direct, and the report usually follows the day after the visit.`,
      'We only survey. We don\'t sell damp treatment, so neither side can say the report was written to win the work.', 'If someone else at {{agency}} looks after sales progression, who\'s best to speak to?'] }
  ],
  lettings: [
    { subject: 'How many calls this week were about damp?', preview: 'One link to the tenant, and you stop being the go-between.', body: ['Hi {{first_name}},', '{{line}}',
      'A tenant rings about mould. Then they ring again. The landlord says it\'s condensation, the contractor wants to sell a damp proof course, and every call comes back to you.',
      'We take one of those off your list at a time. You send the tenant a link, they pick a visit time that suits them, and you get one independent answer in writing: readings, photos, the likely cause and what to do next. It\'s usually with you the day after the visit.',
      '**Which one keeps ringing? Reply with the postcode and I\'ll send times and a price.**'] },
    { subject: 'Let the tenant pick the time', preview: 'Send a link. They choose. You see it booked.', body: ['Hi {{first_name}},', 'Arranging access is usually what takes the calls. So we made a link you can send to the tenant:',
      { times: ['Pick a time for your survey', '14 Mill Road', 'Tuesday', ['10:00', '11:00', '14:00']], caption: 'Example. The tenant sees the address and the free times, never the report or the cost.' },
      { points: [['They choose, you see it', 'The visit shows on your own private page.'], ['Got a survey or a quote already?', 'Send it in and we\'ll tell you the main damp points, free.'], ['The landlord can pay us direct', 'You don\'t have to handle the money.']] },
      'Your page is free and there\'s nothing to install. **Reply "yes" and I\'ll set {{agency}} up today.**'] },
    { subject: 'Awaab\'s Law and private lets', preview: 'Nothing is decided yet. A dated record helps either way.', body: ['Hi {{first_name}},', 'Social landlords in England already have fixed deadlines for investigating damp and mould. The government\'s consultation on bringing private renting under similar rules closed on 18 December 2026.',
      'Nothing is decided yet. But a dated, independent report on each case is worth having on file either way, and your page keeps them all by address.', PRICE, 'This is my last email. When the next mould call comes in, reply here with the postcode and I\'ll send you times.'] }
  ],
  housing: [
    { subject: 'Overflow for damp and mould visits', preview: 'Independent damp surveys when cases stack up.', body: ['Hi {{first_name}},', '{{line}}', 'Awaab\'s Law gives you 10 working days to investigate a potential significant damp hazard. When several reports land in the same week, getting someone out to each one can be the hard part.',
      'We can take the overflow. An independent damp surveyor visits, takes readings and photos, and sends a written report with the likely cause and next steps, usually the day after.', 'We don\'t do repairs or sell treatment, so our findings are separate from the works.', '**Would it help to try us on one property? Reply with a postcode and I\'ll send times.**'] },
    { subject: 'Where an outside survey fits in your deadlines', preview: '10, 3 and 5 working days, and the part we can take on.', body: ['Hi {{first_name}},', 'For a significant hazard, the government\'s guidance sets these limits:',
      { steps: [['10', 'Investigate', 'From when you become aware. This is where we help: the visit, readings, photos and likely cause.'], ['3', 'Written summary to the tenant', 'From the end of the investigation. Our report gives you the findings to draw on.'], ['5', 'Make it safe', 'From the end of the investigation. Your team or contractor.']], caption: 'Emergency hazards must be investigated and made safe within 24 hours, so those stay with your own team.' },
      'The same guidance says it\'s unacceptable to assume damp and mould come from a tenant\'s lifestyle. Readings and photos give you something firmer to go on.', 'Your team stays responsible for the hazard decision. We give you the evidence for it.', { button: ['How we stay independent', 'independence'] }, 'Is there one case you\'d like a second opinion on?'] },
    { subject: 'One property, no contract', preview: 'A simple way to see if our reports suit you.', body: ['Hi {{first_name}},', 'Last one from me. If you\'d like to see whether our reports suit your team, send us one property. There\'s no contract and no minimum.', PRICE, 'If damp and mould cases sit with someone else at {{agency}}, who\'s best to speak to?'] }
  ],
  professionals: [
    { subject: 'When a client asks who to call about damp', preview: 'An independent name to pass on.', body: ['Hi {{first_name}},', '{{line}}', 'A report recommends a damp specialist, and your client asks you who to call.', 'Many damp surveys are free because the firm hopes to sell the treatment. Ours isn\'t. We only survey, we take no commission from contractors, and the fee is the same whatever we find.',
      'Your client gets readings, photos, the likely cause and what to do next, usually the day after the visit.', '**Would it be useful to have us on your list? Reply "yes" and I\'ll send a short note you can forward to clients.**'] },
    { subject: 'What the damp report answers', preview: 'Four questions your client needs settled.', body: ['Hi {{first_name}},', '"Further investigation of damp" leaves your client with four questions. Our report sets out to answer them:',
      { points: [['Is it really damp?', 'Moisture readings, with photos.'], ['What\'s causing it?', 'The most likely source, and how sure we can be.'], ['What needs doing, and in what order?', 'Clear next steps, starting with the cause.'], ['Is this quote sensible?', 'We\'ll check a contractor\'s quote against the report, free.']] },
      'If timbers are a worry too, we can check those on the same visit.', { button: ['See surveys and prices', 'pricing'] }] },
    { subject: 'One to keep for the next damp query', preview: 'Prices and how to book, in one place.', body: ['Hi {{first_name}},', 'I won\'t keep emailing, so here\'s everything in one place for the next client who asks:',
      { facts: [['One or two rooms', `£${damp('localised')}`], ['Up to three bedrooms', `£${damp('full-house')}`], ['With timber check', `£${both('localised')} or £${both('full-house')}`], ['Report', 'Usually the day after the visit']] }, 'Feel free to forward this. Your client can book online and deal with us direct.'] }
  ]
};
export const sequenceFor = (kind, role) => (kind === 'housing' ? 'housing' : kind === 'letting agent' || (kind === 'estate agent' && /lettings?|property manage|block/i.test(role || '')) ? 'lettings' : kind === 'estate agent' ? 'sales'
  : ['broker', 'conveyancer', 'surveyor', 'valuer'].includes(kind) ? 'professionals' : null);
