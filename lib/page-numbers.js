/**
 * The number printed on each page of a customer's report (the owner, 31 Dec
 * 2026). An 80 page survey prints "Page 21RICS Home Survey" and none was seen;
 * a "50/50" paint mix was read as page 50. So a number is only looked for at
 * the top and bottom of a page, and only trusted when the pages around it
 * count along with it. Anything else is null: no number beats a wrong one.
 */
const EDGE = 2;     /* lines at the top and bottom */
const LONG = 90;    /* a PDF with no line breaks: only the ends of its one long line */
const NEAR = 3;     /* a chapter opening or a photo page may have none */
const POINTS = /(?:see|on|in|to|from|and|of|or|also|this|that|at|refer)\s*$|\(\s*$/i;

function edges(text) {
  const lines = String(text || '').split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const top = lines.slice(0, EDGE), foot = lines.slice(Math.max(EDGE, lines.length - EDGE));
  const cut = lines.length <= EDGE ? lines : [...top, ...foot];
  return cut.flatMap((l) => (l.length > LONG ? [l.slice(0, LONG), l.slice(-LONG)] : [l]));
}

/** Every number a page might be printing, likeliest first: { n, sure } where sure needs no neighbour. */
export function candidates(text) {
  const out = [];
  const add = (n, sure = false) => { const v = Number(n); if (v > 0 && !out.some((c) => c.n === v)) out.push({ n: v, sure }); };
  for (const l of edges(text).reverse()) {
    const whole = /^page\s*[:|]?\s*(\d{1,4})(?:\s*(?:of|\/)\s*(\d{1,4}))?$/i.exec(l);
    if (whole && (!whole[2] || Number(whole[1]) <= Number(whole[2]))) add(whole[1], true);
    /* No word break after the number: "Page 21RICS" is how many PDFs run their footer together. */
    for (const m of l.matchAll(/page\s*[:|]?\s*(\d{1,4})(?!\d)/gi)) if (!POINTS.test(l.slice(0, m.index))) add(m[1]);
    const other = /^(?:p(?:g|age)?\.?\s*)?[-\u2013|]?\s*(\d{1,4})\s*(?:[-\u2013|]|\|\s*page|(?:of|\/)\s*\d{1,4})?$/i.exec(l) || /(?:^|\s)(\d{1,4})\s*(?:of|\/)\s*\d{1,4}$/i.exec(l) || /(?:^|\s)(\d{1,4})$/.exec(l) || /^(\d{1,4})\s/.exec(l);
    if (other) add(other[1]);
  }
  return out;
}

/** The printed number of each page in order, or null, for the whole report at once. */
export function numberPages(texts) {
  const all = texts.map(candidates);
  const agrees = (i, n) => all.some((c, k) => k !== i && Math.abs(k - i) <= NEAR && c.some((x) => x.n === n + k - i));
  return all.map((c, i) => {
    const run = c.find((x) => agrees(i, x.n));
    if (run) return run.n;
    /* Alone, only a line that is nothing but "Page 7", and only where no other page counts differently. */
    const alone = c.find((x) => x.sure);
    return alone && !all.some((o, k) => k !== i && o.some((x) => x.sure)) ? alone.n : null;
  });
}
