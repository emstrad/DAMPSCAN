/** One customer's card beyond its own row: everything so far, the to-dos, what we know of the home, and whether they wait on us. */
import { correspondence } from './correspondence.js';
import { todosFor } from './todos.js';
import { knownOf } from './known.js';
import { owedReply, replyWords, waitedWords } from './owed-reply.js';

export async function cardView(scope, kind, id) {
  const [entries, todos, known] = await Promise.all([correspondence(kind, id, scope), todosFor(scope, kind, id), knownOf({ kind, id }).catch(() => null)]);
  /* The same rule as What's next (lib/owed-reply.js); of the texts, only one a person typed answers anybody. */
  const o = owedReply(entries.map((e) => ({ how: e.kind === 'sms' && e.subject === 'Your reply' && e.state !== 'failed' ? 'text' : e.kind, dir: e.dir, at: e.at, by: e.by, note: e.text, body: e.body, subject: e.subject })));
  return { entries, todos, known, owed: o ? { say: replyWords(o), waited: waitedWords(o), how: o.how } : null };
}
