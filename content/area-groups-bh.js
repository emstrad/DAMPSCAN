/**
 * BH Damp Survey's area groups for its Areas page (content/area-groups.js reads it; the owner, 20 Dec 2026):
 * the conurbation first, then the towns around it. No Search Console data yet, so the top list is the
 * biggest places until it comes.
 */
export const groups = {
  groups: [
    { name: 'Bournemouth', slugs: ['bournemouth', 'boscombe-and-southbourne', 'westbourne', 'winton-and-charminster', 'kinson'] },
    { name: 'Poole', slugs: ['poole', 'parkstone', 'canford-cliffs-and-sandbanks', 'broadstone'] },
    { name: 'Christchurch and the New Forest edge', slugs: ['christchurch', 'highcliffe', 'new-milton', 'ringwood'] },
    { name: 'East Dorset and Purbeck', slugs: ['ferndown', 'wimborne', 'verwood', 'wareham', 'swanage'] }
  ],
  top: ['bournemouth', 'poole', 'christchurch', 'boscombe-and-southbourne', 'parkstone', 'westbourne', 'ferndown', 'wimborne', 'highcliffe', 'broadstone', 'canford-cliffs-and-sandbanks', 'ringwood']
};
