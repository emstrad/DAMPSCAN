/**
 * The Run sheet for the assistants (lib/run-sheet.js, the owner, 31 Dec 2026): run_sheet reads it as Scott and Tom see
 * it, and run_done lets an assistant say its own scheduled run has finished and what it did, in a line.
 */
import { read, write, fail } from './shared.js';
import { isOwner } from './brain-docs-tools.js';
import { runSheet } from '../run-sheet.js';
import { logRun } from '../run-log.js';
import { RUNS } from '../../content/run-sheet.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const OWN = RUNS.filter((r) => r.by !== 'site');
const DOT = { charvis: 'charvis', jarvis: 'jarvis' };

async function done(scope, { run, said, problem }) {
  if (!isOwner(scope)) return fail('The run sheet is for Scott, Tom and their assistants.');
  const r = OWN.find((x) => x.key === run), me = String(scope.agentName || '').toLowerCase();
  if (!r) return fail(`Yours are: ${OWN.map((x) => x.key).join(', ')}.`);
  if (DOT[r.by] && DOT[me] && r.by !== me) return fail(`That one is ${r.by === 'charvis' ? 'Charvis' : 'Jarvis'}'s.`);
  if (!String(said || problem || '').trim()) return fail('Say what it did, in a line.');
  await logRun(run, problem ? `Stopped: ${problem}` : said, { ok: !problem });
  return ok({ said: `On the run sheet: ${r.name}.` });
}

export const RUN_SHEET_TOOLS = [
  read('run_sheet', 'The run sheet', 'Everything that runs by itself, as Scott and Tom see it on Company, Run sheet: what runs, who runs it and when, whether it has run today and what it did, what is late, and what is switched on or still off. Owners only.', {},
    async (scope) => (isOwner(scope) ? ok(await runSheet()) : fail('The run sheet is for Scott, Tom and their assistants.'))),
  write('run_done', 'My scheduled run has finished', 'At the end of each of your own scheduled runs: which one, and what it did in one plain line, so Scott and Tom see it on the run sheet. problem instead when it could not finish. Counts only, never a customer.',
    { run: { type: 'string', enum: OWN.map((r) => r.key) }, said: { type: 'string', description: 'One line: "Read the board, answered 1, told Scott about 2 new enquiries."' }, problem: { type: 'string' } }, ['run'], done, { records: true })
];
