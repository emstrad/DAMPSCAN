/**
 * Damp Surveyor Jobs (dampsurveyorjobs.co.uk, the owner, 20 Dec 2026): recruiting self-employed damp
 * surveyors, Bournemouth first and anywhere a surveyor registers interest (it takes one to open an area).
 * No rate is published: pay is agreed on a call first (the owner, 20 Dec 2026). Its own look (public/assets/jobs.css), naming none of the survey
 * brands; only the privacy page names Damp Surveying Limited, as the law asks. Each town page carries
 * JobPosting markup so it can show in Google's job listings. Served by middleware.js on its host.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export const ORIGIN = 'https://dampsurveyorjobs.co.uk';
const POSTED = '2026-12-20';
const VALID = '2027-06-30';
/* Pay is talked through on a call before anyone starts (the owner, 20 Dec 2026), never a figure on the site. */
const PAY = 'a set fee for every survey, agreed on a call before you start';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/* The towns hiring now. Each page in its own words: the work there and who books it. */
export const TOWNS = [
  { slug: 'bournemouth', name: 'Bournemouth', postcode: 'BH1', region: 'Dorset',
    lede: 'Paid damp and timber surveys across Bournemouth, booked and paid for, on the days you choose.',
    paras: [
      'Bournemouth keeps a damp surveyor busy all year. Victorian villas cut into flats in Boscombe and Westbourne, cliff top blocks taking the weather off the bay, and streets of interwar semis and bungalows out towards Kinson and Moordown all bring their own problems, and buyers, landlords and owners all want them looked at properly.',
      'The work comes to you booked. Homeowners, buyers, letting agents and landlords book with us and pay a deposit, and the survey lands in your diary with the address, how to get in and the customer\'s notes. You inspect, take your readings, and write an honest report. Nobody asks you to sell anything.',
      'Turn on the days that suit you. A spare day around your own work is fine, and so is most of the week.'
    ] },
  { slug: 'poole', name: 'Poole', postcode: 'BH15', region: 'Dorset',
    lede: 'Self-employed damp surveying around Poole and the harbour, with the bookings, payments and chasing done for you.',
    paras: [
      'Poole has a bit of everything: Georgian and older buildings by the quay, Victorian streets in Parkstone, big houses at Canford Cliffs and Sandbanks, and estates across the heath to the north. Low ground near the harbour and its creeks brings damp questions that need someone who will measure before they guess.',
      'We find the customers and book them. You get the survey with the access sorted and the customer\'s notes attached, carry it out, and send an honest written report. The fee for every survey is set before you go.',
      'There is no minimum. Switch days on when you are free and off when you are not.'
    ] },
  { slug: 'christchurch', name: 'Christchurch', postcode: 'BH23', region: 'Dorset',
    lede: 'Damp and timber surveys in Christchurch, Highcliffe and the edge of the New Forest, paid per survey.',
    paras: [
      'Christchurch sits between two rivers and the sea, with an old town centre, bungalows and family houses out through Highcliffe and Mudeford, and plenty of retirement and holiday homes. Flood risk near the Stour and the Avon, and homes left empty through the winter, mean steady work for a careful damp surveyor.',
      'Customers book and pay a deposit with us, so you only ever turn up to confirmed work. Inspect, take your readings, write it up clearly and honestly, and leave the selling to nobody, because there is nothing to sell.',
      'Pick your days and change them whenever you like.'
    ] }
];

const FAQ = [
  ['Can I do this alongside my own work?', 'Yes. Most surveyors only turn on their quiet days. Your own customers come first.'],
  ['Do I have to sell remedial work?', 'No. We only do independent surveys and reports. No treatment, no targets.'],
  ['How much will I earn?', 'A set fee for every survey. We go through it on a call before you start, with how the bookings and reports work. The more days you turn on, the more you earn.'],
  ['I am not near Bournemouth. Can I still apply?', 'Yes. Register your interest wherever you are. We open in a new area as soon as we have a surveyor there, so you could be the first.'],
  ['Is there a minimum?', 'No. One day a month is fine, and you can switch off for as long as you need.'],
  ['Where does the work come from?', 'Homeowners, buyers, landlords and estate agents who book with us. We do all the marketing.']
];

const REGIONS = ['Hampshire and Dorset', 'Kent', 'London', 'Surrey and Sussex', 'Essex and Herts', 'East Anglia', 'South West', 'Midlands', 'North', 'Wales or Scotland'];

function shell({ title, description, path, body, schema = '' }) {
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}" />
<link rel="canonical" href="${ORIGIN}${path}" />
<meta property="og:title" content="${esc(title)}" />
<meta property="og:description" content="${esc(description)}" />
<meta property="og:url" content="${ORIGIN}${path}" />
<meta name="theme-color" content="#faf7f2" />
<link rel="stylesheet" href="/assets/jobs.css" />
${schema}</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
<div class="topbar"><div class="wrap"><span>Hiring around Bournemouth now, and anywhere a surveyor registers interest</span><span>We reply within 2 working days</span></div></div>
<header class="nav"><div class="wrap">
<a class="brand" href="/"><i aria-hidden="true"></i>Damp Surveyor <span>Jobs</span></a>
<nav class="links" aria-label="Main"><a href="/#how">How it works</a><a href="/#pay">Pay</a><a href="/#requirements">Requirements</a><a href="/#faq">FAQ</a><a class="btn" href="/#apply">Apply now</a></nav>
</div></header>
<main id="main">
${body}
</main>
<footer><div class="wrap"><span>&copy; 2026 Damp Surveyor Jobs</span><span><a href="/privacy">Privacy</a></span></div></footer>
<script src="/assets/jobs.js" defer></script>
</body>
</html>
`;
}

const DAYS = [['Monday', '9:30 · 2-bed flat, BH8', false], ['Tuesday', '10:00 · 3-bed semi, BH9', true], ['Wednesday', '13:00 · Victorian terrace, BH1', false],
  ['Thursday', '11:30 · Buyer survey, BH14', true], ['Friday', '9:00 · Damp and timber, BH23', false]];

function applyForm() {
  return `<section class="apply" id="apply"><div class="wrap">
<h2 style="text-align:center">Apply or register your interest</h2>
<p style="text-align:center;color:var(--ink-2);margin:10px 0 0">Wherever you are. Takes two minutes, and we'll call you within two working days to talk it through.</p>
<div class="formbox">
<form class="form" id="apply-form" novalidate>
<label>Full name<input type="text" name="name" autocomplete="name" required /><span class="err" data-err="name"></span></label>
<label>Mobile<input type="tel" name="phone" autocomplete="tel" inputmode="tel" required /><span class="err" data-err="phone"></span></label>
<label class="full">Email<input type="email" name="email" autocomplete="email" required /><span class="err" data-err="email"></span></label>
<label>Postcode district<input type="text" name="district" placeholder="e.g. BH8" autocapitalize="characters" required /><span class="err" data-err="district"></span></label>
<label>Region<select name="region"><option value="">Choose your region</option>${REGIONS.map((r) => `<option>${r}</option>`).join('')}</select></label>
<fieldset class="full"><legend>Qualifications</legend><div class="opts">
<label><input type="checkbox" name="quals" value="CSRT" />PCA CSRT</label><label><input type="checkbox" name="quals" value="CSSW" />PCA CSSW</label><label><input type="checkbox" name="quals" value="FODCS" />FODCS</label><label><input type="checkbox" name="quals" value="Other" />Other</label>
</div></fieldset>
<fieldset class="full"><legend>How much work do you want?</legend><div class="opts">
<label><input type="radio" name="capacity" value="spare" />Spare days only</label><label><input type="radio" name="capacity" value="part" />2 to 3 days a week</label><label><input type="radio" name="capacity" value="full" />Full week</label>
</div></fieldset>
<label class="full consent"><input type="checkbox" name="consent" required /><span>I have PI and public liability insurance, and I'm happy for you to keep these details to review my application. <a href="/privacy">Privacy</a></span></label>
<span class="err full" data-err="consent"></span>
<button class="btn full" type="submit" style="width:100%">Send application</button>
<p class="err full" id="apply-error" role="alert"></p>
</form>
<div class="form-done" id="apply-done" hidden><p class="done-h">Thanks, we've got it.</p><p>We'll call you within two working days to talk through the work and the pay.</p></div>
</div></div></section>`;
}

function home() {
  const diary = DAYS.map(([d, job, on]) => `<label class="row"><input type="checkbox"${on ? ' checked' : ''} /><span class="d">${d}</span><span class="job"><span class="off">Off</span><span class="on">${job}</span></span><span class="tog" aria-hidden="true"></span></label>`).join('\n');
  const body = `<section class="hero" style="padding:0"><div class="wrap">
<div>
<h1>Work the days you choose. We fill them with paid surveys.</h1>
<p class="lede">Damp and timber surveys near you, booked and paid for. Turn a day on when you're free, turn it off when you're not. Surveys only, never remedials.</p>
<div class="ctas"><a class="btn" href="#apply">Apply now</a><a class="btn alt" href="#how">How it works</a></div>
<ul class="trust"><li>Paid per survey</li><li>No lead fees</li><li>No selling</li><li>No minimum days</li></ul>
</div>
<div class="diary" aria-label="Example availability diary">
<div class="diary-head"><b>Your availability</b><small>Tap a day to try it</small></div>
${diary}
<div class="diary-foot">Example only. Real jobs show address, access and customer notes.</div>
</div>
</div></section>
<section id="how"><div class="wrap">
<h2>How it works</h2>
<p class="intro">The work is already out there. We find it, book it and send it to you.</p>
<div class="steps">
<div class="step"><h3>Set your days</h3><p>Turn on the days you want work. One spare day, or the whole week. Change it whenever you like.</p></div>
<div class="step"><h3>Get booked surveys</h3><p>Customers book and pay a deposit with us. The job lands in your diary with the address and access sorted.</p></div>
<div class="step"><h3>Survey and report</h3><p>Do the inspection and write an honest report. No remedial quotes, no upselling.</p></div>
<div class="step" id="pay"><h3>Get paid</h3><p>${PAY.charAt(0).toUpperCase() + PAY.slice(1)}. Paid straight to your account the moment the customer has paid.</p></div>
</div></div></section>
<section class="band"><div class="wrap">
<h2>You survey. We handle everything else.</h2>
<div class="cols">
<div><h3>What you do</h3><ul><li>Choose your days</li><li>Carry out the survey</li><li>Write the report</li></ul></div>
<div><h3>What we do</h3><ul><li>Marketing and finding customers</li><li>Bookings, deposits and payments</li><li>Calls, reminders and rescheduling</li><li>Estate agents and access</li><li>Chasing anything owed</li></ul></div>
</div></div></section>
<section class="req" id="requirements"><div class="wrap">
<h2>What you need</h2>
<div class="req-grid">
<div>Qualification<small>PCA CSRT, CSSW or FODCS</small></div>
<div>Insurance<small>Professional indemnity and public liability</small></div>
<div>Own tools<small>Everything you already use on a survey</small></div>
<div>Good reports<small>Clear, honest, on time</small></div>
</div>
<h2 style="margin-top:36px;font-size:24px">Where we're hiring</h2>
<ul class="towns">${TOWNS.map((t) => `<li><a href="/damp-surveyor-jobs/${t.slug}">Damp surveyor jobs in ${t.name}</a></li>`).join('')}</ul>
<p class="intro" style="margin-top:20px">Somewhere else? <a href="#apply">Register your interest</a>. It only takes one surveyor for us to open in a new area.</p>
</div></section>
<section id="faq"><div class="wrap" style="max-width:860px">
<h2>Common questions</h2>
<div style="margin-top:24px">${FAQ.map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>
</div></section>
${applyForm()}`;
  return shell({ title: 'Damp Surveyor Jobs | Work the days you choose', description: 'Paid damp and timber surveys near you: hiring around Bournemouth now, and anywhere a surveyor registers interest. Pick your days, we fill them.', path: '/', body });
}

function jobSchema(t) {
  const posting = {
    '@context': 'https://schema.org', '@type': 'JobPosting',
    title: `Self-employed damp surveyor, ${t.name}`,
    description: `<p>${t.lede}</p>${t.paras.map((p) => `<p>${p}</p>`).join('')}<p>Pay is ${PAY}. You need a PCA CSRT, CSSW or FODCS qualification, professional indemnity and public liability insurance, and your own tools.</p>`,
    datePosted: POSTED, validThrough: VALID, employmentType: ['CONTRACTOR', 'PART_TIME'], directApply: true,
    hiringOrganization: { '@type': 'Organization', name: 'Damp Surveying Limited', sameAs: ORIGIN },
    jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressLocality: t.name, addressRegion: t.region, postalCode: t.postcode, addressCountry: 'GB' } },
    applicantLocationRequirements: { '@type': 'Country', name: 'GB' }
  };
  return `<script type="application/ld+json">${JSON.stringify(posting).replace(/</g, '\\u003c')}</script>\n`;
}

function townPage(t) {
  const body = `<section class="hero" style="padding:0"><div class="wrap">
<div class="page" style="padding:48px 0">
<p style="margin:0 0 8px"><a href="/">Damp Surveyor Jobs</a> / ${t.name}</p>
<h1>Damp surveyor jobs in ${t.name}</h1>
<p class="lede">${t.lede}</p>
${t.paras.map((p) => `<p>${p}</p>`).join('\n')}
<p><strong>Pay:</strong> ${PAY}, paid straight to your account the moment the customer has paid.</p>
<p><strong>You need:</strong> a PCA CSRT, CSSW or FODCS qualification, professional indemnity and public liability insurance, and your own tools.</p>
<div class="ctas" style="margin-top:20px"><a class="btn" href="#apply">Apply now</a><a class="btn alt" href="/#how">How it works</a></div>
</div>
</div></section>
${applyForm()}`;
  return shell({ title: `Self-employed Damp Surveyor Jobs in ${t.name}`, description: `Self-employed damp and timber surveyor work in ${t.name}, paid per survey. Pick your days, we book the surveys and take the payments. Surveys only.`,
    path: `/damp-surveyor-jobs/${t.slug}`, body, schema: jobSchema(t) });
}

function privacy() {
  const body = `<section><div class="wrap page">
<h1>Privacy</h1>
<p>Damp Surveyor Jobs is run by Damp Surveying Limited, registered in England and Wales, company number 17574155. Damp Surveying Limited is the controller of the details you send us.</p>
<h2 style="font-size:24px;margin-top:28px">What we keep and why</h2>
<p>Your name, mobile, email, postcode district, region, qualifications and how much work you want. We use them only to review your application and to contact you about surveying work. We never sell them or pass them to anyone else.</p>
<h2 style="font-size:24px;margin-top:28px">How long</h2>
<p>For as long as your application is open, and for up to 12 months after it closes in case more work comes up near you. Ask and we will delete them sooner.</p>
<h2 style="font-size:24px;margin-top:28px">Your rights</h2>
<p>You can ask to see, correct or delete what we hold about you, or object to how we use it, by replying to any message from us. You can also complain to the Information Commissioner's Office at ico.org.uk.</p>
<h2 style="font-size:24px;margin-top:28px">Cookies</h2>
<p>This site sets no cookies and runs no advertising or tracking scripts.</p>
</div></section>`;
  return shell({ title: 'Privacy | Damp Surveyor Jobs', description: 'Who holds the details you send with an application, what we keep, for how long, and how to have them changed or deleted.', path: '/privacy', body });
}

/** Writes public/jobs: the home page, the privacy page, each town, robots, sitemap and llms. */
export async function writeJobsSite(root) {
  const dir = join(root, 'public', 'jobs');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'home.html'), home(), 'utf8');
  await writeFile(join(dir, 'privacy.html'), privacy(), 'utf8');
  for (const t of TOWNS) await writeFile(join(dir, `${t.slug}.html`), townPage(t), 'utf8');
  const urls = ['/', ...TOWNS.map((t) => `/damp-surveyor-jobs/${t.slug}`), '/privacy'];
  await writeFile(join(dir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${ORIGIN}${u === '/' ? '/' : u}</loc></url>`).join('\n')}\n</urlset>\n`, 'utf8');
  await writeFile(join(dir, 'robots.txt'), `# dampsurveyorjobs.co.uk\nUser-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /jobs/\n\nSitemap: ${ORIGIN}/sitemap.xml\n`, 'utf8');
  await writeFile(join(dir, 'llms.txt'), `# Damp Surveyor Jobs\n\n> Self-employed damp and timber surveyor work, hiring around Bournemouth, Poole and Christchurch now and opening anywhere a surveyor registers interest. Paid per survey, agreed on a call first. Pick your days; customers are booked and paid for; surveys and reports only, no remedial work or selling.\n\n## Links\n\n- [Apply](${ORIGIN}/#apply)\n${TOWNS.map((t) => `- [Damp surveyor jobs in ${t.name}](${ORIGIN}/damp-surveyor-jobs/${t.slug})`).join('\n')}\n- [Privacy](${ORIGIN}/privacy)\n`, 'utf8');
  return 3 + TOWNS.length;
}
