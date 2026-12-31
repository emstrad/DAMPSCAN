/**
 * Answering customers through the check (lib/replies.js, the owner, 30 Dec
 * 2026): check_reply before anything is sent, replies_to_send for those an
 * owner has said yes to, reply_sent once it has gone, and reply_lessons for
 * what they marked wrong. The yes itself is only ever given on What's next.
 */
import { read, write, fail, canManage, ID } from './shared.js';
import { cardFor } from './sched-tools.js';
import { submit, toSend, markSent, lessons } from '../replies.js';
import { SURVEY_SITES } from '../survey-brands.js';
import { byName } from '../actor.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const managed = (scope) => SURVEY_SITES.filter((s) => (scope.businesses || []).includes(s) && canManage(scope, s));
const NO = 'Replies to customers are for whoever manages the business.';

async function check(scope, a) {
  const card = await cardFor(scope, { id: a.id, enquiry: a.enquiry });
  if (card.error) return card.error;
  if (!managed(scope).includes(card.site)) return fail(NO);
  if (!String(a.words || '').trim()) return fail('Give the words of the reply.');
  if (a.at && !/^\d{4}-\d{2}-\d{2}$/.test(a.at)) return fail('at is a date, YYYY-MM-DD.');
  const out = await submit({ kind: card.kind, id: card.id }, a, byName(scope, 'Dot'));
  return out.error ? fail(out.error) : ok({ ...out, card: { kind: card.kind, id: card.id } });
}

async function waiting(scope) {
  const sites = managed(scope);
  if (!sites.length) return fail(NO);
  const out = await toSend(sites);
  return ok({ ...out, tip: 'Send each in send exactly as given, now, as the reply to its message, then reply_sent with its id. Each is given out once. For each in back, put right what it says and check_reply again.' });
}

async function sent(scope, { id }) {
  const out = await markSent(scope, id, managed(scope), byName(scope, 'Dot'));
  return out.error ? fail(out.error) : ok({ said: 'Sent, and kept on their card word for word. No need to file it.', card: out.card });
}

export const ANSWER_TOOLS = [
  write('check_reply', 'Check a reply before it goes', 'Every reply to a customer goes through this first: each price, date, time, link, number and promise in your words is checked against the price list, the diary and their card. Answers send (send exactly what it gives back, then reply_sent), ask or person (Scott or Tom reads it on What\'s next: send nothing), or fix (put right what it says and check again). practice true: an old email answered again for the owners to mark, with at (the day it came), and we_sent (what we really sent), written without reading ours first; never sent. One marked Not right may be tried once more with the same their_words: both are kept.',
    { id: ID, enquiry: { type: 'string', description: 'Name and/or postcode of an enquiry with no job yet, or its number from find_enquiry.' }, to: { type: 'array', items: { type: 'string' }, description: 'Every address it goes to.' }, subject: { type: 'string' },
      words: { type: 'string', description: 'Your reply, plain words. A blank line starts a paragraph; lines starting "- " are a list. The brand\'s look is added for you.' }, their_words: { type: 'string', description: 'Their email, word for word.' },
      questions: { type: 'array', description: 'Everything they asked, and whether your reply truly answers it.', items: { type: 'object', properties: { asked: { type: 'string' }, answered: { type: 'boolean' } }, required: ['asked', 'answered'] } },
      not_from_records: { type: 'array', items: { type: 'string' }, description: 'Anything your reply states that did not come from their card, a tool or their own email. Be honest: a person reads it.' },
      files: { type: 'array', description: 'Every file they have sent, on this email, earlier ones and on their card, each opened by you: [] when there are none. A file inside a forwarded email is its own entry, with inside. Never guess what one says.', items: { type: 'object', properties: { name: { type: 'string', description: 'The file\'s own name.' }, inside: { type: 'string', description: 'The forwarded email it came in.' }, opened: { type: 'boolean', description: 'true only if you opened it and read it.' }, shows: { type: 'string', description: 'What it shows, in a sentence; if not opened, why.' }, used: { type: 'boolean', description: 'false when your reply does not rest on it.' },
        pages: { type: 'array', description: 'Each page your reply rests on. Never for a Word file: name the heading.', items: { type: 'object', properties: { page: { type: 'integer', description: 'The printed number; where there is none, the page of the PDF.' }, quote: { type: 'string', description: 'A few words from that page, exactly.' } }, required: ['page', 'quote'] } } }, required: ['name', 'opened', 'shows'] } },
      message_id: { type: 'string', description: 'The email being answered, so nobody answers it twice.' }, practice: { type: 'boolean' }, at: { type: 'string', description: 'Practice only: the day their email came, YYYY-MM-DD.' }, we_sent: { type: 'string', description: 'Practice only: what we really sent.' } },
    ['to', 'words', 'their_words', 'files'], check, { records: true }),
  write('replies_to_send', 'Replies the owners said yes to', 'Every reply Scott or Tom has approved on What\'s next, checked once more and ready to send as it is, each given out once; and any they sent back, with what to put right. Call it every time you run.', {}, [], waiting, { records: true }),
  write('reply_sent', 'A checked reply has gone', 'Straight after sending a reply this gave you: marks it sent and keeps it on their card.', { id: { type: 'integer', description: 'The id of the reply, from check_reply or replies_to_send.' } }, ['id'], sent, { records: true }),
  read('reply_lessons', 'What the owners marked wrong', 'Where replies stand (practice or live, how many marked and approved, which kinds of fact are back to asking first) and every reply an owner marked wrong or changed, yours beside theirs. Read it before writing.', {}, async (scope) => (managed(scope).length ? ok(await lessons(managed(scope))) : fail(NO)))
];
