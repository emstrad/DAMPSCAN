/**
 * The sentences a reply is given ready made (lib/reply-brief.js) and the check then knows as its own (lib/replies.js):
 * the price, their page, a day they named, a time held for them, and how soon. Both sides build them here from the
 * same records, so "word for word" can never be refused, and anything reworded is checked as before. Also what an
 * email says about itself that nobody had to read twice: whether it asks for anything, and who it should go to.
 */
import { daysAsked, longDay } from './reply-figures.js';
import { priceOffer } from './price-offer.js';

/* A day they named: whether it has times free now. With no postcode nobody knows yet, and their page shows it. */
const dayLine = (d, free, placed) => {
  const day = longDay(d.date), open = free.some((f) => f.date === d.date), before = free.some((f) => f.date < d.date);
  if (!placed) return `Put your postcode in on your page and you\u2019ll see what is free ${d.by ? 'before' : 'on'} ${day}.`;
  if (d.by) return before ? `There are times free before ${day}.` : `There is nothing free before ${day}, and your page shows the first times after it.`;
  return open ? `${day} has times free at the moment.` : `There is nothing free on ${day}, and your page shows the nearest times.`;
};
const SOON = /earliest|how soon|as soon as|availab|when (?:you|could|can|would|are)|(?:possible|any|some|other) (?:dates?|timings?|times?|appointments?)|next (?:week|few days|monday|tuesday|wednesday|thursday|friday)/i;
/** How soon, without offering anybody a day. */
function soonLine(f) {
  if (!f.free.length || f.postcode === '') return null;
  const days = Math.round((Date.parse(f.free[0].date) - Date.parse(f.today)) / 86400000);
  return days <= 7 ? 'We have times free within the next week.' : days <= 14 ? 'We have times free within the next two weeks.' : null;
}
const clock = (t) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`; };
export const daysSaid = (theirs, f) => {
  const asked = daysAsked(theirs, f.today), both = f.postcode !== '' && asked.length === 2 && asked.every((d) => !d.by && f.free.some((x) => x.date === d.date));
  const named = both ? [`${longDay(asked[0].date)} and ${longDay(asked[1].date)} both have times free at the moment.`] : asked.map((d) => dayLine(d, f.free, f.postcode !== '')), soon = SOON.test(theirs) ? soonLine(f) : null;
  const near = SOON.test(theirs) && f.postcode === '' ? 'Put your postcode in on your page and you\u2019ll see the first times near you.' : null;
  return named.length ? named : soon ? [soon] : near ? [near] : [];
};
export const heldLine = (f) => (f.held ? `We\u2019re holding ${longDay(f.held.date)} at ${clock(f.held.time)} for you.` : null);

/* Who opens the door: an agent is agreed with first, so a tap is never promised as booked. */
const AGENT = /\b(?:estate|selling|letting|managing) agents?\b|\bthe agents?\b|\bvendors?\b/i;
/* "The estate agent can arrange access": they have said who, so it is not an if. */
const AGENT_DOES = /\bagents?\b[^.?!\n]{0,50}\b(?:access|arrange|let (?:you|us)|keys?|open up|be there)\b|\baccess\b[^.?!\n]{0,50}\bagents?\b/i;
export function pageLine(o, { theirs, agent: known, holds, url, buying = false }) {
  const agent = known || AGENT_DOES.test(theirs);
  const rooms = o.missing.includes('rooms'), beds = o.missing.includes('bedrooms');
  const go = o.state === 'price' ? 'Your page shows the times that are free right now' : `Your page asks ${rooms && beds ? 'two quick questions, which rooms and how many bedrooms,' : rooms ? 'one quick question, which rooms,' : 'one quick question, how many bedrooms,'} then shows your price and the times that are free right now`;
  return `${go}. ${agent ? 'Pick one and we\u2019ll agree it with the estate agent, then confirm it' : holds ? 'Pick one and we\u2019ll confirm it with you' : buying || AGENT.test(theirs) ? 'Pick one and it\u2019s booked, or if an estate agent lets us in, we\u2019ll agree it with them first' : 'Pick one and it\u2019s booked'}: ${url}`;
}
export const buyingIn = (file) => Boolean(file.home && file.home.buying && file.home.buying.value === true);
/** A price they say they were given on a call, when it is still one it could be. */
export function saidLine(theirs, o) {
  const could = o.state === 'price' ? [{ price: o.price }] : o.options || [], had = [...String(theirs || '').matchAll(/£\s?(\d{3})(?!\d|,\d)/g)].map((m) => could.find((x) => x.price === Number(m[1]))).find(Boolean);
  return had ? `The £${had.price} you mention still stands${had.when ? ` for ${had.when}` : ''}.` : null;
}
/** Every line this customer's brief could have given, for the check to take as right. */
export function givenLines(file, f, theirs) {
  const o = f.toBook && file.started ? priceOffer(file) : null, url = f.bookToken ? `https://${f.host}/b/${f.bookToken}` : null;
  const page = o && o.state !== 'none' && url ? [[true, false], [false, true], [false, false]].map(([agent, holds]) => pageLine(o, { theirs, agent, holds, url, buying: buyingIn(file) })) : [];
  return [o && o.say, o && saidLine(theirs, o), ...page, ...daysSaid(theirs, f), f.surveyPage && f.surveyPage.say, heldLine(f)].filter(Boolean);
}

/* Words that want something back. "Thank you, I'll let you know" wants nothing, and gets no chasing email. */
const LATER = /\b(?:i|we)(?:'ll|\u2019ll| will) (?:let you know|be in touch|come back to you|get back to you|contact you)\b/i;
const WANTS = /\?|\bhow (?:much|long|soon|many)\b|\b(?:could|can|would|will|do|does|are|is|when|what|how|which) (?:you|we|i|it|this|there|the)\b|\bplease\b|\b(?:i|we)(?:'d|\u2019d| would) (?:like|love|appreciate|be grateful|welcome)\b|\b(?:quot|pric|cost|fee|availab|arrang|book|instruct|look\w* (?:for|to) |need|interested|follow\w* up|wonder|hoping|chas)\w*/i;
export const wantsNothing = (theirs) => { const t = String(theirs || '').trim(); return Boolean(t) && !t.includes('?') && (LATER.test(t) ? !/\b(?:could|can|would|will) you\b|\bplease (?!d)/i.test(t) : !WANTS.test(t)); };
/* Things only Scott or Tom should answer, whatever the facts say. */
const PERSON = [
  [/\b(?:passed away|has died|have died|sadly died|deceased|bereave\w*|funeral|probate)\b/i, 'Somebody has died: Scott or Tom write this one themselves'],
  [/\bsump\b|\b(?:sump|drainage) pump|type c (?:water|tank|memb|system)|cavity drain|BS ?8102|waterproofing (?:system|design|certificat)/i, 'They ask about a pump or a waterproofing system, which our damp survey does not judge or certify: Scott or Tom say what we can do'],
  [/(?:thank you|thanks)[^.!?\n]{0,30} for (?:the|your|our|completing the|carrying out the) (?:damp |survey )?(?:survey|visit|report)\b|\bsince your (?:visit|survey|inspection)\b|\bwhen you (?:visited|surveyed|came round)\b/i, 'They write as somebody we have already surveyed, and there is no survey on this card: find it, or Scott or Tom answer'],
];
/* A month old, or a price they have already said yes to: somebody may have dealt with it by phone. */
export function oldNews(f, prices) {
  const days = f.lastIn ? Math.floor((Date.now() - Date.parse(f.lastIn)) / 86400000) : 0, yes = [...String(f.theirText || '').matchAll(/£\s?(\d{3})(?!\d|,\d)/g)].map((m) => Number(m[1])).filter((n) => (f.quoted ? f.quoted.prices : []).includes(n)).pop();
  if (days > 21) return `They last wrote ${days} days ago: somebody may have sorted it by phone, so ring or read the card first`;
  return yes && !prices.includes(yes) ? `They wrote back about our £${yes}, and what was found now gives ${prices.map((p) => `£${p}`).join(' or ')}` : null;
}
/** Why a person should answer this one, or null. about: the facts. */
export function personFirst(theirs, f) {
  const [dead, scope, seen] = PERSON.map(([re, say]) => (re.test(String(theirs || '')) ? say : null));
  return dead || (f.toBook && scope) || (f.toBook && !f.surveyed ? seen : null);
}
export const speaksOfFiles = (t) => /\battach(?:ed|ments?|ing)\b|\benclosed\b|\.(?:pdf|docx?|png|jpe?g|heic|zip)\b/i.test(String(t || ''));
/** They name the file itself, so "nothing was attached" cannot be right. */
export const namesFile = (t) => /[\w)\]-]\.(?:pdf|docx?|png|jpe?g|heic|zip)\b|\battachments?\s*(?:in outlook)?\s*:/i.test(String(t || ''));
export const wantsCall = (t) => /\b(?:call|ring|phone) (?:me|us)\b|\bgive (?:me|us) a (?:call|ring)\b/i.test(String(t || ''));
