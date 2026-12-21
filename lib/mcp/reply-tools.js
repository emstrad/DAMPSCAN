/**
 * Dot answering customers itself (the owner, 21 Dec 2026: "it should auto-reply because it will be learning itself
 * each day... It will pull any reports attached to the email, scan it, and suggest the best survey"). Dot sends from
 * each brand's own mailbox through its own mail connector, never from this server; what lives here is what it reads
 * and keeps: the survey it suggests, kept on the enquiry and priced from the one list so Book it starts on it; our
 * past replies with what each customer then did, to learn from; and the brand's HTML email to send in.
 */
import { query, queryOne } from '../db.js';
import { read, write, fail, ID } from './shared.js';
import { cardFor } from './sched-tools.js';
import { priced } from '../web-booking.js';
import { logContact } from '../scheduling.js';
import { brandedEmail } from '../email-html.js';
import { SIZES, EXTRAS } from '../../content/prices.js';
import { SURVEY_SITES } from '../survey-brands.js';
import { record } from '../audit.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const ENQUIRY = { type: 'string', description: 'Name and/or postcode of an enquiry with no job yet, or its number from find_enquiry.' };
const money = (p, from) => `${from ? 'from ' : ''}£${p}`;

async function suggestSurvey(scope, { id, enquiry, service, size, extras, why }) {
  const card = await cardFor(scope, { id, enquiry });
  if (card.error) return card.error;
  if (card.kind === 'job') return fail('This customer is booked: change their survey with set_survey.');
  const reason = String(why || '').trim().slice(0, 400);
  if (!reason) return fail('Say why this survey suits them, from what they sent (their words, a report, photos).');
  const saved = priced({ service, size, extras: Array.isArray(extras) ? extras : [] });
  if (!saved || saved.unsure) return fail(`Give the survey: service damp or timber, a size (${SIZES.map((s) => s.key).join(', ')}), and any extras (${EXTRAS.filter((x) => x.addable).map((x) => x.key).join(', ')}).`);
  const was = await queryOne('select survey_choice from leads where id = $1', [card.id]);
  await query('update leads set survey_choice = $2 where id = $1', [card.id, JSON.stringify({ ...saved, suggested: true, why: reason })]);
  const adds = (saved.addOns || []).map((a) => `${a.name.toLowerCase()} (${money(a.price, a.from)})`);
  const words = `Suggested ${saved.name} (${money(saved.price, saved.from)})${adds.length ? ' with ' + adds.join(' and ') : ''}: ${reason}`;
  await logContact('lead', card.id, { at: new Date().toISOString(), by: scope.agentName || scope.name || 'Dot', how: 'note', note: words }, { moveOn: false });
  await record({ scope, business: card.site, entity: 'lead', entityId: card.id, action: 'survey_suggested', before: was ? was.survey_choice : null, after: { said: `suggested a survey for ${card.name}`, group: 'other', customer: card.name } });
  const total = saved.price + (saved.addOns || []).reduce((t, a) => t + a.price, 0);
  return ok({ said: `${words} Kept on ${card.name}'s card: Book it starts on it.`, survey: { name: saved.name, price: saved.price, from: saved.from, addOns: saved.addOns, total, minutes: saved.minutes, rateKey: saved.key },
    card: { kind: card.kind, id: card.id } });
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
  write('suggest_survey', 'Suggest their survey', 'Keeps the survey you judge right for an enquiry on their card, priced from the one list (service damp or timber, size, extras), with why in a sentence from what they sent: their words, a report they attached, their photos. Book it then starts on it. Do it yourself, then offer it in your reply.',
    { id: ID, enquiry: ENQUIRY, service: { type: 'string', enum: ['damp', 'timber'], description: 'timber is damp and timber.' }, size: { type: 'string', enum: SIZES.map((s) => s.key) },
      extras: { type: 'array', items: { type: 'string', enum: EXTRAS.filter((x) => x.addable).map((x) => x.key) } }, why: { type: 'string' } }, ['service', 'size', 'why'], suggestSurvey, { records: true }),
  read('reply_examples', 'Our past replies and what they led to', 'Our emails to customers, newest first, each with what the customer then did (booked, booked and paid, not booked, cancelled), and the share that booked. Read before writing, and learn what works.',
    { site: { type: 'string', enum: SURVEY_SITES }, outcome: { type: 'string', enum: ['any', 'booked', 'not_booked'] }, limit: { type: 'integer' } }, replyExamples),
  read('email_html', 'The brand\'s HTML email', 'Your words in the brand\'s own HTML email (its colours, name, number and site; never another brand\'s), with an optional button (their page, a booking link) and a plain-text copy. A blank line starts a paragraph; lines starting "- " are a list.',
    { site: { type: 'string', enum: SURVEY_SITES }, subject: { type: 'string' }, words: { type: 'string' }, button_label: { type: 'string' }, button_url: { type: 'string' }, signoff: { type: 'string' } }, emailHtml)
];
