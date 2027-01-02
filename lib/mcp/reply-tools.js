/**
 * Dot answering customers itself (the owner, 21 Dec 2026: "it should auto-reply because it will be learning itself
 * each day... It will pull any reports attached to the email, scan it, and suggest the best survey"). Dot sends from
 * each brand's own mailbox through its own mail connector, never from this server; what lives here is what it reads
 * and keeps: the survey it suggests, kept on the enquiry and priced from the one list so Book it starts on it; our
 * past replies with what each customer then did, to learn from; and the brand's HTML email to send in.
 */
import { query, queryOne } from '../db.js';
import { read, write, fail, canManage, ID } from './shared.js';
import { cardFor } from './sched-tools.js';
import { priced } from '../web-booking.js';
import { customerFile } from '../customer-file.js';
import { surveySaid } from '../survey-rules.js';
import { logContact } from '../scheduling.js';
import { brandedEmail } from '../email-html.js';
import { SIZES, EXTRAS } from '../../content/prices.js';
import { SURVEY_SITES } from '../survey-brands.js';
import { record } from '../audit.js';
import { briefFor } from '../reply-brief.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const ENQUIRY = { type: 'string', description: 'Name and/or postcode of an enquiry with no job yet, or its number from find_enquiry.' };
const money = (p) => `£${p}`;

/* The survey comes from what was found (lib/survey-rules.js), never from what they call it or what the assistant would
   pick (the owner, 31 Dec 2026). With something to ask first, or a person to look, nothing goes on the card. */
async function suggestSurvey(scope, { id, enquiry, service, size, why }) {
  const card = await cardFor(scope, { id, enquiry });
  if (card.error) return card.error;
  if (card.kind === 'job') return fail('This customer is booked: change their survey with set_survey.');
  const file = await customerFile(card), d = file.decided;
  if (!file.started) return ok({ kept: false, said: 'No survey yet: nothing has been read for them. Read what they sent and what they say, and keep it with save_reading; the survey comes from that.' });
  if (d.state !== 'survey') return ok({ kept: false, survey: d, said: surveySaid(d) });
  const s = d.survey, reason = [String(why || '').trim(), d.why.join('; ')].filter(Boolean).join('. ').slice(0, 600);
  /* The price is the survey alone. An extra is the customer's choice: offered with its own reason, never added for them. */
  const saved = priced({ service: s.service, size: s.size, extras: [] });
  const offers = s.extras.map((x) => { const e = EXTRAS.find((y) => y.key === x.key); return { key: x.key, name: e.name, price: e.withSurvey, why: x.why }; });
  const was = await queryOne('select survey_choice from leads where id = $1', [card.id]), chose = was && was.survey_choice;
  /* What they picked online themselves is never written over: Scott or Tom look when it is not what was found. */
  if (chose && !chose.suggested && chose.key) {
    if (chose.key === saved.key) return ok({ kept: false, survey: { name: saved.name, price: saved.price }, offers, said: `They chose the ${chose.name} online, and that is what was found too.` });
    return ok({ kept: false, survey: { name: saved.name, price: saved.price }, offers, said: `They chose the ${chose.name} (${money(chose.price)}) online, and what was found points to the ${saved.name} (${money(saved.price)}): ${reason}. Their choice stays: ask Scott or Tom first.` });
  }
  const other = (service && service !== s.service) || (size && size !== s.size) ? ' That is not the one you gave: what was found decides.' : '';
  await query('update leads set survey_choice = $2 where id = $1', [card.id, JSON.stringify({ ...saved, suggested: true, why: reason, offers })]);
  const words = `Suggested ${saved.name} (${money(saved.price)}): ${reason}.${offers.length ? ` Worth offering, their choice: ${offers.map((o) => `${o.name.toLowerCase()} (${money(o.price)}), ${o.why}`).join('; ')}.` : ''}`;
  await logContact('lead', card.id, { at: new Date().toISOString(), by: scope.agentName || scope.name || 'Dot', how: 'note', note: words }, { moveOn: false });
  await record({ scope, business: card.site, entity: 'lead', entityId: card.id, action: 'survey_suggested', before: chose || null, after: { said: `suggested a survey for ${card.name}`, group: 'other', customer: card.name } });
  return ok({ said: `${words} Kept on ${card.name}'s card: Book it starts on it.${other}`, survey: { name: saved.name, price: saved.price, minutes: saved.minutes, rateKey: saved.key }, offers,
    card: { kind: card.kind, id: card.id } });
}

/* Everything one reply needs, with the survey kept and their page made on the way (lib/reply-brief.js). */
async function prepareReply(scope, { id, enquiry, their_words: theirs, nothing_more: nothingMore, nothing_attached: nothingAttached }) {
  const card = await cardFor(scope, { id, enquiry });
  if (card.error) return card.error;
  if (!canManage(scope, card.site)) return fail('Replies to customers are for whoever manages the business.');
  const held = await queryOne('select survey_choice from leads where id = $1', [card.kind === 'lead' ? card.id : -1]), own = held && held.survey_choice && !held.survey_choice.suggested && held.survey_choice.key;
  const suggest = async () => { const r = await suggestSurvey(scope, { id, enquiry }); return own && /points to the/.test((r.data && r.data.said) || '') ? { stop: r.data.said } : null; };
  const out = await briefFor({ kind: card.kind, id: card.id, site: card.site }, theirs, { suggest, nothingMore: nothingMore === true, nothingAttached: nothingAttached === true });
  return ok({ ref: `${card.kind}:${card.id}`, ...out, tip: out.do === 'write' ? 'Write it now from this, then check_reply. Anything marked word for word goes in exactly as it is.' : undefined });
}

/* Our emails to customers, newest first, each with what the customer then did: the evidence for how to write. */
async function replyExamples(scope, { site, outcome = 'any', limit = 20 }) {
  if (site && !SURVEY_SITES.includes(site)) return fail(`The brand is one of ${SURVEY_SITES.join(', ')}.`);
  const sites = (site ? [site] : SURVEY_SITES).filter((s) => scope.isAdmin || (scope.businesses || []).includes(s));
  if (!sites.length) return fail('You do not hold a survey brand.');
  const rows = await query(`
    with sent as (
      select 'lead' as kind, l.id, l.site, l.first_name as name, e.value as e,
        (select j.id from jobs j where j.lead_id = l.id order by j.id limit 1) as job_id
        from leads l, jsonb_array_elements(case when jsonb_typeof(l.sched_log) = 'array' then l.sched_log else '[]'::jsonb end) e
       where l.site = any($1) and e.value->>'how' = 'email' and e.value->>'dir' = 'out'
      union all
      select 'job', j.id, j.site, j.customer_name, e.value, j.id
        from jobs j, jsonb_array_elements(case when jsonb_typeof(j.sched_log) = 'array' then j.sched_log else '[]'::jsonb end) e
       where j.site = any($1) and j.lead_id is null and e.value->>'how' = 'email' and e.value->>'dir' = 'out')
    select s.kind, s.id, s.site, split_part(coalesce(s.name, ''), ' ', 1) as first, s.e->>'at' as at, s.e->>'subject' as subject, s.e->>'body' as body,
      case when j.id is null then 'not booked'
           when j.status in ('cancelled', 'declined') then 'cancelled'
           when j.paid_at is not null then 'booked and paid'
           when j.date_set then 'booked' else 'card, no date' end as then_
      from sent s left join jobs j on j.id = s.job_id
     where coalesce(s.e->>'body', '') <> ''
     order by s.e->>'at' desc limit 300`, [sites]);
  const want = { booked: (r) => /^booked/.test(r.then_), not_booked: (r) => r.then_ === 'not booked', any: () => true }[outcome] || (() => true);
  const list = rows.filter(want).slice(0, Math.min(Math.max(Number(limit) || 20, 1), 60));
  const booked = rows.filter((r) => /^booked/.test(r.then_)).length;
  return ok({ examples: list.map((r) => ({ brand: r.site, first: r.first, at: r.at, subject: r.subject, body: String(r.body).slice(0, 4000), then: r.then_ })),
    sample: { replies: rows.length, booked, rate: rows.length ? Math.round((booked / rows.length) * 100) : null },
    tip: 'Learn from the booked ones: what they offered, how soon, how long. Save what you learn as a house rule (save_playbook_note).' });
}

function emailHtml(scope, { site, subject, words, button_label: label, button_url: url, signoff }) {
  const out = brandedEmail({ site, subject, words, signoff, button: url ? { label, url } : null });
  return Promise.resolve(out.error ? fail(out.error) : ok({ ...out, tip: 'Send the html as the body (the text as its plain copy) from this brand\'s own mailbox, then file it with log_email direction out.' }));
}

export const REPLY_TOOLS = [
  write('prepare_reply', 'Everything a reply needs', 'Call it before writing any reply, once what they sent and said is kept (save_reading). It settles the facts: the price with how sure we are (90 or more gives the one price, less gives every price it could be beside its answer), their booking page with the live times, whether a day they named is free, the findings to mention with their pages, and our answers to what they asked, word for word. It puts the survey on the card and makes their page. do says what next: write, read (something is unread), person (Scott or Tom first) or nothing. Sends nothing.',
    { id: ID, enquiry: ENQUIRY, their_words: { type: 'string', description: 'Their email, word for word, with the earlier one it chases.' }, nothing_more: { type: 'boolean', description: 'What their own email says about the home is all kept, or it says nothing.' }, nothing_attached: { type: 'boolean', description: 'They mention files but sent none.' } }, ['their_words'], prepareReply, { records: true }),
  write('suggest_survey', 'Suggest their survey', 'Puts the survey our rules give on an enquiry\'s card, priced from the one list, so your reply and Book it start on it. The rules use what was kept with save_reading, never what the customer calls it, so read and keep first. If something must be asked, or Scott or Tom must look, it says so and keeps nothing. Extras worth having come back as offers, each with its reason: the customer\'s own choice, priced apart, never in the total. A survey they picked online is never changed.',
    { id: ID, enquiry: ENQUIRY, service: { type: 'string', enum: ['damp', 'timber'], description: 'No longer needed: the rules decide.' }, size: { type: 'string', enum: SIZES.map((s) => s.key), description: 'No longer needed: the rules decide.' }, why: { type: 'string' } }, [], suggestSurvey, { records: true }),
  read('reply_examples', 'Our past replies and what they led to', 'Our emails to customers, newest first, each with what the customer then did (booked, booked and paid, not booked, cancelled), and the share that booked. Read before writing, and learn what works.',
    { site: { type: 'string', enum: SURVEY_SITES }, outcome: { type: 'string', enum: ['any', 'booked', 'not_booked'] }, limit: { type: 'integer' } }, replyExamples),
  read('email_html', 'The brand\'s HTML email', 'Your words in the brand\'s own HTML email (its colours, name, number and site; never another brand\'s), with an optional button (their page, a booking link) and a plain-text copy. A blank line starts a paragraph; lines starting "- " are a list.',
    { site: { type: 'string', enum: SURVEY_SITES }, subject: { type: 'string' }, words: { type: 'string' }, button_label: { type: 'string' }, button_url: { type: 'string' }, signoff: { type: 'string' } }, emailHtml)
];
