/**
 * Each assistant's own sign in, and whose assistant it is (the owner, 31 Dec 2026: "A name is never proof").
 *
 * Both Dots connect with the owners' shared code, so the token alone cannot say which is Scott's and which is Tom's.
 * One row here is one sign in (mcp_signins): it keeps the name the assistant gave itself, which is only a label, and
 * the owner who said "This is mine". It lasts through every renewal of the token; connecting again is a new sign in
 * with no owner. An assistant on somebody's own staff code is theirs already and never needs a yes.
 *
 * The yes is a person's own, on Settings: the assistant shows a short code in its chat, and the owner types it beside
 * that connection. Whose it becomes is read from the owner's own sign in and never from what was sent, so neither can
 * say yes for the other, and nothing here that approves or removes will run for an assistant.
 */
import { createHash, randomInt } from 'node:crypto';
import { query, queryOne } from './db.js';
import { scopeFor } from './access.js';
import { record } from './audit.js';
import { ownerNames } from './owner-names.js';
import { ownsBusiness } from './survey-brands.js';
import { isReadOnlyClient } from './read-only-client.js';

export const CODE_MINUTES = 10;
export const CODE_TRIES = 5;
/* No 0, O, 1, I or L: it is read off one screen and typed into another. */
const LETTERS = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
const first = (n) => String(n || '').trim().split(/\s+/)[0];
const tidy = (v) => String(v || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
const hashOf = (id, code) => createHash('sha256').update(`${id}:${tidy(code)}`).digest('hex');
export const ownersName = () => ownerNames().join(' and ') || 'Owners';

/** Which owner a person signed in to the staff area is: 'owners' (the shared code), 'p7' (their own code), or null. */
export function ownerSide(scope) {
  if (!scope || scope.viaAssistant || !ownsBusiness(scope, 'damp')) return null;
  return scope.personId == null ? 'owners' : `p${scope.personId}`;
}

/* An approval counts only while that person can still sign in and still owns both damp brands. */
async function ownerNow(side) {
  if (!side) return null;
  if (side === 'owners') return { side, name: ownersName() };
  const them = await scopeFor({ person: true, sub: Number(side.slice(1)) });
  return ownsBusiness(them, 'damp') ? { side, name: first(them.name) } : null;
}

/** A new sign in, with no name and no owner. */
export async function newSignin(clientId, personId, shared) {
  return (await queryOne('insert into mcp_signins (client_id, person_id, shared) values ($1, $2, $3) returning id', [clientId, personId, Boolean(shared)])).id;
}

/** Gives a token from before sign ins were kept one of its own (db/schema.sql). It never gives one an owner. */
export const adoptOld = () => query('select adopt_mcp_signins()');

/** The assistant behind a sign in, as its scope carries it, or null once it has been removed. */
export async function agentOf(id) {
  const s = id && await queryOne('select s.id, s.agent_name, s.shared, s.owner_side, c.redirect_uris from mcp_signins s join mcp_clients c on c.id = s.client_id where s.id = $1 and s.ended_at is null', [id]);
  if (!s) return null;
  const owner = s.shared ? await ownerNow(s.owner_side) : null;
  return { agentKey: s.id, agentName: s.agent_name || null, agentShared: s.shared, agentSide: owner ? owner.side : null, agentOwner: owner ? owner.name : null, readOnly: isReadOnlyClient(s.redirect_uris) };
}

/** What an assistant is called from now on: a label, and nothing else. */
export const nameSignin = (id, name) => queryOne('update mcp_signins set agent_name = $2 where id = $1 and ended_at is null returning id', [id, name]);

/** A one-time code for this assistant to show its person: { code, minutes }, or { error }. A new one ends the last. */
export async function makeCode(scope) {
  const s = scope.agentKey && await queryOne('select id, shared, owner_side from mcp_signins where id = $1 and ended_at is null', [scope.agentKey]);
  if (!s) return { error: 'Only an assistant connected through ChatGPT or Claude has a connection to approve.' };
  if (!s.shared) return { error: `You are signed in with ${first(scope.name)}'s own code, so you are already theirs. Nothing to approve.` };
  const owner = await ownerNow(s.owner_side);
  if (owner) return { error: `This connection is already ${owner.name}'s. Nothing to approve.` };
  const code = Array.from({ length: 6 }, () => LETTERS[randomInt(LETTERS.length)]).join('');
  await query('update mcp_signins set code_hash = $2, code_until = now() + make_interval(mins => $3), code_tries = 0 where id = $1', [s.id, hashOf(s.id, code), CODE_MINUTES]);
  return { code: `${code.slice(0, 3)} ${code.slice(3)}`, minutes: CODE_MINUTES };
}

/** "This is mine": the owner signed in, the connection picked, and the code its chat is showing. Returns { ok } or { error }. */
export async function approve(scope, id, code) {
  const side = ownerSide(scope);
  if (!side) return { error: 'Only Scott or Tom can say a connection is theirs, signed in as themselves.', status: 403 };
  const s = await queryOne('select id, agent_name, shared, owner_side from mcp_signins where id = $1 and ended_at is null', [String(id || '')]);
  if (!s) return { error: 'That connection has gone. Connect the assistant again.' };
  if (!s.shared) return { error: 'That one is on somebody\'s own staff code, so it is theirs already.' };
  const has = await ownerNow(s.owner_side);
  if (has) return { error: has.side === side ? 'That one is already yours.' : `That one is ${has.name}'s. If that is wrong, remove it and connect it again.` };
  const me = side === 'owners' ? ownersName() : first(scope.name);
  /* One statement decides it, so a code works once and only one owner can have a connection, however close together. */
  const won = await queryOne(
    `update mcp_signins set owner_side = $2, approved_at = now(), approved_by = $3, code_hash = null, code_until = null, code_tries = 0
      where id = $1 and ended_at is null and shared and owner_side is not distinct from $4 and code_hash = $5 and code_until > now() and code_tries < $6 returning id`,
    [s.id, side, me, s.owner_side, hashOf(s.id, code), CODE_TRIES]);
  if (won) {
    /* What it was already looking after in its own name is now its owner's Dot's, so they can take one straight on. */
    await query("update claims set side = $2 where holder = 'c:' || $1 and side is null", [s.id, side]);
    await record({ scope, entity: 'assistant', action: 'assistant_approve', after: { connection: s.id, name: s.agent_name, owner: me } });
    return { ok: true };
  }
  const left = await queryOne('update mcp_signins set code_tries = code_tries + 1 where id = $1 and code_hash is not null and code_until > now() and code_tries < $2 returning code_tries', [s.id, CODE_TRIES]);
  if (!left) return { error: 'There is no code waiting for this one: it has run out or been used. Ask the assistant for a new one.' };
  return { error: left.code_tries >= CODE_TRIES ? 'Too many tries. Ask the assistant for a new code.' : 'That is not this connection\'s code. Check the code in the chat, and that this is the right one.' };
}

/* Whoever a connection belongs to may remove it, and so may the owners' code, as on the staff card. One on the shared
   code that nobody has approved, either owner may. */
const mayRemove = (scope, side, s, owner) => scope.isAdmin || (s.shared ? !owner || owner.side === side : `p${s.person_id}` === side);

/** Ends a connection at once: its tokens stop, and a renewal already on its way is refused too. */
export async function remove(scope, id) {
  const side = ownerSide(scope);
  const s = side && await queryOne('select id, agent_name, shared, person_id, owner_side from mcp_signins where id = $1 and ended_at is null', [String(id || '')]);
  if (!side) return { error: 'Only Scott or Tom can remove a connection, signed in as themselves.', status: 403 };
  if (!s) return { error: 'That connection has already gone.' };
  const owner = s.shared ? await ownerNow(s.owner_side) : null;
  if (!mayRemove(scope, side, s, owner)) return { error: owner ? `That one is ${owner.name}'s to remove.` : 'That one is not yours to remove.', status: 403 };
  await query(`with gone as (update mcp_signins set ended_at = now(), ended_by = $2, code_hash = null where id = $1 and ended_at is null returning id)
    update mcp_tokens set revoked_at = now() where signin_id in (select id from gone) and revoked_at is null`, [s.id, side === 'owners' ? ownersName() : first(scope.name)]);
  await record({ scope, entity: 'assistant', action: 'assistant_remove', before: { connection: s.id, name: s.agent_name, owner: owner ? owner.name : null } });
  return { ok: true };
}

/** Every connection still working that this owner may see, one with a code showing first, then the last used. */
export async function connections(scope) {
  const side = ownerSide(scope);
  if (!side) return [];
  await adoptOld();
  const rows = await query(`select s.id, s.agent_name, s.shared, s.person_id, s.owner_side, s.created_at, c.name as app, c.redirect_uris, p.name as person,
      coalesce(s.code_hash is not null and s.code_until > now() and s.code_tries < $1, false) as waiting, (select max(t.last_used_at) from mcp_tokens t where t.signin_id = s.id) as used_at
    from mcp_signins s join mcp_clients c on c.id = s.client_id left join people p on p.id = s.person_id
    where s.ended_at is null and exists (select 1 from mcp_tokens t where t.signin_id = s.id and t.revoked_at is null and t.expires_at > now())
    order by waiting desc, used_at desc nulls last, s.created_at desc`, [CODE_TRIES]);
  const out = [];
  for (const s of rows) {
    if (!s.shared && !scope.isAdmin && `p${s.person_id}` !== side) continue;
    const owner = s.shared ? await ownerNow(s.owner_side) : { side: `p${s.person_id}`, name: first(s.person) };
    out.push({ id: s.id, name: s.agent_name || null, app: s.app || 'Assistant', shared: s.shared, owner: owner ? owner.name : null, mine: Boolean(owner) && owner.side === side,
      waiting: s.waiting && !owner, since: s.created_at, usedAt: s.used_at, readOnly: isReadOnlyClient(s.redirect_uris), canApprove: s.shared && !owner && !isReadOnlyClient(s.redirect_uris), canRemove: mayRemove(scope, side, s, owner) });
  }
  return out;
}

/** A passcode reset or a login turned off ends that person's own connections, and takes their name off any on the shared code. */
export async function endFor(personId) {
  await query(`with gone as (update mcp_signins set ended_at = now(), ended_by = 'Passcode reset or login off' where person_id = $1 and ended_at is null)
    update mcp_tokens set revoked_at = now() where person_id = $1 and revoked_at is null`, [personId]);
  await query("update mcp_signins set owner_side = null, approved_at = null, approved_by = null where owner_side = 'p' || $1::text and ended_at is null", [personId]);
}
