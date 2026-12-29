/**
 * A surveyor's own report (the owners, 29 Dec 2026, replacing the check of 13
 * Nov): reports are made in ChatGPT to one playbook and the surveyor who went
 * checks the finished file, so their Report done releases it: ready on the
 * customer's page (unlocked once paid in full) and the report text two minutes
 * later, as a manager's Report ready does. The newest file on the card is the
 * one that goes. A manager's Hold still stops it, and unticking takes it back.
 */
import { queryOne } from './db.js';
import { record } from './audit.js';
import { SURVEY_IN } from './survey-brands.js';

/* No report is ever marked sent or done without its file (the owner's rule, 15 Nov 2026), so every
   survey keeps its report to refer back to. Damp surveys only; null when it may go ahead. */
export const NO_FILE = 'Upload the report first: a report is only marked sent with its file saved on the card.';
export async function reportFileMissing(id) {
  const j = await queryOne(`select report_path from jobs where id = $1 and site in ${SURVEY_IN}`, [id]);
  return j && !j.report_path ? NO_FILE : null;
}

/** Marks it done and ready (on) or takes it back (off). Returns { ok, submitted }. */
export async function submitReport(scope, id, on) {
  const who = String(scope.name || 'A surveyor').trim().split(/\s+/)[0];
  const j = on
    ? await queryOne(`update jobs set report_submitted_at = case when report_ready_at is null then now() else report_submitted_at end, report_submitted_by = coalesce(report_submitted_by, $2),
        report_ready_at = coalesce(report_ready_at, now()), updated_at = now() where id = $1 and survey_sent_at is null returning site`, [id, who])
    /* Taken back: only what the surveyor released themselves (the same moment), never a report a manager made ready. */
    : await queryOne(`update jobs set report_ready_at = case when report_ready_at = report_submitted_at then null else report_ready_at end, report_submitted_at = null, report_submitted_by = null, updated_at = now()
        where id = $1 and survey_sent_at is null returning site`, [id]);
  if (j) await record({ scope, business: j.site, entity: 'job', entityId: id, action: 'report_done', after: { said: on ? `${who} checked the report: ready` : `${who} took the report back`, group: 'reports' } });
  return { ok: true, submitted: Boolean(j) && on };
}
