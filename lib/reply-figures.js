/**
 * The prices, dates and times in a reply to a customer, each found in the
 * words and checked (lib/reply-check.js). Prices against the one price list
 * (content/prices.js) or what is on their card, by what the sentence names;
 * dates against the diary's real free times, or their booking. Pure: the facts
 * come in, nothing is read or sent. A figure nothing here can place is never
 * guessed at: it is left for a person.
 */
import { SIZES, EXTRAS } from '../content/prices.js';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
/* The larger bands first: "full house survey (larger property)" is the larger one. */
const NAMED = { premium: /very large|period (?:property|home|house)|six or more bed/i, 'large-property': /larg(?:e|er) (?:property|home|house)|four (?:or|to) five(?: bed|\b)/i, localised: /locali[sz]ed|one or two rooms/i, 'full-house': /full[- ]house|up to three bed|more than two rooms/i };
const ADDED = { camera: /camera/i, drone: /drone/i, cavity: /cavity/i, invasive: /invasive/i };
const pounds = (n) => `£${Number.isInteger(n) ? n : n.toFixed(2)}`;

/** The words a sentence at a time, never split inside £222.50 or 9.30am. */
export const sentences = (words) => String(words || '').split(/\n+|(?<=[.!?])\s+(?=[A-Z£"'(])/).map((s) => s.trim()).filter(Boolean);

export const sizeIn = (s) => Object.keys(NAMED).filter((k) => NAMED[k].test(s));
export const addedIn = (s) => Object.keys(ADDED).filter((k) => ADDED[k].test(s));
const extraPrice = (k) => (EXTRAS.find((x) => x.key === k) || {}).withSurvey || 0;
const sum = (keys) => keys.reduce((t, k) => t + extraPrice(k), 0);
const subsets = (keys) => keys.reduce((all, k) => all.concat(all.map((s) => [...s, k])), [[]]);

/** Every £ figure: [{ raw, ok, fix, say }]. card: { price, deposit, balance, paid } in pounds, or null. */
export function checkPrices(words, card) {
  const out = [];
  const allSizes = sizeIn(words), allAdded = addedIn(words);
  for (const s of sentences(words)) {
    let from = 0, held = null;
    for (const m of s.matchAll(/£\s?(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?)/g)) {
      const n = Number(m[1].replace(/,/g, ''));
      let seg = s.slice(from, m.index);
      from = m.index + m[0].length;
      /* "£295 for the full house survey": the name can come after the figure. */
      if (!sizeIn(seg).length && !addedIn(seg).length && !/deposit|balance|total/i.test(seg)) seg += ' ' + s.slice(from).split('£')[0];
      /* "£445 for up to three bedrooms or £525 for four or five": each figure's size is the one after it. */
      const next = s.slice(from).split('£')[0];
      if (/^,?\s*(?:for|if|when)\b/i.test(next) && sizeIn(next).length) seg = `${/timber/i.test(s.split('£')[0]) ? 'timber ' : ''}${next}`;
      const here = sizeIn(seg), size = here[0] || held || (allSizes.length === 1 ? allSizes[0] : null);
      if (here.length) held = here[0];
      out.push(price({ n, raw: m[0], seg, size, named: here.length > 0, added: addedIn(seg), allAdded, card }));
    }
  }
  return out;
}

function price({ n, raw, seg, size, named, added, allAdded, card }) {
  const good = (say) => ({ raw, ok: true, say });
  const near = (a) => Math.abs(a - n) < 0.005;
  const row = size && SIZES.find((x) => x.key === size);
  const bases = row ? [/timber/i.test(seg) ? row.damp + row.timber : row.damp] : [];
  if (row && !named) bases.push(row.damp, row.damp + row.timber);
  const totals = bases.flatMap((b) => (named && added.length && !/total/i.test(seg) ? [b + sum(added)] : subsets(allAdded).map((k) => b + sum(k))));
  if (/deposit|half|50%/i.test(seg)) {
    if (card && near(card.deposit)) return good('the deposit on their card');
    if (!card && totals.some((t) => near(t / 2))) return good('half the price');
    return { raw, fix: true, say: `${raw} is not the deposit${card ? `: it is ${pounds(card.deposit)}` : ', which is half the price'}` };
  }
  if (/balance|remaining|left to pay|outstanding/i.test(seg)) {
    if (card && near(card.balance)) return good('the balance on their card');
    return { raw, fix: Boolean(card), say: card ? `${raw} is not the balance: it is ${pounds(card.balance)}` : `${raw} is a balance, and they have no survey on file` };
  }
  if (card && (near(card.price) || (/paid|payment/i.test(seg) && near(card.paid)))) return good('on their card');
  const starts = added.includes('invasive') && !/\bfrom\b/i.test(seg) && { raw, fix: true, say: `${raw} is a starting price: say "from ${raw}"` };
  if (!named && added.length && near(sum(added))) return starts || good('the price list');
  if (!named && !added.length && !/total|survey/i.test(seg)) return { raw, say: `${raw} is not a price of ours I can place` };
  if (!row) return { raw, say: `${raw} does not say which survey it is for` };
  if (!totals.some(near)) return { raw, fix: true, say: `${raw} is not on the price list for what the sentence names (${row.name}${/timber/i.test(seg) ? ', damp and timber' : ''}: ${pounds(bases[0])}${added.length ? ` plus ${pounds(sum(added))}` : ''})` };
  if (starts || (row.from && !/\bfrom\b/i.test(seg))) return { raw, fix: true, say: `${raw} is a starting price: say "from ${raw}"` };
  return good('the price list');
}

const minutes = (h, m, half) => ((half === 'pm' && h < 12 ? h + 12 : half === 'am' && h === 12 ? 0 : h) * 60) + m;
export const clock = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
const TIME = '(\\d{1,2})(?:[:.](\\d{2}))?\\s?(am|pm)?';
const RANGE_RE = new RegExp(`\\b${TIME}\\s?(?:and|to|-|\\u2013)\\s?${TIME}\\b`, 'gi');
const ONE_RE = /\b(\d{1,2})(?:[:.](\d{2}))?\s?(am|pm)\b|\b(\d{1,2}):(\d{2})\b|\b(noon|midday)\b/gi;

/* Each time in a piece of text: { at, end, start, stop } in minutes. An hour's window counts as one arrival. */
export function timesIn(text) {
  const out = [], taken = [];
  for (const m of text.matchAll(RANGE_RE)) {
    if (!m[3] && !m[6] && !(m[2] && m[5])) continue;
    const late = (m[6] || '').toLowerCase(), b = minutes(Number(m[4]), Number(m[5] || 0), late);
    let a = minutes(Number(m[1]), Number(m[2] || 0), (m[3] || '').toLowerCase());
    if (!m[3] && late) { a = minutes(Number(m[1]), Number(m[2] || 0), late); if (a > b) a = minutes(Number(m[1]), Number(m[2] || 0), 'am'); }
    out.push({ raw: m[0], index: m.index, start: a, stop: b }); taken.push([m.index, m.index + m[0].length]);
  }
  for (const m of text.matchAll(ONE_RE)) {
    if (taken.some(([x, y]) => m.index >= x && m.index < y)) continue;
    const at = m[6] ? 720 : m[4] ? minutes(Number(m[4]), Number(m[5]), '') : minutes(Number(m[1]), Number(m[2] || 0), m[3].toLowerCase());
    out.push({ raw: m[0], index: m.index, start: at, stop: null });
  }
  return out.sort((a, b) => a.index - b.index);
}

const DATE_RE = new RegExp(`\\b(?:(${DAYS.join('|')}|sun|mon|tues?|wed|thurs?|fri|sat),?\\s+(?:the\\s+)?)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTHS.join('|')}|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\\b(?:,?\\s+(20\\d{2}))?`, 'gi');
const LOOSE = new RegExp(`\\b(today|tonight|tomorrow|(?:this|next) (?:week|weekend|month|${DAYS.join('|')})|(?:${DAYS.join('|')}))\\b`, 'gi');
const iso = (d) => d.toISOString().slice(0, 10);

/**
 * Every date and time: [{ raw, ok, fix, say }]. free: [{ date, times: ['10:00'] }] from the diary, booked:
 * { date, time } or null, today: YYYY-MM-DD. diary false (practice on an old email) checks only that each day
 * and its date agree.
 */
export function checkDates(words, { free = [], booked = null, held = null, today, diary = true, page = false, placed = true, asked = [] }) {
  const out = [];
  /* A day named again after its date ("Thursday 7 January ... see you Thursday") is that date. */
  const full = [...String(words).matchAll(DATE_RE)].map((m) => (m[1] || '').toLowerCase()).filter(Boolean);
  for (const s of sentences(words)) {
    const dates = [...s.matchAll(DATE_RE)];
    /* "9am on Monday 4 January or 2pm on Tuesday 5 January": a time followed by "on" belongs to the date after it. */
    let lead = '';
    for (const [i, m] of dates.entries()) {
      const next = dates[i + 1], gap = s.slice(m.index + m[0].length, next ? next.index : undefined);
      const last = next && /\bon\s+(?:the\s+)?$/i.test(gap) ? timesIn(gap).pop() : null;
      out.push(...oneDate(m, last ? gap.slice(0, last.index) : gap, s, { free, booked, held, today, diary, page, placed, asked, before: i ? lead : s.slice(0, m.index) }));
      lead = last ? gap.slice(last.index) : '';
    }
    if (!dates.length) {
      for (const t of timesIn(s)) out.push(booked && diary && clock(t.start) === booked.time ? { raw: t.raw, ok: true, say: 'their booked time' } : { raw: t.raw, fix: true, say: `${t.raw} has no date with it: give the day and the date` });
    }
    const rest = s.replace(DATE_RE, ' ');
    for (const m of rest.matchAll(LOOSE)) {
      if (full.includes(m[0].toLowerCase()) || (/^today$/i.test(m[0]) && /thank|spoke|speaking|earlier|call/i.test(s))) continue;
      out.push({ raw: m[0], fix: true, say: `"${m[0]}" is not a date: give the day and the date` });
    }
  }
  return out;
}

/* No year said: this one, unless that is two months gone (next year's) or most of a year off: "21 December", read in January, has been. */
function nearYear(today, month, day) {
  const y = Number(today.slice(0, 4)), ahead = (Date.UTC(y, month, day, 12) - Date.parse(`${today}T12:00:00Z`)) / 86400000;
  return ahead < -60 ? y + 1 : ahead > 300 ? y - 1 : y;
}
function oneDate(m, after, sentence, { free, booked, held, today, diary, page, placed, asked, before }) {
  const raw = m[0], day = Number(m[2]), month = MONTHS.findIndex((x) => x.startsWith(m[3].toLowerCase().slice(0, 3)));
  let year = Number(m[4]) || Number(today.slice(0, 4));
  let d = new Date(Date.UTC(year, month, day, 12));
  if (!m[4]) d = new Date(Date.UTC(year = nearYear(today, month, day), month, day, 12));
  if (d.getUTCMonth() !== month) return [{ raw, fix: true, say: `${raw} is not a real date` }];
  const said = m[1] && DAYS.findIndex((x) => x.startsWith(m[1].toLowerCase().slice(0, 3)));
  if (m[1] && said !== d.getUTCDay()) return [{ raw, fix: true, say: `${m[2]} ${m[3]} is a ${DAYS[d.getUTCDay()][0].toUpperCase()}${DAYS[d.getUTCDay()].slice(1)}, not a ${m[1]}` }];
  const date = iso(d), times = [...timesIn(before), ...timesIn(after)];
  /* Somebody still to book picks from their own page, which only ever shows what is free, so a day is never offered in
     writing and nobody is promised the same one twice (the owner, 2 Jan 2027). A day they asked about is answered. */
  if (page && !booked && !(held && held.date === date)) {
    if (!asked.includes(date)) return [{ raw, fix: true, say: `Take out ${raw}: days and times are only ever on their booking page, so two people are never offered the same one` }];
    if (times.length) return [{ raw: `${raw} ${times[0].raw}`, fix: true, say: `Say whether ${raw} has times free, and leave the time itself to their booking page` }];
    if (!diary) return [{ raw, ok: true, say: 'a day they asked about' }];
    /* With no postcode yet nobody can say what is free near them: their page asks for it, then shows it. */
    if (!placed) return [/\bpage\b/i.test(sentence) ? { raw, ok: true, say: 'their page shows it once they give the postcode' } : { raw, fix: true, say: `we have no postcode for them yet: say their page shows what is free on ${raw} once they put it in` }];
    const openThen = free.some((f) => f.date === date), before_ = free.some((f) => f.date < date);
    if (/\b(?:before|by|ahead of|in time for)\b/i.test(sentence)) return [before_ ? { raw, ok: true, say: 'there are times free before then' } : { raw, fix: true, say: `nothing is free before ${raw}: say so` }];
    if (/\b(?:nothing|none|no (?:free )?(?:times?|slots?|space)|not (?:free|available)|n.t (?:free|available)|fully booked|full)\b/i.test(sentence)) return [openThen ? { raw, fix: true, say: `there are times free on ${raw}` } : { raw, ok: true, say: 'nothing is free that day' }];
    return [openThen ? { raw, ok: true, say: 'there are times free that day' } : { raw, fix: true, say: `nothing is free on ${raw}: say so` }];
  }
  /* Already been: never an offer. Their visit, or a day they gave, is for a person to read. */
  if (diary && date < today) return [{ raw, say: `${raw} has been: read it against their card` }];
  if (!diary) return [{ raw, ok: true, say: 'the day and date agree (the diary is not checked in practice)' }, ...times.map((t) => ({ raw: t.raw, ok: true, say: 'not checked in practice' }))];
  if (booked && booked.date === date) {
    const bad = times.find((t) => clock(t.start) !== booked.time || (t.stop != null && t.stop - t.start !== 60));
    return bad ? [{ raw: `${raw} ${bad.raw}`, fix: true, say: `they are booked for ${booked.time} that day, not ${bad.raw}` }] : [{ raw, ok: true, say: 'their booking' }, ...times.map((t) => ({ raw: t.raw, ok: true, say: 'their booking' }))];
  }
  if (/exchang|complet|deadline|mortgage offer|\bby\b|you (?:said|mentioned)/i.test(sentence)) return [{ raw, say: `${raw} is a date only they know` }, ...times.map((t) => ({ raw: t.raw, say: `${t.raw} is a time I cannot check` }))];
  /* A time held for them is theirs, and still not a booking (the owner, 31 Dec 2026). */
  const firm = /\bbooked\b|see you|\bconfirmed\b|moved to|in the diary|your (?:survey|visit|appointment) (?:is|will be|on)\b/i.test(sentence);
  if (held && held.date === date && !firm && times.every((t) => clock(t.start) === held.time)) return [{ raw, ok: true, say: 'the time held for them' }, ...times.map((t) => ({ raw: t.raw, ok: true, say: 'the time held for them' }))];
  if (/reserv|pencil|\bheld\b|\bhold(?:ing)?\b/i.test(sentence)) return [{ raw, fix: true, say: held ? `the time held for them is ${held.date} at ${held.time}, not ${raw}` : `${raw} reads as held for them, and nothing is held` }];
  if (firm) return [{ raw, fix: true, say: booked ? `they are booked for ${booked.date} at ${booked.time}, not ${raw}` : `${raw} reads as booked, and ${held && held.date === date ? 'it is only held' : 'nothing is booked'}` }];
  const open = free.find((f) => f.date === date);
  if (!open && booked) return [{ raw, fix: true, say: `they are booked for ${booked.date} at ${booked.time}: they pick a new time on their own page` }];
  if (!open) return [{ raw, fix: true, say: `nobody is free on ${raw}: use free_slots` }];
  const half = /\bmorning\b/i.test(after) ? (t) => t < '12:00' : /\bafternoon\b/i.test(after) ? (t) => t >= '12:00' : null;
  if (!times.length && half && !open.times.some(half)) return [{ raw, fix: true, say: `nothing is free that ${/morning/i.test(after) ? 'morning' : 'afternoon'} on ${raw}` }];
  const gone = times.filter((t) => (t.stop != null && t.stop - t.start !== 60) || !open.times.includes(clock(t.start)));
  if (gone.length) return gone.map((t) => ({ raw: `${raw} ${t.raw}`, fix: true, say: `${t.raw} on ${raw} is not a free start: ${open.times.slice(0, 6).join(', ')} ${open.times.length === 1 ? 'is' : 'are'}` }));
  return [{ raw, ok: true, say: 'free in the diary' }, ...times.map((t) => ({ raw: t.raw, ok: true, say: 'free in the diary' }))];
}

/** Dates and times taken out, so what is left can be searched for a number nobody checked. */
export const withoutDates = (words) => { let w = String(words || '').replace(DATE_RE, ' '); for (const t of timesIn(w).reverse()) w = w.slice(0, t.index) + ' ' + w.slice(t.index + t.raw.length); return w; };

const NEAR = new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s*(?:or|and|,|/|&|-|to)\\s*(?:(?:${DAYS.join('|')}|mon|tues?|wed|thurs?|fri|sat|sun),?\\s+(?:the\\s+)?)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?(${MONTHS.join('|')}|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\\b`, 'gi');
const OURS_TO_COME = /\?|\b(?:you|your|appointment|survey|visit|inspect\w*|come|attend|availab\w*|book\w*|free|dates?|suits?|works?|slot|by|before|deadline|exchang\w*|complet\w*|ideally|prefer\w*|anytime)\b/i;
/** The days still to come that they wrote about: [{ date, raw, by }], by when it is a deadline and not a day they want. */
export function daysAsked(theirs, today) {
  const out = new Map(), put = (day, month, year, raw, i) => {
    const mo = MONTHS.findIndex((x) => x.startsWith(month.toLowerCase().slice(0, 3)));
    const d = new Date(Date.UTC(Number(year) || nearYear(today, mo, Number(day)), mo, Number(day), 12));
    /* "On 5 January we will replace the heater" is news, not a day they want us (TW7, 2 Jan 2027). */
    const line = (/[^.!?\n]*$/.exec(theirs.slice(0, i)) || [''])[0] + (/^[^.!?\n]*[.!?]?/.exec(theirs.slice(i)) || [''])[0];
    if (!OURS_TO_COME.test(line)) return;
    const date = iso(d); if (d.getUTCMonth() !== mo || date < today || out.has(date)) return;
    out.set(date, { date, raw, sooner: /\b(?:before|exchang\w*|complet\w*)\b/i.test(line), by: /\b(?:by|before|deadline|exchang\w*|complet\w*|no later than)\b[^.!?\n]{0,24}$/i.test(theirs.slice(0, i)) || /^[^.!?\n]{0,20}\b(?:exchange|deadline)\b/i.test(theirs.slice(i + raw.length)) });
  };
  for (const m of theirs.matchAll(NEAR)) { put(m[1], m[3], null, m[0], m.index); put(m[2], m[3], null, m[0], m.index); }
  for (const m of theirs.matchAll(DATE_RE)) put(m[2], m[3], m[4], m[0], m.index);
  return [...out.values()].sort((a, b) => a.date.localeCompare(b.date));
}
export const longDay = (date) => { const d = new Date(`${date}T12:00:00Z`), D = DAYS[d.getUTCDay()], M = MONTHS[d.getUTCMonth()]; return `${D[0].toUpperCase()}${D.slice(1)} ${d.getUTCDate()} ${M[0].toUpperCase()}${M.slice(1)}`; };
