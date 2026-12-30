/**
 * New builds without refreshing the connector (the owner, 30 Dec 2026). ChatGPT keeps the tool list it had when the
 * connector was last refreshed, so a tool added since cannot be called. Two tools that never change reach every
 * other by name: look runs any read, do runs any change. Each is handed on as if it had been called itself
 * (lib/routes/admin/mcp.js), so who may use it, whose customer it is, the history and the failed list are the same;
 * nothing is allowed here that is not allowed there. A tool ChatGPT must stop and ask about (a delete) is never run
 * this way, so its own warning is never skipped. my_setup names what is new or changed in the last 60 days.
 */
import { createHash } from 'node:crypto';
import { query, queryOne } from '../db.js';
import { toolAllowed } from '../work-only.js';
import { read, write } from './shared.js';

const DAYS = 60;
const all = async () => (await import('./tools.js')).TOOLS;
const changes = (t) => t.annotations.readOnlyHint === false;
const kind = (t) => (changes(t) ? 'do' : 'look');
const words = (v) => String(v || '').toLowerCase();
const card = (t) => ({ name: t.name, use: kind(t), title: t.title, what: t.description, arguments: t.inputSchema.properties, required: t.inputSchema.required || [] });
const no = (error, more = {}) => ({ error: { ok: false, code: 'bad_call', error, ...more } });

/** ChatGPT checks a tool's own arguments against its form; here nobody has, so the form is checked before it runs. */
export function badArgs(tool, args) {
  const { properties = {}, required = [] } = tool.inputSchema;
  const missing = (required || []).filter((k) => args[k] === undefined || args[k] === null || args[k] === '');
  if (missing.length) return `${tool.name} needs ${missing.join(' and ')}.`;
  for (const [k, v] of Object.entries(args)) {
    const p = properties[k];
    if (!p) return `${tool.name} has no "${k}". It takes: ${Object.keys(properties).join(', ') || 'nothing'}.`;
    if (v === null || v === undefined) continue;
    const is = Array.isArray(v) ? 'array' : typeof v;
    const fine = !p.type || p.type === is || (p.type === 'integer' && Number.isInteger(v)) || (is === 'string' && p.type === 'integer' && /^\d+$/.test(v)) || (is === 'number' && p.type === 'string');
    if (!fine) return `${k} should be ${p.type === 'array' ? 'a list' : p.type}.`;
    if (p.enum && !p.enum.includes(v)) return `${k} is one of: ${p.enum.join(', ')}.`;
  }
  return null;
}

/** look or do turned into the tool it names: { name, arguments }, or { error }. Anything else is left alone. */
export async function handOn(scope, params) {
  const through = params.name;
  if (through !== 'look' && through !== 'do') return null;
  const asked = params.arguments || {}, name = words(asked.tool).trim();
  if (through === 'look' && (!name || asked.form === true)) return null;
  const tool = (await all()).find((t) => t.name === name);
  if (!tool || !toolAllowed(scope, tool)) return no(`There is no tool called "${asked.tool || ''}" for you. look with find gives the ones there are.`);
  if (name === 'look' || name === 'do') return no(`Give the name of another tool, not ${name}.`);
  if (tool.annotations.destructiveHint) return no(`${name} deletes for good, so it is only ever called by its own name.`);
  if (kind(tool) !== through) return no(changes(tool) ? `${name} changes something: use do.` : `${name} only reads: use look.`);
  let args = asked.arguments || {};
  if (typeof args === 'string') { try { args = JSON.parse(args); } catch { args = null; } }
  if (!args || typeof args !== 'object' || Array.isArray(args)) return no('arguments is an object of names and values.', { form: card(tool) });
  const bad = badArgs(tool, args);
  return bad ? no(`${bad} Nothing was run.`, { form: card(tool) }) : { name, arguments: args };
}

async function look(scope, { tool: name, find }) {
  const mine = (await all()).filter((t) => toolAllowed(scope, t) && !['look', 'do'].includes(t.name));
  if (name) {
    const t = mine.find((x) => x.name === words(name).trim());
    return t ? { status: 200, data: { ok: true, form: card(t) } } : { status: 404, data: { ok: false, error: `There is no tool called "${name}" for you.` } };
  }
  const want = words(find).split(/\s+/).filter(Boolean);
  const hit = want.length ? mine.filter((t) => want.every((w) => words(`${t.name} ${t.title} ${t.description}`).includes(w))) : mine;
  return { status: 200, data: { ok: true, tools: hit.map((t) => (want.length && hit.length <= 8 ? card(t) : { name: t.name, use: kind(t), title: t.title })),
    tip: 'Call one with look or do: tool is its name, arguments its form. look with tool and form true gives one tool\'s form.' } };
}

/** What is new or changed lately, for my_setup: a tool is noted the first time it is seen, and again when its form changes. */
export async function newTools(scope) {
  const tools = await all(), hash = (t) => createHash('sha256').update(JSON.stringify([t.description, t.inputSchema])).digest('hex').slice(0, 12);
  /* The first time ever, everything is old news. */
  const started = await queryOne('select 1 as x from tool_forms limit 1');
  await query(`insert into tool_forms (name, form, at) select n, f, case when $3 then now() else 'epoch'::timestamptz end from unnest($1::text[], $2::text[]) as x(n, f)
      on conflict (name) do update set form = excluded.form, at = now() where tool_forms.form <> excluded.form`, [tools.map((t) => t.name), tools.map(hash), Boolean(started)]);
  const rows = await query('select name, at from tool_forms where at > now() - make_interval(days => $1) order by at desc', [DAYS]);
  return rows.map((r) => [tools.find((t) => t.name === r.name), r.at]).filter(([t]) => t && toolAllowed(scope, t) && !['look', 'do'].includes(t.name))
    .map(([t, at]) => ({ name: t.name, use: kind(t), title: t.title, since: at }));
}

const ARGS = { type: 'object', additionalProperties: true, description: 'What the tool takes, by name, as its form says.' };
const TOOL = { type: 'string', description: 'The tool\'s name.' };
const run = write('do', 'Make any change', 'Runs any change this connector has by its name, including ones added since you were last refreshed. Use it for a tool you cannot see in your own list; for one you can, call that. The same rules hold as for the tool itself: ask first unless its own words or dot_manual say otherwise. If you do not know its form, look with tool and form true first.',
  { tool: TOOL, arguments: ARGS }, ['tool'], async () => ({ status: 400, data: { ok: false, error: 'Give the tool to run.' } }));
export const ANY_TOOLS = [
  read('look', 'Look with any tool', 'Runs any read this connector has by its name, including ones added since you were last refreshed (tool, arguments). With find instead, lists the tools that match a few words; with nothing, every tool; with tool and form true, what one tool takes. my_setup names what is new.',
    { tool: TOOL, arguments: ARGS, find: { type: 'string', description: 'A few words of what you want to do.' }, form: { type: 'boolean', description: 'true gives the tool\'s form without running it.' } }, look),
  run
];
