/* Bournemouth, town centre and overview. Housing stock notes are the point of
   this file: the shared framing around them lives in scripts/area-template.js. */
export default {
  slug: 'bournemouth',
  site: 'bh',
  name: 'Bournemouth',
  metaDescription:
    'Independent damp, mould and timber surveys across Bournemouth, BH1 to BH11: Victorian villas, flat conversions, cliff top blocks and suburban semis. Written reports.',
  h1: 'Independent damp surveys in Bournemouth',
  intro:
    'Bournemouth grew from heathland and pine woods into a Victorian seaside resort, and then kept growing outwards through the twentieth century. The result is a town of very different buildings within a short drive: big villas cut into flats near the centre, purpose built blocks along the cliffs, Edwardian terraces by the railway and interwar and post-war suburbs stretching north towards the Stour. Each brings its own kind of damp, and a survey here starts with knowing which kind of building you are standing in.',
  stock: [
    'Around the centre, the Lansdowne and the East and West Cliff, the Victorian and Edwardian villas were built as large family houses and seaside lodgings. Most have since become hotels, flats or houses in multiple occupation. They are solid brick or rendered walls with slate roofs, deep bays, chimneys and plenty of lead and valley gutters, and the conversion work has added bathrooms and kitchens in rooms that were never meant to have them. Leaks from shared roofs and gutters, and condensation in small flats with poor extraction, are what we find most often.',
    'The cliff top and seafront blocks, from the interwar apartment buildings to modern glass fronted developments, take the full force of the weather off the bay. Wind driven rain is pushed into render cracks, window frames and balcony junctions, and salt carried on the air settles on the walls. Inside, a flat can look as though it has rising damp when the water is actually coming in sideways at a window or down from a balcony above.',
    'Most of the town stands on sands and gravels that drain freely, so water lying against the walls is less of a story here than it would be on heavy clay. That changes near the chines, where the ground falls steeply to the sea and runoff gathers, and on the lower land beside the Stour to the north, where the water table rises in wet winters. Away from the centre, the suburbs are largely interwar and post-war semis and bungalows with cavity walls and suspended timber floors, many extended and many with filled cavities.',
  ],
  common: [
    'Leaks from shared valley gutters, parapets and flat roofs over converted villa flats',
    'Condensation and black mould in small flats with bathrooms and kitchens added during conversion',
    'Wind driven rain through render cracks, windows and balconies on cliff top blocks',
    'Salt deposits on seafront walls keeping meter readings high after the wall has dried',
    'Blocked airbricks and raised paths over timber floors in suburban semis and bungalows',
    'Rain crossing filled cavities on walls facing the prevailing south westerly weather',
  ],
  coverage:
    'We survey across BH1 to BH11, from the town centre, the Lansdowne and the cliffs out to Boscombe, Southbourne, Westbourne, Winton, Charminster, Moordown and Kinson.',
  places: ['Bournemouth town centre', 'East Cliff', 'West Cliff', 'Lansdowne', 'Springbourne', 'Boscombe', 'Southbourne', 'Westbourne', 'Winton', 'Charminster', 'Moordown', 'Kinson', 'Talbot Woods', 'Queens Park'],
  districts: ['BH1', 'BH2', 'BH3', 'BH4', 'BH5', 'BH6', 'BH7', 'BH8', 'BH9', 'BH10', 'BH11'],
  towns: [
    {
      name: 'Town centre, East Cliff and West Cliff',
      text: 'Victorian and Edwardian villas, many now hotels or flats, alongside interwar and modern apartment blocks above the beach. Shared roofs, conversion bathrooms and exposed elevations are where we look first.'
    },
    {
      name: 'Springbourne and the station',
      text: 'Close packed late Victorian and Edwardian terraces near Bournemouth station, with rear additions and flats over shops on the main roads. Shared walls, back extensions and older roofs are typical.'
    },
    {
      name: 'Talbot Woods and Queens Park',
      text: 'Larger detached houses in mature gardens under pine and oak. Leaves in gutters, roots near drains and large roofs with many junctions are the usual starting points.'
    },
  ],
  faq: [
    {
      q: 'We are buying a flat in a converted Victorian villa. What will a damp survey cover?',
      a:
        'The flat itself, with readings through the walls, floors and ceilings, and everything we can see of the building around it that could bring water in: the roof and gutters above, the walls outside, the drains and the flats on either side where they affect yours. We say clearly which problems belong to the flat and which belong to the building, because in a leasehold block that decides who pays.'
    },
    {
      q: 'Our sea view flat has damp under the windows. Is it rising damp?',
      a:
        'Almost certainly not on an upper floor. On the cliff tops, rain driven by the wind gets in round window frames, through cracked render and at balcony junctions, and salt on the walls can make the readings look worse than the moisture really is. We trace the route the water takes and tell you whether it is the window, the wall or the balcony.'
    },
    {
      q: 'Bournemouth is built on sand. Does that mean we will not get damp?',
      a:
        'It means ground water is less often the cause than on clay, but it does not rule damp out. Leaking gutters, raised ground levels, blocked airbricks, condensation and roof leaks all happen on sand just as anywhere else, and near the chines and the Stour the ground can hold more water than the rest of the town.'
    },
    {
      q: 'Our rented flat has black mould every winter. Can you tell us why?',
      a:
        'Yes. We measure humidity and surface temperatures, check the extraction and heating and look for any leak or cold spot in the building, then explain whether it is condensation, a defect, or both. That gives tenants and landlords the same facts to work from.'
    },
    {
      q: 'Will you fix the damp after the survey?',
      a:
        'No. BH Damp Survey only surveys and reports. We carry out no damp proofing or repairs, so the report simply sets out the cause and the work it needs, for any contractor you choose to price.'
    },
  ],
  nearby: ['boscombe-and-southbourne', 'westbourne', 'winton-and-charminster', 'kinson', 'poole', 'christchurch']
};
