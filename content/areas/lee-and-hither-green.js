/* Lee, Hither Green and Lee Green. Housing stock notes are the point of this
   file: the shared framing around them lives in scripts/area-template.js. */
export default {
  slug: 'lee-and-hither-green',
  site: 'ati',
  name: 'Lee and Hither Green',
  metaDescription:
    'Independent damp and timber surveys in Lee, Hither Green and Lee Green, SE12 and SE13. Corbett estate terraces, Lee Manor houses and interwar homes, clearly reported.',
  h1: 'Independent damp surveys in Lee and Hither Green',
  intro:
    'Lee and Hither Green lie either side of the railway between Lewisham and Grove Park. The streets are mostly Victorian and Edwardian terraces, with the long, regular roads of the Corbett estate west of Hither Green station, older houses around Lee Manor and Manor House Gardens, and interwar homes towards Grove Park. The Quaggy river runs through Lee Green, and suspended timber floors, bays and back additions account for most of the damp we find.',
  stock: [
    'The Corbett estate was built by Archibald Cameron Corbett around the turn of the twentieth century, thousands of similar two storey terraced houses laid out in long straight streets. That sameness is useful: the same faults recur from house to house. Bay windows with their own small roofs, a back addition with a kitchen and bathroom, suspended timber floors at the front and solid floors laid later at the back, and chimney breasts removed inside without the stack above being dealt with.',
    'Around Lee Manor, Lee Green and Manor House Gardens the houses are older and more varied, from Victorian villas to Edwardian semis, many converted into flats. Bigger roofs and more complicated rear elevations mean more valleys and gutters to fail. The Quaggy runs through Lee Green on its way to Lewisham, and the lower ground near it has flooded in the past, most famously in 1968. Flood storage upstream has reduced the risk since, but a house on the low ground by the river is worth looking at with that history in mind.',
    'Further south towards Grove Park the housing becomes interwar semis and terraces, with cavity walls, rendered bays and later extensions. Here cavities bridged by debris or by raised patios, and condensation in rooms with replacement windows and no trickle vents, are more common than anything from the ground. The ground across the area is London Clay, which holds water at the surface after rain.',
  ],
  common: [
    'Air bricks blocked or buried beneath front paths, leaving timber floors poorly ventilated',
    'Bay window roofs and their flashings letting water into the wall below',
    'Back additions where a solid kitchen floor meets an older timber floor and bridges the wall',
    'Removed chimney breasts with capped or uncapped stacks letting damp into bedrooms',
    'Low lying houses near the Quaggy at Lee Green with wet ground and drainage worth checking',
    'Bridged cavities and condensation in interwar houses towards Grove Park',
  ],
  coverage:
    'We survey across SE12 and SE13, from Hither Green and the Corbett estate through Lee and Lee Green to the streets towards Grove Park.',
  places: ['Lee', 'Hither Green', 'Lee Green', 'Lee Manor', 'Corbett estate', 'Manor House Gardens', 'Grove Park'],
  districts: ['SE12', 'SE13'],
  towns: [
    {
      name: 'Hither Green and the Corbett estate',
      text: 'Long streets of near identical Edwardian terraces west of the station. Bays, back additions, suspended timber floors and removed chimney breasts are where we find damp, and the same defect often turns up in several houses on one road.'
    },
    {
      name: 'Lee Manor and Lee Green',
      text: 'Victorian villas and Edwardian semis around Manor House Gardens, many now flats, with the Quaggy on the lower ground. Shared roofs and gutters in conversions, and drainage near the river, are the things to check.'
    },
    {
      name: 'Towards Grove Park',
      text: 'Interwar semis and terraces with cavity walls and rendered bays. Bridged cavities, raised patios and condensation in rooms that have lost their old draughts are typical.'
    },
  ],
  faq: [
    {
      q: 'We are buying on the Corbett estate and the mortgage survey mentions damp. Should we worry?',
      a:
        'Not before the cause is known. These houses have suspended timber floors at the front, and damp readings near the skirting are often from blocked air bricks, a high path outside or a leaking bay roof rather than anything rising. We check each of those, and the report explains what we found and what, if anything, needs doing.'
    },
    {
      q: 'Our house is near the Quaggy at Lee Green. Does that make damp more likely?',
      a:
        'It can mean wetter ground and a water table that rises in winter, but most damp in these houses still comes from rain, gutters and drainage. We look at the ground levels and drains around the house as well as the walls, and say plainly whether the river setting plays any part.'
    },
    {
      q: 'There is a damp patch on a bedroom wall where the chimney breast used to be. What is it?',
      a:
        'Usually the stack above. When a breast is taken out the flue is often left open or capped badly at the top, and rain or condensation runs down inside it. Salts left in old flues can also draw moisture from the air. We trace it and the report says what is needed.'
    },
    {
      q: 'The kitchen at the back of our Hither Green terrace is damp at floor level. Why?',
      a:
        'Back additions often had a concrete floor laid later against the old wall, sometimes above the original damp proof course, and the garden or patio outside may have risen too. We record the levels inside and out so the report shows where the wall is bridged.'
    },
    {
      q: 'Do you survey flats in converted houses in Lee?',
      a:
        'Yes. Leaks in one flat often come from a shared roof, gutter or stack, and the report records which part of the building the water comes through, so leaseholders and freeholders can agree who deals with it.'
    },
  ],
  nearby: ['lewisham', 'catford', 'greenwich', 'brockley', 'bromley']
};
