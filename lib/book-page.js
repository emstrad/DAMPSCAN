/**
 * A customer's own page before they book (/b/<token>, the owner, 31 Dec 2026: "their page before booking"): what their
 * report found and on which page, the survey our rules give for it with its price, and our real free times to tap. It
 * comes out of the customer's file (lib/customer-file.js), the one price list and the website's own picker, so it can
 * never say anything different from the reply beside it. The link may be passed to a seller or an agent, so it never
 * shows the report itself, contact details, messages or their payment page.
 *
 * It books there and then only when the survey is settled. Anything a person should look at first (a smaller survey
 * than we advise, a file sent since, the estate agent letting us in) holds the time and tells the team instead.
 */
import { randomBytes } from 'node:crypto';
import { query, queryOne } from './db.js';
import { customerFile, keepRead, THEIR_PAGE } from './customer-file.js';
import { priceOffer, fullerThan } from './price-offer.js';
import { stillHolds } from './suggested-survey.js';
import { surveySaid, underFloor } from './survey-rules.js';
import { priced, timesFor, pickTime } from './web-booking.js';
import { labFlag } from './availability.js';
import { logContact } from './scheduling.js';
import { upsertAgent, agentFromLead } from './estate-agents.js';
import { normalisePostcode, addressLine } from './validate.js';
import { ukPhone } from './agent-book.js';
import { agentLetsIn } from './agent-job-view.js';
import { brandOf, codeOf } from './portal-view.js';
import { londonToday } from './pipeline.js';
import { notify } from './notify.js';
import { brandName, customer, leadPage } from './alert-words.js';
import { SURVEY_SITES } from './survey-brands.js';
import { SIZES, SERVICES, EXTRAS } from '../content/prices.js';

export const bookPagesOn = () => labFlag('booking_page');
const COLS = `l.id, l.site, l.session_id, l.first_name, l.phone, l.address_line1, l.postcode, l.notes, l.source_path, l.survey_choice, l.estate_agent_id, l.agent_access, l.stage, l.merged_into,
  l.pencil_date::text as pencil_date, to_char(l.pencil_time, 'HH24:MI') as pencil_time, l.closed_at, l.book_token, l.book_opens, l.book_opened_at`;
const BY = 'Their page';
const live = (l) => Boolean(l && SURVEY_SITES.includes(l.site) && l.stage === 'complete' && !l.closed_at && l.session_id);
const bookingOf = (id) => queryOne("select id, status, job_date::text as day, to_char(job_time, 'HH24:MI') as hhmm, date_set from jobs where lead_id = $1 order by (status in ('cancelled', 'declined')), id desc limit 1", [id]);
const choiceOf = (l) => { const c = typeof l.survey_choice === 'string' ? JSON.parse(l.survey_choice) : l.survey_choice; return c && c.key && !c.unsure ? c : null; };
const same = (a, b) => Boolean(a && b && a.service === b.service && a.size === b.size);

const unreadIn = (file) => file.files.some((f) => ['waiting', 'part'].includes(f.state));
/**
 * Which survey the page offers: { survey: { service, size, extras }, own, hold: [why], stop }. What was found decides;
 * a survey they picked online themselves is never written over. stop is why there is nothing to offer yet.
 */
export async function offerFor(l) {
  const file = await customerFile({ kind: 'lead', id: Number(l.id) }), d = file.decided, kept = choiceOf(l), hold = [];
  /* A survey we suggested that what was found no longer gives is no survey at all: no price until it is settled. */
  const offer = file.started ? priceOffer(file) : null, asks = offer && offer.state === 'options' ? offer : null, asking = Boolean(asks), chose = kept && kept.suggested && file.started && !stillHolds(kept, d) ? null : kept, own = Boolean(chose && !chose.suggested);
  const found = file.started && !asking && d.survey ? d.survey : null;
  const theirs = chose ? { service: chose.service === 'timber' ? 'timber' : 'damp', size: chose.size, extras: (chose.addOns || []).map((a) => a.key) } : null;
  /* Only what they can tell us is missing: the page asks it, and the link works today. */
  if (asks && !own && !unreadIn(file)) return { file, survey: null, own, hold, stop: null, offers: [], asks };
  const unread = unreadIn(file);
  if (unread) hold.push('they sent something nobody has read yet');
  else if (file.started && d.state !== 'survey') hold.push(surveySaid(d));
  else if (offer && offer.state === 'price' && offer.score < 100 && d.basis && d.basis.vague) hold.push(offer.doubts.map((x) => x.say).join('; '));
  if (own && found && !same(theirs, found)) hold.push(`they chose the ${chose.name} online, and what was found points to another survey`);
  const survey = own || !found ? theirs : { service: found.service, size: found.size, extras: [] };
  const stop = survey && !(file.started && !unread && ['ask', 'person'].includes(d.state)) && !(own && found && !same(theirs, found)) ? null
    : unread && !survey ? 'What they sent has not been read yet: read it first, then the survey comes from it.' : file.started || survey ? hold.join('; ') || surveySaid(d) : 'No survey yet: read what they sent and say, or choose their survey on the card.';
  return { file, survey, own, hold, stop, offers: found ? found.extras : [] };
}

async function byToken(token) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(String(token || ''))) return null;
  let l = await queryOne(`select ${COLS} from leads l where l.book_token = $1`, [token]);
  /* Their card was made one with a newer one: the link they have still opens it. */
  for (let i = 0; l && l.merged_into && i < 4; i += 1) l = await queryOne(`select ${COLS} from leads l where l.id = $1`, [l.merged_into]);
  return l && SURVEY_SITES.includes(l.site) ? l : null;
}

/** The link for an open enquiry, made once: { url, survey, holds, opened } or { error }. Never sent by itself. */
export async function bookLinkFor(leadId) {
  const l = await queryOne(`select ${COLS} from leads l where l.id = $1`, [Number(leadId) || 0]);
  if (!live(l)) return { error: 'That enquiry is closed.' };
  if (!(await bookPagesOn())) return { error: 'Booking pages are switched off in the Lab.' };
  if (await bookingOf(l.id)) return { error: 'They already have a survey: send their own page instead.' };
  const o = await offerFor(l);
  if (o.stop) return { error: o.stop };
  const token = l.book_token || randomBytes(18).toString('base64url');
  if (!l.book_token) await query('update leads set book_token = $2 where id = $1 and book_token is null', [l.id, token]);
  const kept = l.book_token || (await queryOne('select book_token from leads where id = $1', [l.id])).book_token;
  const url = `${brandOf(l.site).origin}/b/${kept}`, seen = { opens: Number(l.book_opens) || 0, openedAt: l.book_opened_at || null };
  if (o.asks) return { ok: true, url, survey: null, price: null, prices: o.asks.options, asks: o.asks.missing, findings: findingsFor(o.file).length, holds: agentLetsIn(l) ? 'the estate agent lets us in' : (await labFlag('instant_booking')) ? null : 'booking straight away is switched off', ...seen };
  const p = priced(o.survey), v = await pageOf(l, o);
  return { ok: true, url, survey: p.name, price: p.price, findings: v.findings.length, holds: v.books ? null : [...o.hold, ...(v.agent ? ['the estate agent lets us in'] : [])].join('; ') || 'booking straight away is switched off', ...seen };
}
/** For the card: whether there is a page to send and how often it was opened, without making one. */
export async function bookPageState(leadId) {
  const l = await queryOne(`select ${COLS} from leads l where l.id = $1`, [Number(leadId) || 0]);
  if (!live(l) || !(await bookPagesOn()) || (await bookingOf(l.id))) return null;
  const o = await offerFor(l);
  return { can: !o.stop, why: o.stop, opens: Number(l.book_opens) || 0, openedAt: l.book_opened_at || null };
}

/* What a finding may say on a page that can be passed on: never a price, a number to ring, a link, blame or a cause. */
const UNSAFE = /£|https?:|www\.|@|\d{5,}|\b(?:suggests?|caused? by|contribut\w*|because|due to|negligen\w*|blame\w*|fault of|wrong(?:ly)?|missed|incorrect\w*|failed to|should have)\b/i;
const CHECK = { damp: 'We\u2019ll take readings at different heights and compare them with the walls around it.', timber: 'We\u2019ll test the timbers we can reach for moisture and decay.', air: 'We\u2019ll check the vents and the airflow under the floor.',
  outside: 'We\u2019ll check it outside and compare it with the readings indoors.', roof: 'We\u2019ll look for where water could be getting in from above.' };
/* Words we wrote to ourselves while reading, which are not for the customer to read (the owner, 1 Jan 2027). */
const NOTE = /\b(?:do not|don.t|should not|must not|customers?|clients?|owners?|scope|requested|assum\w*|quote[ds]?|pric(?:e|ed|ing)|our (?:survey|rules?)|to confirm|check with|ask (?:them|for|the)|not (?:yet )?(?:known|identified)|unknown|verdict|practice|our own|historical)\b/i;
/* One thing said twice, in a short report and the full one, or on two pages, is shown once. */
const plain = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function once(list) {
  const seen = new Set();
  return list.filter((f) => {
    const keys = [`${f.kind}|${plain(f.place)}|${plain(f.what)}`, ...(plain(f.quote).length > 15 ? [`${f.kind}|${plain(f.place)}|${plain(f.quote)}`] : [])];
    const had = keys.some((k) => seen.has(k)); keys.forEach((k) => seen.add(k)); return !had;
  });
}
/* A floor and a ceiling are not checked as a wall is. */
const checkFor = (f) => (f.kind !== 'damp' ? CHECK[f.kind] : /ceiling/i.test(`${f.place} ${f.what}`) ? 'We\u2019ll test it again and look for where water could be coming in above it.'
  : /floor/i.test(String(f.place || '').replace(/\b(?:ground|first|second|third|top|upper|lower)[\s-]*(?:ground[\s-]*)?floor\b/gi, ' ')) && !/skirting|wall/i.test(f.place) ? 'We\u2019ll take readings across the floor and see how they compare with the walls.' : CHECK.damp);
/* "Rear: the ground is too high at the rear" says it twice. */
const repeats = (f) => { const w = String(f.place || '').toLowerCase().replace(/^the /, ''); return !w || f.what.toLowerCase().includes(w); };
const ORDER = ['damp', 'timber', 'air', 'roof', 'outside'];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

/* Only what a report says, with the page, and only where those words were found on it (never a photo read by eye). */
export function findingsFor(file, { where = false } = {}) {
  return once(file.findings.filter((f) => CHECK[f.kind] && (f.kind !== 'air' || underFloor(f)) && f.source === 'report' && f.page && f.checked && ['found', 'not_ruled_out'].includes(f.status) && !UNSAFE.test(`${f.what} ${f.place || ''}`) && !NOTE.test(`${f.what} ${f.place || ''}`))
    .sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || a.page - b.page)).slice(0, 12)
    .map((f) => ({ place: repeats(f) ? null : cap(f.place), what: cap(f.what), open: f.status === 'not_ruled_out', page: f.page, check: checkFor(f), ...(where ? { file: f.file, quote: f.quote } : {}) }));
}

/* Only what is missing is asked, and what we hold is never shown: whoever opens the link learns nothing from it. */
function needsOf(l) {
  const typed = ['email', 'phone', 'voicemail'].includes(l.source_path);
  return { where: !normalisePostcode(l.postcode) || !l.address_line1, phone: !l.phone, access: typed && !l.estate_agent_id && !l.agent_access };
}
const OFFERED = EXTRAS.filter((e) => e.addable && !e.from);

const fuller = (o) => (o.own ? [] : fullerThan(o.survey, Number(((o.file.home || {}).bedrooms || {}).value) || 0).map(({ service, size }) => ({ service, size })));
async function pageOf(l, o) {
  const p = priced(o.survey), size = SIZES.find((s) => s.key === p.size), basis = o.own ? null : o.file.decided.basis, agent = agentLetsIn(l);
  const reason = new Map(o.offers.map((x) => [x.key, x.why])), picked = new Set(o.survey.extras);
  return {
    findings: findingsFor(o.file),
    survey: { service: o.survey.service, size: p.size, name: p.name, price: p.price, minutes: size.minutes, info: SERVICES[o.survey.service].info, scope: size.scope, own: o.own,
      why: basis ? [basis.places.length > 2 || basis.all ? 'Damp in several places' : null, basis.beds ? `${basis.beds} bedroom${basis.beds === 1 ? '' : 's'}` : null, basis.timber ? 'Timbers to check' : null].filter(Boolean) : [] },
    /* An extra is their choice: the ones their own report gives a reason for come first, and none is ever ticked for them. */
    extras: EXTRAS.filter((e) => OFFERED.includes(e) || picked.has(e.key)).map((e) => ({ key: e.key, name: e.name, price: e.withSurvey, info: e.info, suggested: reason.has(e.key), on: picked.has(e.key) })).sort((a, b) => Number(b.on || b.suggested) - Number(a.on || a.suggested)),
    options: { services: Object.entries(SERVICES).map(([key, v]) => ({ key, name: v.name })), sizes: SIZES.map((z) => ({ key: z.key, name: z.name, scope: z.scope, damp: z.damp, timber: z.timber, from: z.from })) },
    /* A fuller survey than we recommend, at the price the reply gave it, books as ours does. */
    more: fuller(o), needs: needsOf(l), agent, books: !o.hold.length && !agent && (await labFlag('instant_booking'))
  };
}

const soon = (l) => l.pencil_date && l.pencil_date >= londonToday();
/** The page, or null when the link never was. */
export async function bookView(token, { quiet = false } = {}) {
  const l = await byToken(token);
  if (!l) return null;
  const head = { brand: brandOf(l.site), code: codeOf(l.site), line1: l.address_line1 && normalisePostcode(l.postcode) ? l.address_line1 : null };
  const j = await bookingOf(l.id);
  /* Booked: the time and nothing else. Their own page has payments on it, and went to them by text. */
  if (j && j.status === 'booked' && j.date_set) return { ...head, state: 'booked', when: { date: j.day, time: j.hhmm } };
  if (j || !live(l) || !(await bookPagesOn())) return { ...head, state: 'finished' };
  if (!quiet) await opened(l);
  if (soon(l)) return { ...head, state: 'held', when: { date: l.pencil_date, time: l.pencil_time } };
  const o = await offerFor(l);
  if (o.asks) return { ...head, state: 'asking', findings: findingsFor(o.file), asks: o.asks.missing, service: o.asks.service, prices: o.asks.options, rooms: [...ROOMS, ALL_OVER] };
  if (!o.survey) return { ...head, state: 'checking' };
  return { ...head, state: 'open', ...(await pageOf(l, o)) };
}

/* Noted once in ten minutes, and the first time in their history, so the team knows they have seen it. */
async function opened(l) {
  const r = await queryOne("update leads set book_opens = coalesce(book_opens, 0) + 1, book_opened_at = now() where id = $1 and (book_opened_at is null or book_opened_at < now() - interval '10 minutes') returning book_opens", [l.id]);
  if (r && Number(r.book_opens) === 1) await logContact('lead', Number(l.id), { at: new Date().toISOString(), by: BY, how: 'note', note: 'Opened their booking page.' }, { moveOn: false });
}

/* The survey as they have it on the page now, checked and priced here, never trusted from the page. */
function wanted(o, c) {
  const pick = c && typeof c === 'object' ? c : {}, allowed = new Set([...OFFERED.map((e) => e.key), ...o.survey.extras]);
  const s = { service: ['damp', 'timber'].includes(pick.service) ? pick.service : o.survey.service, size: SIZES.some((z) => z.key === pick.size) ? pick.size : o.survey.size,
    extras: Array.isArray(pick.extras) ? [...new Set(pick.extras.map(String))].filter((k) => allowed.has(k)) : o.survey.extras };
  return { s, p: priced(s) };
}
async function open(token) {
  const l = await byToken(token);
  if (!live(l) || !(await bookPagesOn()) || (await bookingOf(l.id))) return { error: 'finished' };
  if (soon(l)) return { error: 'held' };
  const o = await offerFor(l);
  return o.survey ? { l, o } : { error: o.asks ? 'asking' : 'checking' };
}

const ROOMS = ['Kitchen', 'Living room', 'Dining room', 'Hall or stairs', 'Bathroom or WC', 'Main bedroom', 'Another bedroom', 'Basement or cellar', 'Loft', 'Utility or other'];
export const ALL_OVER = 'All over the home';
/** What only they can say, tapped on the page: kept in their file as their answer, so the same rules give the price. */
export async function bookAnswer(token, { rooms, beds }) {
  const l = await byToken(token);
  if (!live(l) || !(await bookPagesOn()) || (await bookingOf(l.id))) return { error: 'finished' };
  const o = await offerFor(l);
  if (!o.asks) return { ok: true };
  const picked = [...new Set((Array.isArray(rooms) ? rooms : []).map(String))].filter((r) => ROOMS.includes(r) || r === ALL_OVER), n = Number(beds), fields = {};
  if (o.asks.missing.includes('rooms') && !picked.length) fields.rooms = 'Tap each room with damp or mould.';
  if (o.asks.missing.includes('bedrooms') && !(Number.isInteger(n) && n >= 1 && n <= 12)) fields.beds = 'Tap how many bedrooms.';
  if (Object.keys(fields).length) return { error: 'fields', fields };
  const all = picked.includes(ALL_OVER), home = [];
  if (o.asks.missing.includes('bedrooms')) home.push({ fact: 'bedrooms', value: n, source: 'form' });
  if (picked.length) home.push({ fact: 'rooms_said', value: true, source: 'form' });
  const findings = (all ? ['Whole home'] : picked.map((r) => (r === 'Hall or stairs' ? 'Hall' : r === 'Bathroom or WC' ? 'Bathroom' : r === 'Basement or cellar' ? 'Cellar' : r === 'Another bedroom' ? 'Second bedroom' : r === 'Utility or other' ? 'Utility' : r)))
    .map((place) => ({ kind: 'damp', status: 'said', what: all ? 'They say it is throughout' : 'They say there is damp or mould', place, source: 'form' }));
  const kept = await keepRead({ kind: 'lead', id: Number(l.id) }, { findings, home }, { by: THEIR_PAGE });
  if (kept.error) return { error: 'checking' };
  await logContact('lead', Number(l.id), { at: new Date().toISOString(), by: BY, how: 'note', note: `Told us on their booking page: ${[picked.length ? picked.join(', ').toLowerCase() : null, home.some((h) => h.fact === 'bedrooms') ? `${n} bedroom${n === 1 ? '' : 's'}` : null].filter(Boolean).join('; ')}.` }, { moveOn: false });
  return { ok: true };
}

/** Where it is, asked only when we do not hold it: the times come from the postcode. */
export async function bookWhere(token, { address, postcode }) {
  const x = await open(token);
  if (x.error) return x;
  if (!needsOf(x.l).where) return { ok: true };
  const line = addressLine(address), pc = normalisePostcode(postcode);
  if (!line || !pc) return { error: 'where', fields: { ...(line ? {} : { address: 'Type the first line of the address.' }), ...(pc ? {} : { postcode: 'Check the postcode.' }) } };
  await query('update leads set address_line1 = $2, postcode = $3 where id = $1', [x.l.id, line, pc]);
  await logContact('lead', Number(x.l.id), { at: new Date().toISOString(), by: BY, how: 'note', note: `Gave the address on their booking page: ${line}, ${pc}.` }, { moveOn: false });
  return { ok: true };
}

export async function bookTimes(token, survey, days) {
  const x = await open(token);
  if (x.error) return x;
  if (needsOf(x.l).where) return { error: 'where' };
  const { p } = wanted(x.o, survey);
  const out = await timesFor({ leadId: x.l.id, sessionId: x.l.session_id, today: londonToday(), days, anyAge: true, noSurveyAsk: true, minutes: p.minutes, quiet: true });
  return out.error ? { error: 'finished' } : { days: out.days || [] };
}

/* A mobile and who lets us in, when we were never told. */
async function finish(l, b) {
  const need = needsOf(l), fields = {}, phone = ukPhone(b.phone);
  if (need.phone && (!phone.ok || !phone.value)) fields.phone = 'Your mobile, 11 digits.';
  if (need.access && !['customer', 'agent', 'other'].includes(b.access)) fields.access = 'Tell us who will let us in.';
  const agent = need.access && b.access === 'agent' ? String(b.agent || '').trim().slice(0, 120) : null, tel = ukPhone(b.agentPhone);
  if (agent !== null && !agent) fields.agent = 'The agent\u2019s name.';
  if (agent && !tel.ok) fields.agentPhone = 'Check the agent\u2019s number, or leave it blank.';
  if (Object.keys(fields).length) return { fields };
  if (need.phone) await query('update leads set phone = $2 where id = $1', [l.id, phone.value]);
  if (need.access) {
    const id = agent ? await upsertAgent({ name: agent, branch: null, phone: tel.value, email: null }) : null;
    await query('update leads set agent_access = $2, estate_agent_id = coalesce(estate_agent_id, $3) where id = $1', [l.id, { customer: 'customer', agent: 'agent', other: 'vendor' }[b.access], id]);
  }
  return { ok: true };
}

/** The time tapped: booked when the survey is settled, otherwise held for the team to confirm. */
export async function bookPick(token, b) {
  const x = await open(token);
  if (x.error) return x;
  if (needsOf(x.l).where) return { error: 'where' };
  await agentFromLead(Number(x.l.id)).catch(() => null);
  const f = await finish(x.l, b);
  if (f.fields) return { error: 'fields', fields: f.fields };
  const l = await queryOne(`select ${COLS} from leads l where l.id = $1`, [x.l.id]), { s, p } = wanted(x.o, b.survey);
  const changed = !same(s, x.o.survey), why = [...x.o.hold, ...(changed && !fuller(x.o).some((m) => same(s, m)) ? [`they changed the survey on the page from the ${priced(x.o.survey).name} we suggested`] : []), ...(agentLetsIn(l) ? ['the estate agent lets us in'] : [])];
  const was = choiceOf(l), next = { ...p, ...(!changed && was && was.suggested ? { suggested: true, why: was.why, offers: was.offers } : {}) };
  await query('update leads set survey_choice = $2 where id = $1', [l.id, JSON.stringify(next)]);
  const out = await pickTime({ leadId: l.id, sessionId: l.session_id, date: b.date, time: b.time, ticket: b.ticket, today: londonToday(), anyAge: true, by: BY, hold: why.length > 0 });
  if (out.error === 'already') return { error: 'already', said: out.said };
  /* Nothing was booked, so the card keeps the survey it had. */
  if (out.error) { await query('update leads set survey_choice = $2 where id = $1', [l.id, x.l.survey_choice ? JSON.stringify(x.l.survey_choice) : null]); return { error: 'taken' }; }
  if (!out.booked) await logContact('lead', Number(l.id), { at: new Date().toISOString(), by: BY, how: 'note', note: `Held, not booked: ${why.join('; ') || 'booking straight away is off'}. Their survey: ${p.name}${(p.addOns || []).length ? ` with ${p.addOns.map((a) => a.name.toLowerCase()).join(' and ')}` : ''}.` }, { moveOn: false });
  return { ok: true, booked: Boolean(out.booked), agent: agentLetsIn(l), ...(out.page ? { page: out.page } : {}) };
}

/** No time suits, or none near them: one alert, and they are ours to ring. */
export async function bookLeave(token) {
  const x = await open(token);
  if (x.error) return x;
  const l = x.l, said = 'Asked us to find them a time, on their booking page.';
  const had = await queryOne("select 1 from leads where id = $1 and sched_log::text like $2", [l.id, `%${said}%`]);
  if (had) return { ok: true };
  await logContact('lead', Number(l.id), { at: new Date().toISOString(), by: BY, how: 'note', note: said }, { moveOn: false });
  await query("update leads set next_contact_on = (now() at time zone 'Europe/London')::date, next_contact_why = 'Find them a time' where id = $1", [l.id]);
  await notify({ business: l.site, kind: 'enquiry', ref: Number(l.id), tags: 'telephone_receiver', priority: 4, path: leadPage(l.site, l.id), title: `Wants a time: ${brandName(l.site)}`, message: `${customer(l.first_name, l.postcode, ' in ')} asked us to find them a time, on their booking page.` });
  return { ok: true };
}
