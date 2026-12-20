/**
 * How the area pages are grouped and which ones lead.
 *
 * `groups` is what the areas hub is laid out by, so a reader in Sidcup finds
 * south east London without scanning an alphabetical list of thirty boroughs.
 *
 * `top` is the order the busiest pages are linked in from the home page and the
 * service pages. It follows Search Console impressions (last three months to
 * October 2026): these are the pages Google already shows, sitting at
 * positions 30 to 50, and more internal links is the cheapest lift available.
 * Re-sort it when the data moves; nothing else depends on the order.
 */
import { towns } from './kent-towns.js';

export const areaGroups = {
  /* DampScan is grouped by the towns people search for, with the remaining
     district pages (Medway, Swale, Thanet...) as hubs at the head of their
     group. Towns that share a name with their district (Maidstone, Dover)
     replaced the district page at the same URL. */
  dampscan: {
    groups: [
      { name: 'Dartford and Gravesend', slugs: ['dartford', 'gravesham', 'gravesend', 'swanley'] },
      { name: 'Medway towns', slugs: ['medway', 'chatham', 'gillingham', 'rochester'] },
      { name: 'Maidstone and the Malling towns', slugs: ['maidstone', 'tonbridge-and-malling', 'east-malling', 'west-malling', 'kings-hill', 'aylesford', 'snodland', 'tonbridge'] },
      { name: 'Sevenoaks and the Weald', slugs: ['sevenoaks', 'edenbridge', 'tunbridge-wells'] },
      { name: 'Swale and Canterbury', slugs: ['swale', 'sittingbourne', 'faversham', 'canterbury', 'whitstable', 'herne-bay'] },
      { name: 'Thanet', slugs: ['thanet', 'margate', 'ramsgate', 'broadstairs'] },
      { name: 'Dover, Folkestone and Ashford', slugs: ['dover', 'deal', 'folkestone-and-hythe', 'folkestone', 'hythe', 'ashford'] },
      { name: 'Surrey and Sussex', slugs: ['guildford', 'brighton'] }
    ],
    /* Search Console: "damp proofing" plus these towns carry the impressions
       (Sevenoaks, Sittingbourne, Chatham, Dover, Maidstone, Tunbridge Wells). */
    /* Refreshed 20 Nov 2026 from Search Console (21 Oct to 17 Nov): the pages Google shows most, then the proofing towns. */
    top: ['thanet', 'dartford', 'folkestone-and-hythe', 'ashford', 'whitstable', 'maidstone', 'sevenoaks', 'sittingbourne', 'chatham', 'dover', 'tunbridge-wells', 'canterbury']
  },
  ati: {
    groups: [
      { name: 'Central London', slugs: ['camden', 'chelsea', 'city-of-london', 'islington', 'kensington-and-chelsea', 'lambeth', 'southwark', 'westminster', 'highbury', 'whitechapel'] },
      { name: 'North London', slugs: ['barnet', 'enfield', 'haringey', 'finsbury-park', 'tottenham'] },
      { name: 'East London', slugs: ['barking-and-dagenham', 'hackney', 'havering', 'newham', 'redbridge', 'romford', 'tower-hamlets', 'waltham-forest'] },
      { name: 'South East London', slugs: ['bexley', 'bromley', 'greenwich', 'lewisham', 'woolwich', 'brockley', 'catford', 'new-cross', 'peckham', 'sidcup', 'bexleyheath', 'blackheath', 'shooters-hill', 'eltham', 'charlton', 'dulwich', 'camberwell', 'lee-and-hither-green', 'abbey-wood', 'penge-and-anerley'] },
      { name: 'South West London', slugs: ['croydon', 'kingston-upon-thames', 'merton', 'richmond-upon-thames', 'sutton', 'wandsworth', 'west-norwood', 'streatham'] },
      { name: 'West London', slugs: ['brent', 'ealing', 'hammersmith-and-fulham', 'harrow', 'hillingdon', 'hounslow'] }
    ],
    /* Refreshed 20 Nov 2026 from Search Console: Havering, Enfield and Merton sit on page two with the most impressions. */
    top: ['havering', 'enfield', 'merton', 'croydon', 'greenwich', 'romford', 'islington', 'bexley', 'waltham-forest', 'chelsea', 'kensington-and-chelsea', 'hackney']
  },
  /* BH Damp Survey (the owner, 20 Dec 2026): the conurbation first, then the towns around it. No Search
     Console data yet, so the top list is the biggest places until it comes. */
  bh: {
    groups: [
      { name: 'Bournemouth', slugs: ['bournemouth', 'boscombe-and-southbourne', 'westbourne', 'winton-and-charminster', 'kinson'] },
      { name: 'Poole', slugs: ['poole', 'parkstone', 'canford-cliffs-and-sandbanks', 'broadstone'] },
      { name: 'Christchurch and the New Forest edge', slugs: ['christchurch', 'highcliffe', 'new-milton', 'ringwood'] },
      { name: 'East Dorset and Purbeck', slugs: ['ferndown', 'wimborne', 'verwood', 'wareham', 'swanage'] }
    ],
    top: ['bournemouth', 'poole', 'christchurch', 'boscombe-and-southbourne', 'parkstone', 'westbourne', 'ferndown', 'wimborne', 'highcliffe', 'broadstone', 'canford-cliffs-and-sandbanks', 'ringwood']
  }
};

/** The top areas for a site, as area or town objects, in priority order.
    Kent towns are looked up as well as the list passed in, because a town
    page is an area page as far as a reader is concerned. */
export function topAreas(site, areas, n = 12) {
  const g = areaGroups[site];
  if (!g) return [];
  const pool = [...areas, ...towns.filter((t) => !areas.includes(t))];
  return g.top
    .map((slug) => pool.find((a) => a.site === site && a.slug === slug))
    .filter(Boolean)
    .slice(0, n);
}
