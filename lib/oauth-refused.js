/**
 * Assistants turned away at sign in, and what they asked for (the owner, 1 Jan 2027: Grok Bot was refused three times
 * and nothing anywhere said why). Kept in mcp_refused, the newest 50, written to the server's log, and the last one is
 * said on Settings, ChatGPT and Claude. Only the fields below: never a code, a secret or a token, and the address it
 * came from is hashed like every other.
 */
import { query, queryOne } from './db.js';
import { ipHash } from './http.js';

const KEEP = ['client_name', 'client_uri', 'client_id', 'scope', 'resource', 'grant_types', 'response_types', 'response_type', 'token_endpoint_auth_method', 'application_type', 'code_challenge_method'];
const cut = (v, n = 200) => (Array.isArray(v) ? v.slice(0, 10).map((x) => cut(x, n)) : String(v).replace(/[\u0000-\u001f]/g, ' ').slice(0, n));
/* A return address without anything after the ?, which could carry a code. */
const bare = (u) => cut(String(u).split(/[?#]/)[0], 300);

/** Never throws: a log must not break the sign in it watches. */
export async function noteRefused(req, { step, why, body = {}, uris = [] }) {
  const asked = { redirect_uris: uris.slice(0, 12).map(bare) };
  for (const k of KEEP) if (body && body[k] !== undefined && body[k] !== null && body[k] !== '') asked[k] = cut(body[k]);
  for (const [k, h] of [['userAgent', 'user-agent'], ['origin', 'origin'], ['contentType', 'content-type']]) if (req.headers && req.headers[h]) asked[k] = cut(req.headers[h]);
  console.warn('assistant sign in:', step, why, JSON.stringify(asked));
  try {
    await query('insert into mcp_refused (step, why, asked, ip_hash) values ($1, $2, $3::jsonb, $4)', [step, why, JSON.stringify(asked), ipHash(req)]);
    await query('delete from mcp_refused where id <= (select max(id) from mcp_refused) - 50');
  } catch (err) { console.warn('refusal not kept:', err.message); }
}

/** The last one in the past day, for Settings. */
export async function lastRefused() {
  const r = await queryOne("select at, step, why, asked from mcp_refused where at > now() - interval '1 day' and why not like 'let in%' order by id desc limit 1");
  return r ? { at: r.at, step: r.step, why: r.why, name: r.asked.client_name || r.asked.userAgent || 'an assistant', uris: r.asked.redirect_uris || [] } : null;
}
