/**
 * save_findings: the findings ChatGPT read in the report the person brought it,
 * saved beside the report as data (lib/findings.js; the owner, 8 Dec 2026, a Lab
 * trial). Read back first and saved only on the person's yes, as every change
 * here; refused while the Lab switch is off. Damp surveys only, and a work-level
 * surveyor only for the surveys they do, as with attach_report.
 */
import { record } from '../audit.js';
import { ownJobs } from '../figures.js';
import { saveFindings, CAUSES } from '../findings.js';
import { checkAreas } from '../area-findings.js';
import { write, fail, notFound, jobInScope, canManage, ID } from './shared.js';
import { SURVEY_SITES } from '../survey-brands.js';

async function save(scope, { id, main_cause, summary, rooms }) {
  const found = await jobInScope(scope, id);
  if (!found) return notFound();
  const j = found.job;
  if (!SURVEY_SITES.includes(j.site)) return fail('Findings are for damp surveys.');
  if (!canManage(scope, j.site) && !(await ownJobs(scope)).has(Number(j.id))) return fail('That survey is somebody else\'s.');
  const out = await saveFindings(Number(j.id), { main_cause, summary, rooms }, scope.name || scope.personName);
  if (out.error) return fail(out.error);
  /* An area that now has three surveys tells the owners at once, not at the next hourly run. */
  await checkAreas().catch(() => 0);
  await record({ scope, business: j.site, entity: 'job', entityId: j.id, action: 'findings', before: { mainCause: (j.findings && j.findings.mainCause) || null }, after: { mainCause: out.findings.mainCause, rooms: out.findings.rooms.length } });
  return { status: 200, data: { ok: true, said: `Findings saved on ${j.customer_name || 'the survey'}: ${out.findings.mainCause}, ${out.findings.rooms.length} room${out.findings.rooms.length === 1 ? '' : 's'}.`, findings: out.findings } };
}

const ROOM = { type: 'object', additionalProperties: false, properties: {
  name: { type: 'string', description: 'The room, as the report names it, e.g. "Kitchen" or "Rear bedroom".' },
  floor: { type: 'string', description: 'e.g. Basement, Ground, First, Second, Loft.' },
  reading_pct: { type: 'number', description: 'The highest moisture reading in that room, in %, as the report gives it.' },
  finding: { type: 'string', description: 'What was found there, in plain words, one sentence.' },
  fix: { type: 'string', description: 'What the report says to do about it, one sentence.' },
  cost_band: { type: 'string', description: 'The report\'s rough cost for the fix, if it gives one, e.g. "£300 to £600".' }
}, required: ['name'] };

export const FINDINGS_TOOLS = [
  write('save_findings', 'Save the report\'s findings',
    'A Lab trial (works only while the owners have it switched on in the Lab). Right after attach_report, read the report the person brought and pull out its findings: the main cause (' + CAUSES.join(', ') + '), a one-line summary, and each room the report covers with its floor, highest reading, what was found, the fix and any cost band. Only what the report says; leave out anything it does not. Read them back as a short list for the person to correct.',
    { id: ID, main_cause: { type: 'string', enum: CAUSES }, summary: { type: 'string', description: 'The report\'s conclusion in one line.' }, rooms: { type: 'array', items: ROOM } },
    ['id', 'main_cause'], save, { idempotent: true })
];
