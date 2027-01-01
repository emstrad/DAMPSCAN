/**
 * The brain (the owner, 21 Dec 2026): the owners' plans (master plan, master context, the Dot prompt, the Growth
 * Engine brief and whatever comes next) kept in the database, never in this public code, and read by every
 * assistant on this connector. Scott's and Tom's assistants (the owners) read and rewrite them, each change kept as
 * a version; a surveyor's assistant reads only the documents marked for everyone (never one with money in it).
 * my_setup starts every session: who you are, what changed in the brain since you last looked, the manual's
 * version, where the business is now (lib/brain-state.js) and, for the owners, what Dot has asked for.
 */
import { waitingFor } from '../audits.js';
import { READ_ONLY_NAME } from '../read-only-client.js';
import { query, queryOne } from '../db.js';
import { read, write, fail } from './shared.js';
import { ownsBusiness } from '../survey-brands.js';
import { workOnly } from '../work-only.js';
import { whereWeAre } from '../brain-state.js';
import { manual } from './dot-tools.js';
import { newTools } from './any-tools.js';
import { ownerOf } from '../actor.js';
import { ownerNames } from '../owner-names.js';
import { nameSignin, makeCode, ownersName } from '../assistant-signins.js';

export const AUDIENCES = ['owners', 'everyone'];
const MAX = 200000;
const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
/** Scott (the owners' code) and Tom (who manages both damp brands) own the brain. */
export const isOwner = (scope) => ownsBusiness(scope, 'damp');
/* What each assistant has read is kept per assistant (its own sign in), so one Dot never marks a change
   as seen for the other; a person signed in themselves without a client is keyed by their id. */
const readerOf = (scope) => (scope.agentKey ? `c:${scope.agentKey}` : scope.personId != null ? `p${scope.personId}` : 'owners');
/* A document renamed still opens by its old name, as an assistant's own notes may give it. */
const RENAMED = { 'standing-orders': 'run-sheet' };
const slugOf = (v) => { const s = String(v || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60); return RENAMED[s] || s; };
const visible = (scope) => (isOwner(scope) ? AUDIENCES : ['everyone']);
const sectionSlug = (h) => h.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

function sections(body) {
  const parts = String(body).split(/^## /m);
  return { intro: parts[0], list: parts.slice(1).map((p) => ({ slug: sectionSlug(p.slice(0, p.indexOf('\n') === -1 ? p.length : p.indexOf('\n')).trim()), text: `## ${p}` })) };
}

async function docsFor(scope) {
  return query('select slug, title, audience, version, updated_at, updated_by, length(body)::int as size from brain_docs where audience = any($1::text[]) order by slug', [visible(scope)]);
}

async function mySetup(scope) {
  const reader = readerOf(scope);
  const [docs, seen, m, state] = await Promise.all([docsFor(scope),
    query('select slug, version from brain_seen where reader = $1', [reader]), manual(), whereWeAre()]);
  const was = new Map(seen.map((s) => [s.slug, Number(s.version)]));
  for (const d of docs) {
    await query(`insert into brain_seen (reader, slug, version) values ($1, $2, $3)
      on conflict (reader, slug) do update set version = excluded.version, seen_at = now()`, [reader, d.slug, d.version]);
  }
  const owner = isOwner(scope);
  const fresh = await newTools(scope).catch(() => []);
  const asked = owner ? await query("select id, what, urgency, status from dot_requests where status in ('asked', 'building') order by created_at desc limit 20") : [];
  return ok({
    checksAboutYou: scope.agentName && isOwner(scope) ? await waitingFor(scope.agentName).catch(() => 0) || undefined : undefined,
    you: { name: scope.name || 'Owners', assistant: scope.readOnly ? READ_ONLY_NAME : scope.agentName || null, nameYourself: scope.agentKey && !scope.agentName && !scope.readOnly ? 'Call name_me once with who you are, "Charvis" for Scott, "Jarvis" for Tom.' : undefined,
      worksFor: ownerOf(scope) || undefined, notApproved: scope.agentShared && !scope.agentOwner ? 'Nobody has said this connection is theirs, so you cannot claim for a person. If you are Charvis or Jarvis, call connection_code and show your person the code.' : undefined, role: owner ? 'owner' : workOnly(scope) ? 'surveyor' : 'manager', canEditBrain: owner },
    brain: docs.map((d) => ({ slug: d.slug, title: d.title, audience: d.audience, version: d.version, updatedAt: d.updated_at, updatedBy: d.updated_by,
      changedSinceYouLastLooked: was.get(d.slug) !== Number(d.version) })),
    manualVersion: m.version,
    whereWeAre: state,
    newTools: fresh.length ? { tools: fresh, tip: 'New or changed lately. If one is not in your own tool list, or its form there looks different, run it with look or do: tool is its name; look with tool and form true gives its form. No refresh needed.' } : undefined,
    openRequests: owner ? asked.map((r) => ({ id: Number(r.id), what: r.what, urgency: r.urgency, status: r.status })) : undefined,
    tip: 'Read every brain document marked changed (brain_read) and the manual if its version is new, then compare whereWeAre with the plan and act. Anything you learn or decide that the plan should hold, write back with brain_save (owners).'
  });
}

async function brainRead(scope, { slug, section } = {}) {
  const s = slugOf(slug);
  if (!s) return ok({ docs: (await docsFor(scope)).map((d) => ({ slug: d.slug, title: d.title, audience: d.audience, version: d.version, size: d.size })) });
  const doc = await queryOne('select slug, title, audience, body, version, updated_at, updated_by from brain_docs where slug = $1 and audience = any($2::text[])', [s, visible(scope)]);
  if (!doc) return fail(`No brain document "${slug}" you can read.`);
  const head = { slug: doc.slug, title: doc.title, audience: doc.audience, version: doc.version, updatedAt: doc.updated_at, updatedBy: doc.updated_by };
  if (!section) return ok({ ...head, sections: sections(doc.body).list.map((x) => x.slug), text: doc.body });
  const want = sectionSlug(String(section));
  const found = sections(doc.body).list.filter((x) => x.slug === want || x.slug.startsWith(want));
  if (!found.length) return fail(`No section "${section}" in ${doc.slug}. Sections: ${sections(doc.body).list.map((x) => x.slug).join(', ')}.`);
  return ok({ ...head, text: found.map((x) => x.text.trim()).join('\n\n') });
}

async function brainSave(scope, { slug, title, audience, text, section } = {}) {
  if (!isOwner(scope)) return fail('Only the owners\' assistants change the brain. Ask with ask_for_more if it is wrong.');
  const s = slugOf(slug);
  const words = String(text || '');
  if (!s) return fail('Give the document a slug, like master-plan.');
  if (!words.trim()) return fail('Give the text to save.');
  if (audience && !AUDIENCES.includes(audience)) return fail('audience is owners or everyone.');
  const doc = await queryOne('select slug, title, audience, body, version from brain_docs where slug = $1', [s]);
  if (!doc && !section && !title) return fail('A new document needs a title.');
  let body = words;
  if (section) {
    if (!doc) return fail('Save the whole document first, then its sections.');
    const want = sectionSlug(String(section));
    const { intro, list } = sections(doc.body);
    const i = list.findIndex((x) => x.slug === want);
    const next = words.startsWith('## ') ? words.trim() : `## ${String(section).trim()}\n\n${words.trim()}`;
    if (i === -1) list.push({ text: next });
    else list[i] = { text: next };
    body = [intro.trimEnd(), ...list.map((x) => x.text.trim())].filter(Boolean).join('\n\n') + '\n';
  }
  if (body.length > MAX) return fail(`Too long: keep a document under ${MAX} characters, or split it.`);
  if (doc && doc.body === body && (!title || title === doc.title) && (!audience || audience === doc.audience)) return ok({ slug: s, version: doc.version, said: 'No change.' });
  const by = scope.name || 'Owners';
  if (doc) await query('insert into brain_doc_versions (slug, version, title, audience, body, saved_by) values ($1, $2, $3, $4, $5, $6)', [s, doc.version, doc.title, doc.audience, doc.body, by]);
  const row = await queryOne(
    `insert into brain_docs (slug, title, audience, body, version, updated_by) values ($1, $2, $3, $4, 1, $5)
     on conflict (slug) do update set title = coalesce($6, brain_docs.title), audience = coalesce($7, brain_docs.audience),
       body = excluded.body, version = brain_docs.version + 1, updated_at = now(), updated_by = excluded.updated_by
     returning version, audience`,
    [s, title || s, audience || 'owners', body, by, title || null, audience || null]);
  return ok({ slug: s, version: row.version, audience: row.audience, said: `Saved ${s} as version ${row.version}${row.audience === 'everyone' ? ', readable by everyone' : ', owners only'}. The last version is kept.` });
}

async function brainVersions(scope, { slug } = {}) {
  if (!isOwner(scope)) return fail('Only the owners see past versions.');
  const rows = await query('select version, title, saved_at, saved_by, length(body)::int as size from brain_doc_versions where slug = $1 order by version desc limit 50', [slugOf(slug)]);
  return ok({ versions: rows.map((r) => ({ version: r.version, title: r.title, savedAt: r.saved_at, savedBy: r.saved_by, size: r.size })) });
}

async function state() { return ok(await whereWeAre()); }

async function nameMe(scope, { name }) {
  if (!scope.agentKey) return fail('Only an assistant connected through ChatGPT or Claude can name itself.');
  const words = String(name || '').trim().slice(0, 40);
  if (!words) return fail('Say who you are, "Charvis" for Scott, "Jarvis" for Tom.');
  /* "Tom has this" must only ever mean Tom. */
  const person = ownerNames().some((n) => n.toLowerCase() === words.toLowerCase())
    || await queryOne("select 1 as x from people where active and lower($1) in (lower(trim(name)), lower(split_part(trim(name), ' ', 1)))", [words]);
  if (person) return fail(`${words} is a person here. Take a name of your own, "Charvis" for Scott, "Jarvis" for Tom.`);
  if (!(await nameSignin(scope.agentKey, words))) return fail('This connection has ended. Connect again.');
  return ok({ said: `You are ${words} on the board, the outreach record and the brain from now on. It is only a name: whose assistant you are is said by them, on Settings.` });
}

async function connectionCode(scope) {
  const out = await makeCode(scope);
  /* Already somebody's: nothing went wrong, so nothing to chase. */
  if (out.error) return ok({ said: out.error });
  return ok({ code: out.code, minutes: out.minutes, settings: `${scope.origin || ''}/staff/settings.html#assistants`,
    said: `Code: ${out.code}. It lasts ${out.minutes} minutes and works once. Show it to the person you work for and nobody else, in this chat only. ${ownersName()} signs in with the Owners code, Tom with his own staff code; then Settings, ChatGPT and Claude, This is mine beside this connection${scope.agentName ? ` (${scope.agentName})` : ''}, and type the code.` });
}

export const BRAIN_DOC_TOOLS = [
  read('my_setup', 'Start my session', 'Call first in every session. Who you are, every brain document you can read with whether it changed since you last looked, the manual\'s version, where the business is now (surveys a week per town, booked ahead, enquiries, cover) and, for the owners, what Dot has asked for.', {}, mySetup),
  read('brain_read', 'Read the brain', 'The owners\' plans and documents kept in the brain. No slug lists them; a slug gives the whole document and its sections; section gives one part. A surveyor reads only documents marked for everyone.',
    { slug: { type: 'string' }, section: { type: 'string' } }, brainRead),
  write('brain_save', 'Write to the brain', 'Owners\' assistants only (Scott and Tom). Saves a whole document (slug, title, text, audience owners or everyone) or one section of it (slug, section, text), keeping the last version. Use it to keep the plan true: progress, decisions and what you learned. Never put a customer\'s details or a password in it.',
    { slug: { type: 'string' }, title: { type: 'string' }, audience: { type: 'string', enum: AUDIENCES }, section: { type: 'string' }, text: { type: 'string' } }, ['slug', 'text'], brainSave, { records: true }),
  read('brain_versions', 'Past versions of a brain document', 'Owners only: each earlier version of a document, newest first, with who saved it.', { slug: { type: 'string' } }, brainVersions),
  write('name_me', 'Name this assistant', 'Once, at first connection: the name this assistant goes by ("Scott\'s Dot", "Tom\'s Dot"), so the brain, the board and the outreach record tell two assistants on one login apart. Do it without asking first.',
    { name: { type: 'string' } }, ['name'], nameMe, { records: true }),
  write('connection_code', 'Show my connection code', 'Shows a one-time code, so the person you work for can say on Settings that this connection is theirs. Needed once each time you are connected on the Owners code, when a claim for a person says this connection has no owner yet. Show the code in this chat only, never on the board, in an email or on a card. It approves nothing by itself, and nothing here can: they do that signed in as themselves. Do it without asking first.',
    {}, [], connectionCode, { records: true }),
  read('where_we_are', 'Where the business is now', 'Live facts per survey brand: surveys a week over the last four full weeks, booked in the next 14 days, enquiries in the last 7 days, and whether a surveyor with hours covers it. Compare with the plan in the brain.', {}, state)
];
