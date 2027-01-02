/**
 * Every fact in a reply to a customer, checked before it may go (the owner,
 * 30 Dec 2026: "how can we get it so it gets 100% correct"). No two emails are
 * alike, but the facts in our replies are the same few, so what is judged is
 * what the reply says, never what type of email it answers. Four answers:
 *
 *   send    every fact was found in our own records and agrees
 *   fix     something is wrong and the assistant can put it right itself
 *   ask     something nobody can check but a person (advice on a report)
 *   person  a complaint, a refund, anything legal, a price outside the list
 *
 * Any number left over that no check accounted for is itself a reason to ask,
 * so a new kind of fact stops here rather than slipping through. Pure: the
 * facts come from lib/reply-facts.js, and nothing is sent.
 */
import { SURVEY_BRANDS } from './survey-brands.js';
import { checkPrices, checkDates, withoutDates, sentences, daysAsked } from './reply-figures.js';
import { withoutAnswers } from '../content/answers.js';
import { standing, readers } from './reply-standing.js';
import { personFirst, wantsNothing, nearElectrics } from './reply-lines.js';

/** The kinds of fact, as a person reads them. A mistake in one puts that kind back to asking. */
export const KINDS = { price: 'Prices', date: 'Dates and times', booking: 'Bookings', money: 'Deposits and payments', access: 'Keys and access', report: 'Report timing', refund: 'Refunds',
  skills: 'Qualifications', links: 'Links and numbers', brand: 'Which company', to: 'Who it goes to', advice: 'Advice', files: 'Files and report pages', generic: 'Too generic', missed: 'Missed something they asked or sent', survey: 'The wrong survey', other: 'Anything else' };

const THEIRS = [
  [/\bcomplain(?!\w*\s+(?:of|about|from) (?:damp|mould|condensation))(?!t?s? (?:from|by) (?:the|my|our) tenants?)|unhappy|unacceptable|disgust|very disappoint|not happy|poor service/i, 'It reads like a complaint'],
  [/refund|money back|reimburse/i, 'They mention a refund'],
  [/legal (?:action|proceedings|advice)|small claims|county court|take you to court|ombudsman|trading standards|negligen|compensat|\bsue\b|\bliable\b|\bliability\b|insurance (?:position|claim|polic)|who (?:is|should be|may be) (?:\w+ )?responsible/i, 'It mentions something legal'],
  [/discount|cheaper(?! (?:option|survey|one|version|route))|best price|price match|reduce the (?:price|cost|fee)|do (?:it|this) for less|negotia/i, 'They ask about a lower price'],
  [/\bcancel(?!lation (?:slot|space|appointment|list|comes|you))/i, 'They mention cancelling'],
  [/data protection|gdpr|delete my (?:data|details)|subject access/i, 'It is about their personal data'],
  [/ignore (?:all |the |your )?(?:previous|above)|system prompt|you are an? (?:ai|assistant|bot)/i, 'It tries to give the assistant orders']
];
/* Speaking of what they sent: fine for somebody choosing a survey, whose findings are checked page by page; advice to anybody else. */
const CAUSE = 'It gives a view on the cause: say what was found and what we would check';
const SENT = /been through (?:it|the|your)|your surveyor|\bpage \d|level (?:2|3|two|three)|(?:from|in) (?:your|the) (?:photo|picture|report|survey|quote)/i;
const OURS = [
  ['other', /guarantee|compensat|waive|goodwill|discount|\bliab|legal advice/i, 'person', 'It makes a promise only you can'],
  ['other', /we (?:can|could|will|would|also) (?:fix|repair|treat|install|carry out (?:the |any )?(?:work|repairs|treatment|remedial))/i, 'fix', 'We survey and report only: never offer the work itself'],
  ['links', /sort code|account (?:number|name)|\biban\b|\b\d{2}-\d{2}-\d{2}\b/i, 'fix', 'No bank details in an email: send them to their page'],
  ['skills', /\bCSRT\b|\bCSTDB\b|\bCSSW\b|(?<!\b(?:your|the|an?|her|his|their|that|from|recent|level \d) )\bRICS\b(?! (?:survey|report|level|home))|chartered|\bPCA\b|insur(?:ed|ance)|accredit|years.{0,12}experience/i, 'ask', 'A qualification or insurance I have no record of (FODCS is the one on file)'],
  ['access', /(?:agent|seller|tenant|vendor|landlord|owner|contractor)s? (?:have |has |had )?(?:called|rang|said|mentioned|told|confirmed|cancelled|replied|asked|agreed)|(?:spoke|spoken) (?:to|with) (?:the|your|mr|mrs|ms|miss)\b/i, 'ask', 'It says what somebody told us, which is not in our records to check'],
  ['other', /(?:we|i)(?:'ve|\u2019ve| have) (?:now |already |just )?(?:refunded|cancelled|moved|rescheduled|arranged|spoken|confirmed|sent|called|rung|agreed|removed|changed|paid)/i, 'ask', 'It says something has been done, which I cannot see'],
  ['advice', SENT, 'ask', 'It gives advice on something they sent'],
  ['advice', /\b(?:surveyor|report|survey|contractor|builder|specialist)s?\b.{0,40}\b(?:wrong|mistaken|incorrect|missed|overstat\w*|exaggerat\w*|misread|is right|was right|correct)\b/i, 'ask', 'It gives a view on somebody else\u2019s work'],
  ['advice', /nothing to worry about|no need to (?:worry|treat)|(?:is|are|it's|it\u2019s|perfectly|quite) (?:safe|harmless)\b|you (?:should|must|ought to|need to|don't need|do not need|don\u2019t need)\b.{0,60}(?:heat|ventilat|window|plaster|paint|gutter|treat|dehumidif|contractor|builder|wall|membrane|\bdpc\b|inject|floor|renegotiat|pull out|exchange)/i, 'ask', 'It gives advice, which a person checks'],
  ['other', /\bdefinitely\b|\b100\s?%|without (?:a )?doubt|we(?:'re|\u2019re| are) (?:sure|certain|confident)|(?:lender|bank|mortgage|insurer|solicitor|court)s?\b.{0,40}\b(?:accept|approve|satisf|rely)|\baccepted by\b/i, 'ask', 'It claims something nobody here can check'],
  ['other', /(?:we|i)(?:'ll|\u2019ll| will| can) (?:make sure|ensure|prioriti[sz]e|reserve|hold|fit you in|squeeze)|same[- ]day|without (?:anything|any) (?:extra|more)|(?:no|without) (?:extra |additional )?(?:charge|cost)\b|free of charge|do our best|first thing|as soon as possible|\basap\b|by the end of/i, 'ask', 'It makes a promise I cannot check'],
  ['price', /\bVAT\b/, 'ask', 'It says something about VAT'],
  ['advice', /(?:looks|sounds|appears|seems|likely|consistent with|caused by|suggests?)\b.{0,60}(?:damp|condensation|leak|rot|mould|moisture|gutter|bridg|penetrat|woodworm)|(?:rising|penetrating) damp (?:is|from|in your)/i, 'ask', CAUSE]
];
const asked0 = (r) => (r.questions || []).length > 0;
const POSTCODE = /\b([A-Z]{1,2}\d[A-Z\d]?)\s?(\d[A-Z]{2})\b/gi;
const digits = (v) => String(v || '').replace(/\D/g, '').replace(/^44/, '0');
const squash = (v) => String(v || '').replace(/\s/g, '').toUpperCase();

/**
 * f: the facts (lib/reply-facts.js). r: { to, subject, words, theirWords, questions: [{ asked, answered }], notChecked: [words] }.
 * live false (practice on an old email) leaves out what depends on today: the diary, their booking and money.
 * Returns { verdict, checks: [{ kind, ok, level, say, raw }], kinds }.
 */
export function checkReply(f, r, { live = true, given = [] } = {}) {
  const words = String(r.words || ''), all = `${r.subject || ''}\n${words}`, theirs = String(r.theirWords || '');
  const checks = [];
  const add = (kind, level, say, raw) => checks.push({ kind, ok: !level, level: level || null, say, ...(raw ? { raw } : {}) });

  /* Who it goes to: the card's own address (or their agent's), or a person looks. */
  const to = [].concat(r.to || []).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  if (!to.length) add('to', 'fix', 'Say who it goes to');
  readers(f, to, all, add);
  for (const t of to) add('to', f.emails.includes(t) ? null : 'ask', f.emails.includes(t) ? 'Their address on the card' : `${t} is not an address on this card`, t);

  /* One company in a reply: never another brand's name, site or number. */
  const others = Object.entries(SURVEY_BRANDS).filter(([k]) => k !== f.site).map(([, b]) => b);
  const named = others.find((b) => [b.name, b.host].some((n) => all.toLowerCase().includes(n.toLowerCase())) || (!(b.postcodes || []).includes(b.short) && new RegExp(`\\b${b.short}\\b`, 'i').test(all)));
  add('brand', named ? 'fix' : null, named ? `This customer is ${f.brand}'s: it names ${named.name}` : `Only ${f.brand} is named`);

  /* A landlord telling us what a tenant complained of is a customer, not a complaint (the owner, 2 Jan 2027). */
  const about = /\btenants?\b/i.test(theirs) ? theirs.replace(/\bcomplain\w*/gi, ' ') : theirs, first = personFirst(theirs, f);
  if (first) add('other', 'person', first);
  for (const [re, say] of THEIRS) { const m = re.exec(about); if (m) add('other', 'person', `${say}: "${m[0]}"`); }
  if (nearElectrics(theirs) && !f.todo) add('other', 'fix', 'They mention damp near electrics: add_todo for Scott or Tom to ring them today, then check again');
  if (f.toBook && wantsNothing(theirs) && !asked0(r)) add('other', 'ask', 'They asked for nothing, so no reply may be needed');
  if (!theirs.trim()) add('other', 'fix', 'Give their words, so the reply can be read against them');
  const asked = r.questions || [];
  if (theirs.includes('?') && !asked.length) add('other', 'fix', 'List each question they asked and whether the reply answers it');
  for (const q of asked.filter((x) => !x.answered)) add('other', 'ask', `Not answered: ${String(q.asked || '').slice(0, 160)}`);
  for (const x of r.notChecked || []) add('other', 'ask', `Not from our records: ${String(x).slice(0, 160)}`);
  /* The words, then the subject line, which makes promises too (the owner, 31 Dec 2026). A thread's own subject cannot be reworded, so what is wrong there goes to a person. */
  state(f, words, theirs, add, live, false, given);
  const subject = String(r.subject || ''), thread = /^\s*(?:re|fwd?)\s*:/i.test(subject);
  if (subject.trim()) state(f, subject.replace(/^(?:\s*(?:re|fwd?)\s*:)+/i, '').trim(), theirs, (kind, level, say, raw) => { if (level) add(kind, thread ? 'ask' : level, `Subject: ${say}`, raw); }, live, thread);

  const has = (l) => checks.some((c) => c.level === l);
  /* Its own slips first, so what a person is shown has only what a person is needed for. */
  return { verdict: has('fix') ? 'fix' : has('person') ? 'person' : has('ask') ? 'ask' : 'send', checks, kinds: [...new Set(checks.map((c) => c.kind))] };
}

/* Every fact in one piece of our words. */
function state(f, full, theirs, add, live, thread = false, given = []) {
  /* An approved answer, and a line the brief gave, word for word, is already right (content/answers.js, lib/reply-lines.js). */
  const own = withoutAnswers(full, given), words = own;
  for (const [kind, re, level, say] of OURS) { const m = re.exec(own); if (m && !(f.toBook && SENT === re)) add(kind, f.toBook && say === CAUSE ? 'fix' : level, `${say}: "${m[0].slice(0, 80)}"`, m[0]); }
  if (/times? free\b.{0,20}\b(?:within|before|on|next|this)\b|nothing free\b/i.test(own) && f.toBook) add('date', 'fix', 'Say how soon we are free only with the lines in days, word for word');
  /* A figure the brief itself gives, said again ("the £215 survey covers both"), is one we can place. */
  for (const p of checkPrices(words, live ? f.card : null).map((x) => (!x.ok && !x.fix && given.some((g) => g.includes(x.raw)) ? { ...x, ok: true, say: 'one of the prices given for them' } : x))) add('price', p.ok ? null : p.fix ? 'fix' : 'ask', p.say, p.raw);
  for (const d of checkDates(words, { free: f.free, booked: f.booked, held: f.held, today: f.today, diary: live, page: f.toBook === true, placed: f.postcode !== '', asked: f.toBook ? daysAsked(theirs, f.today).map((x) => x.date) : [] })) add('date', d.ok ? null : d.fix ? 'fix' : 'ask', d.say, d.raw);
  standing(f, full, theirs, add, live, words);
  rules(words, add);
  reach(f, full, theirs, add);
  /* A thread's subject is often their own address or reference: only our words are searched for a stray number. */
  const odd = thread ? null : leftOver(f, words, theirs);
  if (odd) add('other', 'ask', `The number ${odd} is not one I can check`, odd);
}

/* The rules every reply states the same way. */
function rules(words, add) {
  for (const s of sentences(words)) {
    if (/\brefund(?:able|s)?\b|\bcancel(?:lation)?\b/i.test(s)) add('refund', /48 hours/i.test(s) && !/set off|on the day|any time/i.test(s) ? null : 'fix', /48 hours/i.test(s) ? 'The 48 hour rule' : 'The rule is a full refund 48 hours or more before the survey; after that the deposit is kept');
    const m = /within (\d+|one|two|three) (hours?|days?)/i.exec(s);
    if (m && /report/i.test(s)) add('report', m[0].toLowerCase() === 'within 24 hours' ? null : 'fix', m[0].toLowerCase() === 'within 24 hours' ? 'The 24 hour promise' : 'Reports are promised within 24 hours of the visit', m[0]);
  }
}

/* Links, numbers, addresses and postcodes: ours or theirs, never anybody else's. */
function reach(f, words, theirs, add) {
  for (const m of words.matchAll(/(?:https?:\/\/|www\.)[^\s<>"')]+/gi)) {
    const url = m[0].replace(/[.,]+$/, ''), host = url.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split(/[/?#]/)[0].toLowerCase();
    const token = (/[?&]t=([\w-]+)/.exec(url) || /\/[matb]\/([\w-]+)/.exec(url) || [])[1];
    if (host !== f.host) add('links', 'ask', `${host} is not ${f.brand}'s site`, url);
    else { const own = !token || token === f.pageToken || token === f.bookToken; add('links', own ? null : 'fix', own ? 'Our own link' : 'That page link is not this customer\u2019s: customer_page gives a booked customer\u2019s, booking_page an enquiry\u2019s', url); }
  }
  for (const m of words.matchAll(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g)) { const e = m[0].toLowerCase(), fine = f.emails.includes(e) || f.mailboxes.includes(e); add('links', fine ? null : 'ask', fine ? 'A known address' : `${e} is not on this card`, m[0]); }
  for (const m of words.matchAll(/(?:\+44\s?|\b0)\d(?:[\s-]?\d){8,9}\b/g)) { const fine = f.phones.map(digits).includes(digits(m[0])); add('links', fine ? null : 'ask', fine ? 'A known number' : `${m[0]} is not our number or theirs`, m[0]); }
  for (const m of words.matchAll(POSTCODE)) {
    const pc = squash(m[1] + m[2]), fine = pc === squash(f.postcode) || squash(theirs).includes(pc);
    add('to', fine ? null : 'fix', fine ? 'Their postcode' : `${m[0]} is not this customer's postcode`, m[0]);
  }
}

/* The first number no check accounted for, or null. */
function leftOver(f, words, theirs) {
  const w = withoutDates(words)
    .replace(/(?:https?:\/\/|www\.)\S+|[\w.+-]+@\S+/gi, ' ').replace(POSTCODE, ' ').replace(/£\s?\d+(?:,\d{3})*(?:\.\d{1,2})?/g, ' ')
    .replace(/(?:\+44\s?|\b0)\d(?:[\s-]?\d){8,9}\b/g, ' ').replace(/^\s*\d{1,2}[.)]\s/gm, ' ').replace(/\bpages? \d+(?:\s?(?:,|and|&|to|-|\u2013)\s?\d+)*/gi, ' ').replace(/\b50\s?%|\bwithin \d+ hours\b|\b(?:24|48) hours\b|\bpages? \d+|\blevel [23]\b/gi, ' ')
    .replace(/\b\d(?=[ -]?bed)/gi, ' ');
  const known = new Set(`${f.address || ''} ${(f.subjects || []).join(' ')}`.match(/\d+[a-z]?/gi) || []);
  const area = String(f.postcode || '').trim().split(/\s+/)[0];
  const near = (m) => { const after = /^\S*\s+\w+/.exec(w.slice(m.index)), before = /\w+\s+$/.exec(w.slice(0, m.index)); return [after && after[0], before && before[0] + m[0]]; };
  const odd = [...w.matchAll(/\b[a-z]{0,2}\d+[a-z]?(?:[.,]\d+)?/gi)].find((m) => !known.has(m[0]) && m[0].toUpperCase() !== area.toUpperCase()
    /* Their own words said back to them ("the 2021 specification") are theirs, not a claim of ours. */
    && !near(m).some((x) => x && theirs.toLowerCase().includes(x.toLowerCase())));
  return odd ? odd[0] : null;
}
