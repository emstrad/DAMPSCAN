/**
 * How much of a home one saved place really is (the owner, 1 Jan 2027: a whole flat's ground floor was saved as one
 * place, so it was priced as one or two rooms at £215). The survey rules (lib/survey-rules.js) count places, so a
 * place has to be one room or one wall, and one room saved under four names is still one. Words that cover more are never counted as one: "throughout" or "widespread"
 * is the whole home, and "ground floor" or "rooms not known" is asked about before there is a price.
 */
const ROOM = /\b(?:kitchen|diner|bath ?room|shower ?room|en ?suite|bed ?room|living ?room|sitting ?room|front ?room|back ?room|rear ?room|reception|lounge|dining ?room|dining|utility|wc|toilet|cloak ?room|hall|hallway|corridor|landing|stairs?|stair ?case|stair ?well|study|office|loft|attic|porch|conservatory|cellar|larder|pantry|store ?room|garage|extension|alcove|cupboard|vault|lobby|entrance|nursery|dressing ?room|box ?room|play ?room|boiler ?room|lean ?to)\b/gi;
/* One wall, corner or opening is one place even with no room named. */
const ONE = /\b(?:wall|party wall|chimney|chimney breast|bay|corner|door|doorway|window|ceiling|sill|lintel|skirting|fireplace|hearth|reveal)\b/i;
const MANY_ROOMS = /\b(?:bed ?rooms|bath ?rooms|receptions|reception rooms|living rooms|rooms|areas|locations|places)\b/i;
const AREA = /\b(?:(?:ground|first|second|third|top|lower|upper|basement|raised)[\s-]*(?:ground)?[\s-]*(?:floor|level|storey)|basement|flat|apartment|maisonette|bungalow|house|home|property|building|premises|walls|floors|internal(?:ly)?|external(?:ly)?|inside|downstairs|upstairs)\b/i;
const NOT_SAID = /\b(?:not (?:yet )?(?:known|identified|stated|clear|named|said|specified|given|sure)|unknown|unspecified|unnamed|unclear|unidentified)\b/i;
const ALL = /\b(?:throughout|everywhere|wide ?-?spread|extensive(?:ly)?|(?:whole|entire|all)(?: of)?(?: the| over the| over)? (?:flat|apartment|house|home|property|building|ground floor|lower ground floor|basement|place|rooms|walls|floors|downstairs)|(?:all|most|every|several|multiple|various|many) (?:of the )?(?:rooms?|walls|areas|locations|places|parts))\b/i;
const NOT_ALL = /\b(?:not|no evidence of|rather than|without|isn.t|nothing)\s+(?:\w+\s+){0,2}(?:throughout|everywhere|wide ?-?spread|extensive)/i;
const tidy = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
/** Each room named anywhere in some words, in one spelling. */
export const roomsNamed = (s) => [...String(s || '').matchAll(new RegExp(ROOM.source, 'gi'))].map((m) => tidy(m[0]).replace(/ /g, '').replace(/^(?:toilet|cloakroom)$/, 'wc'));
const roomsIn = (s) => String(s || '').match(ROOM) || [];
/* A home has one kitchen and often several bedrooms, so only these are told apart by the word in front of them. */
const SEVERAL = /bed ?room|bath ?room|shower|suite|reception|living|sitting|wc|toilet|cupboard|store|study|office/i;
const WHICH = /\b(main|master|first|second|third|fourth|1st|2nd|3rd|4th|front|rear|back|left|right|middle|guest|spare|other|single|double|largest|smallest|small|large|top|upper)\b(?=(?:[\s-]+(?:hand|floor|side|double|single))*[\s-]*$)/i;
/* The room a place is in, so the same bedroom's wall, window and cupboard are one place: "main bedroom". */
function roomKey(part) {
  const room = roomsIn(part)[0];
  if (!room) return tidy(part);
  const kind = tidy(room).replace(/ /g, '').replace(/^(?:hallway|corridor)$/, 'hall').replace(/^(?:toilet|cloakroom)$/, 'wc').replace(/^(?:lounge|sittingroom)$/, 'livingroom').replace(/^dining$/, 'diningroom');
  const which = SEVERAL.test(room) ? WHICH.exec(part.slice(0, part.toLowerCase().indexOf(room.toLowerCase()))) : null;
  return which ? `${which[1].toLowerCase()} ${kind}` : kind;
}
const TWO = /\b(?:both|two|2)\s+bed ?rooms\b/i;

/**
 * One finding's place: { places } are the separate rooms or walls it names; all is true when its words say it is right
 * through the home or a floor; asks is true when nobody could tell how many rooms it is.
 */
export function readPlace(f) {
  const place = String(f.place || '').trim(), what = String(f.what || ''), rooms = roomsIn(place);
  const named = rooms.length > 0 || ONE.test(place);
  /* "One wall, room not named" is one wall. "Subfloor, rooms not named" and "Rooms not known" say nobody knows. */
  const unknown = NOT_SAID.test(place) && !ONE.test(place);
  /* "Throughout the kitchen" is one room. What was found may say it is everywhere too, but only with no one room named. */
  const all = (ALL.test(place) && !NOT_ALL.test(place) && !named) || (!named && ALL.test(what) && !NOT_ALL.test(what));
  if (all) return { places: [], all: true, asks: false };
  if (!unknown && NOT_SAID.test(place)) return { places: [place.split(/[,(;]/)[0].trim()], all: false, asks: false };
  /* "Kitchen, hall and lounge" is three places; "the wall between the kitchen and the hall" is one. */
  const parts = /\bbetween\b/i.test(place) ? [place] : place.split(/\s*(?:,|;|&|\+|\/|\band\b|\bplus\b)\s*/i).filter(Boolean);
  const many = (p) => TWO.test(p) || (parts.length > 1 && /\bbed ?rooms\b/i.test(p));
  if (parts.every((p) => roomsIn(p).length || many(p)) && (parts.length > 1 || many(parts[0] || '')))
    return { places: parts.flatMap((p) => (many(p) ? ['First bedroom', 'Second bedroom'] : [p])), all: false, asks: false };
  if (unknown || (!named && AREA.test(place)) || MANY_ROOMS.test(place)) return { places: [], all: false, asks: true };
  return { places: [place], all: false, asks: false };
}

/**
 * Every finding together: each room or wall once (the same bedroom under four names is one place), whether it is right
 * through the home, and what nobody can place yet. Timber only not ruled out is a place as it stands, never a question.
 */
export function readPlaces(findings) {
  const places = new Map(), all = [], asks = [], keep = (p) => { const k = roomKey(p); if (!places.has(k)) places.set(k, p); };
  for (const f of findings.filter((x) => x.place)) {
    const r = readPlace(f), soft = f.kind === 'timber' && f.status !== 'found' && !(NOT_SAID.test(f.place) && !ONE.test(f.place));
    if (soft) (r.places.length ? r.places : [f.place]).forEach(keep); else if (r.all) all.push(f); else if (r.asks) asks.push(f); else r.places.forEach(keep);
  }
  /* "Bedroom" beside "main bedroom" is the same one until somebody says otherwise. */
  for (const k of [...places.keys()]) if ([...places.keys()].some((o) => o !== k && o.endsWith(` ${k}`))) places.delete(k);
  return { places: [...places.values()], all, asks };
}
