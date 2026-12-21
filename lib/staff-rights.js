/**
 * Who may see and change a staff card (the owner, 21 Dec 2026: "strict rules that they can only see what they
 * need to see"). The one copy of the rules, read by the Team route and its tests:
 *
 *   the owners' code, and an admin, see and change everyone (never their own access);
 *   a manager sees the people working for a business they manage, changes the cards of those who work
 *   only for businesses they manage, grants only those businesses, and never an owner or their own access;
 *   a work-level person sees no card but their own My account, and changes nothing on any card.
 */
import { workOnly } from './work-only.js';

/** The business slugs this person runs: every one for the owners, else those they manage. */
export function managedSlugs(scope) {
  if (!scope) return [];
  if (scope.isAdmin) return [...(scope.businesses || [])];
  return Object.keys(scope.levels || {}).filter((s) => scope.levels[s] === 'manage');
}

/** Whether this person may open Recruits and the team at all. */
export const mayUseTeam = (scope) => Boolean(scope) && !workOnly(scope) && (scope.isAdmin || managedSlugs(scope).length > 0);

const self = (scope, p) => scope.personId != null && Number(p.id) === Number(scope.personId);

/** Whether this person's card is theirs to see. */
export function canSee(scope, p) {
  if (!mayUseTeam(scope)) return false;
  if (scope.isAdmin || self(scope, p)) return true;
  const mine = managedSlugs(scope);
  return (p.grants || []).some((g) => mine.includes(g.slug));
}

/** Whether they may change this person's login: their grants, turning it off, a new passcode. Never their own. */
export function canEditAccess(scope, p) {
  if (!canSee(scope, p) || self(scope, p)) return false;
  if (scope.isAdmin) return true;
  if (p.isAdmin) return false;
  /* Managers never change another manager's login: only the owners do, so nobody can lock out a partner. */
  if (Object.values(p.levels || {}).includes('manage') || (p.grants || []).some((g) => g.level === 'manage')) return false;
  const mine = managedSlugs(scope);
  const grants = p.grants || [];
  return grants.length > 0 && grants.every((g) => mine.includes(g.slug));
}

/** Whether they may change where this person works and how to reach them (a manager may set their own). */
export const canEditWork = (scope, p) => canEditAccess(scope, p) || (self(scope, p) && mayUseTeam(scope));

/** The businesses they may give or take away on a card. */
export const grantable = (scope) => managedSlugs(scope);

/** Whether a grant change keeps inside what they run: every slug touched must be theirs. */
export function grantsAllowed(scope, changes) {
  const mine = managedSlugs(scope);
  return Object.keys(changes || {}).every((slug) => mine.includes(slug));
}
