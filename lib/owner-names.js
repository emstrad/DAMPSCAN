/* The owners sign in with the shared owners' code and have no people row, so their names are
   configured: a to-do "for Scott" is a to-do for the owners' list, the one the owners' code calls "me". */
export const ownerNames = () => String(process.env.OWNER_NAMES ?? 'Scott').split(',').map((n) => n.trim()).filter(Boolean);
