/* Blackheath, SE3. Housing stock notes are the point of this file: the shared
   framing around them lives in scripts/area-template.js. */
export default {
  slug: 'blackheath',
  site: 'ati',
  name: 'Blackheath',
  metaDescription:
    'Independent damp and timber surveys in Blackheath, SE3: Georgian terraces, the Paragon, Cator estate houses and Blackheath village. Written reports.',
  h1: 'Independent damp surveys in Blackheath',
  intro:
    'Blackheath is built round an open heath on high ground, with Georgian and Regency terraces and villas facing the grass, Victorian houses filling the streets behind the village, and the modern houses of the Cator estate tucked among them. The ground here is unusual for south east London, and so is the share of listed houses, so a damp survey in SE3 often starts with what the building is allowed to have done to it.',
  stock: [
    'The oldest houses face the heath and line the roads down to the village: tall Georgian and Regency terraces and pairs of villas, with the Paragon the best known of them. They are solid brick, often with a lower ground floor or basement under the raised ground floor, stucco or render on the front, and parapets hiding the roof and its gutters. Many are listed or sit in the conservation area, so lime mortar, breathable plaster and like for like repairs are usually what the building needs, and cement render, hard plaster and sealed paints added over the years are often what is holding water in the wall.',
    'The Cator estate, between the village and Kidbrooke, has Victorian villas alongside the Span houses built there in the 1950s and 1960s: light timber frames, tile hanging or boarding, big panes of glass and flat roofs. They do not fail like brick houses. Flat roofs and their outlets, the junctions round large windows, and condensation on cold glass and thin walls are the usual causes, and readings taken the way you would on a solid wall can mislead.',
    'Much of the heath sits on gravel and pebble beds rather than London Clay, so rain drains down through the ground instead of lying against walls, and a cellar here can be drier than one a mile away. Beneath, the chalk was quarried in places long ago, and old workings and dene holes are known under parts of the heath. Where the gravel thins out down the slopes towards Lee and Kidbrooke, clay comes back and so do the familiar problems of slow drainage and moving drains.',
  ],
  common: [
    'Cement render, hard plaster and plastic paints trapping moisture in lime built Georgian walls',
    'Parapet and valley gutters behind the front wall overflowing into top floors',
    'Lower ground floors and front areas with blocked drains and walls below the pavement',
    'Flat roofs, outlets and window junctions on Span houses on the Cator estate',
    'Condensation on large single glazed or early double glazed windows in 1960s houses',
    'Clay ground and street trees on the lower slopes cracking drains near the wall',
  ],
  coverage:
    'We survey across SE3, from the houses facing the heath and Blackheath village through the Cator estate to Blackheath Park and the Kidbrooke edge.',
  places: ['Blackheath', 'Blackheath Village', 'The Paragon', 'Cator Estate', 'Blackheath Park', 'Kidbrooke', 'Lee', 'Westcombe Park'],
  districts: ['SE3'],
  towns: [
    {
      name: 'Round the heath and the Paragon',
      text: 'Georgian and Regency terraces and villas, many listed, with basements, parapets and rendered fronts. Hard repairs on soft walls, hidden gutters and lightwells are where we look first.'
    },
    {
      name: 'Blackheath village',
      text: 'Victorian shops with flats above and terraced streets behind Tranquil Vale and Montpelier Vale. Rear additions, shared gutters and flats over shops with leaks from roofs nobody below can see are typical.'
    },
    {
      name: 'Cator estate and the Kidbrooke edge',
      text: 'Victorian villas and 1950s and 1960s Span houses in mature gardens, with later houses towards Kidbrooke. Flat roofs, timber frames and big windows call for a different reading from the brick houses nearby.'
    },
  ],
  faq: [
    {
      q: 'Our house in Blackheath is listed. Will a damp survey recommend work we cannot get consent for?',
      a:
        'No. We write the report with the listing in mind: lime repairs, rainwater and drainage work and removing finishes that trap moisture are usually what an old wall needs and are generally acceptable. Where something would need listed building consent, the report says so, so you can raise it with the council before any work is priced.'
    },
    {
      q: 'Is the ground under Blackheath a cause of damp?',
      a:
        'Usually less than elsewhere. The gravel and pebble beds under much of the heath drain freely, so ground water is less often the story than on the clay in neighbouring areas. Damp low down in an SE3 house more often comes from a blocked front area drain, a leaking gully or hard renders holding moisture in the wall. On the lower slopes, where clay returns, we look harder at drainage.'
    },
    {
      q: 'We have heard about old chalk mines under the heath. Is that something a damp survey covers?',
      a:
        'A damp survey looks at moisture in the building, not at what lies far beneath it. What we can do is record any cracking, sudden settlement or wet ground we see and say when it needs a structural engineer or a ground search, so it is not missed.'
    },
    {
      q: 'We are buying a Span house on the Cator estate. What should we check for damp?',
      a:
        'The flat roof and its outlets, the junctions round the large windows and doors, the condition of the timber frame where it meets the ground, and condensation on the glass and cold walls. These houses need to be read as timber framed buildings, so we take readings and look at details accordingly rather than treating them like a Victorian brick house.'
    },
    {
      q: 'Water is coming into our top floor flat in a converted Georgian house. Where from?',
      a:
        'Often a parapet or valley gutter behind the front wall, which cannot be seen from the street and which blocks with leaves from the heath trees. We trace where the water enters and record whether the cause belongs to the flat or to the whole building, which helps leaseholders and the freeholder agree who acts.'
    },
  ],
  nearby: ['greenwich', 'lewisham', 'woolwich', 'brockley']
};
