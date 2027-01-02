/**
 * What a reply says about this one customer, against their card as it is now
 * (lib/reply-check.js): what they have paid, what is booked or only held, which
 * survey they have, how we get in, what is promised, and who may read it. The
 * owner, 31 Dec 2026: a deposit is never called a balance, the survey, size,
 * extras and price agree, a free time is never called a booking, and an estate
 * agent never gets a customer's private details. Pure: the facts come in.
 */
import { SIZES } from '../content/prices.js';
import { sentences, sizeIn, addedIn } from './reply-figures.js';

const pounds = (n) => `£${Number.isInteger(n) ? n : n.toFixed(2)}`;
const nameOf = (size, timber) => `${(SIZES.find((s) => s.key === size) || {}).name || size}, ${timber ? 'damp and timber' : 'damp only'}`;
const NUMBERS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 };

/** The first sentence that states it as done: never "once the balance is paid" or "has not been paid". */
export const stated = (words, re) => sentences(words).find((s) => re.test(s) && !/\b(?:once|when|until|unless|before|if|to get you)\b|\bnot\b|n['\u2019]t\b|\byet to\b/i.test(s));

/* Money, in the order a person would read it: everything, then the deposit, then just "your payment". */
const ALL_PAID = /paid (?:\w+ )?in full|(?:fully|all) paid|settled in full|(?:nothing|no money|no balance|zero balance)\b.{0,20}(?:to pay|owed|owing|due|outstanding|left)|(?:thank you|thanks) for (?:\w+ )?(?:the |your )?(?:final |remaining |full )?(?:balance|(?<=full |final |remaining )payment)|(?:received|got|have) (?:the |your )?(?:final |remaining |full )?(?:balance\b(?! of)|(?<=full |final |remaining )payment|payment in full)|balance (?:is|has been|was|has now been)(?: now)? (?:paid|received|settled|cleared)|account is (?:clear|settled)/i;
const DEPOSIT_IN = /(?:thank you|thanks) for (?:\w+ )?(?:the |your )?deposit|(?:received|got) (?:the |your )?deposit|deposit (?:is|has been|was|has now been)(?: now)? (?:paid|received|in\b)|(?:you have|you've|you\u2019ve) paid (?:the |your )?deposit/i;
const SOME_IN = /(?:thank you|thanks) for (?:\w+ )?(?:the |your )?payment|(?:received|got) (?:the |your )?payment|payment (?:is|has been|was)(?: now)? (?:received|confirmed)|(?:you have|you've|you\u2019ve) (?:already )?paid\b/i;

function money(f, words, add) {
  const c = f.card, paid = c ? c.paid : 0, all = stated(words, ALL_PAID);
  if (all) {
    add('money', c && c.paidInFull ? null : 'fix', c && c.paidInFull ? 'Paid in full' : c && paid > 0 ? `They have not paid in full: ${pounds(paid)} of ${pounds(c.price)} is in, ${pounds(c.balance)} is owed` : 'They have not paid in full: nothing is in');
    return;
  }
  if (stated(words, DEPOSIT_IN)) { add('money', paid > 0 ? null : 'fix', paid > 0 ? 'Money is in on their card' : 'It thanks them for money that is not in'); return; }
  const some = stated(words, SOME_IN);
  if (!some) return;
  if (!(paid > 0)) add('money', 'fix', 'It thanks them for money that is not in');
  else if (!c.paidInFull && !some.includes(pounds(paid))) add('money', 'fix', `Say what came in, so it does not read as paid in full: ${pounds(paid)} is in and ${pounds(c.balance)} is still owed`);
  else add('money', null, 'Money is in on their card');
}

function booking(f, words, add) {
  if (!stated(words, /you(?:'re|\u2019re| are)(?: all)? (?:now )?(?:booked|confirmed)|\bis (?:now )?(?:booked|confirmed)\b|(?:booked|confirmed) (?:you )?in\b|have booked you/i)) return;
  add('booking', f.booked ? null : 'fix', f.booked ? 'They are booked' : f.held ? 'It says they are booked: the time is only held' : 'It says they are booked, and nothing is booked');
}

/** The survey, size and extras named, against their card, and the size against the bedrooms they gave. */
function survey(f, words, theirs, add, live) {
  const sizes = [...new Set(sentences(words).flatMap(sizeIn))], one = sizes.length === 1 ? sizes[0] : null;
  if (!one) return;
  const said = sentences(words).filter((s) => sizeIn(s).length), timber = said.some((s) => /timber/i.test(s)), s = f.survey;
  const m = /\b(\d|one|two|three|four|five|six|seven|eight)[\s-]*bed(?:room)?/i.exec(theirs), beds = m ? NUMBERS[m[1].toLowerCase()] || Number(m[1]) : null;
  if (beds >= 4 && one === 'full-house') { add('price', 'fix', `Theirs has ${beds} bedrooms: a full house survey covers up to three, so it is ${beds > 5 ? 'Very large or period' : 'Large property'}`); return; }
  if (beds && beds < 4 && one === 'large-property') add('price', 'ask', `Theirs has ${beds} bedrooms, and Large property is for four or five`);
  if (!live) return;
  if (!s) { if (/£/.test(words) && !f.booked) add('price', 'fix', 'Put the survey you suggest on their card first (suggest_survey), so the price and the visit agree'); return; }
  if (s.size !== one || s.timber !== timber) {
    add('price', 'fix', `It names ${nameOf(one, timber)}, and their card says ${nameOf(s.size, s.timber)}: ${f.booked || f.card ? 'a booked survey is changed by Scott or Tom first' : 'use the one on their card, or suggest_survey first'}`);
    return;
  }
  const extra = said.flatMap(addedIn).find((x) => !s.extras.includes(x) && new RegExp(`(?:includ|with|plus|and)[^.]{0,60}${x}`, 'i').test(said.join(' ')));
  if (extra) add('price', 'fix', `It includes the ${extra} check, which is not on their card`);
  else add('price', null, 'The survey on their card');
}

/** Everything that depends on the card as it stands. */
export function standing(f, full, theirs, add, live, words = full) {
  survey(f, words, theirs, add, live);
  if (!live) return;
  money(f, words, add);
  booking(f, words, add);
  if (stated(words, /report (?:is|has been)(?: now)? (?:ready|sent(?!.*\bwithin\b)|(?:now )?(?:on|up on|available on|waiting on) your (?:own |survey )?page|available)|report is attached|attached (?:is|are)|please find attached/i)) {
    if (/attach/i.test(words)) add('report', 'ask', 'It says something is attached, which I cannot see');
    else add('report', f.reportReady ? null : 'fix', f.reportReady ? 'Their report is ready' : 'Their report is not ready');
  }
  if (stated(words, /\bkeys?\b|let (?:us|him|her|them|me) in|\bcollect/i)) add('access', f.access ? 'ask' : 'fix', f.access ? `How we get in, to read against the card (${f.access})` : 'How we get in is not on the card: set_estate_agent first');
  if (stated(words, /(?:we|i)(?:'ll|\u2019ll| will) (?:\w+ )?(?:call|ring|phone|contact|speak|arrange|chase|let you know|come back|get back|look into|check with|send you|send over|email you|update you)/i)) {
    add('other', f.todo ? null : 'fix', f.todo ? 'The promise is on the to-do list' : 'It promises somebody will do something: add_todo for it first, so it happens');
  }
}

/** Who reads it: the customer, or anybody else, who never gets their page, contact details or money. */
export function readers(f, to, words, add) {
  const own = f.customerEmails || f.emails, others = to.filter((t) => !own.includes(t));
  if (!others.length) return;
  const agent = others.some((t) => f.emails.includes(t));
  if (/\/[mb]\/[\w-]+|my\.html\?t=/i.test(words)) add('to', 'fix', 'Their private page link only ever goes to the customer');
  const digits = (v) => String(v || '').replace(/\D/g, '').replace(/^44/, '0');
  const flat = digits(words.replace(/\+44\s?/g, '0'));
  if ((f.customerPhones || []).some((p) => digits(p).length > 9 && flat.includes(digits(p))) || own.some((e) => words.toLowerCase().includes(e))) add('to', 'fix', 'It gives somebody else the customer\u2019s own number or email');
  if (agent && !f.agentPays && /£|\bdeposit\b|\bbalance\b|\bpaid\b|\bpayment\b/i.test(words)) add('to', 'fix', 'What the customer pays is not for the estate agent, unless the agent is paying');
  if (agent) add('to', 'ask', 'It goes to the estate agent, so read it for anything private');
}

/* The automatic texts that already give each piece of news. */
const NEWS = [[/^booked|^moved/, /\bbooked\b|\bconfirm/i, 'their booking'], [/^paid/, /\bpayment\b|\bpaid\b|\bdeposit\b|\bbalance\b/i, 'their payment'], [/^ready|^report/, /\breport\b/i, 'their report']];
const when = (at) => new Date(at).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/**
 * Whether this email needs a reply at all: { already } when we have answered since, or an automatic text has told
 * them and they asked nothing; { rang } when somebody rang them since. Their own email must be on the card first.
 */
export function answered(f, r) {
  const last = f.lastOut;
  if (last && (!f.lastIn || last.at > f.lastIn)) {
    if (last.how === 'call') return { rang: `${last.by || 'Somebody'} rang them ${when(last.at)}, after this email: a reply may not be needed` };
    return { already: `${last.by || 'We'} answered by ${last.how} ${when(last.at)}. If theirs came after that, file it on their card first (log_email), then check again.` };
  }
  if ((r.questions || []).length || String(r.theirWords || '').includes('?')) return {};
  for (const [kind, words, what] of NEWS) {
    const t = (f.texts || []).find((x) => kind.test(x.kind));
    if (t && words.test(r.words) && !/£\s?\d+.*(?:survey|total)/i.test(r.words)) return { already: `They asked nothing, and our text on ${when(t.at)} already told them about ${what}. No reply is needed.` };
  }
  return {};
}

/** A price we gave by text or WhatsApp since their email that this reply does not say: two prices is a person's to settle. */
export function otherPrice(f, words) {
  for (const n of f.nudged || []) {
    const told = [...n.note.matchAll(/£\s?(\d{3,4})(?!\d|,\d)/g)].map((m) => m[1]);
    if (told.length && /£\s?\d/.test(words) && !told.some((p) => new RegExp(`£\\s?${p}(?!\\d)`).test(words))) return `${n.by || 'We'} told them £${told[0]} by ${n.how === 'whatsapp' ? 'WhatsApp' : 'text'} on ${when(n.at)}, and this says something else`;
  }
  return null;
}

const CHANGED = { status: 'where they are has changed', booked: 'their booking has changed', held: 'the time held for them has changed', price: 'their survey or price has changed', paid: 'money has come in or gone back', report: 'their report has changed',
  lastIn: 'they have been in touch again', lastOut: 'somebody has answered them', contact: 'their contact details have changed', holder: 'somebody has taken this customer' };
/** What has changed on the card since the reply was checked, in words. */
export const changedSince = (was, now) => (was ? Object.keys(CHANGED).filter((k) => JSON.stringify(was[k] ?? null) !== JSON.stringify(now[k] ?? null)).map((k) => CHANGED[k]) : []);
