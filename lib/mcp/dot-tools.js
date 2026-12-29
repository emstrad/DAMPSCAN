/**
 * Dot's room (the owner, 21 Dec 2026: "Dot is the ultimate. He's going to be running the whole show... if it
 * needs something extra, then it asks for it"). The operating manual lives in the code (docs/dot/manual.md) and is
 * read here, section by section, with a version that changes whenever the file does, so the assistant learns
 * what changed. ask_for_more is how it asks for a tool, access, data or a rule it lacks: kept in dot_requests,
 * one owners' to-do and one alert, answered by the owners (answer_request) and read back with my_requests.
 */
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { query, queryOne } from '../db.js';
import { read, write, fail } from './shared.js';
import { addTodo } from '../todos.js';
import { notify } from '../notify.js';
import { byName } from '../actor.js';

const MANUAL = new URL('../../docs/dot/manual.md', import.meta.url);
export const KINDS = ['tool', 'access', 'data', 'rule', 'fix', 'town', 'manual'];
export const URGENCY = ['now', 'this week', 'later'];
export const STATUSES = ['asked', 'building', 'done', 'declined'];
const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const slug = (h) => h.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The manual split at its second-level headings: the intro, then each section by slug. */
export async function manual() {
  const text = await readFile(MANUAL, 'utf8');
  const version = createHash('sha256').update(text).digest('hex').slice(0, 8);
  const parts = text.split(/^## /m);
  const sections = parts.slice(1).map((p) => {
    const title = p.slice(0, p.indexOf('\n')).trim();
    return { slug: slug(title), title, text: `## ${p.trim()}` };
  });
  return { version, intro: parts[0].trim(), sections };
}

async function dotManual(scope, { section } = {}) {
  const m = await manual();
  if (!section) {
    return ok({ version: m.version, intro: m.intro, sections: m.sections.map(({ slug: s, title }) => ({ section: s, title })),
      tip: 'Read every section at the start of a new version, then only those you need. Act on what it says.' });
  }
  const want = slug(String(section));
  const found = want === 'all' ? m.sections : m.sections.filter((s) => s.slug === want || s.slug.startsWith(want));
  if (!found.length) return fail(`No section "${section}". Sections: ${m.sections.map((s) => s.slug).join(', ')}.`);
  return ok({ version: m.version, text: found.map((s) => s.text).join('\n\n') });
}

const clean = (v, n) => String(v || '').trim().slice(0, n);

async function askForMore(scope, args) {
  const what = clean(args.what, 300);
  const why = clean(args.why, 1000);
  if (!what) return fail('Say what you need, in one sentence.');
  if (!why) return fail('Say why: the business reason and what it blocked.');
  const kind = KINDS.includes(args.kind) ? args.kind : 'tool';
  const urgency = URGENCY.includes(args.urgency) ? args.urgency : 'this week';
  const same = await queryOne(`select id from dot_requests where lower(what) = lower($1) and status in ('asked', 'building')`, [what]);
  if (same) return ok({ id: Number(same.id), said: `Already asked (request ${same.id}); it is on the list.` });
  const row = await queryOne(
    `insert into dot_requests (asked_by, kind, what, why, example, urgency) values ($1, $2, $3, $4, $5, $6) returning id`,
    [byName(scope, 'Dot'), kind, what, why, clean(args.example, 600) || null, urgency]);
  const id = Number(row.id);
  const todo = await addTodo(scope, { text: `Dot asks (${urgency}): ${what}. Why: ${why}`.slice(0, 1000), forOwners: true, source: 'assistant' });
  if (todo && todo.todo) await query('update dot_requests set todo_id = $2 where id = $1', [id, todo.todo.id]);
  await notify({ kind: 'dot_request', ref: id, title: 'Dot asks for more', message: what, priority: urgency === 'now' ? 4 : 3, path: '/todo.html' }).catch(() => {});
  return ok({ id, said: `Asked (request ${id}). Scott and Tom have it as a to-do. Carry on with the nearest thing you can do.` });
}

async function myRequests(scope, { status } = {}) {
  const rows = await query(
    `select id, created_at, kind, what, why, urgency, status, answer, answered_at, answered_by from dot_requests
      where ($1::text is null or status = $1) order by case status when 'asked' then 0 when 'building' then 1 else 2 end, created_at desc limit 100`,
    [STATUSES.includes(status) ? status : null]);
  return ok({ requests: rows.map((r) => ({ id: Number(r.id), at: r.created_at, kind: r.kind, what: r.what, why: r.why, urgency: r.urgency,
    status: r.status, answer: r.answer, answeredAt: r.answered_at, answeredBy: r.answered_by })) });
}

async function answerRequest(scope, { id, status, answer }) {
  if (!scope.isAdmin) return fail('Only the owners answer requests.');
  if (!STATUSES.includes(status) || status === 'asked') return fail('status is building, done or declined.');
  const row = await queryOne(
    `update dot_requests set status = $2, answer = $3, answered_at = now(), answered_by = $4 where id = $1 returning id, todo_id`,
    [Number(id), status, clean(answer, 1000) || null, scope.name || 'Owners']);
  if (!row) return fail('No request with that id.');
  if (status !== 'building' && row.todo_id) await query('update todos set done_at = coalesce(done_at, now()) where id = $1', [row.todo_id]);
  return ok({ said: `Request ${row.id} is ${status}.` });
}

const PROPS = {
  what: { type: 'string', description: 'What you need, one sentence.' },
  why: { type: 'string', description: 'The business reason and what it blocked.' },
  example: { type: 'string', description: 'The case it came up in: first name and postcode district only.' },
  kind: { type: 'string', enum: KINDS },
  urgency: { type: 'string', enum: URGENCY }
};

export const DOT_TOOLS = [
  read('dot_manual', 'Dot\'s operating manual', 'Your operating manual: who you are, what you may do without asking, the daily rhythm, reports, money, recruiting, opening a town, the rollout plan, the build list, how to ask for more and how to report. No section gives the version and the contents; section "all" gives everything. Read it at the start of each session and whenever the version changes.',
    { section: { type: 'string' } }, dotManual),
  write('ask_for_more', 'Ask for more', 'When a tool, access, data or rule you need does not exist, or a rule slows the business, ask for it here: it goes to Scott and Tom as a to-do and an alert and onto the build list. Do it without asking first, then carry on with the nearest thing you can do.',
    PROPS, ['what', 'why'], askForMore, { records: true }),
  read('my_requests', 'What I have asked for', 'Every request you made with ask_for_more, open first: asked, building, done or declined, with the owners\' answer. Check each Monday; when one is done, read what_can_you_do and the manual again.',
    { status: { type: 'string', enum: STATUSES } }, myRequests),
  write('answer_request', 'Answer a request from Dot', 'Owners only: mark a request building, done or declined, with the answer Dot reads back.',
    { id: { type: 'integer' }, status: { type: 'string', enum: STATUSES }, answer: { type: 'string' } }, ['id', 'status'], answerRequest)
];
