/**
 * Every change says back whose card it changed, each field before and after
 * (the owner, 14 Dec 2026: "I'd have spotted Joel straight away"). The card
 * is read before the tool runs and again after; a failed change that still
 * moved something says so, rather than "did not go through".
 */
import { query } from '../db.js';

const JOB_KEYS = ['id', 'job', 'job_id', 'client_job_id'];
/* Stamps and working that change with everything, not what the person asked for. */
const QUIET = new Set(['updated_at', 'sched_log', 'stage_at', 'surveyor_told', 'shares', 'pay_scott_pence', 'pay_tom_pence', 'pay_ben_pence',
  'payout_frozen_at', 'portal_token', 'portal_issued_at', 'quote_token', 'rating_token', 'staff_note', 'texted_paid_pence', 'search', 'journal']);
const LABEL = { customer_name: 'name', customer_postcode: 'postcode', customer_phone: 'phone', customer_email: 'email', customer_address: 'address',
  first_name: 'name', address_line1: 'address', job_date: 'date', job_time: 'time', survey_price_pence: 'price (pence)', deposit_paid_at: 'deposit paid',
  paid_at: 'paid in full', survey_sent_at: 'report sent', awaiting_agent: 'waiting on the agent', site_checks: 'what to check', access_info: 'getting in' };

/** The card a change is about: a job by number, or an enquiry by number. */
export function cardOf(args) {
  for (const k of JOB_KEYS) if (Number.isInteger(args[k])) return { kind: 'job', id: args[k] };
  if (typeof args.enquiry === 'string' && /^\d+$/.test(args.enquiry.trim())) return { kind: 'lead', id: Number(args.enquiry) };
  return null;
}

export async function snapshot(card) {
  if (!card) return null;
  const [row] = await query(`select * from ${card.kind === 'job' ? 'jobs' : 'leads'} where id = $1`, [card.id]);
  return row || null;
}

const shown = (v) => {
  if (v === null || v === undefined || v === '') return '(none)';
  if (v instanceof Date) return v.toISOString().slice(0, 16).replace('T', ' ');
  if (typeof v === 'object') return JSON.stringify(v).slice(0, 200);
  return String(v);
};

/** What changed on the card: {ref, name, postcode, changed: {field: [old, new]}}, the card as it was before. */
export function difference(card, before, after) {
  if (!card || !before || !after) return null;
  const changed = {};
  for (const k of Object.keys(after)) if (!QUIET.has(k) && shown(before[k]) !== shown(after[k])) changed[LABEL[k] || k.replace(/_/g, ' ')] = [shown(before[k]), shown(after[k])];
  return { ref: `${card.kind}:${card.id}`, name: before.customer_name || before.first_name || null, postcode: before.customer_postcode || before.postcode || null, changed };
}

export function changedLine(diff, failed) {
  if (!diff) return null;
  const who = `${diff.name || 'No name'}, ${diff.postcode || 'no postcode'} (${diff.ref})`;
  const list = Object.entries(diff.changed).map(([f, [a, b]]) => `${f} ${a} to ${b}`).join('; ');
  if (!list) return failed ? `Nothing was changed on ${who}.` : `Card: ${who} (no field on it changed).`;
  return failed ? `It failed part way, and these did change on ${who}: ${list}.` : `Changed on ${who}: ${list}.`;
}
