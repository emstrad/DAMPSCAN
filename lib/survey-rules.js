/**
 * Which survey a customer needs, worked out from what was found and never from what they call it (the owner,
 * 31 Dec 2026: "it needs a rule set, and we are the truth setter, not what the customer says"). The findings come
 * from the customer's file (lib/customer-file.js), each with where it was read. It works both ways: one damp wall
 * stays localised whatever they ask for, and "localised" with damp in five rooms does not.
 *
 * Nothing here guesses. With too little to tell it says the one or two things to ask; with something only a person
 * should price it says who must look. An old house alone is not "period" (the owner, the same day).
 */
import { SIZES, EXTRAS } from '../content/prices.js';
import { readPlaces } from './survey-places.js';

const OPEN = ['found', 'not_ruled_out', 'said'];
/* Air is only a timber matter under a floor: a humid bedroom or a broken bathroom fan is not (TW7, 1 Jan 2027). */
export const underFloor = (f) => /\b(?:sub ?-?floor|under ?-?floor|floor void|air ?-?bricks?|vents?)\b/i.test(`${f.what} ${f.place || ''}`) && !/\b(?:trickle|window|extract\w*|bathroom fan)\b/i.test(f.what);
const cite = (f) => (f.page ? `${f.what} (page ${f.page})` : f.what);
/* Homes nobody prices from the list. */
const BY_HAND = { block: 'a block or shared parts of a building', shop: 'a shop or business', church: 'a church or public building', shared: 'a shared house' };

/**
 * file: { home: { bedrooms: {value, unsure, clash}, kind, listed, much_extended, wooden_floor, cavity_walls, buying }, findings, waiting, cannot, elsewhere }
 * (each home fact { value, unsure, clash, page }). Returns
 * { state: 'survey' | 'ask' | 'wait' | 'person', survey, why, ask, person, missing, service, basis }. missing is what only the customer
 * can say, 'rooms' or 'bedrooms': the price for each answer is known, so it is offered as that (lib/price-offer.js).
 */
export function chooseSurvey(file) {
  const home = file.home || {}, is = (k) => Boolean(home[k] && home[k].value === true && !(k === 'whole_asked' && home[k].unsure));
  const open = (file.findings || []).filter((f) => OPEN.includes(f.status));
  /* Danger now, in their own words or a photo of it. What a surveyor once wrote on a page (a socket, wiring in a shed) is
     history they already hold, and never stopped us pricing a damp survey (the owner, 2 Jan 2027). */
  const urgent = open.filter((f) => f.kind === 'urgent' && !f.page);
  const out = { state: 'survey', survey: null, why: [], ask: [], person: [], missing: [], service: null };
  if (urgent.length) out.person.push(`Call them now: ${urgent.map(cite).join('; ')}`);
  for (const e of file.elsewhere || []) out.person.push(`${e.name} is for ${e.postcode}, not this property`);
  if (home.kind && BY_HAND[home.kind.value]) out.person.push(`It is ${BY_HAND[home.kind.value]}: price it by hand`);
  if (file.waiting && file.waiting.length) return { ...out, state: 'wait', why: file.waiting };

  for (const c of file.cannot || []) out.ask.push(`${c.name} would not open${c.why ? ` (${c.why})` : ''}: ask for it again, unlocked`);
  const damp = open.filter((f) => f.kind === 'damp'), timber = open.filter((f) => f.kind === 'timber' || (f.kind === 'air' && underFloor(f)));
  /* One place is one room or wall: words that cover a floor or a home are never counted as one (lib/survey-places.js). */
  const read = readPlaces([...damp, ...timber.filter((f) => f.kind === 'timber')]), places = read.places;
  /* "Everywhere" is only the whole home when somebody found it so: from a customer it is asked about. */
  /* Once they have told us which rooms on their own page, that settles what a report left vague. */
  const told = is('rooms_said'), everywhere = read.all.filter((f) => f.source === 'report' || f.status === 'found' || (told && f.source === 'form'));
  const vague = [...read.asks, ...read.all.filter((f) => !everywhere.includes(f))], asks = told ? [] : vague;
  const asked = home.timber_asked && home.timber_asked.value === true && home.timber_asked.source === 'report', both = timber.length > 0 || Boolean(asked);
  out.service = both ? 'timber' : 'damp';
  if (!places.length && !is('whole_asked') && !everywhere.length) {
    if (!open.length) out.ask.push('Which rooms is it in, and what can they see there? Ask for a few photos');
    else out.ask.push(whichRooms(asks));
    out.missing.push('rooms');
    return { ...out, state: out.person.length ? 'person' : 'ask' };
  }

  const buying = is('buying');
  const whole = places.length > 2 || (buying && places.length === 2) || is('whole_asked') || everywhere.length > 0;
  if (!whole && asks.length) {
    out.ask.push(whichRooms(asks)); out.missing.push('rooms');
    return { ...out, state: out.person.length ? 'person' : 'ask' };
  }
  let size = 'localised';
  if (whole) {
    out.why.push(is('whole_asked') && places.length < 3 ? (home.whole_asked.source === 'report' ? 'Their report asks for the whole home to be checked' : 'They want the whole home checked') : everywhere.length && places.length < 3 ? `Found right through it: ${cite(everywhere[0])}` : `Found in ${places.length} places${buying ? ', and they are buying' : ''}: ${places.slice(0, 6).join(', ')}`);
    const beds = home.bedrooms || {}, n = Number(beds.value) || 0;
    if (is('listed') || is('much_extended')) {
      size = 'premium';
      out.why.push(is('listed') ? 'It is a listed building' : 'It is heavily extended');
      if (is('listed')) out.person.push('It is listed: check the price before it is offered');
    } else if (!n) {
      out.ask.push('How many bedrooms does it have?'); out.missing.push('bedrooms');
      return { ...out, state: out.person.length ? 'person' : 'ask' };
    } else {
      size = n >= 6 ? 'premium' : n >= 4 ? 'large-property' : 'full-house';
      out.why.push(`${n} bedroom${n === 1 ? '' : 's'}${beds.page ? ` (page ${beds.page})` : ''}`);
      /* A study that may be a bedroom, or a report and a customer who disagree, only matters when it moves the price. A count
         their report gives on its own page, with nobody disagreeing, stands (lib/price-offer.js takes a little off for it). */
      const other = beds.clash != null ? sizeFor(beds.clash) : beds.unsure && beds.source !== 'report' ? sizeFor(n - 1) : size;
      if (other !== size) out.missing.push('bedrooms');
      if (other !== size) out.ask.push(beds.clash != null ? `Is it ${n} bedrooms or ${beds.clash}? The report and the customer differ, and it changes the price` : `Are there really ${n} bedrooms? It changes the price`);
    }
  } else out.why.push(places.length === 1 ? `One place: ${places[0]}` : `Two rooms: ${places.join(' and ')}`);

  if (timber.length) out.why.push(`Timber: ${timber.slice(0, 3).map(cite).join('; ')}`);
  else if (asked) out.why.push('Their report asks for the timbers to be checked');
  /* The same reasons as plain facts, for their own page (lib/book-page.js). */
  out.basis = { places, all: everywhere.length > 0, beds: whole && home.bedrooms ? Number(home.bedrooms.value) || null : null, timber: both, vague: told && vague.length > 0 };
  out.survey = { service: both ? 'timber' : 'damp', size, extras: extrasFor({ open, timber, is }) };
  if (out.person.length) out.state = 'person';
  else if (out.ask.length) out.state = 'ask';
  return out;
}

const whichRooms = (asks) => (asks.length ? `Which rooms is it in? So far we only have "${asks[0].place}", which could be one room or all of them` : 'Which rooms is it in?');
const sizeFor = (n) => (n >= 6 ? 'premium' : n >= 4 ? 'large-property' : 'full-house');

/* Each extra has its own reason from the findings, or it is not offered. A small opening is never offered by itself:
   it needs the owner of the wall to agree, so a person suggests it. */
function extrasFor({ open, timber, is }) {
  const out = [], add = (key, why) => out.push({ key, why });
  const hidden = timber.find((f) => f.hidden);
  if (hidden && is('wooden_floor')) add('camera', cite(hidden));
  const low = open.find((f) => f.kind === 'damp' && f.low);
  if (low && is('cavity_walls')) add('cavity', cite(low));
  const roof = open.find((f) => f.kind === 'roof');
  if (roof) add('drone', cite(roof));
  return out.filter((x) => EXTRAS.some((e) => e.key === x.key && e.addable));
}

export const sizeName = (key) => (SIZES.find((s) => s.key === key) || {}).name;

/** The survey the rules give, in words. */
export function surveySaid(d) {
  if (d.state === 'wait') return `No survey yet: ${d.why.join('; ')}.`;
  const s = d.survey, name = s ? `${sizeName(s.size)} ${s.service === 'timber' ? 'damp and timber' : 'damp'} survey${s.extras.length ? `, with ${s.extras.map((x) => x.key).join(' and ')} worth offering` : ''}` : null;
  if (d.state === 'person') return `Scott or Tom first: ${d.person.join('; ')}.${name ? ` What was found points to the ${name}.` : ''}`;
  if (d.state === 'ask') return `Ask them first: ${d.ask.join('; ')}.${name ? ` So far it points to the ${name}.` : ''}`;
  return `${name}, because: ${d.why.join('; ')}.`;
}
