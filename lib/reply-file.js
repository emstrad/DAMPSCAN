/**
 * A reply rests on the customer's file (lib/customer-file.js, the owner, 31 Dec 2026: "way too generic", "it didn't
 * point out the page numbers in the report and say this is what we would check"). Everything they sent is read
 * first; a survey is only priced once the rules give one; and when their report says something, the reply says what,
 * and on which page.
 */
const SURVEY = /£\s?\d/;

/** file: customerFile(card). facts: factsFor(card). Returns checks as lib/reply-check.js gives them. */
export function fromTheFile(file, facts, said) {
  const words = String(said || ''), checks = [], add = (kind, level, say) => checks.push({ kind, ok: false, level, say });
  const left = file.files.filter((f) => ['waiting', 'part'].includes(f.state)).map((f) => f.name);
  if (left.length) add('files', 'fix', `Read ${left.slice(0, 6).join(', ')} first and keep what ${left.length > 1 ? 'they say' : 'it says'} (customer_files, then save_reading)`);
  /* Once they are booked the survey is settled: what follows is only for somebody still choosing. */
  if (left.length || facts.booked || facts.card || !SURVEY.test(words) || !file.started) return checks;
  const d = file.decided;
  if (d.state === 'person') add('survey', 'ask', `Scott or Tom first: ${d.person.join('; ')}`);
  if (d.state === 'ask') add('survey', 'fix', `Ask them this before you give a survey and price: ${d.ask.join('; ')}`);
  const cited = file.findings.filter((f) => f.page && f.source === 'report' && ['found', 'not_ruled_out'].includes(f.status));
  if (cited.length && !/\bpages?\s+\d/i.test(words)) add('generic', 'fix', `Say what their report found and on which page, and what we would check: ${cited.slice(0, 4).map((f) => `${f.what}${f.place ? `, ${f.place}` : ''} (page ${f.page})`).join('; ')}`);
  return checks;
}
