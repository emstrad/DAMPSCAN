/**
 * A survey we suggested stays on an enquiry only while what was found still gives it (the owner, 1 Jan 2027: a £215
 * suggestion stayed on the card, and on their booking page, after the report was read again and the rules went back to
 * asking). Looked at whenever something is read or put right, and hourly for the rest. What they picked online
 * themselves is theirs and is never touched; neither is a suggestion while a new file is still waiting to be read.
 */
import { query, queryOne } from './db.js';
import { customerFile, sidesOf } from './customer-file.js';
import { surveySaid } from './survey-rules.js';
import { logContact } from './scheduling.js';

/** Whether what was found still gives this suggestion. */
export function stillHolds(choice, decided) {
  if (decided.state === 'wait') return true;
  const s = decided.survey;
  return Boolean(s && decided.state !== 'ask' && (choice.service === 'timber' ? 'timber' : 'damp') === s.service && choice.size === s.size);
}

/** Takes an out of date suggestion off the card, with a line in their history. Returns true when it did. */
export async function settleSuggestion(card) {
  const { leadId, jobId } = await sidesOf(card);
  if (!leadId || jobId) return false;
  const l = await queryOne('select survey_choice from leads where id = $1', [leadId]), c = l && (typeof l.survey_choice === 'string' ? JSON.parse(l.survey_choice) : l.survey_choice);
  if (!c || !c.suggested) return false;
  const file = await customerFile({ kind: 'lead', id: leadId });
  if (!file.started || stillHolds(c, file.decided)) return false;
  /* Only if it is still the same suggestion: they may have picked their own this moment. */
  const off = await queryOne("update leads set survey_choice = null where id = $1 and survey_choice->>'suggested' = 'true' and survey_choice->>'key' is not distinct from $2 returning id", [leadId, c.key || null]);
  if (!off) return false;
  await logContact('lead', leadId, { at: new Date().toISOString(), by: 'Survey rules', how: 'note', note: `Took off the suggested ${c.name || 'survey'}${c.price ? ` (£${c.price})` : ''}: what was found no longer gives it. ${surveySaid(file.decided)}` }, { moveOn: false });
  return true;
}

/** Every open enquiry with a suggestion on it, for the hourly run. */
export async function settleSuggestions() {
  const rows = await query("select id from leads where survey_choice->>'suggested' = 'true' and closed_at is null and merged_into is null and not exists (select 1 from jobs j where j.lead_id = leads.id) order by id desc limit 200");
  let off = 0;
  for (const r of rows) if (await settleSuggestion({ kind: 'lead', id: Number(r.id) }).catch((e) => { console.warn('suggestion not checked:', e.message); return false; })) off += 1;
  return off;
}
