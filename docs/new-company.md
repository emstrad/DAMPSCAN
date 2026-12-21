# Adding a survey company

Every survey company runs on the same systems as ATi, DampScan and BH Damp Survey: its own website on
DampScan's template, its own staff area (Surveys, Scheduling, Reports, Day sheet, Agents, Company,
Money and rates, Customers, My hours), its own books and split, Payouts through Stripe, texts from its own
name, its own patch for the booking form's times. All of it reads one file, `lib/survey-brands.js`.

## 1. Run the scaffold (two minutes)

```
npm run new-company -- --key=sw --name="SW Damp Survey" --host=swdampsurvey.co.uk \
  --town=Exeter --region=Devon --postcodes=EX,TQ --phone="01392 000000" --accent=#d9a441 --bg=#13233a
npm run build:pages
```

It copies BH Damp Survey's set-up under the new name:

| What | Where |
| --- | --- |
| The brand and its business (split Scott and Tom, half each, after 20% tax) | `lib/survey-brands.js` |
| Its business row, split, one survey per enquiry, its managers | `db/schema.sql` (end of file) |
| Its files on its own host, kept off the others' | `middleware.js` matcher |
| Home page, robots, llms, logo | `public/<key>.html`, `robots-<key>.txt`, `llms-<key>.txt`, `assets/<key>-logo.svg` |
| Prices page, Areas page groups | `content/pricing-<key>.js`, `content/area-groups-<key>.js` |
| Website, customer page and staff colours, staff menu | written by the build (`scripts/brand-kit.js`) |

To change the split, the colours, the patch or who it recruits for, edit its entry in
`lib/survey-brands.js` (and its `company_splits` row in `db/schema.sql` for the split) and rebuild.

## 2. Write its own words

The scaffold copies BH's words with the name and town swapped. Rewrite them before it goes live; the build's
checks fail on two sites sharing a sentence.

- The home page's copy (`public/<key>.html`), `llms-<key>.txt`, the prices page's words.
- Area pages: `content/areas/<key>-<town>.js`, one per town people type, then list them in
  `content/area-groups-<key>.js`.
- Services (`content/services/<key>-*.js`), guides (`content/guides/<key>-*.js`), a seasonal page
  (`content/seasonal/<key>-*.js`). Copy BH's as a pattern and rewrite every sentence.
- Its four list pages: a `<key>` entry in `content/hubs.js` (services, areas, guides) and `<key>.seasonal` in
  `content/topic-hubs.js`. Without them /damp-survey, /services, /guides and /seasonal are not found.
- In its registry entry: `region` (the postcode areas its form counts as ours and what it calls them),
  `landline` (the form's example number) and, if it has one, `findingsGuide`.
- A real logo in `public/assets/<key>-logo.svg` when there is one.

## 3. Set it up outside the code

- Vercel (the Vertise account): add the domain to the project; point its DNS at Vercel.
- Twilio: a sender named after the brand in `TWILIO_FROM_<KEY>`.
- Stripe Connect payouts: `<KEY>_PAYOUTS=on` once Connect is enabled.
- FormSubmit: activate the backup email for the new origin (the first enquiry sends a confirm link).
- Google Business Profile and its review link in `REVIEW_URL_<KEY>`.
- Ship through a PR as ever; `test/survey-brands.test.js` and `test/middleware.test.js` check the
  registry, the database and the host routing agree.

## 4. Its surveyors: the staff card

No code. Its patch appears on every staff card by itself (from the registry). Nobody is offered for its
customers until a surveyor covers its patch and has hours, so its form offers a call until then.

- Hire on Recruits (+ menu, Recruits and team): move the applicant to Hired, then Give them a login on their
  card. Their key (who they are on the diary and payouts) is their first name, or their own ("tomb") when
  someone already has it. Tick the new company's business; the passcode shows once.
- On their staff card (Team): tick the company's patch (and any other they cover), add their home postcode
  (only its district and place are shown). They set their hours and their Stripe payouts themselves from
  My account; the card shows when both are done.
