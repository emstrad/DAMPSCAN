/**
 * The sentences a reply is given ready made (lib/reply-brief.js) and the check then knows as its own (lib/replies.js):
 * the price, their page, a day they named, a time held for them, and how soon. Both sides build them here from the
 * same records, so "word for word" can never be refused, and anything reworded is checked as before. Also what an
 * email says about itself that nobody had to read twice: whether it asks for anything, and who it should go to.
 */
import { daysAsked, longDay } from './reply-figures.js';
import { priceOffer } from './price-offer.js';

/* A day they named: whether it has times free now. With no postcode nobody knows yet, and their page shows it. */
const dayLine = (d, free) => {
  const day = longDay(d.date), open = free.some((f) => f.date === d.date), before = free.some((f) => f.date <= d.date);
  /* Before they exchange means before that day; "by the 8th" counts it. */
  if (d.by && d.sooner) return free.some((f) => f.date < d.date) ? `There are times free before ${day}.` : `There is nothing free before ${day}, and your page shows the first times after it.`;
  if (d.by) return before ? `There are times free by ${day}.` : `There is nothing free by ${day}, and your page shows the first times after it.`;
  return open ? `${day} has times free at the moment.` : `There is nothing free on ${day}, and your page shows the nearest times.`;
};
/** Asked how soon, the page line says so, never a line of its own beside it. */
export const soonFor = (theirs, f) => (SOON.test(theirs) && !daysAsked(theirs, f.today).length ? soonLine(f) : null);
const SOON = /earliest|how soon|as soon as|availab|when (?:you|could|can|would|are)|(?:possible|any|some|other) (?:dates?|timings?|times?|appointments?)|next (?:week|few days|monday|tuesday|wednesday|thursday|friday)/i;
/** How soon, without offering anybody a day. */
function soonLine(f) {
  if (!f.free.length || f.postcode === '') return null;
  const days = Math.round((Date.parse(f.free[0].date) - Date.parse(f.today)) / 86400000);
  return days <= 7 ? ', some within the next week' : days <= 14 ? ', some within the next two weeks' : null;
}
const clock = (t) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}${h < 12 ? 'am' : 'pm'}`; };
export const daysSaid = (theirs, f) => {
  /* With no postcode nothing can be said yet: the page line covers the day they named (wantedBy). */
  if (f.postcode === '') return [];
  const asked = daysAsked(theirs, f.today), both = f.postcode !== '' && asked.length === 2 && asked.every((d) => !d.by && f.free.some((x) => x.date === d.date));
  const named = both ? [`${longDay(asked[0].date)} and ${longDay(asked[1].date)} both have times free at the moment.`] : asked.map((d) => dayLine(d, f.free));
  return named;
};
export const wantedBy = (theirs, f) => { const d = f.postcode === '' ? daysAsked(theirs, f.today)[0] : null; return d ? `what is free ${d.by ? 'by' : 'on'} ${longDay(d.date)}` : null; };
export const heldLine = (f) => (f.held ? `We\u2019re holding ${longDay(f.held.date)} at ${clock(f.held.time)} for you.` : null);

/* Who opens the door: an agent is agreed with first, so a tap is never promised as booked. */
const AGENT = /\b(?:estate|selling|letting|managing) agents?\b|\bthe agents?\b|\bvendors?\b/i;
/* "The estate agent can arrange access": they have said who, so it is not an if. */
const AGENT_DOES = /\bagents?\b[^.?!\n]{0,50}\b(?:access|arrange|let (?:you|us)|keys?|open up|be there)\b|\baccess\b[^.?!\n]{0,50}\bagents?\b/i;
export function pageLine(o, { theirs, agent: known, holds, url, buying = false, placed = true, soon = null, want = null }) {
  const agent = known || AGENT_DOES.test(theirs);
  const rooms = o.missing.includes('rooms'), beds = o.missing.includes('bedrooms');
  /* With no postcode on the card the page asks for it first, so the line says so once. */
  const ask = placed ? 'Your page asks' : 'Your page asks for your postcode and', times = placed ? `the times that are free right now${soon || ''}` : want || 'the first times free near you';
  const go = o.state === 'price' ? (placed ? `Your page shows the times that are free right now${soon || ''}` : `Put your postcode in on your page and it shows ${want || 'the first times free near you'}`) : `${ask} ${rooms && beds ? 'two quick questions, which rooms and how many bedrooms,' : rooms ? 'one quick question, which rooms,' : 'one quick question, how many bedrooms,'} then shows your price and ${times}`;
  const pick = /\btenants?\b/i.test(theirs) ? 'Check one suits your tenants, pick it and it\u2019s booked' : 'Pick one and it\u2019s booked';
  return `${go}. ${agent ? 'Pick one and we\u2019ll agree it with the estate agent, then confirm it' : holds ? 'Pick one and we\u2019ll confirm it with you' : buying || AGENT.test(theirs) ? 'Pick one and it\u2019s booked, or if an estate agent lets us in, we\u2019ll agree it with them first' : pick}: ${url}`;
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
  const page = o && o.state !== 'none' && url ? [[true, false], [false, true], [false, false]].map(([agent, holds]) => pageLine(o, { theirs, agent, holds, url, buying: buyingIn(file), placed: f.postcode !== '', soon: soonFor(theirs, f), want: wantedBy(theirs, f) })) : [];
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
/** Damp beside a light or a socket: somebody rings them, whatever the reply says. */
export const nearElectrics = (t) => /\b(?:near|around|above|below|over|beside|behind|by|to) (?:the |a |one corner near the )?(?:light|socket|electric|fuse ?box|consumer unit|switch)/i.test(String(t || ''));
