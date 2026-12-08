/* Eltham, Mottingham and New Eltham, SE9. Housing stock notes are the point of
   this file: the shared framing around them lives in scripts/area-template.js. */
export default {
  slug: 'eltham',
  site: 'ati',
  name: 'Eltham',
  metaDescription:
    'Independent damp and timber surveys in Eltham, SE9: the Progress estate, interwar semis and bungalows, Mottingham, New Eltham and Avery Hill.',
  h1: 'Independent damp surveys in Eltham',
  intro:
    'Eltham is mostly the London suburb of the 1920s and 1930s: long roads of bay fronted semis and bungalows round the old town, Eltham Palace and Well Hall Pleasaunce. Older than all of them is the Progress estate, a garden suburb of cottages built in 1915. The houses here are younger than inner London terraces, and the damp we find in SE9 has more to do with what has been added to them since than with how they were built.',
  stock: [
    'The Progress estate, also called the Well Hall estate, was built quickly during the First World War for workers at the Royal Arsenal. Its cottages are in an Arts and Crafts style, with steep tiled roofs, varied gables, small windows and walls finished in roughcast or render. It is a conservation area. Cracked or patched render lets rain into the brick behind and then slows its drying, and later replacement windows and blocked vents have changed how these small houses breathe.',
    'The interwar semis that fill most of Eltham, New Eltham and Mottingham were built with cavity walls, bay windows and suspended timber ground floors ventilated by airbricks. Decades on, many have driveways, patios and rear extensions laid higher than the original ground, which covers the airbricks and bridges the damp proof course. The space under the floor then stops venting, and the joists and boards nearest the wall start to rot long before anything shows in the room.',
    'Most of Eltham stands on London Clay, so drains and gullies take the strain of seasonal movement, and bays, which sit on shallower footings than the main walls, often show cracks at their joints. The bungalows and chalet bungalows towards Avery Hill and New Eltham add loft conversions and dormers, with flat roofs and valleys that leak at the junctions, and condensation in bedrooms tucked into the roof slope.',
  ],
  common: [
    'Driveways and patios raised over airbricks and the damp proof course on interwar semis',
    'Rot in suspended timber floors where the space beneath has stopped venting',
    'Cracked roughcast and render on Progress estate cottages letting rain into the wall',
    'Bay windows moving on the clay and opening joints round the frames',
    'Cavity walls bridged by debris, or poorly filled insulation, giving damp patches inside',
    'Dormers, flat roofs and room in roof conversions on bungalows leaking or condensing',
  ],
  coverage:
    'We survey across SE9, from Eltham town and Well Hall through the Progress estate to Mottingham, New Eltham, Avery Hill and the edge of Sidcup.',
  places: ['Eltham', 'Well Hall', 'Progress Estate', 'Mottingham', 'New Eltham', 'Avery Hill', 'Eltham Park', 'Kidbrooke'],
  districts: ['SE9'],
  towns: [
    {
      name: 'Well Hall and the Progress estate',
      text: 'Rendered and roughcast Arts and Crafts cottages from 1915 in a conservation area near Well Hall Pleasaunce. Render cracks, replacement windows and changes to ventilation are the usual questions.'
    },
    {
      name: 'Eltham Park and round the palace',
      text: 'Interwar and some Edwardian houses on wide roads near the High Street and Eltham Palace. Raised drives at the front, patios at the back and extensions over old airbricks recur.'
    },
    {
      name: 'Mottingham, New Eltham and Avery Hill',
      text: 'Semis, bungalows and chalet bungalows, many extended up and out. Loft conversions, dormers and the floors beneath extensions are where water and condensation turn up.'
    },
  ],
  faq: [
    {
      q: 'Our 1930s semi in Eltham has damp at the bottom of the walls. Is it rising damp?',
      a:
        'In houses of this age it more often comes from a drive, path or patio laid above the damp proof course, or from airbricks covered so the floor void cannot vent. We measure the outside levels against the damp proof course and the floor, check every airbrick and look under the floor where we can. The report says which is happening and what would put it right.'
    },
    {
      q: 'The floor in our front room feels soft near the wall. What could that be?',
      a:
        'In an Eltham semi with a suspended timber floor, a soft board near an outside wall usually means damp timber, and the cause is often blocked ventilation under the floor. We check the airbricks, take readings in the joists and boards where they can be reached, and record whether there is decay that needs a closer look.'
    },
    {
      q: 'We are buying on the Progress estate. Is there anything particular to check?',
      a:
        'The render and roughcast, the roof and its valleys, the windows and how the house is ventilated. These cottages were built fast and finished in render, and cracks or hard patches can hold water in the wall. As it is a conservation area, the report keeps recommendations to what suits the houses and notes where the council may need to be asked.'
    },
    {
      q: 'Can cavity wall insulation cause damp in an interwar house?',
      a:
        'It can, where the wall faces driving rain or the fill was poorly installed, or where the cavity was already bridged by debris. Damp patches in odd places on an outside wall are a sign. We take readings, look at the outside of the wall and say whether the cavity is the likely cause and what to check next.'
    },
    {
      q: 'Our bungalow in New Eltham has mould in the loft bedroom. Why?',
      a:
        'Rooms built into the roof slope often have thin insulation in places and little ventilation, so warm moist air condenses on the coldest surfaces. Leaks at dormer and flat roof junctions can look similar. We measure humidity and surface temperatures and inspect the roof, so the report separates a leak from condensation.'
    },
  ],
  nearby: ['greenwich', 'bexley', 'sidcup', 'bromley', 'woolwich']
};
