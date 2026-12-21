/**
 * Where each surveyor starts and ends the day, so the first survey counts
 * the drive from home and the last the drive back. Set on their staff card
 * (lib/staff.js, the owner, 21 Dec 2026); the areas before the card stay as
 * its fallback. Areas only are ever shown: the middle of the village or
 * district, close enough for drive times. Anyone with none set starts their
 * day at their first survey.
 */
export { FALLBACK_HOMES as HOMES, homeOf, allHomes } from './staff.js';
