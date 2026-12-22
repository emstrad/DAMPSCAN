/**
 * Learning from outreach (W11 for outreach, the owner, 21 Dec 2026: "the experiments are done on agents and outreach
 * for surveyors", never on customer enquiries): Dot starts a test with two or more variants, outreach_sent hands out
 * each in turn, and the server counts what each led to (replied, interested or better, became a partner), so Dot
 * learns from real numbers. Also Dot's own limits: read them, pause outreach, or lower a limit; never the reverse.
 */
import { query, queryOne } from '../db.js';
import { read, write, fail } from './shared.js';
import { isOwner } from './brain-docs-tools.js';
import { readControls, setControls, AUDIENCES } from '../dot-controls.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const deny = () => fail('Outreach is for Scott, Tom and their assistants.');
const clean = (v, n) => String(v || '').trim().slice(0, n);
const POSITIVE = ['interested', 'meeting', 'partner_yes'];

async function controlsTool(scope) {
  if (!isOwner(scope)) return deny();
  const c = await readControls();
  return ok({ ...c, customerReplies: 'never limited: answer every customer as their email arrives', tip: 'You may pause outreach or lower a limit (dot_limits). Only the owners lift a pause or raise a limit, in Settings.' });
}

async function limitsTool(scope, { pause, why, caps }) {
  if (!isOwner(scope)) return deny();
  const out = await setControls({ caps, paused: pause === true ? true : undefined, why }, scope.agentName || scope.name || 'Dot', { safeOnly: true });
  if (out.error) return fail(out.error);
  return ok({ said: out.paused ? `Outreach is paused${out.pausedWhy ? `: ${out.pausedWhy}` : ''}. The owners lift it in Settings.` : 'Limits saved.', caps: out.caps, paused: out.paused });
}

async function experiment(scope, { name, audience, variants, hypothesis, stop, winner, learned }) {
  if (!isOwner(scope)) return deny();
  if (stop) {
    const was = await queryOne('select variants from outreach_experiments where id = $1 and ended_at is null', [Number(stop)]);
    if (!was) return fail('No running experiment with that id.');
    if (winner && !was.variants.includes(winner)) return fail(`The winner is one of ${was.variants.join(', ')}.`);
    const e = await queryOne(`update outreach_experiments set ended_at = now(), winner = $2, learned = $3 where id = $1 and ended_at is null returning id, name, variants`,
      [Number(stop), clean(winner, 120) || null, clean(learned, 1000) || null]);
    return ok({ said: `Stopped "${e.name}"${winner ? `: ${winner} won` : ''}. Save what you learned as a house rule (save_playbook_note) and in the brain.` });
  }
  if (!['agents', 'surveyors'].includes(audience)) return fail('Experiments are on outreach only: agents or surveyors. Customer enquiries are never experimented on.');
  const list = [...new Set((Array.isArray(variants) ? variants : []).map((v) => clean(v, 60)).filter(Boolean))];
  if (list.length < 2 || list.length > 4) return fail('Give two to four variants, each a short name for what differs ("short subject", "case study").');
  if (!clean(name, 120)) return fail('Name the experiment.');
  const busy = await queryOne('select name from outreach_experiments where audience = $1 and ended_at is null', [audience]);
  if (busy) return fail(`"${busy.name}" is still running for ${audience}: one at a time, so the numbers mean something.`);
  const r = await queryOne(`insert into outreach_experiments (name, audience, hypothesis, variants, by_name) values ($1, $2, $3, $4, $5) returning id`,
    [clean(name, 120), audience, clean(hypothesis, 500) || null, list, scope.agentName || scope.name || 'Dot']);
  return ok({ id: Number(r.id), said: `Started "${name}" for ${audience}: ${list.join(' vs ')}. Pass experiment ${r.id} to outreach_sent and use the variant it gives.` });
}

/* What each variant led to: sent, replied, interested or better, partners. Replies are counted once per address. */
async function results(scope, { experiment: id, since }) {
  if (!isOwner(scope)) return deny();
  const from = /^\d{4}-\d{2}-\d{2}$/.test(since || '') ? since : null;
  const rows = await query(`
    with sent as (select distinct on (email, coalesce(experiment_id, 0)) email, experiment_id, variant, kind, town, subject, at from outreach_events
                  where direction = 'sent' and ($1::bigint is null or experiment_id = $1) and ($2::date is null or at >= $2::date) order by email, coalesce(experiment_id, 0), at),
         back as (select email, bool_or(true) as replied, bool_or(outcome = any($3)) as good from outreach_events where direction = 'received' and coalesce(outcome, '') not in ('bounce', 'out_of_office') group by email)
    select s.experiment_id, s.variant, s.kind, s.town, count(*)::int as sent, count(b.replied)::int as replied, count(*) filter (where b.good)::int as good,
           count(*) filter (where c.status = 'partner')::int as partners
      from sent s left join back b on b.email = s.email left join outreach_contacts c on c.email = s.email
     group by grouping sets ((s.experiment_id, s.variant), (s.kind), (s.town))`, [id ? Number(id) : null, from, POSITIVE]);
  const rate = (r) => ({ sent: r.sent, replied: r.replied, interested: r.good, partners: r.partners, replyRate: r.sent ? Math.round((r.replied / r.sent) * 100) : 0 });
  const exps = await query(`select id, name, audience, hypothesis, variants, started_at, ended_at, winner, learned from outreach_experiments
      where ($1::bigint is null or id = $1) order by started_at desc limit 20`, [id ? Number(id) : null]);
  return ok({
    experiments: exps.map((e) => ({ id: Number(e.id), name: e.name, audience: e.audience, hypothesis: e.hypothesis, running: !e.ended_at, winner: e.winner, learned: e.learned,
      variants: e.variants.map((v) => ({ variant: v, ...rate(rows.find((r) => Number(r.experiment_id) === Number(e.id) && r.variant === v) || { sent: 0, replied: 0, good: 0, partners: 0 }) })) })),
    byKind: rows.filter((r) => r.kind && r.variant == null && r.town == null && r.experiment_id == null).map((r) => ({ kind: r.kind, ...rate(r) })),
    byTown: rows.filter((r) => r.town && r.kind == null && r.variant == null && r.experiment_id == null).map((r) => ({ town: r.town, ...rate(r) })),
    tip: 'Call a winner only with 30 or more sent per variant. Then stop it, keep the winner as the house way, and start the next test.'
  });
}

export const EXPERIMENT_TOOLS = [
  read('dot_controls', 'Dot\'s limits', 'Outreach emails a day per audience (agents, surveyors, other partners, firms to buy) whether outreach is paused, and whether you ask customers for reviews. Customer replies are never limited.', {}, controlsTool),
  write('dot_limits', 'Pause outreach or lower a limit', `Pause all outreach at once (pause true, with why), or lower a daily limit (${Object.keys(AUDIENCES).join(', ')}). It cannot lift a pause or raise a limit: only the owners do, in Settings. Do it yourself whenever something looks wrong.`,
    { pause: { type: 'boolean' }, why: { type: 'string' }, caps: { type: 'object', properties: Object.fromEntries(Object.keys(AUDIENCES).map((k) => [k, { type: 'integer' }])) } }, [], limitsTool, { records: true }),
  write('outreach_experiment', 'Start or stop an outreach experiment', 'Outreach only, agents or surveyors, one at a time per audience: two to four variants (a short name each for what differs). stop with the id, the winner and what you learned. Never on customer enquiries. Do it yourself.',
    { name: { type: 'string' }, audience: { type: 'string', enum: ['agents', 'surveyors'] }, variants: { type: 'array', items: { type: 'string' } }, hypothesis: { type: 'string' },
      stop: { type: 'integer' }, winner: { type: 'string' }, learned: { type: 'string' } }, [], experiment, { records: true }),
  read('outreach_results', 'What outreach led to', 'Each experiment\'s variants with sent, replied, interested or better and partners; and every send by kind and by town. Read it in the daily loop and learn from it.',
    { experiment: { type: 'integer' }, since: { type: 'string', description: 'YYYY-MM-DD' } }, results)
];
