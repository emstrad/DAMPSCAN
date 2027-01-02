/**
 * Everything one reply needs, settled here before a word is written (the owner, 2 Jan 2027: "where Dot gets it correct
 * every time"). The assistant writes the friendly part around it; the price, the page, the dates they asked about, the
 * findings with their pages and the answers we always give come from our own records, and check_reply knows the same
 * lines (lib/reply-lines.js). It also does the two jobs that used to be forgotten: the survey goes on the card, and
 * their page is made. And it says when there is nothing to write: unread files, a person's email, or nothing asked.
 */
import { queryOne } from './db.js';
import { customerFile } from './customer-file.js';
import { factsFor } from './reply-facts.js';
import { priceOffer } from './price-offer.js';
import { bookLinkFor, findingsFor } from './book-page.js';
import { longDay } from './reply-figures.js';
import { nearElectrics, pageLine, soonFor, wantedBy, saidLine, buyingIn, oldNews, daysSaid, heldLine, personFirst, wantsNothing, wantsCall, speaksOfFiles, namesFile } from './reply-lines.js';
import { answersFor, extraAnswers } from '../content/answers.js';
import { roomsNamed } from './survey-places.js';
import { wordsFor } from './reply-file.js';
import { priced } from './web-booking.js';
import { agentLetsIn } from './agent-job-view.js';
import { SIZES, EXTRAS } from '../content/prices.js';

const RULES = ['Never type a day or time yourself: two people could be offered the same one. Their page shows what is free.', 'Never a cause, a diagnosis or a view on another surveyor\u2019s report before we have visited. Say what we would check.',
  'Say what was found, never what caused it, even when their report does.', 'Do not explain what photos cannot show. One short sorry at most, and only if they have waited over three days. Short, warm, plain.', 'A question with no answer here or on their card: leave it out of the reply, list it with answered false, and Scott or Tom answers it.'];
const person = (why) => ({ do: 'person', why, next: 'Send nothing. Scott or Tom rings or writes: add_todo for them if there is none.' });
/* An email with more than one question gets more room. */
const room = (t) => wordsFor((t.match(/\?|^\s*(?:[-\u2022*]|\d+[.)])\s/gm) || []).length);

const KIND = ['damp', 'timber', 'air', 'roof', 'outside'];
/* What our own notes say, for the assistant to put in plain words: never to copy, and never on the page. */
const notesOf = (file, shown) => file.findings.filter((f) => ['found', 'not_ruled_out', 'said'].includes(f.status) && KIND.includes(f.kind) && !shown.some((s) => s.page === f.page && s.quote === f.quote))
  .sort((a, b) => KIND.indexOf(a.kind) - KIND.indexOf(b.kind)).slice(0, 14).map((f) => ({ place: f.place, note: f.what, page: f.page || undefined, quote: f.quote || undefined, file: f.file || undefined, by: f.source === 'photo' ? 'a picture you read yourself' : f.source }));

/** card: { kind, id, site }. theirs: their email. Returns the brief; keeps the survey and makes the page when it can. */
export async function briefFor(card, theirs, { suggest, nothingMore = false, nothingAttached = false } = {}) {
  const t = String(theirs || ''), facts = await factsFor(card), first = String(facts.name || '').trim().split(/\s+/)[0] || null;
  if (facts.lastOut && facts.lastIn && facts.lastOut.at > facts.lastIn && facts.lastOut.how !== 'call') return { do: 'nothing', why: `They have been answered since, by ${facts.lastOut.how}.` };
  const stop = personFirst(t, facts);
  if (stop) return person(stop);
  if (wantsNothing(t)) return { do: 'nothing', why: 'They asked for nothing, so no reply is needed. Log it, and set when to get back to them.' };
  const file = await customerFile(card), left = file.files.filter((f) => ['waiting', 'part'].includes(f.state)).map((f) => f.name);
  if (left.length) return { do: 'read', why: `Read ${left.join(', ')} first (customer_files), and keep what ${left.length > 1 ? 'they say' : 'it says'} with save_reading. Then call this again.` };
  const also = wantsCall(t) ? ['They asked us to ring: add_todo for Scott or Tom to ring them today.'] : [];
  for (const n of facts.nudged || []) also.push(`${n.by || 'We'} sent them a ${n.how === 'whatsapp' ? 'WhatsApp' : 'text'} on ${longDay(n.at.slice(0, 10))}: "${n.note.slice(0, 400)}". They still need this answer by email. Say nothing that disagrees with it: a different price or date is for Scott or Tom.`);
  if (facts.booked || facts.card || card.kind === 'job') return { do: 'write', first, brand: facts.brand, about: 'the survey they already have', booked: facts.booked, survey: facts.survey, money: facts.card, reportReady: facts.reportReady,
    page: facts.surveyPage || { say: null, why: 'They have no page yet: customer_page makes one.' }, answers: answersFor(t), words: room(t), also,
    rules: ['They already have a survey: answer only what they asked, from the card. No new price.', 'What the report means, who is to blame, insurance or a cause is for Scott or Tom: list it with answered false.', ...RULES] };
  if (facts.surveyed) return person('We have surveyed for them before, and this is a new card: read it against the last one');
  if (nothingAttached && namesFile(t) && !file.files.length) return person('Their email names files that are not on the card and could not be found: ask for them again, or find them in the mailbox');
  if (speaksOfFiles(t) && !file.files.length && !nothingAttached) return { do: 'read', why: 'Their email speaks of files and none are on the card: file them first (log_email with attachments), read them and keep what they say. Then call this again. If nothing was really attached, call it with nothing_attached true.' };
  const own = file.findings.some((f) => ['email', 'form', 'call'].includes(f.source));
  /* A screenshot of a room their own words name too is not "only a photo": kept from the email, it gives one price (N3, 2 Jan 2027). */
  const both = !own && file.findings.find((f) => f.source === 'photo' && f.place && roomsNamed(f.place).some((r) => roomsNamed(t).includes(r)));
  if (both) return { do: 'read', why: `Their email names it too: keep "${both.place}" as a finding of its own from the email (save_reading, status said, source email), so the price does not rest on a picture. Then call this again.` };
  if (!file.started || (!own && !nothingMore)) return { do: 'read', why: 'Keep what their own email says first (save_reading, source email): each room with damp, mould or rot they name, as said, and the home (bedrooms, kind, buying). Then call this again. If it is all kept already, or says nothing about the home, call it with nothing_more true.' };
  return enquiry(card, t, { file, facts, first, also, suggest });
}

/* Ready for check_reply: each file as it was read, with the pages the findings rest on. Add the page and quote of any note used. */
function filed(f, shown, file) {
  const from = shown.filter((s) => s.file === f.name), any = file.findings.find((x) => x.file === f.name);
  return { name: f.name, opened: ['read', 'same', 'not_needed'].includes(f.state), shows: f.state === 'same' ? 'The same as another file here' : any ? any.what : f.why || 'Nothing about the damp', used: from.length > 0, ...(from.length ? { pages: from.map((s) => ({ page: s.page, quote: s.quote })) } : {}) };
}

async function enquiry(card, t, { file, facts, first, also, suggest }) {
  const o = priceOffer(file), place = (file.elsewhere || []).map((e) => e.postcode).find((p) => p && facts.theirText.toUpperCase().replace(/\s/g, '').includes(p.toUpperCase().replace(/\s/g, '')));
  /* The report is for the home they gave us, and it is our card that is wrong. */
  if (place) return { do: 'read', why: `They told us the property is ${place}, and their card says ${facts.postcode || 'nothing'}: put the card right first (update_client, postcode and address), then call this again.` };
  if (o.state === 'none') return person(o.why.join('; '));
  /* Once told, a price is never quietly changed. */
  const told = facts.quoted, could = o.state === 'price' ? [o.price] : o.options.map((x) => x.price), stale = oldNews(facts, could);
  if (stale) return person(stale);
  if (told && !told.prices.some((p) => could.includes(p))) return person(`We told them ${told.prices.map((p) => `£${p}`).join(' or ')} on ${longDay(told.on)}, and what was found now gives ${could.map((p) => `£${p}`).join(' or ')}`);
  let minutes = null, name = null;
  if (o.state === 'price') {
    const r = suggest ? await suggest() : null;
    if (r && r.stop) return person(r.stop);
    minutes = SIZES.find((s) => s.key === o.survey.size).minutes; name = priced({ ...o.survey, extras: [] }).name;
  }
  const l = await queryOne('select * from leads where id = $1', [card.id]), held = heldLine(facts), link = held ? { error: 'a time is held for them already: say that, and nothing about other times' } : await bookLinkFor(card.id);
  const shown = findingsFor(file, { where: true }).slice(0, 8), days = held ? [held] : daysSaid(t, facts), reasons = (file.decided.why || []).filter((w) => w.length < 240 && !/\?|\bask\b/i.test(w));
  const extras = o.survey ? o.survey.extras.slice(0, 2).map((x) => { const e = EXTRAS.find((y) => y.key === x.key); return `${e.name}, £${e.withSurvey}, their choice: ${x.why}`; }) : [];
  if (told) also.push(told.prices.length === 1 && could.includes(told.prices[0]) ? `We told them £${told.prices[0]} on ${longDay(told.on)}: say it as the same price, not as news.` : `We gave them prices on ${longDay(told.on)}: read that email first, and do not repeat what it answered.`);
  const said = told ? null : saidLine(t, o);
  if (nearElectrics(t)) also.push('They mention damp near electrics: add_todo for Scott or Tom to ring them today about it.');
  for (const f of file.findings.filter((x) => x.kind === 'urgent' && x.page && ['found', 'said'].includes(x.status)).slice(0, 2)) also.push(`Their report notes a danger (page ${f.page}): ${f.what}. It does not stop this reply: add_todo for Scott or Tom to mention it when they ring.`);
  const checks = [...new Set(shown.map((f) => f.check))].map((check) => ({ weCheck: check, findings: shown.filter((f) => f.check === check).map((f) => ({ report: f.file, page: f.page, quote: f.quote, says: [f.place, f.what].filter(Boolean).join(': '), ...(f.open ? { notRuledOut: true } : {}) })) }));
  return {
    do: 'write', first, brand: facts.brand,
    price: { sure: o.score, need: o.need, gives: o.state === 'price' ? 'one price' : 'every price it could be', survey: name, say: o.say, ...(said ? { stands: said } : {}), because: reasons, unsure: o.doubts.map((d) => d.say) },
    page: link.ok ? { url: link.url, say: pageLine(o, { theirs: t, agent: agentLetsIn(l), holds: link.holds, url: link.url, buying: buyingIn(file), placed: facts.postcode !== '', soon: soonFor(t, facts), want: wantedBy(t, facts) }) } : { url: null, why: link.error },
    ...(days.length ? { days } : {}), answers: [...answersFor(t, minutes).filter((a) => a.key !== 'prices' || o.state !== 'price'), ...extraAnswers(t, file, o)], findings: checks, notes: notesOf(file, shown), ...(extras.length ? { extras } : {}), ...(also.length ? { also } : {}), words: room(t),
    files: file.files.map((f) => filed(f, shown, file)),
    order: ['Hello and their first name', 'One line that shows you read it, about their home', checks.length || file.findings.length ? 'What was found that matters, with its page, and what we would check there; one sentence for all that share a check' : 'What we would check in the rooms they named', 'Their other questions: answers, word for word, only those they really asked', 'One short sentence of its own on why this survey ("The raised readings are in one room." or "Your report shows four bedrooms and damp in several rooms."), never ending in a colon, then price.say, word for word, then price.stands when it is there, then the VAT answer if they asked', ...(days.length ? ['days, word for word: only a day they asked us to come'] : []), 'page.say, word for word, last', 'Kind regards, Tom, the brand name'],
    rules: RULES
  };
}
