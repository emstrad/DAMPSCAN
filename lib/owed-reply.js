/**
 * Who we owe a reply (the owner, 31 Dec 2026): the newest thing decides. Somebody who has written, texted or rung
 * and heard nothing from a person since is waiting on us, whatever else their card says; a half-finished form from
 * the day before counts for nothing once they have emailed. An automatic text never answers anybody. A thank you
 * needs no answer, and "Already answered" (said from the list or the card, for a reply sent from a phone or another
 * mailbox) settles it.
 *
 * An email is answered by an email, or a call they picked up (the owner, 2 Jan 2027: "if they have emailed, we need to
 * respond by email first"): a text or WhatsApp is only a nudge, until they write back that way themselves. Counted from
 * EMAIL_FIRST, so nobody answered before the rule is raked up.
 */
const CONTACT = ['email', 'text', 'whatsapp', 'call'];
/* Our own systems' lines, never a person answering. */
export const MACHINES = ['Website', 'Their page', 'Brain', 'Scheduling', 'Automatic'];
export const ANSWERED = 'Already answered';
export const EMAIL_FIRST = Date.parse('2027-01-01T00:00:00Z');
const SETTLES = /^(?:already answered|no reply needed)\b/i;
const THANKS = /^(?:hi|hello|dear)?[\s\w,!.']{0,20}\b(?:thanks|thank you|thankyou|perfect|great|brilliant|lovely|noted|ok|okay)\b/i;

/* "Thanks Tom, see you Tuesday" asks nothing; anything longer, or with a question, is read by a person. */
const onlyThanks = (e) => {
  const words = String(e.body || e.text || '').trim();
  return Boolean(words) && words.length < 160 && !words.includes('?') && THANKS.test(words);
};
/* "They rang: ..." written by one of us is a call we took. */
export const inward = (e) => e.dir === 'in' || (!e.dir && /^They (?:emailed|texted|messaged|WhatsApped|rang and nobody|rang, nobody)\b/.test(e.note || ''));
/* A WhatsApp was logged as a text until 2 Jan 2027, with the word in its note. */
export const howOf = (e) => (e.how === 'text' && /whats ?app/i.test(e.note || '') ? 'whatsapp' : e.how);
/** A reply one of us typed in the staff area: it shows on their own page too, so it is an answer. */
export const typed = (e) => e.typed === true || /^We replied: /.test(e.note || '');
/** A call of ours nobody picked up: tried, never an answer. */
export const unanswered = (e) => e.how === 'call' && !inward(e) && /\bno (?:answer|reply)\b|(?:didn['\u2019]?t|did not|not|nobody) (?:answer|pick)|voice ?mail|rang out|attempted call|tried (?:to )?(?:call|ring)/i.test(e.note || '');

/* A new person's card opens with a line summing up their email, dated when the card was made; the email itself is then filed
   whole with its own, earlier time. The two are one email, and our answer may lie between them. */
const whole = (events) => {
  const emails = events.filter((e) => e.how === 'email' && inward(e) && e.body);
  return events.filter((e) => e.how !== 'email' || !inward(e) || e.body || e.subject
    || !emails.some((m) => { const gap = Date.parse(e.at) - Date.parse(m.at); return gap >= 0 && gap < 4 * 86400000; }));
};

/** When we last met a survey customer some other way: the visit made or the report done settles whatever they wrote before it. */
export function metSince(j) {
  const visit = j.status === 'completed' && j.date_set !== false && j.job_date ? `${String(j.job_date).slice(0, 10)}T${String(j.job_time || '09:00').slice(0, 5)}:00Z` : null;
  return Math.max(0, ...[visit, j.report_ready_at, j.survey_sent_at].filter(Boolean).map((x) => new Date(x).getTime()).filter((n) => !Number.isNaN(n)));
}

/** events: { how, dir, at, by, note, body } in any order. Null, or { how, since, last, times, subject }. */
export function owedReply(events, since = 0) {
  const all = whole(events.filter((e) => e && e.at && Date.parse(e.at) > since)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  let open = [];
  for (const e of all) {
    if (e.how === 'note') { if (SETTLES.test(e.note || '')) open = []; continue; }
    /* Their page link, sent so they can pay, answers nothing they wrote. */
    if (!CONTACT.includes(e.how) || e.notReply || e.note === 'Texted them their page link') continue;
    if (!inward(e)) {
      if (MACHINES.includes(e.by)) continue;
      const late = Date.parse(e.at) >= EMAIL_FIRST, nudge = late && (unanswered(e) || (['text', 'whatsapp'].includes(e.how) && !typed(e) && open.length && open[open.length - 1].how === 'email'));
      if (!nudge) open = [];
      continue;
    }
    if (!onlyThanks(e) || open.length) open.push(e);
  }
  if (!open.length) return null;
  const last = open[open.length - 1];
  /* The same email noted by the inbox and filed whole is one email. */
  const times = new Set(open.map((e) => new Date(e.at).toISOString().slice(0, 16))).size;
  return { how: howOf(last), since: new Date(open[0].at).toISOString(), last: new Date(last.at).toISOString(), times, subject: String(last.subject || '').slice(0, 120) || null };
}

const SAY = { email: 'Reply to their email', text: 'Reply to their text', whatsapp: 'Reply to their WhatsApp', call: 'Ring them back' };
export const replyWords = (o) => SAY[o.how] || 'Reply to them';
export const waitedWords = (o, now = Date.now()) => {
  const d = Math.floor((now - Date.parse(o.since)) / 86400000);
  return `${d < 1 ? 'Waiting since today' : `Waiting ${d} day${d === 1 ? '' : 's'}`}${o.times > 1 ? `, ${o.times === 2 ? 'chased once' : o.times === 3 ? 'chased twice' : `chased ${o.times - 1} times`}` : ''}`;
};

/** What has happened, newest first, in a few words each: for the line under a customer on the list. */
export function pastLines(events, texts = [], max = 5) {
  const OURS = { email: 'We emailed', text: 'We texted', whatsapp: 'We WhatsApped', call: 'We rang' }, THEIRS = { email: 'They emailed', text: 'They texted', whatsapp: 'They WhatsApped', call: 'They rang' };
  const lines = whole(events.filter((e) => e && e.at)).filter((e) => (CONTACT.includes(e.how) || (e.how === 'note' && e.by !== 'Scheduling')))
    .map((e) => ({ at: new Date(e.at).toISOString(), say: e.how === 'note' ? String(e.note || '').slice(0, 90) : `${(inward(e) ? THEIRS : OURS)[howOf(e)]}${e.subject ? `: ${String(e.subject).slice(0, 70)}` : ''}` }));
  const sent = new Set(texts.map((t) => new Date(t.sent_at).toISOString().slice(0, 16)));
  for (const t of texts) lines.push({ at: new Date(t.sent_at).toISOString(), say: `Text sent${t.body ? `: ${String(t.body).slice(0, 70)}` : ''}` });
  const seen = new Set();
  /* A reply typed by hand is said once, with its words. */
  return lines.filter((l) => l.say && !(l.say === OURS.text && sent.has(l.at.slice(0, 16)))).sort((a, b) => b.at.localeCompare(a.at)).filter((l) => { const k = l.at.slice(0, 16) + l.say.slice(0, 9); return !seen.has(k) && seen.add(k); }).slice(0, max);
}
