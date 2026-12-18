/**
 * Send a text again from the Texts page (the owner, 18 Dec 2026: a text
 * stopped, or one that went, could be seen but never sent again). A person
 * chose it, so it goes as a fresh waiting text with its words fixed as they
 * read now: two minutes to change or stop it on Waiting, never at night, and
 * past the checks that stopped the first (the agent's own number still never
 * gets it). The original stays as it was in the history.
 */
import { queryOne } from './db.js';
import { wordsFor, STAFF_DELAY_MS } from './texts.js';

const digits = (v) => String(v || '').replace(/\D/g, '').replace(/^44/, '0');

/** One text with its words (as it went, or as it would go now) and where it went. */
export async function textDetail(id, sites) {
  const row = await queryOne('select * from sms_outbox where id = $1 and site = any($2::text[])', [Number(id) || 0, sites]);
  if (!row) return null;
  const words = row.body || await wordsFor(row).catch(() => '');
  return { id: Number(row.id), words, to: row.to_phone || null, createdAt: row.created_at, again: Boolean(row.payload && row.payload.again),
    canAgain: !['waiting', 'sending'].includes(row.status) && Boolean(words) };
}

/** Queues a copy of one text to go again in two minutes. */
export async function queueAgain(id, sites, by) {
  const row = await queryOne('select * from sms_outbox where id = $1 and site = any($2::text[])', [Number(id) || 0, sites]);
  if (!row) return { ok: false, error: 'not_found' };
  if (['waiting', 'sending'].includes(row.status)) return { ok: false, error: 'still_waiting' };
  const words = (row.body || await wordsFor(row).catch(() => '') || '').trim();
  if (!words) return { ok: false, error: 'no_words' };
  const payload = { ...(row.payload || {}), again: true, from: Number(row.id) };
  const out = await queryOne(`insert into sms_outbox (site, job_id, lead_id, kind, dedupe, send_after, created_by, payload, body)
      values ($1, $2, $3, $4, $5, now() + make_interval(secs => $6), $7, $8, $9) returning id`,
    [row.site, row.job_id, row.lead_id, row.kind, `again ${row.id} ${Date.now()}`, Math.round(STAFF_DELAY_MS / 1000), by, JSON.stringify(payload), words]);
  return { ok: true, id: Number(out.id) };
}

/** Who a text sent again goes to: the customer's number now, never the estate agent's. */
export async function againPhone(row, j) {
  if (j) {
    if (j.agent_phone && digits(j.agent_phone) === digits(j.phone)) return { skip: 'That number is the estate agent\'s: texts go only to the customer.' };
    return { phone: j.phone };
  }
  const l = row.lead_id ? await queryOne('select phone from leads where id = $1', [row.lead_id]) : null;
  return l ? { phone: l.phone } : { skip: 'The enquiry is gone.' };
}

