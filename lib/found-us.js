/**
 * Where a customer came from (the owner, 1 Jan 2027: "how good is our conversion tracking? Surely we have more"). The
 * website only sees its own visits, so anyone who rang, emailed or was added by hand had no source at all. Customers are
 * asked once, after they have booked, and whoever adds one by hand can say. What the visit itself showed (an ad click, an
 * AI answer, a search) always wins; their own answer fills in the rest; and nobody's source is ever guessed.
 */
import { queryOne } from './db.js';

/* key: [what they tap, the source it counts as] */
export const FOUND = {
  google: ['Google search', 'organic'], google_ad: ['A Google advert', 'paid'], ai: ['ChatGPT or another AI', 'ai'], friend: ['A friend or family', 'friend'],
  agent: ['An estate agent', 'agent'], social: ['Facebook or Instagram', 'social'], before: ['Used you before', 'before'], other: ['Somewhere else', 'other']
};
export const foundKey = (v) => (Object.hasOwn(FOUND, String(v || '')) ? String(v) : null);

const said = (col) => `case ${col} ${Object.entries(FOUND).map(([k, [, s]]) => `when '${k}' then '${s}'`).join(' ')} end`;
const CLICK = "coalesce(l.utm->>'gclid', l.utm->>'gbraid', l.utm->>'wbraid', '') <> ''";
/** SQL for an enquiry's source: l is the lead, a its first visit (channel). */
export const SOURCE = `case when l.referred_by is not null then 'agent' when ${CLICK} then 'paid' when a.channel not in ('direct', 'unknown') then a.channel
  when l.found_us is not null then ${said('l.found_us')} when l.source_path = 'phone' then 'Phone call' when l.source_path = 'email' then 'Email' else coalesce(a.channel, 'unknown') end`;
/** The same for a survey booked by hand with no enquiry behind it. */
export const JOB_SOURCE = `coalesce(${said('j.found_us')}, 'hand')`;
export const SOURCE_NAMES = { agent: 'Estate agents', paid: 'Google Ads', organic: 'Google search', ai: 'AI assistant', direct: 'Typed in or bookmarked', referral: 'Another website', social: 'Social media', email: 'Email link',
  friend: 'Recommended', before: 'Used us before', other: 'Somewhere else', hand: 'Added by hand, not said', unknown: 'Not known' };

/** Their answer on the last screen of the booking form: theirs alone (the visit that sent it), changed as often as they tap. */
export async function saveFound({ leadId, sessionId, found }) {
  const key = foundKey(found);
  if (!key || !/^[0-9a-f-]{36}$/i.test(String(sessionId || ''))) return { error: 'bad_answer' };
  const r = await queryOne("update leads set found_us = $3 where id = $1 and session_id = $2::uuid and stage = 'complete' returning id", [Number(leadId) || 0, String(sessionId), key]);
  return r ? { ok: true } : { error: 'not_found' };
}
