/**
 * The team on the Recruits page and each person's staff card (the owner, 21 Dec 2026), for the owners' code
 * and whoever manages a business; never a work-level person (lib/work-only.js refuses them before this runs,
 * and mayUseTeam again here). What each viewer may see and change is lib/staff-rights.js.
 *
 *   GET                                   the team, something missing first
 *   GET ?id=                              one staff card
 *   POST { op: 'patches', id, patches }   the patches they cover ([] for none)
 *   POST { op: 'home', id, postcode }     their home postcode ('' takes it off)
 *   POST { op: 'contact', id, phone, email }
 *   POST { op: 'name', id, name }         their key never changes
 *   POST { op: 'access', id, grants }     { slug: 'work' | 'manage' | null }
 *   POST { op: 'note', id, note }
 *   POST { op: 'reset', id }              a new passcode, in this answer only
 *   POST { op: 'off', id, force? } / { op: 'on', id }
 *   POST { op: 'stripe', id, business? }  a fresh Stripe set-up link for them
 *   POST { op: 'login', recruitId, key?, businesses? }  a login for a hired applicant, the passcode in this answer only
 */
import { json, requireMethod, readJson } from '../../http.js';
import { requireScope } from '../../access.js';
import { mayUseTeam, canSee, canEditAccess, canEditWork } from '../../staff-rights.js';
import { teamList, staffCard, peopleRows, grantableNames } from '../../staff-view.js';
import { setPatches, setHome, setContact, rename, setAccess, noteOn, byOf } from '../../staff-change.js';
import { giveLogin, resetLogin, turnOff, turnOn, stripeLink } from '../../staff-login.js';
import { allPatches } from '../../staff.js';

export const config = { runtime: 'nodejs' };

const WORK = { patches: (p, b, by) => setPatches(p, b.patches, by), home: (p, b, by) => setHome(p, b.postcode, by), contact: (p, b, by) => setContact(p, b, by),
  note: async (p, b, by) => { const n = String(b.note || '').trim().slice(0, 500); if (!n) return { error: 'Nothing to save.' }; await noteOn(p.id, by, n); return { ok: true, said: 'Noted.' }; } };
const ACCESS = { name: (s, p, b, by) => rename(p, b.name, by), access: (s, p, b, by) => setAccess(s, p, b.grants, by), reset: (s, p, b, by) => resetLogin(s, p, by),
  off: (s, p, b, by) => turnOff(s, p, b, by), on: (s, p, b, by) => turnOn(s, p, by) };

export default async function handler(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;
  const scope = await requireScope(req, res);
  if (!scope) return;
  if (!mayUseTeam(scope)) return json(res, 403, { ok: false, error: 'forbidden', message: 'The team is for whoever runs a business.' });
  /* The card answers carry a passcode at most once: never cached anywhere on the way. */
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    const id = new URL(req.url, 'http://x').searchParams.get('id');
    if (id) {
      const card = await staffCard(scope, id);
      return card ? json(res, 200, { ok: true, card }) : json(res, 404, { ok: false, error: 'not_found' });
    }
    return json(res, 200, { ok: true, team: await teamList(scope), patches: allPatches(), ...(await grantableNames(scope)) });
  }
  const body = req.body && typeof req.body === 'object' ? req.body : await readJson(req);
  const by = byOf(scope);
  let out;
  if (body.op === 'login') {
    out = await giveLogin(scope, body, by);
  } else {
    const [p] = await peopleRows(Number(body.id) || 0);
    if (!p || !canSee(scope, p)) return json(res, 404, { ok: false, error: 'not_found' });
    if (WORK[body.op]) {
      if (!canEditWork(scope, p)) return json(res, 403, { ok: false, error: 'You cannot change this card.' });
      out = await WORK[body.op](p, body, by);
    } else if (ACCESS[body.op]) {
      if (!canEditAccess(scope, p)) return json(res, 403, { ok: false, error: 'You cannot change this login.' });
      out = await ACCESS[body.op](scope, p, body, by);
    } else if (body.op === 'stripe') {
      if (!canEditWork(scope, p)) return json(res, 403, { ok: false, error: 'You cannot change this card.' });
      out = await stripeLink(scope, p, body.business, `/staff/recruits.html?view=team&person=${p.id}`);
    } else {
      return json(res, 400, { ok: false, error: 'bad_op' });
    }
  }
  if (out.error) return json(res, out.status || 400, { ok: false, ...out });
  const id = out.personId || Number(body.id);
  return json(res, 200, { ok: true, ...out, card: id ? await staffCard(scope, id) : null });
}
