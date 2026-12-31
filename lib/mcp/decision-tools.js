/**
 * For Scott and Tom, for the assistants (lib/decisions.js): decisions reads their agenda and what they agreed,
 * decision_add puts one on it. There is no tool to agree one: only an owner does that, on the dashboard.
 */
import { read, write, fail } from './shared.js';
import { isOwner } from './brain-docs-tools.js';
import { decisions, addDecision } from '../decisions.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const deny = () => fail('That list is for Scott, Tom and their assistants.');

export const DECISION_TOOLS = [
  read('decisions', 'What Scott and Tom need to decide', 'The agenda for Scott and Tom: every decision waiting for the two of them, oldest first, and the last twenty they agreed with what was agreed. Use it when either asks what they need to discuss. Owners only.', {},
    async (scope) => (isOwner(scope) ? ok(await decisions()) : deny())),
  write('decision_add', 'Add a decision for Scott and Tom', 'Put something only Scott and Tom can decide together on their agenda: one plain line, and why it matters. Not a job somebody must do (add_todo) and never a customer\'s details. Only they can mark one agreed, on Company\'s dashboard.',
    { what: { type: 'string', description: 'One line: "Who runs the mailbox: Charvis or Jarvis?"' }, why: { type: 'string', description: 'What it holds up, in a line.' } }, ['what'],
    async (scope, a) => { if (!isOwner(scope)) return deny(); const r = await addDecision(a, scope.agentName || String(scope.name || 'Owners').split(/\s+/)[0]); return r.error ? fail(r.error) : ok(r); }, { records: true })
];
