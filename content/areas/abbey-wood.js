/* Abbey Wood and the Thamesmead edge. Housing stock notes are the point of this
   file: the shared framing around them lives in scripts/area-template.js. */
export default {
  slug: 'abbey-wood',
  site: 'ati',
  name: 'Abbey Wood',
  metaDescription:
    'Independent damp and timber surveys in Abbey Wood and the Thamesmead edge, SE2 and SE28. Concrete flats, interwar houses and new builds, clearly reported.',
  h1: 'Independent damp surveys in Abbey Wood',
  intro:
    'Abbey Wood sits where the wooded slope around the ruins of Lesnes Abbey drops down to the flat former marshes of Thamesmead. On one side are interwar and post war houses on rising ground, on the other the concrete estates of the 1960s and 1970s, and around the Elizabeth line station a growing number of new flats. The damp problems change with the ground and the way each was built.',
  stock: [
    'Thamesmead was built from the late 1960s on reclaimed marshland beside the river, much of it in concrete system building with raised walkways, garages and stores at ground level and homes lifted above, partly because of the flood risk. Those flats are prone to cold bridging, where the concrete frame and floor slabs carry the cold through the wall, so mould grows along the line of a slab, around windows and in corners. Flat roofs and the joints between panels are the usual routes for rain. Parts of the estate are being rebuilt and refurbished, so what we find depends on which block and which phase.',
    'On the higher ground towards Lesnes Abbey woods and Bostall the houses are mainly interwar and post war semis and terraces, with cavity walls, tiled bays and later extensions. Here damp tends to come from bridged cavities, patios built up against the wall, flat roofed extensions and condensation in well sealed rooms, rather than from the ground. Gardens on the slope can send surface water towards the back of a house after heavy rain.',
    'The low lying land on the Thamesmead side has a high water table and was once crossed by drainage ditches, and parts of it remain wet in winter. Ground floor rooms, garages and any space below the outside level need looking at with that in mind. The new flats near the station bring a different issue: buildings still drying out after construction, and modern airtight homes where condensation builds up if the ventilation is not run as designed.',
  ],
  common: [
    'Mould tracing concrete slabs, columns and window reveals from cold bridging in system built flats',
    'Rain getting in through panel joints and worn flat roof coverings on 1960s and 1970s blocks',
    'Wet ground and a high water table under ground floor rooms on the old marshland',
    'Bridged cavities and raised patios against interwar houses on the slope',
    'Surface water running down sloping gardens towards rear walls near Lesnes',
    'Condensation in new airtight flats where ventilation is switched off or blocked',
  ],
  coverage:
    'We survey across SE2 and the edge of SE28, from the streets by Lesnes Abbey woods and Abbey Wood station down to Thamesmead.',
  places: ['Abbey Wood', 'Thamesmead', 'Lesnes Abbey', 'Bostall', 'Belvedere', 'Plumstead', 'West Heath'],
  districts: ['SE2', 'SE28'],
  towns: [
    {
      name: 'Thamesmead',
      text: 'Concrete estates from the 1960s and 1970s on reclaimed marsh, with homes raised above garages and walkways, and newer housing where blocks are being replaced. Cold bridging, panel joints, flat roofs and wet ground are what we check.'
    },
    {
      name: 'Abbey Wood and Lesnes',
      text: 'Interwar and post war houses climbing towards the abbey ruins and the woods. Bridged cavities, extensions with flat roofs and water running down sloping gardens cause most of the damp.'
    },
    {
      name: 'Around the station',
      text: 'New flats close to the Elizabeth line, alongside older streets. Construction moisture in the first winters, and condensation where ventilation units are turned off, are the usual findings.'
    },
  ],
  faq: [
    {
      q: 'Our Thamesmead flat has black mould along the ceiling edge every winter. Is it a leak?',
      a:
        'Usually not. In concrete flats the floor slab and frame carry the cold to the inside face of the wall, and moisture from cooking, washing and breathing condenses there first. Mould in a straight line along a slab or around a window reveal is the typical sign. We take readings to rule a leak in or out, and the report explains the cause and the fix.'
    },
    {
      q: 'We are buying an interwar house in Abbey Wood. What should we look out for?',
      a:
        'Cavity walls with debris at the bottom, patios laid above the damp proof course and flat roofed extensions are the most common sources of damp in these houses. We check each with readings and look at the ground levels outside, and the report says what we found and what it needs.'
    },
    {
      q: 'Is the high water table a problem for houses near the old marshes?',
      a:
        'It can be for rooms at or below ground level, and for gardens and drains that hold water in winter. Most damp in the rooms above still comes from rain and condensation. We look at the ground floor and its surroundings carefully, and say plainly whether the ground is playing a part.'
    },
    {
      q: 'Our new build flat near the station is damp. Is that normal?',
      a:
        'A new building gives off a lot of water in its first year or two, and modern flats are airtight, so they rely on their ventilation running all the time. Condensation from either is common and is different from a defect. We tell you which it is, which is useful if you need to raise it with the developer.'
    },
    {
      q: 'Can you produce a report for a housing association or council tenancy?',
      a:
        'Yes. We survey and report only, and the report sets out the cause of the damp and mould and what would fix it, in plain terms that a landlord, tenant or adviser can use.'
    },
  ],
  nearby: ['greenwich', 'bexley', 'woolwich', 'bexleyheath']
};
