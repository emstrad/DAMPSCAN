/**
 * A reply rests on the customer's file (lib/customer-file.js, the owner, 31 Dec 2026: "way too generic", "it didn't
 * point out the page numbers in the report and say this is what we would check"). Everything they sent is read
 * first, and when their report says something, the reply says what, and on which page.
 *
 * Somebody asking for a survey is always told how much and when (the owner, 2 Jan 2027: "give the actual price"): the
 * one price when we are sure enough of it, or every price it could be beside its answer (lib/price-offer.js), and
 * their own booking page for the times. Too long is not finished either.
 */
import { priceOffer, NEED } from './price-offer.js';

const SURVEY = /£\s?\d/;
const has = (words, n) => new RegExp(`£\\s?${n}(?!\\d|,\\d|\\.\\d)`).test(words);
/** How many words a reply may run to: more for more questions, never an essay. */
export const wordsFor = (questions) => Math.min(380, 230 + 25 * Math.max(0, questions - 2));
const count = (w) => String(w).replace(/https?:\S+/g, ' ').split(/\s+/).filter((x) => /[a-z0-9]/i.test(x)).length;

/** file: customerFile(card). facts: factsFor(card). asked: what they asked. Returns checks as lib/reply-check.js gives them. */
export function fromTheFile(file, facts, said, { asked = [] } = {}) {
  const words = String(said || ''), checks = [], add = (kind, level, say) => checks.push({ kind, ok: !level, level: level || null, say });
  const most = wordsFor(asked.length), long = count(words);
  if (long > most) add('generic', 'fix', `Too long: ${long} words, and ${most} is the most for this one. Keep the answers, the findings that matter, the price and the page`);
  const left = file.files.filter((f) => ['waiting', 'part'].includes(f.state)).map((f) => f.name);
  if (left.length) { add('files', 'fix', `Read ${left.slice(0, 6).join(', ')} first and keep what ${left.length > 1 ? 'they say' : 'it says'} (customer_files, then save_reading)`); return checks; }
  /* Once they are booked, or surveyed, the survey is settled: what follows is only for somebody still choosing. */
  if (facts.booked || facts.card || facts.surveyed) return checks;
  const quoting = facts.toBook && asked.length > 0;
  if (!file.started) { if (quoting || SURVEY.test(words)) add('survey', 'fix', 'Keep what they say first, their email too (save_reading), then prepare_reply gives the price'); return checks; }
  if (!quoting && !SURVEY.test(words)) return checks;
  const o = priceOffer(file);
  if (o.state === 'none') add('survey', 'ask', `Scott or Tom first: ${o.why.join('; ')}`);
  else {
    const prices = o.state === 'price' ? [o.price] : o.options.map((x) => x.price), missing = prices.filter((p) => !has(words, p));
    if (missing.length) add('price', 'fix', `Tell them the price: "${o.say}"`);
    else add('price', null, o.state === 'price' ? `${o.score}% sure of the one price (${NEED} or more gives it)` : `${o.score}% sure, so each price is beside its answer`);
    if (quoting && !(facts.bookToken && words.includes(`/b/${facts.bookToken}`))) add('links', 'fix', 'End with their booking page, so they see what is free now and book it themselves (prepare_reply gives the link)');
  }
  const cited = file.findings.filter((f) => f.page && (f.checked || !/\.(?:png|jpe?g|heic|webp|gif)$/i.test(f.file || '')) && f.source === 'report' && ['found', 'not_ruled_out'].includes(f.status) && f.kind !== 'urgent');
  if (cited.length && !/\bpages?\s+\d/i.test(words)) add('generic', 'fix', `Say what their report found and on which page, and what we would check: ${cited.slice(0, 4).map((f) => `${f.what}${f.place ? `, ${f.place}` : ''} (page ${f.page})`).join('; ')}`);
  return checks;
}
