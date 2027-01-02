/** One customer's card beyond its own row: everything so far, the to-dos, what we know of the home, and whether they wait on us. */
import { correspondence } from './correspondence.js';
import { todosFor } from './todos.js';
import { knownOf } from './known.js';
import { queryOne } from './db.js';
import { owedReply, metSince, replyWords, waitedWords } from './owed-reply.js';

/* Read when it is wanted: it brings the whole booking engine with it. */
const bookPage = () => import('./book-page.js');
export const bookLinkFor = async (leadId) => (await bookPage()).bookLinkFor(leadId);

export async function cardView(scope, kind, id) {
  const [entries, todos, known, job, page] = await Promise.all([correspondence(kind, id, scope), todosFor(scope, kind, id), knownOf({ kind, id }).catch(() => null),
    kind === 'job' ? queryOne('select status, date_set, job_date::text as job_date, job_time, report_ready_at, survey_sent_at from jobs where id = $1', [id]) : null,
    /* Whether there is a page to send them before they book (lib/book-page.js). */
    kind === 'lead' ? bookPage().then((m) => m.bookPageState(id)).catch(() => null) : null]);
  /* The same rule as What's next (lib/owed-reply.js); of the texts, only one a person typed answers anybody. */
  const o = owedReply(entries.map((e) => ({ how: e.kind === 'sms' && ['Your reply', 'Their booking page'].includes(e.subject) && ['sent', 'delivered'].includes(e.state) ? 'text' : e.kind, typed: e.kind === 'sms' && e.subject === 'Your reply', dir: e.dir, at: e.at, by: e.by, note: e.text, body: e.body, subject: e.subject })), job ? metSince(job) : 0);
  return { entries, todos, known, page, owed: o ? { say: replyWords(o), waited: waitedWords(o), how: o.how } : null };
}
