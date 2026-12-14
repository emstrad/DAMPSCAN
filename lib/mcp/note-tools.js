/**
 * Notes from Scott to the team (the owner, 14 Dec 2026), read only by the
 * person's own assistant: never on a page, a staff screen, an email, a text
 * or an export, and one person's notes never reach another's connector,
 * managers included. Only this connector reads owner_notes.
 */
import { query, queryOne } from '../db.js';
import { read, write, fail } from './shared.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
/* The owners' code is Scott; a person's own login never adds or removes notes. */
const isOwners = (scope) => Boolean(scope && scope.isAdmin && !scope.personId);
/* Tools whose answer carries the signed-in person's notes, so the assistant says them first. */
export const NOTE_CARRIERS = new Set(['whoami', 'catch_up', 'whats_next', 'brief_me', 'what_needs_doing']);

/** The signed-in person's notes (theirs and everyone's), newest first, without the answered or snoozed ones. */
export async function notesFor(scope) {
  const rows = await query(
    `select id, text, created_at from owner_notes
      where dismissed_at is null and (snoozed_until is null or snoozed_until <= now())
        and (for_person_id is null or for_person_id = $1)
      order by created_at desc, id desc limit 10`, [scope.personId || null]);
  return rows.map((r) => ({ id: Number(r.id), text: r.text, at: r.created_at }));
}

async function dismiss(scope, { id, answer }) {
  if (!['yes', 'no', 'later'].includes(answer)) return fail('answer is yes, no or later.');
  const row = await queryOne('select id, for_person_id from owner_notes where id = $1 and dismissed_at is null', [Number(id)]);
  /* Only a note shown to this person can be answered by them. */
  if (!row || (row.for_person_id != null && Number(row.for_person_id) !== Number(scope.personId))) return fail('No note with that id for you.');
  if (answer === 'later') await query(`update owner_notes set snoozed_until = now() + interval '24 hours' where id = $1`, [row.id]);
  else await query('update owner_notes set dismissed_at = now(), dismissed_answer = $2, dismissed_by = $3 where id = $1', [row.id, answer, scope.name || null]);
  return ok({ said: answer === 'later' ? 'Hidden for 24 hours, then it shows once more.' : 'Noted, and it will not come up again.' });
}

async function add(scope, { for_person: who, text }) {
  if (!isOwners(scope)) return fail('Only Scott adds notes.');
  const words = String(text || '').trim();
  if (!words) return fail('Say what the note says.');
  let personId = null;
  if (who && !/^(everyone|all)$/i.test(String(who).trim())) {
    const p = await queryOne('select id, name from people where lower(name) = lower($1) and active is not false', [String(who).trim()]);
    if (!p) return fail(`Nobody called ${who}.`);
    personId = Number(p.id);
  }
  const row = await queryOne('insert into owner_notes (for_person_id, text, created_by) values ($1, $2, $3) returning id', [personId, words.slice(0, 4000), scope.name || 'Scott']);
  return ok({ id: Number(row.id), said: `Note saved for ${personId ? who : 'everyone'}. Their assistant tells them next time.` });
}

async function remove(scope, { id }) {
  if (!isOwners(scope)) return fail('Only Scott removes notes.');
  const rows = await query('delete from owner_notes where id = $1 returning id', [Number(id)]);
  return rows.length ? ok({ said: 'Note removed.' }) : fail('No note with that id.');
}

async function list(scope) {
  if (!isOwners(scope)) return ok({ notes: await notesFor(scope) });
  const rows = await query(`select n.id, n.text, n.created_at, n.dismissed_at, n.dismissed_answer, p.name as for_name
    from owner_notes n left join people p on p.id = n.for_person_id order by n.created_at desc limit 50`);
  return ok({ notes: rows.map((r) => ({ id: Number(r.id), for: r.for_name || 'everyone', text: r.text, at: r.created_at, answered: r.dismissed_answer || null })) });
}

export const NOTE_TOOLS = [
  write('dismiss_note', 'Answer a note from Scott', 'After telling the person a note from notes_from_scott word for word and offering what it suggests: yes or no hides it for good, later hides it for 24 hours.',
    { id: { type: 'integer' }, answer: { type: 'string', enum: ['yes', 'no', 'later'] } }, ['id', 'answer'], dismiss, { records: true }),
  write('add_owner_note', 'Leave a note for someone', 'Scott only (the owners\' code): a note read out by that person\'s own assistant next time, never shown on any screen. for_person is a first name, or everyone.',
    { for_person: { type: 'string' }, text: { type: 'string' } }, ['text'], add),
  write('remove_owner_note', 'Remove a note', 'Scott only: takes a note away before it is read.', { id: { type: 'integer' } }, ['id'], remove),
  read('scotts_notes', 'Notes from Scott', 'Scott sees every note and its answer; anyone else sees their own notes still to answer.', {}, list)
];
