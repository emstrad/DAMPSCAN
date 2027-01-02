/**
 * What price a customer is given, and how sure we are of it (the owner, 2 Jan 2027: "give the actual price. It needs to
 * have a confidence score, and if it hits all the rules and the score is hit, then it offers the price"). The rules
 * choose the survey (lib/survey-rules.js); this scores how well what was found holds it up, out of 100, a fixed amount
 * off for each thing that could move the price, so the same file always scores the same.
 *
 *   price    at or over NEED: that survey at its one price
 *   options  the price turns on something only they can say (how many bedrooms, which rooms): every price it could be,
 *            each beside its answer, so they are told today and never made to write back for it
 *   none     not read yet, or Scott or Tom first
 *
 * Their booking page (lib/book-page.js), the reply check (lib/reply-file.js) and prepare_reply all read this one answer.
 */
import { SIZES } from '../content/prices.js';

export const NEED = 90;
const row = (key) => SIZES.find((s) => s.key === key);
const priceOf = (key, service) => row(key).damp + (service === 'timber' ? row(key).timber : 0);
const sizeFor = (n) => (n >= 6 ? 'premium' : n >= 4 ? 'large-property' : 'full-house');
/* Each size as an answer, in the words the page and the reply both use. */
const ANSWER = { localised: 'one or two rooms', 'full-house': 'up to three bedrooms', 'large-property': 'four or five bedrooms', premium: 'six or more bedrooms' };
export const surveyWord = (service) => (service === 'timber' ? 'damp and timber survey' : 'damp survey');

/* The next survey up from the one we recommend, always offered as their choice (the owner, 2 Jan 2027: "we recommend this
   one, but if you want the full house covered, it would be this price"). Priced for their bedrooms, or both ways if not known. */
export function fullerThan(survey, beds) {
  if (survey.size !== 'localised') return survey.service === 'damp' ? [{ service: 'timber', size: survey.size, when: null, price: priceOf(survey.size, 'timber') }] : [];
  return (beds ? [sizeFor(beds)] : ['full-house', 'large-property']).map((k) => ({ service: survey.service, size: k, when: ANSWER[k], price: priceOf(k, survey.service) }));
}
function sayOne(survey, price, name, more, flat) {
  const first = survey.size === 'localised' ? `We recommend the ${name} ${surveyWord(survey.service)}, which covers one or two rooms, at £${price}, a fixed price.` : `We recommend the ${name} ${surveyWord(survey.service)} at £${price}, a fixed price.`;
  if (!more.length) return first;
  if (survey.size !== 'localised') return `${first} If you\u2019d like the timbers checked as well, the damp and timber survey is £${more[0].price}.`;
  return `${first} If you\u2019d like the ${flat ? 'whole flat' : 'full house'} covered, it\u2019s ${list(more.map((x) => (more.length > 1 ? `£${x.price} for ${x.when}` : `£${x.price}`)))}.`;
}

/* What could still move the price, each with what it costs. Only for a survey the rules have settled. */
function doubts(file) {
  const d = file.decided, home = file.home || {}, beds = home.bedrooms, out = [], add = (lost, say, beds = false) => out.push({ lost, say, beds });
  const open = (file.findings || []).filter((f) => f.kind === 'damp' && f.place && ['found', 'not_ruled_out', 'said'].includes(f.status));
  /* A room a report found, or the person who lives there names, is sure; "could not rule out" and a photo are not. */
  const solid = open.filter((f) => f.source !== 'photo' && f.status !== 'not_ruled_out'), whole = d.survey.size !== 'localised', told = home.rooms_said && home.rooms_said.value === true;
  const buying = Boolean(home.buying && home.buying.value === true), count = d.basis ? d.basis.places.length : 0;
  if (whole && beds && beds.source === 'photo') add(20, 'The bedrooms are counted from photos', true);
  else if (whole && beds && beds.unsure && beds.clash == null) add(10, `Their report gives ${beds.value} bedrooms, and one may be used as something else`);
  if (whole && beds && beds.differs != null) add(15, `They say ${beds.value} bedrooms, and their report says ${beds.differs}`, true);
  /* The place that tips it from two rooms to the whole home has to be found, not only mentioned. */
  if (whole && !d.basis.all && !told && count === (buying ? 2 : 3) && solid.length < open.length && new Set(solid.map((f) => f.place.toLowerCase())).size < count) add(15, 'The room that makes it the whole home is only mentioned, not found');
  if (!whole && !told && !solid.some((f) => f.status === 'found')) add(open.length && open.every((f) => f.source === 'photo') ? 15 : 10, `Only ${open.length && open.every((f) => f.source === 'photo') ? 'photos show' : 'the customer says'} which room it is`);
  /* They have answered, so it is priced; a smaller answer than their report is held for a person (lib/book-page.js). */
  if (!whole && d.basis && d.basis.vague) add(told ? 5 : 15, 'Their report says more than the rooms they gave');
  return out;
}

/* Every price it could be, for what is missing. */
function optionsFor(d, home) {
  const service = d.service || 'damp', beds = home.bedrooms || {}, n = Number(beds.value) || 0;
  const sure = n && !d.missing.includes('bedrooms');
  const whole = sure ? [sizeFor(n)] : n && beds.clash != null ? [...new Set([sizeFor(n), sizeFor(beds.clash)])] : n ? [...new Set([sizeFor(n - 1), sizeFor(n)])] : ['full-house', 'large-property'];
  const rooms = d.missing.includes('rooms'), keys = (rooms ? ['localised', ...whole] : whole).sort((a, b) => row(a).damp - row(b).damp);
  const when = (k) => (k === 'localised' || !rooms ? ANSWER[k] : sure ? 'more than two rooms' : `a whole home of ${ANSWER[k]}`);
  return { service, options: keys.map((k) => ({ size: k, when: when(k), price: priceOf(k, service) })) };
}

const list = (xs) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')}${xs.length > 2 ? ',' : ''} or ${xs[xs.length - 1]}` : xs[0]);

/** file: customerFile(card). Returns { state, score, need, doubts, survey, price, service, options, missing, why, say }. */
export function priceOffer(file) {
  const d = file.decided, none = (why) => ({ state: 'none', score: 0, need: NEED, doubts: [], why, options: [], missing: [], say: null });
  if (d.state === 'wait') return none(d.why);
  if (!file.started) return none(['Nothing has been read for them yet: keep what they say with save_reading first']);
  if (d.state === 'person') return none(d.person);
  if (d.state === 'survey') {
    const off = doubts(file), score = 100 - off.reduce((t, x) => t + x.lost, 0), price = priceOf(d.survey.size, d.survey.service), name = row(d.survey.size).name.toLowerCase();
    const more = fullerThan(d.survey, Number(((file.home || {}).bedrooms || {}).value) || 0);
    const base = { score, need: NEED, doubts: off, survey: d.survey, service: d.survey.service, price, why: d.why, missing: [] };
    if (score >= NEED) return { ...base, state: 'price', options: [], more, say: sayOne(d.survey, price, name, more, ['flat', 'maisonette'].includes(((file.home || {}).kind || {}).value)) };
    /* Not sure enough for one price: the ones it could be, and they say which. */
    const beds = off.some((x) => x.beds) ? [] : Number(((file.home || {}).bedrooms || {}).value) ? [] : ['bedrooms'], missing = off.some((x) => x.beds) ? ['bedrooms'] : ['rooms', ...beds];
    const o = optionsFor({ ...d, missing }, off.some((x) => x.beds) ? {} : file.home || {});
    return { ...base, state: 'options', options: o.options, missing, say: sayOptions(o) };
  }
  const o = optionsFor(d, file.home || {}), n = Number(((file.home || {}).bedrooms || {}).value) || 0;
  return { state: 'options', score: 60, need: NEED, doubts: [{ lost: 40, say: d.ask.join('; ') }], survey: null, service: o.service, price: null, options: o.options, missing: [...new Set([...(d.missing.length ? d.missing : ['rooms']), ...(n ? [] : ['bedrooms'])])], why: d.ask, say: sayOptions(o) };
}
const sayOptions = (o) => `The ${surveyWord(o.service)} is a fixed price: ${list(o.options.map((x) => `£${x.price} for ${x.when}`))}.`;
