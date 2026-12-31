/**
 * Never two lines for one person (the owner, 31 Dec 2026). Somebody with an enquiry and a survey, or two properties,
 * has one line on What's next: the most urgent thing, with their others said beneath it, each opening its own card.
 * The same person is the same email, or the same phone and first name, within one business: two people on one number (a
 * couple, or an agent's number typed for each buyer) both need answering, so both keep their line. A first name and
 * postcode alone is not enough to hide one. A landlord with several properties is one person too.
 */
import { phoneDigits } from './same-person.js';

const first = (r) => String(r.name || '').trim().split(/\s+/)[0].toLowerCase();
const keys = (r) => [r.email ? `${r.site}|e|${String(r.email).trim().toLowerCase()}` : null, phoneDigits(r.phone).length > 9 ? `${r.site}|p|${phoneDigits(r.phone)}|${first(r)}` : null].filter(Boolean);

/** rows in the order they are shown, most urgent first. Missing payments keep their own fold. */
export function oneLineEach(rows) {
  const seen = new Map(), out = [];
  for (const r of rows) {
    const top = r.lane === 'missing' ? null : keys(r).map((k) => seen.get(k)).find(Boolean);
    if (top) {
      (top.also = top.also || []).push({ key: r.key, kind: r.kind, jobId: r.jobId, leadId: r.leadId, site: r.site, name: r.name, postcode: r.postcode, stage: r.stage, next: r.next, lane: r.lane });
      if (r.owedPence && !top.owedPence) top.owedElsewhere = (top.owedElsewhere || 0) + r.owedPence;
    } else out.push(r);
    if (r.lane !== 'missing') for (const k of keys(r)) if (!seen.has(k)) seen.set(k, top || r);
  }
  return out;
}
