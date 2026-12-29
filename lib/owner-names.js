/* The owners sign in with the shared owners' code and have no people row, so their names are
   configured: a to-do "for Scott" is a to-do for the owners' list, the one the owners' code calls "me". */
export const ownerNames = () => String(process.env.OWNER_NAMES ?? 'Scott').split(',').map((n) => n.trim()).filter(Boolean);

/* The owners' own names for their assistants (the owner, 29 Dec 2026): Charvis works for Scott, Jarvis for Tom. So on
   the shared owners' login a Dot called Charvis is known to be Scott's, and one called Jarvis never is. */
const DOTS = { charvis: 'Scott', jarvis: 'Tom' };

/** Who an assistant works for by its name ("Charvis", "Scott's Dot"), as a first name, or null. */
export function dotOwner(agentName) {
  const w = String(agentName || '').trim().split(/\s+/)[0].toLowerCase().replace(/['\u2019]s?$/, '');
  return DOTS[w] || ownerNames().find((n) => n.toLowerCase().split(/\s+/)[0] === w) || null;
}
