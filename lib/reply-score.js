/**
 * How sure we are of a whole reply, out of 100 (the owner, 2 Jan 2027: "anything over 90% auto sends. Anything under...
 * needs to flag, and we manual review"). Worked out here from the checks, never by the assistant that wrote it, a fixed
 * amount off for each thing, so the same reply always scores the same: anything a person has to look at takes it under
 * SEND_AT by itself. How sure we are of the price comes off too (lib/price-offer.js). Pure.
 */
export const SEND_AT = 90;
const ASK = 15, PERSON = 60;

/** How sure we are of the price, or null when the reply is not about one. */
export const sureOf = (checks) => { const c = (checks || []).find((x) => x.kind === 'price' && /^\d+% sure/.test(x.say)); return c ? parseInt(c.say, 10) : null; };
export function scoreOf(checks) {
  const sure = sureOf(checks), off = (checks || []).reduce((t, c) => t + (c.ok ? 0 : c.level === 'person' ? PERSON : ASK), sure == null ? 0 : 100 - sure);
  return Math.max(0, 100 - off);
}
/** What a person is told: everything that did not check out, and the price when that alone holds it back. */
export function problems(checks) {
  const sure = sureOf(checks), out = (checks || []).filter((c) => !c.ok).map((c) => c.say);
  return sure != null && sure < SEND_AT ? [...out, `Only ${sure}% sure of the price`] : out;
}

/* Something they asked that our words never mention. The assistant says what it left out, but nobody reads a reply over
   SEND_AT before it goes, so the ones customers really ask are looked for here as well. */
const TOPICS = [['a camera or borescope', /borescope|endoscope|boroscope|\bcamera/i], ['leaks or plumbing', /\bleak|plumb/i], ['the roof or gutters', /\broof|gutter/i], ['drains', /\bdrain/i],
  ['asbestos', /asbestos/i], ['insurance', /\binsur/i], ['our experience', /\bexperience\b/i, /experience|\byears\b|qualif|FODCS/i], ['parking', /\bparking\b/i], ['references or reviews', /\breferences\b|testimonial|\breviews\b/i]];
const ASKING = /\?|^\s*(?:[-*\u2022]|\d+[.)])\s|\b(?:could|can|would|will|do|does|are|is) (?:you|it|this|the (?:survey|price|report|visit))\b|\bwhether\b|please (?:confirm|let|tell|advise)|(?:we|i)(?:'d|\u2019d| would) like/i;
export function missed(theirs, ours, asked = []) {
  const lines = String(theirs || '').replace(/thermal(?: imaging)? camera/gi, 'thermal').split(/\n+|(?<=[.?!])\s+/).filter((l) => ASKING.test(l));
  const owned = asked.filter((q) => !q.answered).map((q) => q.asked).join(' ');
  return TOPICS.filter(([, re, reply]) => lines.some((l) => re.test(l)) && !(reply || re).test(String(ours || '')) && !re.test(owned)).map(([what]) => `They ask about ${what}, and the reply does not mention it`);
}
