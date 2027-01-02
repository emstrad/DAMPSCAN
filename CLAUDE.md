# DampScan staff area and sites: the rules

Read this before changing anything. It records how the four businesses run
today and the owners' decisions behind it. A change must keep every rule
here unless the owner (Scott) asks for a different one in so many words; when
he does, update this file in the same change. `test/guardrails.test.js`
enforces the mechanical ones in CI.

## The businesses
- **DampScan** (dampscan.co.uk, Kent): damp survey and report only,
  independent, no remedial work sold. Public address is "East Malling, Kent
  ME19" only; never publish the street (service-area Google profile).
- **ATi Damp Survey** (atidampsurvey.co.uk, London). Runs Google Ads.
- Neither damp site mentions or links to the other (the owner's choice,
  6 Nov 2026: a caller doubted they were separate). No "sister practice",
  no shared email (DampScan shows none; its contact is a "Send us a message"
  link to the form, and its backup email goes from the server only), page
  roots carry a code (data-site s1, s2) so the shared files name neither
  brand, and on each host the other's raw files are not found (middleware.js).
- **BH Damp Survey** (bhdampsurvey.co.uk, Bournemouth; the owner, 20 Dec 2026): a third survey brand
  on the same systems, owned by Damp Surveying Limited and run as its own business with its own staff
  area and books, like Verge and CoolRight; split Scott and Tom, half each, after 20% tax and the
  surveyor's fee (a trigger on jobs), Ben not in it. Every survey brand is in `lib/survey-brands.js`:
  survey-wide code reads SURVEY_SITES, a business's figures read sitesOf(business) (DAMP_GROUP is ATi
  and DampScan), and a screen reads one business (`surveySites` in lib/access.js: ?area=bh, else ATi
  and DampScan). Never a list of brand names in a file (test/survey-brands.test.js).
  Adding a survey company is a quick add-on (the owner, 20 Dec 2026: "we plan to add many"):
  `npm run new-company` (docs/new-company.md) writes its registry entry (brand: host, files, patch and
  postcodes, palette, mark, form words; business: split, payouts, recruits, logo), its schema rows
  (businesses, company_splits, which a trigger on jobs reads for its split), its matcher lines and copies
  of BH's files, then its own words are written. Everything else reads the registry: the server,
  middleware.js, the page build, and the staff screens and colours, which `scripts/brand-kit.js` writes
  between brand-kit markers on every build (area.js's REGISTRY, so DSSURVEY gives names, labels and each
  business's sites; area.css, portal.css, header.css, staff/area.css). No code names a company after ATi
  and DampScan itself (test/survey-brands.test.js).
  Its staff area (`public/staff/area.js`, ?area=bh, in BH's green, its name only, no mark) has the
  survey tabs (no Lab) and its own Today (calendar.html?area=bh: its diary alone, its look, and Scheduling, +,
  Texts and What's next from there staying in BH; Today's company filters come from the company list, the
  owner, 20 Dec 2026: Today took him back to ATi and DampScan). Every staff link to a customer names its
  business (`page`, `jobPage`, `leadPage` in lib/alert-words.js, guard-tested), and a link opened in the
  wrong business reloads in the right one (Scheduling asks the card's site); the customer card reads its
  money and messages with the job's own business;
  one surveyor has one diary: free times, the day lane and Who's free count their surveys and holds in every
  business, while each screen shows only its own customers (lib/dispatch.js, lib/availability.js, best-fit);
  each survey business has its own Monday briefing, Friday money check, Last 24 hours and Money in, and
  ChatGPT's whats_next covers each; Money says the Stripe account is shared until BH has its own; every link to a survey or enquiry opens in
  its own business (DSSURVEY in area.js); its Company is Growth and Week only (`company-own.js`), as the
  company's money, tax and bank check are Damp Surveying Limited's, on ATi and DampScan's Company. Its
  patch is every BH postcode (lib/patches.js), which nobody covers until a Bournemouth surveyor has hours:
  a survey company's customers (its site, or a postcode in its patch) are only offered its own surveyors'
  times (`mayGo` in lib/patches.js, read by lib/best-fit.js; the owner, 20 Dec 2026: a BH enquiry was offered
  a Kent surveyor's 11am), so until then BH's form offers a call. Its form counts its own region as ours
  (registry `region`: BH and DT, "Bournemouth, Poole and Dorset").
  Its website (bhdampsurvey.co.uk, page code s3; the owner, 20 Dec 2026: white and green, ATi's light look
  with green where ATi has navy, and the name alone in the header, no mark; `light` in its palette):
  DampScan's template and booking
  form (public/bh.html, scripts/sites.js bh), its own words on every page (18 area pages for the BH
  towns, 11 services, 4 guides, prices in content/pricing-bh.js, a seasonal page, Our independence),
  robots-bh.txt, llms-bh.txt and sitemap-bh.xml; middleware.js keeps each damp site's files off the
  others' hosts. CoolRight's number moved to it (CoolRight has no number until it gets another). No
  reviews and no "Your survey page" tour until BH has its own (never another brand's). Its backup
  enquiry email goes where DampScan's does until BH has its own address.
  BH's money (the owner, 20 Dec 2026): a separate, referral fee business. Scott's and Tom's halves stay in its
  own account, split by hand; its surveyors are paid their fee through Stripe Connect (Express) the moment
  the customer has paid in full (`payouts: 'surveyor'` in lib/survey-brands.js, `lib/payouts.js`, from the
  card payment itself and the hourly run), each transfer funded from the customer's own card payment.
  Its Company's Payouts tab (`lib/payouts-view.js`, `company-payouts.js`, like Pay): owed to surveyors,
  coming once paid and paid this month, one row per surveyor opening their statement (each fee paid by
  Stripe or by hand and when, or owed with why and Mark paid), Stripe accounts folded beneath. Off until
  BH_PAYOUTS=on and Connect is enabled. What is left to set up (its own Stripe account and bank details,
  the owners' accounts) is in docs/bh-todo.md.
- **Damp Surveyor Jobs** (dampsurveyorjobs.co.uk, the owner, 20 Dec 2026): recruiting self-employed
  damp surveyors, Bournemouth first and anywhere a surveyor registers interest (it takes one to open an
  area; Recruits shows each postcode area with interest and whether a site covers it), no rate published
  (pay is agreed on a call first), in its own look (public/assets/jobs.css: paper, ink and plum),
  naming none of the survey brands; only its privacy page names Damp Surveying Limited, as the law
  asks. Built by `scripts/jobs-site.js` (home, privacy, a page per hiring town with JobPosting markup,
  robots, sitemap, llms) into public/jobs, served on its own host by middleware.js, which shows it
  nothing of ours (and keeps the staff area off BH's host). Applications go through /api/lead op
  apply into recruits (`lib/recruits.js`), one owners' alert (first name and district only), and are
  worked on Recruits (New, Contacted, Interview, Trial, Hired, Not going ahead with a reason).
- **Recruits and the staff card** (the owner, 21 Dec 2026: "a Recruits tab that links to all businesses",
  "create a staff card, similar to the client card, where we cover everything on that staff member"):
  `public/staff/recruits.html` belongs to every company (no business tab; the + menu and the Companies
  sheet's Recruits and team, and Settings' People), for the owners' code and whoever manages a business
  (`lib/staff-rights.js` mayUseTeam). Needs you now first (new applications, hired with no login, a team
  member with something missing), then Applicants or Team on a sliding switch. Team (`lib/staff-view.js`,
  `public/staff/team.js`) is everyone with a login, something missing first: no patch, no home postcode, no
  hours in the next fortnight, Stripe not ready where their business pays out; turned off folded last;
  closed applicants never in it. Each row opens the staff card (`public/staff/staff-card.js`,
  `staff-card-parts.js`, `/api/admin/team`, `lib/routes/admin/team.js`), one pop-up per person in the customer
  card's style: name, role tag (Owner, Manager, Surveyor), businesses, Call, Text and Email; the one next step
  in blue (Give them a login, Set their patch, Add their home postcode, Waiting on their hours, Send Stripe
  set-up); then outlined folds: Login and access (each business and its level, Rename, New passcode, Turn
  their login off or back on), Where they work (patches, home postcode, phone and email), Hours (the next
  fortnight, Open their hours), Pay (per payout business: their Stripe account and a fresh set-up link to
  Copy, Text or Email, never sent by itself; their owed, coming and paid, for the business's owners only),
  Their application and History (every change with who and when). The rules (`lib/staff-rights.js`,
  `test/staff-card.test.js`): each person's key (people.surveyor_key, the jobs.surveyor, hours, holds and
  payouts key) is set once and never shared or changed by a rename: a second Tom gets his own ("tomb")
  before he can sign in (also ChatGPT's add_person, `key`); the owners' code edits everything; a manager
  sees the people of businesses they manage, edits those who work only for them, grants only those
  businesses, never an owner, another manager or their own access (their own patch and home they may set);
  a work-level person opens no card and changes nothing. Only the owners choose a key; a manager's hire
  takes the one from their first name, and a key already on the diary, hours, holds or payouts (Scott's
  included, who has no row) is refused for a new hire (the independent review, 21 Dec 2026: a manager could
  hand a new hire Ronnie's diary and Stripe). A passcode shows once (Copy), is never stored
  readable, logged or in the history ("Passcode reset by Scott"), and a reset or a login turned off ends
  their sign ins (people.sessions_from) and their ChatGPT and Claude tokens, and stops their app alerts.
  A turned-off surveyor's past surveys stay editable; the day lane gives a home's area only, never its
  coordinates; a manager's card shows only what is booked in businesses they run. Turning a login off never deletes: with surveys or holds to come it is refused
  with the list (first name and district) until Turn it off anyway; then their hours give no free times,
  their sessions end and they drop off every list for new bookings, their history, past surveys and fees
  owed stay; Turn back on restores it. A patch or home changed under booked work moves nothing and says
  how many. A home postcode not real is refused plainly and the old one kept; only its district and place
  are shown, the full postcode only to whoever may change it, never in a list or alert. Each change writes
  only its own fields with its history line in one statement, so two owners on one card both keep theirs.
  A hired applicant with no login opens the card on Give them a login (their key, the businesses ticked,
  work level; recruits.person_id); one already on the team (same phone or email) opens theirs.
  Patches and homes live on the card (people.patches, a list; home_postcode, home_area, home_lat, home_lon),
  read through `lib/staff.js` (loadStaff once a minute, then patchesOf, homeOf, isActiveSurveyor,
  surveyorKeys synchronously; every async caller awaits loadStaff first). patches never set keeps the old
  rule (Tom London, Ben and Ronnie Kent, their home areas), also the fallback without a database; the patch
  list is every patch in the registry by name, so a new company's appears with no code change.
- **Verge Roofing** (vergeroofing.com) and **CoolRight** (coolright.co.uk):
  quoted trades, their own pipelines. Each business keeps its own workflow;
  never merge pipelines.
- Never touch, merge with or send to Surveymate. Resend is Surveymate's;
  nothing here sends email through it unless the owner says otherwise.
- Enquiry alerts are ntfy plus the installed staff app's own notification
  (both for every enquiry; Settings lists whose phones have it on). The email
  is only a backup copy through FormSubmit: everything on the form (the
  agent on its own lines), then a short UPDATE email for a time picked or a
  survey chosen after Book. Microsoft 365 sending
  (`lib/m365-email.js`) is off because the GoDaddy-run tenant refuses it;
  LEAD_EMAIL_M365=on turns it back on.
- Nothing is ever sent to a customer automatically: messages are words with
  tap-to-send links, emails are drafts the person checks and sends.
  Two exceptions the owners chose. Dot's replies (the owner, 21 Dec 2026: "it should auto-reply because it will be
  learning itself each day"): Dot, the owners' ChatGPT, answers customer emails itself through its own mail connector,
  never from this server, and only with words the reply check cleared (see Replies to customers, below). The other, the first
  (11 Nov 2026): customer texts through
  Twilio (`lib/texts.js`, `lib/text-words.js`, `lib/text-pick.js`,
  `lib/text-nudges.js`), seven steps, each worded for the situation as it
  goes (the owner's rules, 13 Nov 2026): 1 enquiry received (no time picked;
  a time asked for, only with Book it straight away off; or the estate agent
  letting us in; with the time picker on it waits ten minutes and is dropped
  if they booked online meanwhile, whose booked text goes at once; once a
  week per number), and a half-finished form with a mobile gets one polite
  "can we help?" ten minutes after they stop (held while still typing,
  dropped once they finish or book, once a month per number, never a sales
  text, a landline makes no to-do), 2 booked with the deposit link ("we've
  confirmed it with your estate agent" when the agent has the keys), with one
  deposit reminder two days after booking while the survey is over a day
  away (or by hand: Send deposit reminder in the job pop-up, managers, up to
  the day before, once a day, two minutes to undo, the owner, 16 Nov 2026), and the balance chased by
  hand once visited (Chase the balance in the job pop-up, managers, once a day, two minutes to undo,
  `lib/balance-chase.js`, the owner, 19 Nov 2026: a survey still on the old money, the ones the fresh start
  took out of texts (jobs.texts_off), gets the Revolut details from Settings and their first name as the
  reference instead of its page; never by booking date, since some booked before go-live paid the new way), 3 payment received (a deposit or part, paid in full, before or after
  the visit; online by card, a matched transfer or a tick by hand), 4 the survey
  morning at 9 (one starting 9:00 to 9:59 at 8:15 instead, from the every-minute
  call; one starting before 9 has none, the owner, 16 Nov 2026; asking for the deposit when unpaid, the agent letting us in
  said; none if booked or moved that day; no evening-before text), 5 report
  ready (balance due, or ready to view when paid), with one reminder three
  days on while the balance is owed, 6 your report once paid, 7 survey moved
  ("as you asked" for the time they asked for on their page, or agreed with
  their agent). Reminders are queued by the hourly run between 10am and 6pm.
  Dates read "today" and "tomorrow" where they are.
  Never on a cancellation, never to an estate agent (their own opt-in texts are separate, see the agent's page). One outbox: a text from a
  staff change waits two minutes (an undo or second change cancels or
  replaces it), one the customer caused goes at once; each is checked again
  and worded just before it goes, once per survey, kind and moment; a change
  to a payment or report more than two days old never texts. Sent from the
  brand name (TWILIO_FROM_ATI, TWILIO_FROM_DAMPSCAN); customers cannot reply
  (a reply typed by the team is the one text not from a template, see Message
  us), so each text is friendly and, once booked, points to their own page (pay,
  on my way, message us, ask to move) instead of a phone number (the owner's
  choice, 13 Nov 2026); the enquiry texts, with no page yet, give the number. Off until SMS_AUTO=on with
  TWILIO_ACCOUNT_SID and TWILIO_AUTH_TOKEN; while off the outbox keeps what
  would have gone, and SMS_TEST_TO sends everything to one test number. The
  Texts page (managers, in the Companies sheet and the + menu), one company at
  a time, shows what is waiting (edit, send now, stop), what went and whether
  it arrived (Twilio's signed receipts; a failure is a to-do); any text not waiting opens
  on a tap as it went, or as it would go now, with Send again (`lib/text-again.js`, the owner,
  18 Dec 2026: a fresh copy, words fixed, two minutes on Waiting to change or stop it, past
  the check that stopped the first, never to the agent's own number) and Open their card; and the wording
  per kind in the order a customer gets them, each opening as it lands on a
  phone (filled with an example) with its words and fill-ins beneath. A customer with
  no mobile (a landline or email only) gets no text; the owners get one to-do
  to email or call them instead. Length is no worry (the owner: a clear text pays
  for itself); the
  page link in a text is the short form (/m/<token>, middleware.js rewrites it
  to my.html). The go-live audit's rules (11 Nov 2026): no text between 21:00
  and 09:00 (the owner, 16 Nov 2026: 7am was too early; it waits;
  SMS_QUIET_HOURS=off only in tests); the morning text
  goes from any hourly run 9 until noon, once a day, never once the visit has
  begun or for a time still with the agent; a booked text is held while the
  estate agent confirms and goes once they have; a rebooking is texted, a
  booked text still waiting carries a quick move; the report texts go once per
  survey ("your report" whenever the balance comes after "ready"); a text
  stopped on the Texts page stays stopped; the agent's own number is never
  texted, except when the agency is the customer (`lib/agency-customer.js`, the owner, 18 Dec 2026:
  Eva at Evalon booked for a flat her agency manages): only when the customer's number is the
  agent's and their email is at the agency's own domain (the agent's email or website, never free
  mail); they then get the customer's texts and no agent alert for the same news; Twilio refusing a text is a to-do; any staff request sends texts
  whose two minutes are up, and so does /api/cron/texts, which cron-job.org calls
  every minute (UAT, 15 Nov 2026: a held text sat waiting once the staff page
  closed), resting 9pm to 8:15 without touching the database (`isNight` in
  lib/text-times.js, the owner, 29 Nov 2026: Neon bills awake time and the free
  plan's hours ran out; a rest never reads as stopped); Settings and the Texts page show whether it runs, and a text due
  overnight says it goes at 9am. Start fresh on the Texts page (owners, the
  owner's ask before going live, 15 Nov 2026) stops everything waiting and
  takes every survey already visited out of texts for good (jobs.texts_off),
  so customers part way through hear nothing new. Every survey counted as texted for its money once,
  before switching on. test/journey-dryrun.test.js runs one customer from booking to
  report with a pretend card company and Twilio; keep it passing.

## People and access (enforced on the server)
- Managers: Scott and Tom. Tom (manages ATi, DampScan) has his own login;
  Scott uses the owners' code. Surveyors: scott, tom, ben, ronnie, and anyone given a login on the staff
  card (Recruits), each by their key.
- My account (`public/staff/account.html`, `account.js`, `/api/admin/account`, the owner, 21 Dec 2026: "they
  can log in, set it all up quick, do what they need to do, see their hours, nice and slick"): anyone signed
  in as themselves (+ menu, My account; the owners' code has none): their name, key and businesses, their
  patch and home area as words (never the full postcode), the next fortnight's hours with Set my hours, and
  where a business pays them through Stripe, Set up how you get paid (their own fresh link, back to My
  account) and their own fees: owed, coming and paid with dates. Strict: the route reads the person from the
  sign in only, never the request; it is the one route a surveyor reads money from (their own fees, so the
  dispatcher's figures filter is skipped for it alone), never another's, the business's money or a
  customer's price (`test/staff-self.test.js`). A work-level person's Today is always every business they
  work for (BH's own Today, ?area=bh, sends them to it; `test/worker-today-e2e.test.js`).
- Work level, everywhere (Ronnie and Ben, the owner's choice 6 Nov 2026):
  the surveyors' staff area (`public/staff/worker.js`, `lib/worker-view.js`).
  Today lists only their own jobs (surveyed by them or assigned to them),
  their holds and their to-dos, never the company's money sections; the
  phone's bottom bar is Today, My hours, + (centred), Route and Search
  (Route is `day.html` as "My route": their own surveys in order with the
  drive from home, between each and home again, `lib/day-route.js`); the +
  menu is only Turn on notifications, Refresh and Sign out; no company
  tabs or pages (anything else sends them to Today). They never see money,
  but every customer's contact details are open to them, so a survey handed
  over at short notice can be reached before it is reassigned. They may
  only mark Surveyed and Report sent (on their own surveys, never a money
  step), attach a report and tap On my way; their Report done
  is their own check of the finished file and releases it, as a manager's Report
  ready does: on the customer's page (unlocked once paid) and texted two minutes
  later, the newest file on the card, no owner check and no reminder; a manager's
  Hold still stops it (`lib/report-check.js`, the owners' choice, 29 Dec 2026, replacing
  the owner check of 13 Nov); ChatGPT read-only
  plus those marks; no owners' alerts, only their own diary (below).
- Every filter lives on the server (`lib/figures.js`, `lib/work-only.js`),
  never only in the page. A work-level person reads only what their own pages
  use (`allowedRead`): every company route (money and rates, customers,
  enquiries, insights, Scheduling, the bank) refuses them. Their search hits
  are Call and Email chips, since they have no company pages.

## Hard technical limits
- Vercel Hobby: at most 12 files under `api/`. New endpoints go into an
  existing dispatcher (`api/admin/[action].js`, `api/cron/[task].js`).
- Vercel crons run once a day only (06:30 digest run, 17:00 evening run,
  London time all year). Each is listed twice in vercel.json, once per UTC
  hour (05:30 and 06:30, 16:00 and 17:00, with ?utc=H on the path), and the
  handler skips the one that is not London's hour (`lib/routes/cron/london-hour.js`).
  The evening route check is sent once per surveyor and day (route_sent).
  Anything hourly goes through `.github/workflows/report-due.yml`, which runs
  only in the VERTISE-DEV/DAMPSCAN mirror, where CRON_SECRET is kept.
- `db/schema.sql` is re-applied on every merge: every statement idempotent
  (`if not exists`, `on conflict`, guarded `do` blocks). Add new tables to the
  list in `test/migrate.test.js`.
- Stored files (enquiry uploads, survey reports, second reports, customer
  attachments and quotes, receipts) all sit under leads/ in Blob. The orphan
  sweep (`lib/sweep.js`) keeps every path any of those names and is never on a
  schedule (1 Dec 2026: the monthly run kept only the enquiries' files and
  deleted every report); run it by hand with --dry-run first, if ever.
- The repo is public: no secrets, keys or tokens in code, ever. Use env vars.
- Never store raw IPs (hash with IP_SALT).

## Writing code
- British English. No em dashes anywhere (CI checks). Files under 300 lines;
  split into a sibling module instead. Comments say why, not what. Match the
  surrounding style: plain DOM in `public/staff`, no framework, no build step.
- No model names in commits, PRs or code.
- Motion is shared site wide (`public/assets/motion.css`, imported by
  header.css and the staff shell.css): quick ease-out transitions, a press on
  taps, choices settle, pop-ups rise, steps slide in, nothing when the device
  asks for reduced motion. Keep new motion there, short (under 300 ms).
  Animation and drawing libraries: `docs/animation-toolkit.md` is the approved
  list, a menu and never an install list (the owner, 16 Dec 2026): add one only
  when a feature needs it, one engine a page, loaded only where used, and say
  which and why in the PR.
- Every staff page must work on iPhone, iPad and desktop: no sideways scroll,
  dialogs inside the viewport, 44px tap targets, 16px inputs.
  The websites too. `public/assets/fit.css` (imported with motion.css) keeps
  every field inside its box, iOS date and time fields included. Every pop-up
  fits the visible screen (var(--app-h, 100dvh), never vh: `public/staff/app-fit.js`
  measures it, since a home screen app on iPhone keeps the keyboard's height after
  it closes, the owner, 22 Nov 2026) and scrolls inside itself; the bottom bar
  steps aside only while a field is being typed in. On a phone every staff page
  is an app screen (the owner's choice, 22 Nov 2026, after the fixed bar kept
  floating mid-screen in the home screen app): the page never scrolls, only the
  body does, and the bar is a plain row beneath it, moved out of the body by
  app-fit.js (html.app-shell in shell.css); never position:fixed to the foot.
  The damp sites' booking form is the four-step one below (went live 16 Nov
  2026, the owner's go-live: `scripts/book-form.js` dampForm on every ATi and
  DampScan page, `public/assets/bf.js`, `bf-need.js`, `bf-done.js`, `bf-live.js`,
  `bf.css`); Verge and CoolRight keep the old form (`book.js`). The old form
  has no buyer box and no "report needed by" (removed by the
  owner). It is one small question per screen, nothing to scroll: you (name,
  email, postcode), the problem, the property (address typed by hand, no
  address finder, then "Phone number", optional with no hint text), "Who will
  let us in?" (damp sites: Me or The estate agent, a sliding two-way switch;
  the agent's name, phone and optional email
  only for the agent, kept in the enquiry notes, and the time picker skipped
  since the time is confirmed with the agent), then photos, a note and a
  previous survey, all optional. Phone boxes take only digits, spaces and a
  leading +, and must be a UK number of the right length (11 digits).
- Two checks catch what page tests never click into (the owner, 19 Nov 2026:
  Book it on an unbooked survey's card did nothing for a week): `test/lint.test.js`
  reads every script for a name used before it is set in the same function, a
  name that does not exist, and the plain slips (ESLint, a dev dependency), and
  `test/booking-e2e.test.js` books in a real browser at phone size against the
  real routes (a caller to their card, Cancel back to it, booked to the survey's
  card, an unbooked survey from its own card, back closing the top pop-up, any
  page error failing it). A new button that saves something gets a click there.
- Run `TEST_DATABASE_URL=postgresql://dampscan:dampscan@127.0.0.1:5432/dampscan npm test`
  (mass failures mean local Postgres died: `service postgresql restart`),
  `npm run build:check`, and the em dash check before pushing.
- Ship through a PR to main, wait for CI to pass, then merge. Never merge red.
  CI runs the tests in six parts side by side (`scripts/ci/shard.js`; each file on its own fresh copy of the database, `run.js`, so order never matters; "Schema and tests" is the one name that says all passed) and, after a merge, not a second time when main
  is file for file what the PR passed (`scripts/ci/already-passed.js`; any doubt, or a change to the checks, runs them all again; the owner, 31 Dec 2026).

## How every page is built (locked in by the owner, 28 Oct 2026)
Everything new, and every change, follows these. `test/guardrails.test.js`
checks the mechanical ones.
- Urgent first. Each screen leads with what needs doing now (Needs you now,
  the one next step, Nobody in touch yet); everything else is one tap away
  in a folded line. Nothing important is ever hidden, only folded.
- No explaining paragraphs. Headings and labels say enough; an empty state is
  a few words ("All matched."). Only a where-it-lives pointer or a warning
  before a change may stay (at most four on staff pages, guardrail-counted).
- Calm and compact: contacts and maps as one row of small chips; the number
  or email written small beneath; dark theme fields everywhere.
- One customer, one journey. Every page reads the same stage (`lib/journey.js`)
  and offers the real next steps (Move to: New, Contacted, Waiting, Gone cold,
  Booked, Not going ahead; Unbook). Nothing about a customer is ever deleted
  by a step; it is moved, closed with a reason, or cancelled, and logged in
  their history. A new feature joins this journey rather than starting its own.
- One card per customer everywhere (the job pop-up and the Scheduling card),
  never a new kind of card.
- Never a coloured stripe on one edge of a card or box (a thick top or side
  border in an accent colour), anywhere on the sites or the staff area (the
  owner's hard no). Flag a card with its whole outline or a small tag.
- Calm screens (the owner's preview, 16 Nov 2026): one set of parts in
  staff.css (`c-` classes): a summary panel first, then rows that open (a
  count or figure at the right, a blue arrow), tiles you tap lighter than the
  page, small tags, one next-step box, drive pills; spacing 8/16/24; colour
  only for meaning (green done, amber owed, blue the one action). Tabs (the owner's pick, 16 Nov 2026): a company's
  sections are underline tabs on one line that scrolls on a phone (area.css);
  their parts one sliding switch beneath (`.sub-tabs`); never rows of pills that wrap. A page its tab
  already names shows no second heading (sr-only, or .tab-h1 where surveyors,
  who have no tab row, still need it). Pay is a
  summary then one row per person (Corp tax once, in the summary), the book
  as one line with the other a tap away, surveys and the split folded as rows; the bank check shows one
  line at a time (Skip or OK), everything settled folded beneath. The damp customer
  card (`public/staff/pop-journey.js`) is in journey order: Call, Text,
  Directions and Email tiles, the one next step (with its own tick, Deposit paid
  or Paid in full, and not said again under Needs doing, whose rows inside the
  card have no Open or Call), a page message to reply to,
  needs doing and to-dos, then one line each for Visit (where, what to check, the
  note for the surveyor a manager writes and a surveyor reads, and, for managers,
  the date and the agent's tick while booked), Money (how the price is made up, the
  ticks, their page, Who gets what folded inside; surveyors have none), Report (a
  surveyor's once the visit has begun), History (a reply by text at its top) and
  Details (photos and files counted apart), each saying what it holds beneath (Visit
  no second set of contacts), Not going ahead last (the owner's tidy-up, 10 Dec 2026:
  nothing more than one fold deep but emails in History); to-dos are rows with a round tick
  and one add line, the history a quiet timeline of dots under one composer
  (what happened, the words, send), and
  buttons in pop-ups one soft style (blue only for the one next step); the Scheduling card matches it (the
  same top and tiles, Book it in in its own box with the best times). Each part of the
  customer card is its own outlined card, so what a fold holds sits inside it, a
  fold inside a part a quieter row; the estate agent (Call, Email) sits under the
  contacts at the top, not in Money (the owner, 18 Nov 2026), with Getting in beneath
  it. Blue only for the one next step (the maps, Move and the like are soft); no
  button a surveyor's login cannot use (Edit details, Move, Unbook, the to-do's
  Owners choice). One card from the first email to the report (the owner, 31 Dec 2026: "client card better"): the enquiry's and
  the survey's are drawn from the same parts (`public/staff/card-parts.js`, `card-parts.css`, `lib/card-view.js`) in the same order:
  who they are, where they are up to, what they are waiting for from us, the one next step, to-dos, Everything so far (the latest
  line, the rest folded), then What we know: what their files and photos showed, each with its file and page, the bedrooms and the
  survey our rules give (`lib/known.js`). A person says a fact is not right or sets the bedrooms there, and that beats every reading,
  later ones too (customer_facts.gone_by_person); surveyors read it and change nothing (`test/one-card-e2e.test.js`).
- The phone's back (iPhone swipe, Android button) closes the pop-up on top,
  never leaves the page while one is open (`public/staff/ui.js`, every staff
  page; the owner's review, 18 Nov 2026).
- Shared look: motion.css and fit.css on every page; anything marked hidden
  stays hidden (no empty pills); 44px taps, 16px inputs, pop-ups inside the
  visible screen; checked at phone size before shipping. Locked in by CI (the
  owner, 16 Nov 2026: "every new build has to fit these rules"):
  `test/pages-phone.test.js` opens every staff page at 390 x 844 in a real
  browser and fails on sideways scroll, a field under 16px or white, a tap
  under 44px, a stripe on one edge or a heading repeating its tab (and proves
  it catches each); `test/guardrails-rules.test.js` fails on free-text
  matching that stops at a full stop, a system to-do the sweep cannot close,
  pill tabs, a repeated heading and white fields. Headings are sentence case;
  no emoji on staff screens. Every filter row on a page (`.ranges` or `.pills` with
  role="group") is the sliding switch, never wrapping pills; capitals only on the
  logo, `.c-label` and table heads (guardrail-checked); figure tiles read "Scott",
  "Surveys done".
- Nothing reaches a customer by itself (see The businesses), but the texts and Dot's replies.

## Alerts (staff app, texts, ntfy being retired)
- ntfy is not used any more (the owner, 30 Dec 2026): alerts are the staff app and the owners' texts, so nothing
  new depends on ntfy or asks for a topic; what is said of it below is how its code behaves while a topic is set.
- The owner is retiring ntfy (31 Oct 2026). Every alert ntfy got goes to the
  installed staff app too (`lib/notify.js`): to the owners' code and the
  managers of that business only, never a work-level person; an owner in
  APP_DIARY_ONLY (default Ben) hears only their own diary. Each surveyor's
  diary (booked, moved, taken off, cancelled, pencilled or requested, and the
  evening route check) goes to whoever signs in under that key
  (`pushToSurveyor`, lib/push.js); an owner on the owners' code with no login of
  his own (Scott, OWNER_NAMES) hears his on the phones on that code (the owner,
  30 Dec 2026). Routine staff changes stay quiet. A to-do
  set for one person buzzes only them. Removing NTFY_TOPIC (and the
  NTFY_TOPIC_<NAME> feeds) in Vercel switches ntfy off; nothing else changes.
- Alert texts to the owners (`lib/staff-sms.js`, Scott and Tom, ALERT_SMS_TO
  with the Twilio details): a new website enquiry, a time picked online, and
  from a customer's page a message (who and their words, up to 300
  characters, the owner's ask, 14 Nov 2026) or a move asked for, only; with the
  customer's number to tap (the owner's choice) and a link that opens their
  customer card (a damp job's link is Surveys, #job-N, which opens it); never a street. ntfy and the app still go too.
  Everything else stays in the app and the morning summary.
- Customer details in alert text: first name and postcode district only.
- Off by the owner's choice: the 06:30 "Good morning" digest push
  (`MORNING_DIGEST=on` restores) and the evening "Tomorrow" push
  (`EVENING_DIARY=on`).
- Change alerts say only what happened ("Booked Kim for Tue 20 Oct at
  09:00."); title is the business, plus a colleague's first name when it was
  them. Never "Owners", never "via ChatGPT". Changes to one job within a
  minute are one alert (per-job ntfy sequence id, 1 minute delay).
- Change alerts are kept in the app (the notifications row, for catch-up and
  the digest) and only pushed to ntfy with ACTIVITY_PUSH=on, to protect the
  ntfy daily limit for enquiries. After a 429, pushes below priority 4 are
  skipped for a minute; priority 4 and up are always tried.
- On: new enquiries (a damp one opens its Scheduling card; one untouched two
  hours in working hours is nudged once, `lib/enquiry-nudge.js`), report overdue (24h after survey end, with Report sent
  button), survey not paid in full (morning after, with Paid/Deposit
  buttons), overdue invoices, half-finished forms, to-dos, competitor watch.
- Alert buttons use signed, 3-day tickets (`lib/quick-action.js`).
- Alerts go before the answer (the owner, 19 Nov 2026: app alerts came late or
  not at all): a staff change's answer is held until its alerts, diary pushes
  and texts have gone (lib/activity.js), since Vercel may freeze a function once
  it has answered; the app alert goes side by side with ntfy, never waiting on
  it; how many phones each reached is kept (notifications.app_sent) and shown in
  Settings; a second alert about the same customer still buzzes (renotify).
- ntfy.sh's free tier has a daily message limit (anonymous: per sending IP,
  shared on Vercel); past it every push is refused with 429. Each refusal's
  reason is kept (notifications.push_error) and shown in Settings, "Are alerts
  getting through?". NTFY_TOKEN (an ntfy account, paid tier for headroom)
  takes the limit off the shared IP.
- Each surveyor's own feed (`lib/surveyor-alerts.js`): the owners (Scott,
  Tom) keep the main topic with everything; NTFY_TOPIC_BEN, NTFY_TOPIC_RONNIE
  (and NTFY_TOPIC_TOM if wanted) only hear their diary: booked for them,
  moved, taken off them, cancelled, and times pencilled or requested for
  them. Hooked once in lib/activity.js, so every route and ChatGPT count;
  surveyor_told stops repeats. First name and district, never money.

## Staff area behaviour the owners chose
- Today is a vertical week timeline; jobs without a confirmed date sit in
  "Not booked in yet", never on today. Below it only: Collect deposit,
  Collect paid in full, Send survey report (and CoolRight warranties).
- A damp survey whose day has passed with nothing paid is under Collect paid
  in full even while still "booked".
- A booked damp survey becomes Surveyed by itself once its visit is over
  (start plus the rate card's minutes and extras) or its report is uploaded,
  with a line in its history (`lib/auto-surveyed.js`, UAT 15 Nov 2026): on staff
  requests, the every-minute texts call, the hourly run and a report upload.
  Never one waiting on the agent. Moved after that to a time still to come, it is Booked again (jobs_visit_again, a
  database trigger, so every way of moving it counts; the owner, 24 Dec 2026: Tarnue's page still said surveyed),
  never one with a report; On my way and the late report and unpaid alerts start afresh for the new visit.
  Odd cases around a visit (the owner, 24 Dec 2026, `test/visit-edges.test.js`): one that didn't happen but was marked done
  by the clock, with no report, has "Visit didn't happen" in the job pop-up (managers, `public/staff/pop-missed.js`,
  `lib/no-visit.js`): wait for a new time (Unbook), Postpone or Not going ahead, which Scheduling and ChatGPT take too. Paid in
  full before the visit is over never makes it Surveyed (`lib/visit-over.js`). One still waiting on the agent when its day passes
  still reads access being arranged on their page. A booking or move whose text could only arrive once the visit has begun
  (put in at night for 8 the next morning) texts nothing: one owners' alert and to-do to ring them (`lib/late-text.js`).
- Timeline cards show survey type and surveyor; cards show phone and email.
- What's next (`public/staff/todo.html`, `next-up.js`, `lib/next-up.js`, the owner,
  19 Nov 2026: the To-do page becomes "what's going on", replacing "Customers who
  need something"): every open ATi and DampScan customer once, worked out from the
  facts (lib/journey.js stage, follow-up dates, their page, texts), with one next
  step, why and since when, the last contact, money owed, an Old money tag and
  their to-dos (tick and add right there). Lanes: You (Needs you now first: a move
  or message from their page, the agent asking, a new enquiry untouched two
  hours), Them, Agent, Booked, with Gone cold folded; a deposit or balance goes
  from Them to You once it is ours to chase (48 hours after booking or close to the
  day; three days after the report). Verge and CoolRight join as rows in You from
  lib/work.js (`lib/next-up-other.js`). A search finds anyone. Every row is also
  kept in customer_state for ChatGPT and Claude. "All to-dos" (add, Mine, Set by
  me, Failed, Done) is folded beneath, newest first, each with how long it has
  been waiting. Managers reach it from + and the header; a surveyor keeps the
  quick drawer of their own to-dos. Folded at its end is "Last 24 hours"
  (`lib/overnight.js`, the owner, 19 Nov 2026: one place to look): enquiries by
  source, money in, booked, reports, emails filed and texts, then every check
  (hourly run, card payments against Stripe, the inbox sweep, email reading),
  folded, "All sweet" or amber when a check needs a look. Beneath it, "Money in"
  (`lib/money-in.js`, the owner, 20 Nov 2026: payments ticked boxes but nothing
  showed the flow): every payment of the last 30 days by day, newest first (card,
  Tide, bank feed, added by hand, refunds as money out, and a tick with no money
  recorded behind it), each pound once, each row opening the customer card.
  Only what needs doing (the owner, 31 Dec 2026: "really clean, really simple, only what actually needs to be done"): a person is
  one line however many cards they have (same email, or same phone and first name, in one business, `lib/next-up-lines.js`; two
  people on one number both keep their line), the latest thing, and what came before folded under it as "Before this" with their other cards, Call and Email,
  who has them, to-dos and draft. Five lines, then "And N more"; Today's enquiries and Replies to customers sit beneath. Somebody who
  emailed, wrote on their page or rang and got nobody is owed a reply (`lib/owed-reply.js`), worked out from the card and never ticked:
  an email, text or call back settles it, or "Already answered" (a note of who said so); a thank-you or an automatic text, or one a tick set off, never counts
  either way, and a visit made or a report done settles whatever they wrote before it. A checked reply waiting reads "Reply is ready". A to-do the facts overtook pulls nobody forward, and a deposit or balance
  waits longer while the texts chase it. `test/owed-reply.test.js`.
- Code for anything with a right answer, AI only for judgement (the owner, 19 Nov
  2026). The hourly card check (`lib/stripe-check.js`, in report-due) puts every
  Stripe payment of the week beside its survey to the penny, read only: not
  recorded, a different amount, a refund or dispute not on the survey, or a
  payment on no survey each make one owners' "Card check" to-do, which closes
  itself once it lines up (stripe_issues, check_runs). The scheduled Claude
  "Inbox sweep and morning brief" (05:48 and 14:48 London, Microsoft 365 and Ati
  connectors) only reads email: files it on cards, adds anyone new, one owners'
  list of who is waiting (sweep_done, which also lets Settings and What's next show
  it ran); never books, ticks, sends or drafts. Its morning page, the ATi morning
  brief (a private page in ATi's colours, the same link each day), is built only
  from morning_brief (`lib/mcp/sweep-tools.js`), the same figures as the app.
- The brain's memory (the owner, 19 Nov 2026): the journal table, written by the
  database itself (triggers on jobs, leads, job_payments, sms_outbox, todos,
  portal_events and bank lines), so every change from any route, ChatGPT or a
  scheduled run is kept: an update only what changed, a history entry only its
  new lines, quiet stamps left out, never blocking the write. What came before was
  read in once from the cards' history, texts, payments and the audit trail.
- Survey cards show a small report countdown (24h from survey end, red when
  over) until the report is ticked sent. Survey end is the start plus the rate
  card's minutes on site (an untimed survey ends with its day); the board,
  Today, Reports and the overdue alert all use this one deadline (lib/surveys.js).
- Clients is the "Customers" tab:
  everyone first (then upcoming, past), repeat customers tagged, and a damp
  customer opens the one customer card.
- Leads stays the marketing view (failed forms, landing pages, sources) and
  is joined to the work: each enquiry shows "Where now" (its stage, opening
  the customer), the old Stage column is "Form" (Sent or Partial), and "What
  enquiries turned into" (`lib/lead-outcomes.js`) gives enquiries, booked,
  paid and (managers) money by landing page and by source, phone callers
  apart. A part-finished ATi or DampScan form has "Book them": it becomes a
  full enquiry in New on Scheduling (noted in its history) and its card opens.
  It no longer waits for anyone (the owners' choice, 10 Nov 2026): step 1 is
  saved quietly on the server the moment it is filled in (no email, no alert;
  the finished form replaces that draft), and a form left half done becomes a
  Scheduling card in New by itself, flagged "Didn't finish the form", with one
  alert: the moment they leave the page, with the dropout email (the owner,
  18 Nov 2026: Alex's card came half an hour after the email), or after half an
  hour for a step 1 a phone never said goodbye to (`lib/partial-cards.js`: when
  Scheduling loads, hourly, on each new form and the daily runs). Coming back to
  finish in the same visit folds that card into the finished form (its history
  carried over; Leads still shows the partial). Not when the same visit, email
  or phone finished the form or is already booked. Leads still reads it as
  Partial, and it never counts as a website booking.
- The survey companies' menu (the owner, 31 Dec 2026: "we've got so many tabs now": 23 in two rows down to seven in one, `public/staff/survey-nav.js`,
  `test/staff-menu.test.js`): Dashboard, Customers (Next, Board, Reports, Texts, Everyone), Diary (Booking, Day plan, Hours), Money (Pay, In and out, Bank check,
  Accountant, Prices), Growth (Plan, Last week, Website, SEO, Agents, Records), Assistants (Replies, Checks, What they did, Run sheet) and Team (Surveyors, Applicants, Leaderboard). A tab's parts are a
  switch beneath it, each a page or a panel of company.html by its #name, so every old link and alert still lands. A new screen goes under one of the seven, never a tab of
  its own. Owners' parts show to the owners only; a manager of one brand opens on Customers. BH has the same menu without the Dashboard and Assistants, with Payouts in
  Money. The Lab is Settings, On the websites. "Company" below means these panels.
  Customers in the dashboard's look (the owner, the same day, `customers.css`): a name opens that person's card where you are, never another page. Next is What's next with
  Last 24 hours and Money in folded at the end; Board (`surveys.js`) is every survey by stage as small tiles, one stage at a time on a phone; a report row shows its one next
  step, the rest under More.
  Money the same way (the owner, the same day, `tiles.js`, `tiles.css`, `test/money-tabs-e2e.test.js`): figures as same-size tiles, what is behind each in a pop-up where the
  work is done, and a to-do opens the exact tile (`tile` beside `tab`). Pay opens on owed, tax and coming; In and out on money in, costs and profit, then payments of the last
  30 days (`money-in.js`; BH's stays on its What's next), tax, card payments, VAT, ways to lower the tax and the Money board; Bank check says how far it reaches; Accountant on
  what to put right, the next date and the year. Money and rates retired, as its earnings repeated Pay: Prices (`prices.html`, managers) is the one price list, a tap to change
  one survey for new bookings at every survey company; the tax and the split are on Pay, and a survey by hand is New survey. jobs.html redirects there. A new page behind the
  dashboard uses `DSTILES`.
  Growth as one story (the owner, the same day, `test/growth-tabs-e2e.test.js`): Plan opens on surveys a week, the next surveyor and this month's bookings, then the plan, then a
  tile for each source, Google Ads (with a box to log a month's spend), the booking form, website problems, agents, the average job with twelve months (`company-year.js`), ratings
  and what people ask about. Insights is Verge's and CoolRight's only: a survey company's old link lands on Growth. Last week is its four figures and the week ahead, never the
  dashboard's list again. Bank details and VAT, and which pages get used, are on Settings (`settings-business.js`, `settings-usage.js`).
  Assistants (`lib/assistants-did.js`, `company-did.js`, `test/assistants-team-e2e.test.js`): each assistant by its own name with what it did this week, from what catch_up reads;
  whether every run went; what may act by itself; their limits (the same form as Settings, `DSLIMITS`). Team is the menu's Surveyors and Applicants, one page (`?view=`).
  Diary (`test/diary-tabs-e2e.test.js`): Day plan is a column per surveyor with their drives, a name opening their card there; Hours opens on everyone side by side for two weeks
  (`hours-everyone.js`, a day with nobody in amber), a tap on a name for their calendar. The words of each text open from Settings, not beside the day's texts. Left to set up says
  things in plain words, a key's own name last and only while it is needed (`lib/readiness.js`). The dashboard's Last 24 hours opens there.
- Company (`public/staff/company.html`, Scott and Tom only: the owners' code or
  whoever manages both damp brands, the owners' plan, 15 Nov 2026): one hub for
  running the business, tab by tab, replacing Bank, Dashboard, Insights and
  Records as each tab lands. It opens on the Dashboard (the owner,
  31 Dec 2026: "open the company page up and see everything we need", `lib/company-dashboard.js`, `company-overview.js`,
  `company-dash.css`, `?view=dashboard`; tabs in `company-tabs.js`, each remembered in the address). No list at the top (the
  owner, the same day: "I don't like the list at the top"): three pictures (Growth as a ring against the target, Money this month beside
  last, the Diary's next seven days), then three panels of rows (The work: Customers, Emails, Reports; The company: Pay and tax, Paperwork,
  Last week; Keeping it going: Team, Websites, Run sheet). Each part is one figure, how it stands (green, amber, or filled when it cannot wait) and the
  one thing to do in words; every tile is the same size whatever is in it, never growing in place, and
  opens to a full pop-up with its picture, its to-dos and its people (the owner, the same day), so nothing is lost; one with no more to say goes straight to its page. "7 of 12 need you" sits at the top right. Made easier (the
  owner, the same day: "world class"): Customers, Emails and Reports open to the people waiting, longest first, each with Call (one a colleague has goes last
  with their name and no Call); the Diary opens to the week's surveys; last 24 hours is one line at the top. It refreshes each minute and on coming back, an open
  pop-up keeps up and a figure that moved glows once; the ring and bars draw themselves on first opening (longer than 300 ms, by the owner's ask, none with reduced motion). A lost
  connection keeps the figures and says when they are from, and one part failing never takes the page down. The Diary warns of surveys in the next 7 days with no deposit (never one
  still waiting on the agent). "For Scott and Tom" (`lib/decisions.js`, owner_decisions, `company-decide.js`; the owner, the same day) is their agenda: decisions only the two of
  them can make, added by either or an assistant (decision_add), agreed only by an owner on the page with what was agreed, kept and put back, never deleted. Charvis's replies are read there too (`charvis-replies.js`; the owner, the same day:
  "where do we even go to check the responses?"): a tile at the top opening them one at a time, their email beside the reply, Right or Not right, then Send it, Change it or Don't
  send once live, and Go live with a second tap; `company.html?open=replies` opens straight on it. The same rules and route as on What's next. Where a tap lands (the owner, the same day: "the wiring isn't good enough"; `test/dashboard-taps.test.js` taps them all): a name opens
  that person over the dashboard (a survey's card, or an enquiry's through `lead-pop.js`, which is Scheduling's card and its booking form, `sched-book.js`, one piece for both), a
  job opens the exact box (`company-do.js` for the ads spend, `DSCOPAY.open` for a payment or last month's salary), everyone waiting is listed there, and closing leaves you
  where you were. The link at the foot says the page it opens by name. Every figure comes from the page it opens, never worked out again, and one that could not be read says so,
  never a nought. The company year is folded beneath. A new part of the business gets a card here. Its business figures
  (`lib/company-overview.js`, `?view=overview`, also ChatGPT's company_overview) are: Needs you now (the tax pot short, each person
  owed, surveys done and not paid, a salary for Scott or Tom or the Google Ads
  spend not logged for last month, last month's bank check not done from the
  3rd, the VAT threshold near), each opening where
  it is put right; then this month against last (money in, surveys paid,
  profit, enquiries and booked), booked ahead, the company year heading for
  (the last three full months' pace for the months left, profit at this year's
  margin, its corporation tax) and the last six months. Pay (`lib/pay-book.js`, `company-pay.js`,
  `/api/admin/pay`): cards for Corp tax, Scott, Tom, Ben and Ronnie with what is
  owed now (earned less paid out), each opening a statement with a running
  balance and Record a payment (paid_out, never edited, removed only with who and
  when); below, every survey done in the period with its split, the name opening
  the customer card. A survey counts once paid in full; its card fees come off
  the top (all fees absorbed by everyone, the owners' choice), then the job's own
  waterfall; a cancelled one drops out; unpaid work shows as coming. The check
  line proves money in equals what is shared. Running costs come off before
  anyone is owed (the owner, 20 Nov 2026: Pay showed more owed than the company
  had once Ads and software were paid): every cost logged on Money from the
  cut-over, a month at a time, shared Scott, Tom and Ben by the split
  (`runningCosts` in lib/pay-book.js), a "Running costs" line a month on their
  statements and "costs off" on their row; Ronnie is paid his fee alone, tax is
  set aside on the price, and the Revolut book is kept as it was paid. Money's who
  gets what, Overview, Accountant and Paying yourselves read the same owed
  figure. The split for new surveys is the
  owners' to change there (job_settings); booked ones keep theirs. From the
  go-live (the owners, 19 Nov 2026: Ben earned more than Scott on a £715 survey
  he never went to): no lead fee; after tax and the surveyor's fee, Scott 40%,
  Tom 40%, Ben 20% (jobs.shares, `cleanShares` and `splitBy` in lib/splits.js),
  on every survey on the Tide and Stripe book, backfilled by schema.sql; the
  Revolut book keeps the old waterfall as it was paid. The stored split on each
  job is kept in step with its price and rates (`lib/pay-sync.js`, hourly and
  before ChatGPT's list reads it). Who gets what on one survey
  (`lib/pay-moves.js`, `public/staff/pop-split.js`, the owner, 17 Nov 2026: Scott
  and Tom both went to a survey): the job pop-up's folded "Who gets what" line
  (owners, under Money) shows each person's share and moves a set amount from
  one person to another on that survey alone, with a reason, the new figures
  shown before Move; never more than they have, the total never changes, each
  move a line in the customer's history and taken back (never edited) with who
  and when (job_pay_moves). Pay, statements, Overview, Money, Week and ChatGPT's
  list (lib/job-totals.js) all read the moves. Two books (the
  owners' fresh start, 16 Nov 2026): the money moved from Revolut (pots) to
  Tide and Stripe on 15 Nov 2026 (CUTOVER, the first card payment), so Pay
  opens on Tide and Stripe: surveys whose money came in there (a card payment,
  a reconciled Tide line, or a tick by hand from 16 Nov; ticks on the 15th were
  Revolut money caught up, the owner, 16 Nov 2026) and payments made from it, every balance starting from nothing (deposits show as
  coming); the Revolut book before it is kept as it was, one tap away
  ("Revolut (old)", its balance said in one line on the new view), and a
  payment recorded there settles a Revolut balance (paid_out.book). Four surveys done before go-live
  whose balances went into Revolut on 17 to 20 Nov, ticked by hand after the
  cut-over, are the Revolut book (jobs.money_book 'old', set once in schema.sql,
  the owner, 28 Nov 2026: not the company's money, for tax), their shares kept;
  no button for it, as it will not happen again. A survey the customer will never finish
  paying is settled at what came in (jobs.settled_pence, set case by case in
  schema.sql, no button, the owner, 29 Nov 2026: Shahid paid the deposit only):
  that money is shared, each person the same part of it as of the full price
  (a surveyor's fee taken first would leave the others owing), the survey reads
  Closed (off every chase and report list), and their page still shows the rest
  owed with the report locked (a tick stands for the settled amount) They are listed in What's next's
  Missing payments, folded under Your move (that lane only: each with what is
  still owed), and nowhere else asks for the money. Every
  survey is tagged with where its money came in (Paid by card for Stripe,
  Paid into Tide, Paid into Revolut), and each statement shows the new book,
  a "Moved to Tide and Stripe" line, then the Revolut lines folded beneath,
  each book with its own running balance; Overview's owed figures are the
  new book's. Scott and Tom
  take a salary (about £12,570 each) and dividends; Ben and Ronnie invoice.
  Money (`lib/company-money.js`, `company-money.js`, `?view=money`): money in
  (surveys paid in full), every cost (Ronnie's and Ben's shares, card fees,
  texts at SMS_PENCE each, salaries recorded on Pay, and the expenses log with
  receipts, Google Ads among them; dividends are not a cost), profit,
  corporation tax on the company year's real profit (1 Dec to 30 Nov; 19% to
  £50k, 25% over £250k, marginal relief between) against what was set aside,
  the VAT threshold over the last 12 months with when it would be reached, and
  ways to lower the tax, each with its saving, as prompts for the accountant. Company money only (the owner, 20 Nov 2026: Overview and Money still
  counted Revolut money): Damp Surveying Limited was incorporated on 10 Nov 2026
  (`lib/company-start.js`), its first year runs to 30 Nov 2027, and its money is
  the Tide and Stripe book; the Revolut book is the business before the company,
  viewed on Pay alone while the move finishes, never named on Money, Overview or
  Accountant and never in profit, tax, VAT or the months (the owner, 20 Nov 2026). Money also shows where the money
  went (in, card fees, tax pot, surveyor fees, shared, to the penny), who gets
  what (each person's fees and share, owed now, opening their statement), card
  payments (taken, Stripe fees and rate, refunds, paid into Tide and still in
  Stripe, read live) and tax (profit, corp tax due, set aside, in tax savings,
  paid to HMRC, still to move) (`lib/company-money-parts.js`,
  `company-money-parts.js`). The hourly card check fills in a Stripe fee a
  payment was recorded without.
  Expenses are never edited, removed only with who and when; a receipt opens
  for the owners only (never a surveyor, though receipts are DampScan's files).
  Bank check (`lib/tide-check.js`, `lib/tide-reconcile.js`, `company-tide.js`,
  `?op=tide`): the company account is Tide, with no feed, so its statement
  (CSV, any dates, as often as liked) is uploaded and every line put beside
  the logbook, reconciled like Xero (the owner's ask, 16 Nov 2026): each line
  left to do is a card, the bank line beside its likeliest match and OK. Money
  in carrying the customer's own reference (KIM0042) is reconciled at upload:
  recorded on their survey (job_payments, external_ref tide:<line>, so a
  statement uploaded twice records nothing twice), dated the day it arrived,
  ticking deposit or paid in full, on their history with Undo (which takes
  back only the ticks it set); any other transfer comes with its likeliest
  survey for one tap, or Find and match from every survey still owed; a
  transfer over two days old never texts; a Stripe payout is set aside; money out beside a payment on Pay or an expense (same amount within
  five days, or the line it was added from, bank_ref). What is left comes
  first: paid out and not logged (one select, a cost or who was paid, Add),
  paid in and not ticked, paid in and not placed, and logged but not in Tide
  (cash never matched or expected; money paid back matches its negative
  payment). Tide's Status column counts (the owner, 20 Nov 2026): a cancelled,
  declined or reversed line moved no money and is set aside, a pending one waits
  until it clears, a refund is paired with the payment it gave back (a cost
  logged for it says Refunded: remove it), and a move to or from Tide savings is
  the company's own money, counted into or out of the tax pot in one tap. A
  pending line records, ticks and texts nothing until it clears; a refund with no
  payment in the same file is left for a person; a reconciled line Tide later
  shows reversed is flagged on its survey. Stripe's payouts (known by the words or
  the payer, `lib/tide-payouts.js`) are never matched: each card payment is already
  on its survey, and each payout shows beside Stripe's own (how many payments,
  their total, the fees and refunds taken out).
  Accountant (`lib/accountant.js`, `lib/accountant-csv.js`,
  `company-accountant.js`, `?view=accountant`, the owner, 20 Nov 2026): what to
  put right first (dividends over profit after tax, a director paid ahead of his
  share, a salary over the personal allowance, costs with no receipt, the bank
  check, the VAT threshold), every filing and payment
  date by the rules (the first long year is two corporation tax periods; month
  ends as HMRC counts them), the year's figures, the questions only the
  accountant can answer, and the records as a CSV (income with card fees,
  refunds, costs, payments out, a summary; formulas escaped). Dates within 45
  days and the worst checks go on Overview's Needs you now. Growth keeps the
  trading year (from 1 December) for its marketing figures; Week counts the new
  book only; last month's salary, ads and bank check are asked for only once last
  month was the company's.
  Paying yourselves (`lib/pay-self.js`, `lib/mileage.js`, `company-pay-self.js`,
  on Pay, `?view=self`, the owner, 20 Nov 2026): Scott's and Tom's tax year
  (salary, dividends, the band left at 10.75% and "take now", the least of that,
  what Pay owes them and what the company can pay from profit after tax;
  assumes no other income), mileage from the surveys they drove (home, each
  survey, home; straight line times 1.33; 45p then 25p after 10,000 miles in the
  tax year), typed over if need be and recorded as a Mileage cost ("Tom
  2026-11: 412 miles") so the bank check matches it, the seven steps ticked from
  the books (salary each month, dividends in the band, mileage claimed, use of
  home £6 a week, kit through the company, profit under £50,000, the
  accountant's questions) and the dates to act on. Rates for the tax year from
  6 April 2026 sit in RATES, one edit for a Budget. Drawn to glance at, not a
  tick list (the owner, 20 Nov 2026): per director the dividend to take now as
  the hero and the 10.75% band as one bar (salary, taken, take now, room; amber
  past it), mileage as a column a month with one Claim, the steps as a score
  ring showing only the actions left (log a salary, claim use of home), and the
  year ahead as a timeline; tap or hover any mark for its figure.
  Remedial work on the new split (the owner, 20 Nov 2026): no referral fee; the
  after-tax remedial goes Scott 40, Tom 40, Ben 20 like the survey (lib/splits.js).
  The old waterfall keeps its lead fee and offline balance. Remedial work is not
  sold today; the code stays for when it is. Nothing from the file is stored but how far the checks reach
  (cron_beats bank_check_to). It replaced the Bank
  page (bank.html redirects to it; the Revolut feed code and ChatGPT's bank
  tools stay for older books); the top bar's Money opens Company.
  Growth (`lib/company-growth.js`, `company-growth.js`, `?view=growth`):
  the plan first (`lib/growth-plan.js`, `company-plan.js`, the owner, 20 Nov
  2026: seven surveyors at ten a week, hiring as demand arrives; no deadlines,
  "we can't limit ourselves"): milestones in MILESTONES (20 a week with three
  surveyors, 30 with four, 50 with six, 70 with seven, 100 with ten), never a
  date, each reached the first full week its four-week average gets there (the
  week shown), the next starting at once; surveys a week as columns against the
  next milestone's line, each surveyor's four-week average against ten a
  week, and "Time to hire a surveyor" (on Overview's Needs you now too) once the
  busiest has done more than eight in each of the last four full weeks;
  cancelled surveys never count. Then Google Ads (this month, last month, the year): the spend logged on
  Money against what paid clicks became (the session's paid channel or a Google
  click id): enquiries, booked, money paid, cost per enquiry and per booking,
  and the return per pound; then month by month (visitors, enquiries, booked
  with its rate, paid, money) and every source over the company year, best
  money first; where somebody came from (the owner, 1 Jan 2027: 19 of 48 booked surveys had no source at all, `lib/found-us.js`): what their visit
  showed first (an ad click, an AI answer, a search), then what they said, asked once on Done ("How did you find us?", one tap, never before a booking) or said by
  whoever adds them by hand (New customer, New survey, add_enquiry's found_us), never guessed; a survey booked by hand with no enquiry counts too, and a link shared
  on Facebook (fbclid alone) is Social media, never an ad (`test/found-us.test.js`); a form sent twice counts once; AI assistants are their own source
  ("AI assistant", events.channel 'ai', `aiToolFor` in lib/attribution.js, the owner, 19 Dec 2026: ChatGPT,
  Gemini, Perplexity, Copilot, Claude and the like by utm_source or referrer, and Google's AI answers by the
  googsrc=ai on the link; an ad stays Google Ads), with last week's visits by tool, enquiries and booked on
  Week and in the Monday briefing (`lib/ai-visits.js`); and the
  booking form step by step over 30 days (who reached each step, how many left
  there, form_step and form_submit events). "Problems on the website" (`lib/site-errors.js`,
  the owner, 17 Nov 2026: the Vercel logs sit on another account and keep an
  hour) folds the websites' own log beneath it: the booking form refused by the
  server (step and field), an error in a visitor's browser (visit.js sends it
  through /api/event as page_error: script, line, words and the form's step,
  three a page) and a customer-facing request that failed (api/lead.js,
  api/quote.js); never a name, email, phone or address (an email or number in an
  error's words is blanked), kept 90 days in site_errors, counted in the Monday
  briefing, and read straight from the database when something odd happens. Under Google Ads, "Paid customers sent to Google Ads"
  (`lib/ads-conversions.js`, the owner, 16 Nov 2026): each brand's private file
  address for Google Ads' scheduled upload (Paid job, valued at the money that
  came in, less refunds; cancelled ones drop out), when Google last read it
  (cron_beats ads_feed_<site>, also in Settings' Left to set up); and since 1 Jan 2027 (the owner) also "Booked survey" the moment a time is set, online or by the team, at its price. The cookie choice (the same day, `public/assets/consent.js`, ATi only as only it runs adverts): nothing of Google's loads until the visitor taps Accept (Reject looks the same, asked once, changed on /privacy, `scripts/privacy-page.js`, whose every line must stay true: change what we keep or who we use and change it there); measuring adverts only, never personalised ads; a yes travels with the enquiry (utm.ad_ok) and nobody else's click is ever in the file. Calls from adverts: `calls` in `scripts/ads-tag.js`: an ad visitor sees a Google number that rings ours. Beside "Completed enquiry" (the same day), each once a visit and only after a yes: a phone number or email tapped (visit.js, /estate-agents too) and a form left after the contact details (partial.js) (`test/consent-e2e.test.js`); iPhone click
  ids (gbraid, wbraid) count as Google Ads, and a visitor back days after an ad
  click keeps its click id from Google's own cookie (read only). Estate agents
  (`lib/agent-referrals.js`, `company-agents.js`), one brand at a time: each
  agent's own booking link (?ag=code on that brand's site) puts an enquiry down
  to them (leads.referred_by, never estate_agent_id, which means the agent lets
  us in and changes the texts), Estate agent links as a source, and a month's
  statement (first name and postcode district only) to Email or Copy, never sent
  by itself; Add an agent hands out a link before they send anyone. Each agent also
  has their own page (`lib/agent-portal.js`, `lib/agent-book.js`,
  `public/agent.html`, `agent.js`, `agent-book.js`; the owner, 18 Nov 2026, ATi
  first): one private link (/a/<token>, middleware.js rewrites it, copied or
  emailed from the Agents tab, the owner, 19 Nov 2026: one place for an agent; each
  agent's card folds Their page and links with when they last opened it, and Add
  an agent sits beneath; Growth keeps the figures and statements), no password, in the brand's palette. Every property they
  sent or let us into, a time to confirm for access first (Confirm, or Another
  time: a request with an owners' to-do, alert and text), then each with its
  stage, buyer, visit, money and report (open once paid in full, as for the
  buyer). Agents see everything but the report (the owner, 28 Dec 2026, `lib/agent-share.js`): who instructs and
  pays decides. An agent who does (Quick book's Who's paying us, the card, agent_pays, or their own email domain) opens it once paid; one who only
  put us in touch sees it once the customer taps yes on their page (asked in plain sight, per agent, changed any time); reports already open stay open; nothing about it goes on
  the buyer's page. Per survey (`lib/agent-job-view.js`, the owner, 27 Nov 2026: a
  landlord paying and a tenant letting us in read as "Buyer" and "You have the
  keys"): who lets us in (the agent has the keys, the tenant or the seller with a
  name and number, or not set, when nothing about keys is said), the customer's
  label (buyer, landlord, tenant, owner) and money hidden from the agent when the
  customer pays us directly (and with it the buyer's page link); set by
  create_job and set_estate_agent (access, access_name, access_phone,
  customer_role, agent_hides_money) and carried from Quick book's "Who lets us
  in?". Money shown reads as the deposit due, then the balance due, then paid, each "from" the customer. The card (the owner,
  17 Dec 2026): no Call or Email (the agent has their own customer's details, and a number they typed was often
  their own), the customer's label "Customer" until said (Quick book asks "Who's the survey for?": Buyer, Tenant,
  Landlord, Owner, leads.customer_role carried onto the job), the survey in words ("Damp survey, full house"), a
  Getting in line ("Not arranged yet" with Tell us how we get in: one tap from We have the keys, We'll meet you there,
  The tenant, The seller or The customer, a tenant or seller's name and number optional (the time may be sorted), set straight on the customer card
  as Change how we get in does, never a typed note; an alert and a history line), and one
  heading, theirs: the agency's name big, "Your properties" small beneath (17 Dec 2026). Their own logo (`lib/agent-logo.js`): on the
  Agents tab, Their website then Find their logo (an image named logo, then the touch icon, share picture or icon,
  public https only, never a private address) or Upload logo, shown for a yes (Use this logo); only then at the top of
  their page with "Surveys by" our brand small beside it. Up to 10MB (an upload drawn to 800px on the phone first, so it
  fits through). Kept in Blob under agents/, an SVG sent sandboxed.
  Looked for by itself too (the owner, 17 Dec 2026): the hourly run tries agents with no logo from their website or
  their email's own domain (never free mail like Gmail), each once a month; what it finds waits for the yes ("Logo to
  check" on their card), never on their page by itself. Never guessed from a name. ChatGPT and Claude can set it too
  (agent_logo: their website, an image address or a file uploaded in the chat; apply after the person's yes). Still to book (17 Dec 2026, `lib/tenant-link.js`, `public/assets/agent-share.js`,
  `tenant.js`): Pick a time (our real free times, as Quick book) or Send a link to the tenant, shared from the agent's
  phone (Share, WhatsApp, Text, Email, Copy link; never sent by us): /t/<token> (middleware.js) shows only the
  property's first line and the free times, never the report, money or the customer; booked or held as the website
  picker does, the link finished once a time is held. Book a recheck once the visit is done: Quick book filled with the
  same customer, who it is for and the same survey and add-ons at today's price. Text me updates (`lib/agent-alerts.js`):
  off until the agent ticks it with a mobile; a time booked (or moved) and a report ready, once each, 9am to 9pm, from
  the every-minute run; ticking it never texts the past (jobs.agent_told_time, agent_told_report). The one thing that
  goes to an agent by itself, and only by their choice; email waits for a way to send it. Quick book (address, buyer's name, mobile and email, why,
  who lets us in) makes an enquiry as the website form does, put down to the
  agent (referred_by, and estate_agent_id when they have the keys), then the
  website's own survey, times and pick steps; never a text to the agent. A
  search (address, postcode, buyer or number, forgiving) shows once they have
  more than three properties. Quick book's edges (the owner, 27 Nov 2026,
  `test/agent-book-edges.test.js`, `test/agent-book-e2e.test.js` in a real
  browser): who lets us in drives the customer's texts too (`agentLetsIn`: the
  tenant or seller is never "confirmed with your estate agent"; nothing said
  keeps the old meaning, an agent on the card); the same buyer (mobile or
  email) at the same postcode with a survey still to come is shown that survey,
  never booked twice, on Quick book and the website alike (`lib/booked-already.js`);
  a landline or the agency's own number is not promised a text, the agency's
  number is never texted however they came to us (the agent on the card or who
  sent them) and makes the no-mobile to-do; names typed in a hurry are tidied;
  "Leave it with us" tells the team at once as the agent's; "ATi Damp Survey
  survey" reads once in every text. A day after a visit is over (its report
  deadline), the card offers "Book another visit here": Quick book with the
  property filled in. Week
  (`lib/company-week.js`, `company-week.js`, `?view=week`, the Monday briefing):
  last week against the week before, Needs you now, the week ahead day by day
  (a day opens Scheduling's plan, ?day=), customers to book and Ads this month;
  the Monday 06:30 run sends one "Monday briefing" push for ATi and DampScan
  together instead of a weekly line each (Verge and CoolRight keep theirs).
- A pre-purchase survey from an estate agent (the owner, 28 Dec 2026: "we don't want the free check, scrap all of that... just give them the option to
  upload a prepurchase survey"): optional in Quick book (Why and access) and on each property's card until its report is ready (`lib/agent-surveys.js`,
  `public/assets/agent-survey.js`): PDFs or photos, six at most, with a tick that the buyer agreed. Kept with the customer's own files, so the
  surveyor reads it before the visit, with a history line and one app alert. We never write back about it: no free checks, no answers, no opinion on
  somebody else's survey. A survey stays on an agent's page for good; no referral fees, gifts or contracts, and their records are never held back.
- Outreach (the owner, 28 Dec 2026: "color code the actual pill of the agent to quickly glance if they need a call or not, because Tom can do that")
  (`lib/outreach-board.js`, `lib/partners.js`, `lib/outreach-emails.js` with its words in `content/outreach-emails.js`, `public/staff/agent-outreach.js`): a switch
  on the Agents page, Partners or Outreach. Anyone emailed is there by themselves; a cold agent joins Partners only on a yes, and an agency on file
  is that agent, never a second. Pills: Call today amber, Reply waiting blue, the next date grey, Partner green, Knows us (agents who have used us, rung first).
  Three emails (day 1, 5, 12) in Tom's name from ATi's own address and Tom rings two working days after the first; after a call one tap says what happened
  and what follows is always the same; any reply stops the next email; a cold number is checked against the TPS and CTPS lists before Call shows (the law).
  New agents wait while Tom has five calls to catch up on or nobody is free in the next week; one person at a branch at a time; nothing on a bank holiday or
  over Christmas. Sales people hear about keeping the sale moving, property managers about fewer calls, never the area's housing. How many a day stays the owners' limit in Settings.
- The money board (`/staff/money-board.html`, Company's More, the owner, 24 Dec 2026: "a proper flex board that's great to
  have on a wall, big number and sound"; `lib/money-board.js`, `lib/board-stats.js`, `/api/admin/board`, `money-board.js`,
  `mb-*.js`, how to put it on a wall in docs/money-board.md): what the company has right now, Stripe's live balance (with
  payouts on their way) and Tide, which has no feed: the balance an owner types in (Settings on the board), moved on by
  Stripe's payouts, transfers, pay and costs recorded since, estimated from the books until then; tax moved to savings is
  still ours, tax paid to HMRC is not; never the Revolut book. Blue and gold, green and glowing only while money lands; a
  till for paid in full, twice for £400 and over, a small bell for a deposit (CC0 sounds, public/assets/sounds). Also
  record days, weeks and months, gold rain for every £5,000 in a month, payday tiles, days in a row, the race with last
  month to the same day (only once last month was a whole month of the company's), next survey and booked ahead, what came
  in while it was off, Friday's round-up at 5pm and a tumbleweed at 3pm on a weekday with nothing in, each with a switch.
  Money in there is every payment on the day it came in (Company's Money counts a survey once paid in full). It asks every
  ten seconds from 8:15 to 9pm and rests overnight, silent, as the texts do. Owners only, or the wall screen's own link
  (its hash alone kept, reads this and nothing else, Switch it off in Settings); customers by first name and district; the
  team's pay can be hidden. No enquiries, to-dos or reviews on it (`test/money-board.test.js`, `test/money-board-e2e.test.js`).
- Insights (Verge and CoolRight; the same figures on Growth, Average job) opens with all time: total earned, what every enquiry booked
  would have made, and what every unique visitor booked would have made,
  both at the average job won (managers only, `lib/potential.js`).
- Records page celebrates all-time damp stats; money only for managers.
- One list, one next step per customer (the owners' choice, 10 Nov 2026,
  `lib/next-contact.js`): every call, email or text logged (Scheduling card,
  ChatGPT's log_call, filed emails, the inbox scan) sets when to get back to
  them: two working days by default, or Tomorrow, Next week, a date or No
  follow-up (the Chase choice beside the log box). An email from them is "Reply to their
  email", due today; one from us waits two working days. Due ones are the "Get
  back to" group in lib/work.js (so the To-do list, "Customers who need
  something" and Today), Scheduling's "Needs you now" and a board flag. Booking
  clears it. A to-do can sit on an enquiry (todos.lead_id): shown on its
  Scheduling card with tick boxes and an add box, found by ChatGPT's add_todo
  from the customer's words, and moved onto the job when booked. Owners see
  every follow-up.
- The Run sheet (the owner, 31 Dec 2026: "a central place html ati branded that has all the schedules in it very easy to understand";
  `/staff/run-sheet.html`, Company's More and its dashboard card, `lib/run-sheet.js`, `/api/admin/run-sheet`), in ATi's own light colours: today by the
  clock (Done, To come, Late, Problem), what keeps going all day, weekly and monthly, what may act by itself and what may not yet, what
  ran and what it did, and the rules Charvis and Jarvis follow. Every schedule is one entry in `content/run-sheet.js`, added in the same change
  as the job itself; each run leaves a line in run_log (`lib/run-log.js`), counts only, never a customer. Nothing is assumed: no mark reads
  "Not seen", never fine, and an assistant's own schedule is never called late, one not seen for
  three hours reads Last seen, never Running, and nothing before the log began is called late. Owners only. What was called the standing orders is the brain document
  run-sheet (the old name still opens it). Assistants read it with run_sheet and say their own run is done with run_done. Scott's private schedules and
  Surveymate's are never on it (`test/run-sheet.test.js`).
- One inbox list and failed changes that close themselves (the owner, 31 Dec 2026, `lib/inbox-list.js`, `lib/failed-changes.js`,
  `test/todo-cleanup.test.js`): the sweep gives sweep_done everyone still waiting for an email reply, kept a person at a time (inbox_waiting) and shown as
  one "Inbox" to-do, rewritten each time, the old copies ticked and never deleted. Nobody drops off for being left out: only answered since (an email
  or text on their card), closed, or named as answered; a sweep that stopped changes nothing. A failed change is ticked once the same tool, customer
  and decision (day, time, surveyor, amount) goes through; in doubt it stays, and failures from before 31 Dec 2026 are left for a person.
- To-dos linked to a customer show as a small "N to-dos" tag on the timeline
  and board cards, and as a list with tick boxes and an add box in the Today
  pop-up and the client card (`public/staff/job-todos.js`).
- Reports page (ATi & DampScan): every survey done and not reported, oldest
  first, each a tile (the owner's calmer screens, 16 Nov 2026: the name and countdown
  open the card; the one next step, Upload, Report ready or Report sent, as the big
  button; Open report, Hold, Draft email as soft chips beneath), with countdown, upload, Report ready (texts 5 or 6 after the two
  minutes; their page unlocks it once paid in full), Hold (managers: locked on
  their page and no texts until let go, then the ready text goes if it never
  did), "Draft email in ChatGPT" and Report sent. The job pop-up has the same
  in its Report section (`public/staff/pop-report.js`; surveyors upload and
  tick Report sent, Ready and Hold are the managers'). Report ready, Report
  sent and a surveyor's Report done are all refused until the file is uploaded
  (every survey keeps its report, the owner's rule, 15 Nov 2026,
  `reportFileMissing` in lib/report-check.js). A report sent another way (emailed,
  handed over) is "Sent, no text" (Reports chip; "Mark sent, no text" in the
  job pop-up, managers; the owner, 18 Nov 2026): marked sent with the file
  attached, and no report text, "your report" or balance reminder ever goes
  for it (jobs.report_quiet, cleared if Report sent is unticked). Sent, no text needs no file on the card
  (the owner, 19 Nov 2026: it went by email or by hand); Report sent and Report
  ready still refuse without it. A second report, rarely (the owner, 21 Nov 2026):
  a folded "Second report" line in the job pop-up's Report part, beside Upload
  (upload, open, replace, remove; jobs.report2_path, report2_name, each change in
  the audit), unlocked with the first on the customer's page ("Open second
  report") and the agent's, and opened by staff with ?report=N&n=2; the first
  report alone decides ready, sent and every text. Report ready counts as reported everywhere (stage,
  countdown, overdue alert, Reports list once paid) (the owner's review,
  13 Nov 2026), and the lists read it the same (the board and After the visit,
  the day lane, Today's tags, the card's next step and ChatGPT's answers, the
  18 Nov 2026 sweep).
- Client card shows "What has happened" (`lib/timeline.js`) and offers to link
  the same person's unlinked website enquiry (`lib/duplicates.js`).
- Friday morning: one alert for work done over a week ago and not paid.
  Every owed figure (Collect paid in full, the not paid alert, Friday's) is
  the customer page's sum (`lib/money-sql.js`: payments, bank lines, what a
  tick stood for), plus remedial work won.
- My hours (`lib/hours-store.js`) is a calendar: tap the days (or Weekdays,
  Weekends), then tap the hours (Remove hours first, the owner, 11 Dec 2026, then All day,
  Morning, Afternoon, Evening, My usual week, or any from and to) and they save at once. Below,
  the usual week is one tap per weekday and fills every future week; a day set
  on the calendar keeps what was picked (the usual week can be learnt from
  what they have been setting). A day with no hours means not available. Free times are
  one hour starts from two days ahead, never inside the drive to or from a
  booked survey, never on a day with an untimed booked survey, never a time
  an enquiry holds. The booking form is always filled in; picking a time is
  only offered at the end, and only once the owners switch it on after the
  Lab. The Lab (owners only) previews that picker for any postcode and the
  survey quiz (ATi and DampScan share one price list).
  Report findings, a Lab trial (the owner, 8 Dec 2026, `lib/findings.js`,
  `lib/mcp/findings-tools.js`, `public/staff/lab-findings.js`): with the Lab's
  report_findings switch on (off by default), ChatGPT's save_findings keeps the
  report's main cause and each room (floor, reading, finding, fix, cost band) on
  jobs.findings after the person's yes, right after attach_report; managers only.
  The Lab shows each as the house picture (floors stacked, rooms outlined dry,
  watch or damp) and main causes by district, hidden under three surveys. Made plain (the owner,
  16 Dec 2026): reports on cards, findings saved and still to read as three figures, each report waiting
  with the words to say to ChatGPT, every saved survey with brand, date and cause, and each district
  with Enough for a page or Needs 3 and a preview of what its postcode page would say (not built yet).
  read_report (`lib/mcp/report-tools.js`) reads our own report on a card straight from storage, page by
  page, so its findings can be pulled without a download link. Switched on 16 Dec 2026.
  What we've found on the area pages (`lib/area-findings.js`, `public/assets/area-findings.js`, the owner,
  16 Dec 2026: richer area pages, never thin postcode pages): a survey counts for every area page that
  lists its district (DA6 for Bexley and Bexleyheath alike). At three surveys an area is ready and the
  owners get one alert opening the Lab on it (Area pages: its preview and Approve for the page); three
  days unapproved puts it on What's next's Needs you now. It goes on the page only once approved, then
  keeps itself up to date: served in the page's own HTML for search engines (the owner, 16 Dec 2026: SEO
  friendly), /damp-survey/<slug> through api/gallery.js (`lib/area-page.js`) reading the approved copy in Blob
  (site/area-findings.json, written on approval and hourly when it changes), so a page never wakes the database;
  the built page as it is (section hidden) if anything fails.
  Counts, causes and rooms only: never a name, street, postcode, price or one home's reading.
  Nothing reaches a customer until the owners choose it.
  What to check at the property (the owner, 10 Dec 2026, `lib/site-checks.js`,
  `public/staff/pop-checks.js`, ChatGPT's set_site_checks): the points agreed with
  the customer by email, so the surveyor need not read back through them. ChatGPT
  offers the list whenever it drafts or files an email that settles the scope,
  saved on the person's yes (an enquiry keeps it until booked, then it goes onto
  the survey); a manager edits it on the card, a point a line (the old list kept in
  the history); each booked extra adds its own line; the surveyor ticks each on
  site, their only write besides the survey steps. In the card's Visit part (open
  for the surveyor), "N to check" as Visit's tag and on Today and My route while
  booked. Never on the customer's or the agent's page.
  Getting in (the owner, 10 Dec 2026, `lib/access-info.js`, `public/staff/pop-access.js`):
  at the top of the card under the agent, for everyone, set by managers (Change how
  we get in) and ChatGPT's set_estate_agent: keys from the agent (collect from, back
  by, the branch's key number), the agent meets us, or the seller, tenant or customer
  letting us in (name and a number to ring), plus Empty property and Invasive checks
  need the owner's say so. The same fields the agent's page and the texts read
  (jobs.agent_access now also meets and customer; the agent meeting us counts as the
  agent letting us in). A "Keys" tag on Today and the line on My route while booked;
  the evening route check names it and warns when a survey ends after the keys are
  due back. Never a key safe or alarm code.
  Everything in the Lab is live now (the owner, 16 Nov 2026): it opens on what is
  live as tags, switching one off is folded and asks first (never a stray tap),
  and every preview and trial is folded beneath.
- The website time picker (`lib/web-booking.js`, `public/assets/book-times.js`,
  through `api/lead.js` op times/pick) uses the same best-fit engine as the
  phone: the customer's postcode, real drive, no hop over 75 minutes, two
  days' notice, nothing after a buyer's deadline, surveyor never shown. The
  customer picks a day first (every day with a free time, in order), then
  sees every free on-the-hour start that day (`dayTimes`). Patches
  (`lib/patches.js`, set on each staff card, a list): Tom covers London, Ben and Ronnie Kent (Bexley's DA
  districts are London, Dartford's are Kent); a time goes to the patch
  surveyor first, then whoever else can reach it, else it is not offered.
  Brands do not matter. The day's limit is only hours, survey length and
  drive. Booked straight away (the owner's choice, 13 Nov 2026, Lab switch
  instant_booking, `lib/instant-book.js`): the customer chooses the survey
  first ("not sure" still gives the size, booked as a damp survey of that
  size), is offered only times that fit that survey's real length and extras,
  and the time tapped is booked there and then through the same path as
  Scheduling's Book it in (surveyor told, booked text with the deposit link);
  never a request, and a time taken a moment before shows the fresh times.
  With the switch off, picks stay requests (the customer is told it is not
  booked until we call to confirm); the team confirms, decides who goes and
  sends the deposit by hand. The Lab shows the same. The form and the booking
  steps after it (times, survey, pick) have their own per-address allowances
  (`LIMITS.lead` 30 and `LIMITS.booking` 80 per 10 minutes; UAT 15 Nov 2026: one
  shared allowance of 8 refused a second booking). The form is saved before any
  of this, so leaving part way loses nothing and makes no second enquiry.
  Time first (least friction), then, with the Lab's survey quiz switch on,
  "What do you need?": damp survey, damp and timber, or not sure; then the
  size and add-ons, each with a small (i) saying what it is. A damp survey is
  always booked and checks are only ever added to one, never sold on their
  own (the owners' choice, 8 Nov 2026). Priced on the server from the one list, kept on the enquiry
  (survey_choice), shown on the Scheduling card and preselected when booking.
- One price list (`content/prices.js`, the owners' 13 Sept 2026 list with the
  size bands): damp £215, £295, £375, £450; damp and timber £310,
  £445, £525, £600, all fixed (the owner, 31 Dec 2026); invasive, camera and
  cavity checks, and the drone roof check (£149, the owner, 15 Nov 2026: only
  ever added to a survey, not charged if we cannot fly, its own page on each
  site at /services/drone-roof-check) added to a survey. The new "Your
  survey" step (`public/assets/survey-pick.js`, in the Lab for the owner to
  try first): bedrooms asked every time, a recommendation from what the form
  told us (buying, the agent, a previous survey, rot, floors, low or high
  damp) with its reason, the four sizes as cards, timber as a switch, every
  extra with when you would want it (suggested ones flagged, never ticked for
  them), what you get, the total and the deposit, all on one phone screen
  with the total pinned at the bottom. The Lab's "Booking flows"
  (`public/staff/lab-flows.js`, the owner's ask, 15 Nov 2026) runs three
  orders to try as a customer with real free times and nothing saved: A
  today's order, B price first and details last, C the hybrid (details,
  about the home, survey, time, address and who lets us in), each ending with
  its screens, taps and seconds, and D the survey plan
  (`public/assets/survey-plan.js`, the owner's brief, 15 Nov 2026: what is
  going on, what can you see as photos, your home with no age question, then
  the plan a surveyor would build: Focused or Essential, Recommended and
  Complete, each check in plain words with the reason from their answers and
  its price, never a check that cannot apply). Its photos are Wikimedia
  Commons test pictures until the owners' own replace them.
  The booking form (the owner's brief, 15 Nov 2026; live on every ATi and
  DampScan page from 16 Nov, `public/assets/bf*.js`, through /api/lead: step 1
  saved quietly at once and a dropout sent as they leave (partial.js), the
  enquiry with its alerts, email, the customer's thanks and the Google Ads
  conversion sent when they choose a time (or Send my details, for an agent or outside
  our area, where the bar says "Nothing to pay now. We'll confirm the time first" and
  Done "Nothing is booked or paid yet", the owner, 16 Nov 2026), the survey choice (op survey), prices (op prices), up to eight
  weeks of times (op times, days) and the tap (op pick: booked with Book it
  straight away on, returning their page link; a request otherwise); photos,
  a note and a previous survey after it on the same enquiry, no second
  alert). Its staff copy, the home page booking trial (`scripts/trial-home.js`,
  bf.js with data-mode="trial"; linked from the Lab): an exact copy of each
  site's real home page, rebuilt from it on every build
  (/staff/home-trial-dampscan.html and -ati.html), nothing sent (the visit and
  half-finished form scripts and the ads tag left out, never indexed, owners
  signed in). Both home pages carry "Your survey page" after How it works (the
  owner's go-live, 22 Nov 2026; `scripts/home-tour.js` writes it between markers on
  every build): the latest iPhone (status bar, Dynamic Island) showing a demo
  customer's real screens, never a real customer and never an amount (pay, move,
  message, on the way, report, quote check), with one fixed subtitle box whose words
  change and six step labels on one line on a phone; each screen carries its own
  content hash, since /assets is cached a year. ATi also has a slim estate agents
  line linking /estate-agents (`scripts/agents-page.js`, public/hubs/ati, ATi's host
  only, in its sitemap). Four steps (Details, Survey, Time,
  Done; the owner's third pass, 15 Nov 2026): 1 in the usual card, compact so
  it sits on the first screen of a laptop (name and mobile, email and postcode,
  street and town, who lets us in; the postcode tidied and checked as they
  leave the box, with a soft word outside the South East: London, Kent, Essex, Herts, Beds, Bucks, Berks, Oxon, Surrey, Sussex and Hampshire are all ours, the owner, 16 Nov 2026); then the card grows across the hero
  section, not over the page (longer than 300 ms by the owner's ask, none with
  reduced motion; the page jumps to the form's top before it grows and again
  once a phone's keyboard has gone, never a smooth scroll a closing keyboard can
  cut short: the owner, 21 Nov 2026, step 2 opened halfway down on an iPhone),
  for 2 one clean screen in three numbered parts, each ticked
  once answered and the next one lit: what can you see (Optional, picture tiles;
  on a phone picture and name only), then Choose your survey as one price grid
  (the owner, 1 Dec 2026: Mario found the two parts squashed on a desktop): the
  sizes down the side (no (i): each says its scope beneath, the owner, 1 Dec 2026),
  Damp and Damp and timber across, every price shown, one tap picks both, then Add anything to the same visit (Optional, four across on
  a wide screen, one per row on a phone); one column below 1100 wide, and
  `test/booking-step2-e2e.test.js` clicks it at 1366, 1280, 1024 and phone
  size, and `test/booking-pages-e2e.test.js` on every kind of page it sits on (home, prices, service,
  area; both brands; 1280, 1440, 1920 and phone: the owner, 18 Dec 2026, "a lot of people say it squishes":
  in a page's side column step 2 kept its wide layout inside 390px). From the side column the card grows
  across the page's own two columns (`.page`), and step 2 is laid out by its own width (container queries
  on .ht-inner, the screen-width rules only for a browser without them); a whole address typed into the
  town box is taken as the first line; built once and changed in
  place so a tap never moves the page: equal-height boxes, a Recommended tag on
  the box's edge (nothing before a tick; the drone for a leak or an agent, the
  camera for timber, never the cavity check, which a tile cannot tell; never
  ticked for them), and each (i) a floating note, a sheet from the bottom on a
  phone, with why it is recommended; the total and deposit pinned to the
  bottom of the screen, the real rules beside it (50% deposit, change your time
  free, full refund 48 hours before), and its button never greyed out and never
  choosing for them (the owner, 21 Nov 2026: seven in twelve left step 2 while it
  waited for three picks, and "Decide for me" chose a survey nobody asked for):
  with a survey and size picked it is "Choose a time" ("Send my details" for an
  agent or outside our area), otherwise "Not sure, continue", which still goes
  on to the times with no survey chosen; there is one "not sure" on the screen
  (the old "Not sure? We'll help you choose" button is gone and the last tile is
  "Something else", a problem, not a survey). Not sure of the survey, the times
  are found at a full house's length and the time tapped is held for us to
  confirm the survey and price on a call, never booked (even with Book it
  straight away on; Done: "We've held ... We'll call to confirm your survey and
  price", nothing booked or paid); step 3 always ends with step 2's own bar, "Not sure on
  times?" and a Call me button, straight to Done (the owner, 26 Nov 2026: one look on every
  step: the same bar, the step named above four even bars, names in proper case, Done's
  "Anything to add?" as three tiles: Photos, Previous survey or report, A note). Quick to
  show (the owner, 20 Dec 2026: "it can be instant"): step 2 draws from the price list in the page (data-prices
  on the card), and the times step opens the moment they press on, the enquiry, its alerts and email
  finishing behind it (a refusal brings them back to step 2 with why); the times step opens at once, two weeks of times first and the eight behind them,
  the survey saved alongside, and the backup email sent beside the alerts, not before
  them; its subject is "New enquiry" until a time is picked. How far they got reaches the
  team at once (`lib/form-outcome.js`): Call me tapped, or the times seen and none picked
  for ten minutes (the every-minute run), each one alert with what they chose and a
  history line, once per enquiry (leads.form_step, form_outcome); a time picked or booked
  keeps its own alert. A second tap unticks a survey or size, as
  for add-ons; the tiles are never a must, a survey and size is enough to
  book, and the server takes a damp enquiry with no tile ticked (17 Nov 2026: it
  refused one and the form sent them back to the first card, round and round; a
  refusal the first card cannot show is now said on the step itself); each step is a browser history entry, so the phone's back steps back
  and a refresh returns to the same step with the answers kept for the tab,
  never back off Done once booked; a landline is accepted with a soft word
  that a mobile gets their survey page by text); nothing step 1 asked is asked
  again (the estate agent letting us in says they are buying); 3 When suits
  you? with no sub-line: Earliest as one tap, then a week at a time up to
  eight weeks ahead, times under Morning and Afternoon, "change your time
  anytime from your page"; the time tapped books it (skipped for an agent, and outside the South East,
  where we confirm by phone; no free times near them offers Leave it with us);
  Done: booked, the deposit to pay by wallet there and then, their survey page
  to open, the link texted too and Add to calendar; for an
  agent or "just call me", a text once confirmed; photos, a note and a
  previous survey after the booking, all optional; a Call us chip on every
  step. Each end says what the
  live form would have done. The prices pages, the website's
  survey step and the Lab quiz all use it (test/prices.test.js). The prices
  page is kept simple: one table by size (damp, damp and timber), one table
  of extra checks added to a survey, and everything wordy folded
  away in tap-to-open sections. Minutes on
  site: 60, 120, 150, 180, set once on the rate card. The rate card also has
  damp and timber at each size (dt- keys), and the Scheduling booking form's
  Survey list shows each with its price. A pick is a request: checked again, held as a
  pencilled hold (chased after 48 hours) and alerted; the team confirms it on Scheduling.
- Survey length per survey type is on the rate card (Minutes on site,
  default 60) and every drive check uses it. Staff best times after a
  buyer's deadline are marked and listed last.
- Never two cards for one customer (the owners' choice, 10 Nov 2026). One
  rule, `lib/same-person.js`, for every way in (website form, half-finished
  form, + New customer, ChatGPT): the same email, the same phone (spaces, +44
  ignored), or, on half the details, the same first name at the same
  postcode, within one business. A second form folds the earlier open
  enquiry into the new one (`lib/merge-dupes.js`): its history, times wanted
  and hold move over, and any detail the new one lacks (phone, email,
  postcode, address) is filled in; the old one closes as a duplicate. A
  half-finished form, or a customer ChatGPT finds again, is merged into the
  existing card the same way (missing details filled, the history says so),
  or onto their job card, filling what it lacks (phone, email, postcode, address
  and town, the agent, and the form linked as its enquiry when it had none,
  `fillJob` in lib/merge-dupes.js; 17 Nov 2026: Alex's card made by hand had no
  phone). A postcode typed by hand on a job is stored tidy ("Ct119ls" becomes
  "CT11 9LS", a database trigger, so every way in).
- Scheduling and Today, made calm (the owner, 16 Nov 2026: "Who's free should be
  at the top with New customer as actual buttons"): Scheduling opens with the
  search, then New customer and Who's free? as two buttons (Who's free a sheet,
  `public/staff/sched-views.js`; Today's Who's free? opens it), Needs you now as
  one panel, then To book, Day plan and After as a three-way switch on a phone
  (all three side by side on a wide screen, so cards still drag onto a free
  time); board cards are tiles with an arrow, tags and a Call chip, empty
  columns hidden on a phone; a free start is a green "+ 10:00 free ... Book"
  button. Today opens with Up next (`public/staff/today-next.js`: Directions,
  Call, Open), the company filter one quiet line, each visit a row with its
  stage as a tag (Deposit due, Deposit in, Surveyed not paid, Paid). Anything
  you can tap looks like a button. The week list carries where each survey's money stands
  (depositPaid, paid, reportSent; 17 Nov 2026: Up next said Deposit due on a paid
  deposit), stripped for surveyors (lib/worker-view.js), whose rows show no money tags.
- Scheduling is the one overview for ATi and DampScan (Today and Surveys stay
  as they are): a week strip, the chosen day lane by surveyor (`lib/dispatch.js`:
  hours, surveys with the drive to the next, holds, free starts to tap or drop
  a card on), the To book board, and After the visit (surveyed not paid; paid,
  report to send). A survey opens the same job pop-up as Today. Under each free
  start, the first name and district of everyone waiting whose best times
  include it (a snug 10:30 on its hour), each a tap to book them there (the
  owner, 24 Nov 2026).
- No map on Scheduling (the owners found it clutter). Each card to book shows the times to offer, best first, with why
  (`lib/best-fit.js`): who has hours, who is already near that day, then the
  start adding least driving, snug after the survey before; no drive over 75
  minutes between surveys; fresh days (nothing booked) after nearby ones, and a
  day out elsewhere (busy, not near) after fresh days; the patch surveyor before
  anyone outside it (the owner's review, 18 Nov 2026: Tom 70 minutes away came
  first for West Malling); three times shown.
- Home areas (on the staff card, `lib/staff.js` homeOf, area only, never a street): Ben and Ronnie
  West Malling, Tom Shooter's Hill. The first survey counts the drive from
  home and the last the drive back (up to two hours), shown on the day lane
  ; on an empty day the surveyor living nearer comes first.
- Every Scheduling card shows where contact stands at the top (the latest
  call, email, text or note with who and when, or how long it has waited with
  nobody in touch) and the times wanted; after a log the card is brought into
  view. An enquiry can be closed from its card with a reason (it stays on the
  Leads page).
- "+ New customer" on Scheduling (`lib/sched-create.js`): a caller becomes an
  enquiry card (source "phone") in Contacted with what they said, then their
  card opens with times to offer; the same phone or email already open is
  offered back first. Phone callers never count as website bookings in the
  Leads figures, and their channel reads "Phone call". The booking form has Today and Tomorrow, and a clash
  about missing hours links to that surveyor's My hours.
- One stage per damp customer (`lib/journey.js`): New, Contacted, Waiting for
  time, Pencilled, Postponed, Booked, Surveyed, Report to send (paid, report owed), Report sent
  (not paid yet, on After the visit until paid in full), Paid (or Closed, Cancelled),
  worked out one way for every page; the job pop-up shows it. A to-do a person
  or ChatGPT added that the facts look to have overtaken (deposit, booking,
  report, payment) is never cleared on its own: the job pop-up asks "These look
  done now. Clear them?" (each to-do shown once) and ChatGPT gets todosLookDone
  and asks before complete_todo (the owners' choice). The system's own to-dos
  (money checks, failed texts, Scheduling's holds, the card company, the page)
  close themselves once done (`lib/todo-sweep.js`, the owner, 16 Nov 2026:
  hourly and as the card opens): the fact chased is in, the survey cancelled or
  the enquiry closed, nothing left to refund or overpaid, a later text through.
- Scheduling has a forgiving search (`public/staff/sched-search.js`) over the
  customers on the board: name, postcode, phone, email, address, message;
  typos and spacing forgiven; a result opens the customer card.
- Scheduling's board cards are compact: name, address, phone (tap to call),
  one status line (brand and the latest contact, or how long nobody has been in
  touch) and short flags (pencilled, best time, times wanted, agent, deadline).
  A time the customer picked online (a pencil set by the Website) is flagged
  "Picked a time online"; an undated job card carries its street, problem, photos
  and survey choice as an enquiry card does (18 Nov 2026). The booking flow (the
  owner's review, 18 Nov 2026): logging a call redraws the open card (stage and
  contact line move on); a time tapped on the card opens the booking form, and
  its Cancel goes back to that card; Book it (blue, full width, Pencil in and
  Cancel beneath; surveys listed as Damp survey then Damp and timber; "Total £")
  opens the new survey's customer card; a held time shows one blue button (They
  said yes: book it) and the tag Pencilled. The + menu's New survey form (`public/staff/survey-book.js`)
  has Pencil in (48h) too (the owner, 14 Dec 2026): a new caller becomes their
  Scheduling card (the same person's card reused), then the time is held, not booked. + New customer asks name, phone and
  postcode first and picks the business from the postcode (London ATi, Kent
  DampScan; "From the postcode", or the one brand a manager runs), and the same
  person already on file offers Open their card.
  Everything else is in the card that opens on tap, kept clean and simple
  (the owner's choice, 10 Nov 2026): the name with brand, stage and times
  wanted beneath, a close cross; the one next step (or a quiet "Next contact"
  line); a hold or same-person to decide; Call, Text, WhatsApp and Email
  chips; a big "Book it in" with the best three times (why given once); one
  log box (what happened, when to chase, what was said); the to-dos (add box
  folded); then three folded lines: Their details (address, choice, problem,
  message, photos, times wanted, estate agent), Move or close (Move to,
  including Booked, then Not going ahead with a reason, never by mistake)
  and Everything so far (`public/staff/sched-card.js`, `sched-detail.js`).
- Tapping a Scheduling card opens the customer card (`public/staff/sched-card.js`):
  the basic details, times to offer, an add-to-history box, and everything so
  far newest first (`lib/correspondence.js`): calls, texts, notes, times
  wanted, emails in full, what the team did, and the survey's own facts
  (deposit, payments, paid in full, visit, report) from `lib/timeline.js`. An
  email with no subject is named by its first words. Emails are filed whole by
  ChatGPT's log_email (inbox sweep or pasted in). The same history, with its
  add box, is in the job pop-up (`public/staff/pop-history.js`, managers, as
  "History"; the job's note for the surveyor sits in Visit), and
  that pop-up is the one customer card everywhere: Today, Scheduling, Surveys,
  To-do, Reports (tap the name) and Clients (damp customers; "Edit details"
  still opens the client dialog). The automatic texts sit in the same history
  (sent, delivered, waiting, not sent, stopped, each with its words), with
  Report ready and On my way; with texts on there is no "Messages to send",
  only "Message by hand" for what texts never cover (asking the estate agent
  for a time; ATi's remedial quote offer). Every staff message about a move or
  a tick that texts the customer says so ("gets a text in 2 minutes: Undo
  stops it"), and an Undo back to the time they were told texts nothing. A
  live damp survey is never deleted (the server refuses; Not going ahead
  instead): only a cancelled one with no money on it. The job pop-up has Not going ahead
  too (managers, a reason first, `public/staff/pop-close.js`), so a card under
  Not booked in yet can be closed without Scheduling.
- Scheduling (`lib/scheduling.js`, managers only) shows the whole enquiry
  (address, problem, message, photos). Every damp enquiry starts
  in New enquiry, moves to Contacted when a call, email or text is logged,
  then Waiting for time (times they want noted), then Booked into the normal
  flow. Any stage can be skipped. Booking checks the surveyor's My hours and
  their booked surveys, and only goes ahead anyway when the person says so.
- Pencilled times (`lib/pencils.js`): a time offered and not confirmed shows
  grey on Today and the week, is off the free list and never lets go by
  itself (the owners' choice, 11 Nov 2026): 48 hours with no yes makes it held
  until let go, with one to-do to chase them; a hold whose time has come goes
  back to Waiting with a to-do. Two customers may hold the same time; both
  show, flagged, and the first booked bumps the other back with a to-do.
  Book it in (and Move to: Booked) on a pencilled card starts with the
  pencilled day, time and surveyor filled in.
- Who's free (top of Scheduling, "Who's free?" on Today for managers):
  every surveyor's open starts for two weeks, grouped by day and person, for
  answering the phone. Same rules as the free list, booked and pencilled out;
  with the caller's postcode it uses real travel.
- Travel time (`lib/travel.js`, `lib/travel-guard.js`, `lib/road-times.js`):
  a survey is its rate card minutes plus 30 per extra (surveyMinutes, used by
  every check: the drive either side and inside their hours; the timings
  audit, 13 Nov 2026, found the checks assumed an hour) plus the drive to the
  next. The drive is the real road time (OSRM table, OSRM_URL, cached in
  drive_times) plus daytime traffic (+50% London, +30% in and out, +20%
  elsewhere) and 10 minutes to park; with no road time an estimate tuned
  against real roads; from postcodes (postcodes.io, cached in postcode_geo; an
  hour when unknown). Every way of booking a damp survey
  refuses a time inside it with the reason unless told to go ahead (force).
- Holds for a buyer waiting on the estate agent never lapse; someone lets them
  go by hand. A hold notes who pencilled it; pencilling a time someone else
  pencilled in the last ten minutes says so. A hold whose hours were removed
  or that a survey was booked over goes back with a to-do, unless it was
  pencilled anyway. The board flags the same person on two cards.
- Inbox scan (`lib/mail-scan.js`, hourly with report-due): reads sender,
  recipients, subject and preview (Graph Mail.Read, one mailbox), notes the
  subject on its one matching card (or a survey's history, booked or done in the
  last 60 days; a new address by postcode); ambiguous ones are left for the
  ChatGPT sweep. A new customer's email (nobody has the address) becomes their
  own card by itself (`lib/mail-cards.js`, the owner, 19 Nov 2026: "no one is
  left in emails"): in New, started at the email's time, name, email and any
  phone and postcode from it, the brand by postcode then the address it went
  to, through add_enquiry's path (the same person merged), one alert; never our
  own or Surveymate's mail, a mailer or newsletter, junk, Outlook's Other, an
  estate agent on file, mail with nothing about a home, or mail over a week old. The brain then reads each matched email whole, inbox and sent
  (`lib/mail-brain.js`, the owner, 19 Nov 2026), keeps it in mail_items (shown in
  their history in full) and acts only on what is plain: a PDF report we emailed,
  on a survey with none, is saved on it and, if not marked sent, marked sent with
  no text (they have it); our "thank you for your payment" on an unpaid survey is
  never ticked but asked on What's next (brain_asks: Yes, paid in full or Not
  right). Its first read goes back a month. Settings, Left to set up, shows
  whether the Microsoft keys are in.
- Evening route check (`lib/route-check.js`, 17:00 run): each surveyor's day
  tomorrow in order with drives from home, between surveys and home again,
  to their own feed; a time too tight, a hop over 75 minutes, no time, no
  postcode or outside their hours is called out, and only those problems go
  to the owners.
- A survey cancelled, moved or handed over offers its gap to the customers
  still waiting who fit it best (`lib/cancel-fill.js`), one owners' alert.
- Every card's Move to offers every next step: New (enquiries), Contacted,
  Waiting for time, Gone cold (went quiet; folded at the end of the board, to
  try later), Booked, and Not going ahead (a reason; an enquiry closes, a job
  card is cancelled, never deleted). ChatGPT's move_on_board takes cold too.
- Estate agents on Scheduling: an enquiry keeps its agent too (leads.estate_agent_id,
  saved from the website form's agent line as the enquiry arrives, and for
  older enquiries the next time Scheduling loads, `agentFromLead`); the customer card
  shows the agent with Call agent and Email agent, and a folded box to add,
  change or remove one; booking carries the agent onto the job; the board
  card flags "Agent: name".
- One carry-over for every way of booking an enquiry (`lib/lead-booked.js`:
  Scheduling, the job pop-up, ChatGPT): the estate agent, the price of extras
  chosen online, the hold taken off, others on that time bumped. The job
  pop-up books an undated survey the Scheduling way (who is going, My hours,
  the pencilled time filled in). Enquiries being worked (Contacted, Waiting,
  Gone cold, held, or just put back) never age off the board; new ones after
  60 days. A repeat form carries the agent, survey choice and photos, and
  folds into an undated job card instead of making a second card. Not going
  ahead can be undone (Bring back to Scheduling). Unbook clears an old hold.
- The Scheduling booking form shows the extras from the one price list
  (`public/staff/sched-extras.js`, `lib/book-extras.js`), ticked with what the
  customer chose online, and the total (survey plus extras), which can be
  typed over. However a survey is booked, its extras are kept on the job
  (jobs.extras), written on its note ("Extras: ...") for the surveyor, and
  add 30 minutes on site each (EXTRA_MINUTES, jobs.extra_minutes) to every
  drive check, free time, day lane, route and report deadline. Changing the
  survey's size keeps the extras on top. The surveyor's fee stays the
  survey's (the owners' choice).
- A booked survey's type and price can be changed after booking
  (`lib/survey-change.js`, managers): the job pop-up's folded "Change survey
  or price" and ChatGPT's set_survey. A rate card survey sets its price and
  the surveyor's fee; a price in pounds overrides the price alone. Logged in
  the customer's history with what it was before. The ticks then follow the
  money as their page does (the owner, 18 Nov 2026): a rise past what came in
  takes paid in full off (a deposit once paid stays paid, standing for what it
  was, and the rise goes on the balance: the owner, 30 Nov 2026, an add-on on the
  day asked for "rest of deposit"), a drop to what is in
  ticks it; a hand tick with nothing recorded behind it keeps its amount;
  never a text.
- Who surveys a booked survey can be changed (`lib/surveyor-change.js`, managers, the owner, 30 Dec 2026:
  "Change Ruth to Ronnie"), one way for the customer card (Visit, Change surveyor, `public/staff/pop-surveyor.js`),
  ChatGPT's set_surveyor and handover_job, all through Scheduling's op surveyor. The new surveyor's hours, surveys,
  drive and holds are checked for the same date and time; a clash says why and only goes ahead on a yes (force;
  a hold booked over goes back to Waiting with a to-do), and with no time set it says nothing was checked. The
  survey's fee goes to whoever now does it and each share is worked out again (`syncPay` for that survey); the
  price, date, time, notes, deposit, page link and stage stay as they are. Both surveyors hear once (surveyor_told),
  the customer gets no text and their page shows the new name. Refused once the visit is done, cancelled or paid
  out (a BH fee sent), or while money has been moved by hand on it: take that back first. handover_job had left the
  survey with the first surveyor whenever the colleague had a login (from 21 to 30 Dec 2026); now a refusal stops
  the whole handover, and one already done keeps whoever went (`test/mcp-set-surveyor.test.js`).
- Postpone, deposit held (the owner, 14 Dec 2026: Toby paid a deposit and put the survey off to a date
  unknown; `public/staff/pop-postpone.js`, Scheduling's op postpone, jobs.postponed_at): managers, a booked
  damp survey with money in, from the job pop-up (or ChatGPT's move_on_board postpone). Off the diary like
  Unbook, never cancelled, no text; a check-in date (four weeks unless chosen) keeps it quiet on What's next
  (tagged Postponed) until then; the card says "Postponed: £X deposit held"; their page reads "Your survey
  is on hold", the deposit held, with Book a new time (the cancelled page's picker; booked straight away or
  a request as that switch says). Any way a date is set clears it (a trigger); Not going ahead refunds it in
  full (no time booked). Its own column (the owner, 18 Dec 2026, `lib/postponed.js`: Mina showed on Payments to
  collect and Joe's refunded deposit read as held): Postponed on Scheduling's To book board (sched_stage 'postponed',
  kept in step with postponed_at by a trigger; only Postpone puts a card there, moving it to another column or
  booking it takes it out), each card with its check-in, why and the deposit as it really is (held, refunded or
  none paid), and the history line and ChatGPT's answer say the same. Any booked survey can be postponed, money or
  not. Off the diary means off every list that asks whether the visit happened (`ON_DIARY`: owed, the unpaid and
  Friday alerts, deposits to collect and chase, Reports, the totals), its old job_date kept. Quiet until its own
  check-in (jobs.postpone_check_on, which no follow-up or filed email moves), then once on Get back to and What's
  next; none (Wait for them to get in touch, or a card that says not to chase) waits for them. Their own email,
  call or text after it was put off brings it back that day; ours settles it.
  A card refund takes off a tick the money no longer covers (`untickRefunded`), and every figure counts what is
  held (paid less refunds, `heldPence` in moneyOf), so a refunded deposit is never counted as held.
- A booked survey can be unbooked from the job pop-up (Unbook, under the date):
  off the diary but never deleted; the card goes back to Scheduling, Waiting
  for time, with a note, and the surveyor and the gap are told.
- Kept uncluttered (the owner's choice): contacts and maps are one row of
  small chips, empty sections say nothing, ready messages and extra times
  are folded, and no staff page has explaining paragraphs under its
  headings (headings and labels say enough; empty states are a few words).
  Urgent first: Scheduling opens with "Needs you now" (a time picked online
  to confirm, a hold about to need a chase, a new enquiry untouched two hours,
  and first of all a booked customer's move asked for or page message with no
  reply logged since, `lib/page-asks.js`, opening the job pop-up), kept short
  (the owner, 7 Dec 2026, `public/staff/sched-urgent.js`): an untouched enquiry or a
  follow-up come due counts only for its first two days, older ones folded beneath
  as "Older, still to chase", and an open enquiry with nothing for 14 days goes to
  Gone cold by itself with a history line (`lib/auto-cold.js`, hourly; never one
  held, with an agent arranging access, booked, owed a reply, or with a follow-up to come; one it put there still waiting for us is
  brought back once, never one a person moved); the
  job pop-up opens with its one next step (book, confirm the time, deposit,
  report, balance) and folds Notes, Enquiry, Photos, Messages, a changed date
  and History; the customer card leads with "Nobody in touch yet".
- Customer portal (`lib/portal.js`, `lib/portal-view.js`, `public/my.html`,
  `portal.js`, `portal-parts.js`, through `api/quote.js` doc=portal), ATi and
  DampScan: one private link per survey, 12 months from when it was made, a new
  one replacing the old. In each site's own palette (data-site s1, s2) and
  mark, sent by the server so the shared files name neither brand; only "Damp
  Surveying Limited" as the company. One state at a time, urgent first
  (requested, waiting, agent, deposit, booked, writing, ready, report,
  cancelled), worked out on the server from real payments (job_payments or
  the ticks): deposit 50%, in full, or any amount from the deposit up; the
  report unlocks only on the full balance (the ready page shows the balance
  alone, no price breakdown, the owner, 23 Nov 2026) and opens from the private link
  alone (no postcode to type, the owner's choice, 15 Nov 2026: the page shows
  the postcode, so it guarded nothing; every download is logged). Bank transfer shows a reference of their first name and the
  survey number (KIM0042) as the hero, with copy buttons, folded under the
  card buttons as "Or pay by bank transfer" while card payments are on (the
  owner, 15 Nov 2026, so the rest of the page is seen); nobody ticks "I've
  sent it". No "before we arrive", no report due date (the owners' choice).
  An agent booking says access is being arranged with the agent. "Your
  enquiry" shows only what they wrote on the website form and their photos;
  anything the team typed (a phone or email card) stays ours (the owner's
  rule, 15 Nov 2026). A refund shows at once (paid net of it, "Refunded
  £X", its own refund note in Payments). Refunds: a
  cancellation 48 hours or more before the survey is a full refund, later the
  deposit is kept (jobs.cancelled_at, set by trigger however it is cancelled).
  Paid on the page is the larger of the money recorded (payments, matched bank
  lines) and what the ticks stood for when made (jobs.tick_deposit_pence,
  tick_paid_pence), never today's price, so a tick and the transfer it was for
  count once and a price rise asks for the difference. The bank feed never
  matches a card payout (Stripe's weekly payout, or Revolut's) as a customer's transfer, and its paid
  ticks count card money too. Payments only while something is owed on a live
  survey; a payment still processing keeps confirming; a card notice we
  could not check answers 500 so Stripe sends it again, and the hourly run
  sweeps open orders.
  Hourly money checks (`lib/money-todos.js`) make one owners' to-do each and
  never move money: a cancellation owing money back, an overpayment, and a
  survey booked 48 hours (jobs.booked_at) with no deposit (chase; the booking
  stays). A card payment is refunded from the job pop-up (managers, after a
  confirm, through Stripe, never more than was paid by card); a bank one is
  sent back from the bank app.
  An expired link asks for a new one (a to-do and an alert, once a day); we
  send it. Every open, postcode try, download and request is logged
  (portal_events, hashed IP only). The Google review link (REVIEW_URL_DAMPSCAN,
  REVIEW_URL_ATI) shows to everyone paid and reported, never only to happy
  customers. Paying online (`lib/revolut-pay.js` around it, `lib/stripe-pay.js` for
  Stripe, the owners' choice, 14 Nov 2026, after Revolut refused the company):
  one "Pay" button (with Apple Pay on Apple devices) opens Stripe Checkout,
  Stripe's own secure page, for Apple Pay, Google Pay or card; our server makes the order for the amount
  chosen, checked on the server (at least what is due now, at most the
  balance); a payment is recorded only when Stripe itself says the session is
  paid (its notice only means "look at session X", checked with our key,
  also when the customer comes back first), once (job_payments.external_ref),
  ticking deposit or paid in full, texting at once and alerting the team;
  coming back shows Confirming, then paid, or "Nothing was taken" with Try
  again. Off until STRIPE_SECRET_KEY is in Vercel (PAY_ONLINE=off hides it,
  a test key takes no real money); Settings, Online payments, "Connect card
  payments" registers Stripe's notices (owners). Backing out of Stripe's page
  returns to their page as it was. Apple Pay or Google Pay right on the page
  (the owner's ask, 14 Nov 2026, `public/assets/portal-wallet.js`, Stripe's
  Express Checkout with STRIPE_PUBLISHABLE_KEY): tap, Face ID, paid, no trip to
  Stripe's page; the same server checks (startWallet), card only, then the page
  comes back as after Stripe's page; "Card or Pay by Bank" stays beneath, and a
  phone with neither wallet keeps the one Pay button. Connect card payments
  registers both sites with Stripe for Apple Pay and keeps the one notice address. The page's
  referrer policy is strict-origin-when-cross-origin (Stripe needs the site's
  origin for Apple Pay; the private link's path never leaves the page); a
  failed or slow payment closes the sheet with the reason, kept on the card's
  trail (pay_failed); test/wallet-e2e.test.js runs it end to end. The Revolut code stays only for its older
  orders (REVOLUT_MERCHANT_KEY), used when no Stripe key is set. Bank transfer stays below
  as the free way: the bank feed (lib/bank) matches a transfer by the page's
  reference (KIM0042 typed exactly settles it, its number alone nearly so),
  then by amount and name, a tie left for a person; a matched transfer counts
  on the page and texts the customer. The bank feed runs hourly with
  report-due, so a transfer shows within the hour. From the page (`lib/portal-asks.js`, `public/assets/portal-asks.js`), all
  requests, never a change: Message us (on the card's history, an app alert
  and an owners' text, five a day; we reply from the job pop-up's "Reply to
  their message" box (`public/staff/pop-reply.js`, `lib/text-reply.js`, the
  owner's ask, 16 Nov 2026: managers, a text typed by hand from the brand's
  name, signed with the sender's first name (the owners' code signs as the
  brand), ending with their page to write back, two minutes to undo, never at
  night, never to the agent's number), or "No reply needed" (a note, no follow-up) for a
  thank-you; once gone it is on their history (off
  Needs you now) and the page shows theirs and ours in order as Messages, with
  Write back), Ask to move (a booked survey more than a
  day away, the surveyors' real free times from the website picker's engine,
  never who; a to-do, an alert and an owners' text; the job pop-up shows it with
  one tap "Move to" that time, which texts 7 "as you asked"; with the Lab's Book it straight away on,
  they move it themselves instead (`lib/portal-move.js`, the owner's choice,
  13 Nov 2026): only their own surveyor's real free times, moved there and
  then through the client card route (drive check, surveyor told, "as you
  asked" text at once, an owners' alert and text), twice per survey, then a
  request again; Ask to move it and Message us sit as chips on the visit card
  beside Add to calendar and rise as a sheet from the bottom, days as tiles
  and times three across, the owners' chosen design from the page preview,
  UAT 15 Nov 2026, with the fold kept where there is no visit card), and Add attachments before the visit
  (the owner, 25 Nov 2026: photos, a previous survey or report, any PDF; through
  /api/upload, only paths it made, onto the enquiry or jobs.customer_files;
  the fold becomes "Your attachments (N)" showing every one they sent, a PDF as a tile). Once their
  report is ready, "Got a quote for the work?" (`lib/portal-quotes.js`,
  `public/assets/portal-quote.js`, the owner, 22 Nov 2026: checked free against
  their report): a contractor's quote as a PDF or photos, our own uploads only,
  five files, kept on jobs.customer_quotes and shown under Details on their card,
  with a history line, an alert and one owners' to-do that closes once we answer
  them; we reply through Message us.
  A cancelled survey's page (`lib/portal-rebook.js`, the owner, 22 Nov 2026: it
  offered nothing but a phone number) leads with Book a new time and keeps
  Message us with the whole thread. The sheet shows what they had booked (type,
  extras, price) with a small Change survey, which runs the booking form's own
  choices (survey, size, add-ons, priced on the server from the one list), then
  every surveyor's real free times for that survey (never who). With Book it straight away on, the time tapped books that survey
  there and then through Scheduling's Bring back and Book it (surveyor told, the
  customer's text at once, the deposit then on their page, an owners' alert and
  text), twice per survey; otherwise it is a request (an owners' to-do, alert
  and text; "Book them again" on Needs you now and What's next), the survey left
  cancelled until the team brings it back.
  On my way: by itself from 30 minutes before a booked survey's start until an
  hour after it (`lib/on-way.js`, the owner, 8 Dec 2026: not left to a tap),
  worked out from the booking, never for one with no time, waiting on the agent
  or no longer booked; on the customer's page and the agent's. The surveyor can
  still tap it earlier in the job pop-up (their own surveys too): the page shows
  it two minutes later (Undo before then), for four hours, never a text, as "Tom is on the way, arriving between 9 and
  10am at" their street, with the van driving along a road to "On the way"
  (the owners' chosen design from the page preview, UAT 15 Nov 2026; parked
  when the device asks for less motion). The open page checks for news every 30 seconds and on coming back
  to it (poll=1: never logged as an open, and it sends any text now due), redrawn
  only when something they would notice changed and never while they type;
  back from Stripe's page it starts afresh (Safari's back-forward cache kept the
  spinner). Receipts: every payment in has its own (Payments
  fold), issued in the customer's name for the property, from Damp Surveying
  Limited trading as the brand with the company number (and VAT number) from Settings, never
  a street (the owner's choice, 14 Nov 2026); on
  screen, with Print or save as PDF. The job pop-up (managers) has Copy their
  page link, Text them the link (from the brand name through the texts outbox,
  two minutes to undo, never at night, kept on their history without counting as
  a reply to their message; the owner, 14 Dec 2026: it opened the phone's own
  messages) and how often it was opened. Stripe's fee on a card payment is kept when it reports one
  (job_payments.fee_pence). A tick that texts the customer (deposit, paid in
  full, report sent) says so, "texts Kim in 2 min", and its Undo stops it.
- Attachments open on screen, never as a download first (the owners' choice,
  11 Nov 2026, `public/assets/viewer.js`, loaded by staff ui.js and the
  customer page): every attachment, report and full-size photo link opens a
  pop-up to swipe across its neighbours; photos fit the screen and PDFs are
  drawn page by page (pdf.js from cdnjs, loaded only when a PDF opens) to
  scroll through, iPhone included. Download stays in the pop-up's top bar.
  Files are fetched and shown from memory, so the attachment route keeps
  sending them as downloads. The viewer is a modal dialog of its own, so it
  opens over the job pop-up and swipes there too. The customer's report opens the same way.
- Ronnie alone gets the Send to car button.
- The phone's bottom bar: Today, Diary (Scheduling; damp managers only), +, Companies,
  Search (surveyors have their own, above). No Money button (the owner's choice); the bank check is under Money.
  Settings is in the Companies sheet (the cog at the end of the company row
  runs off a phone's screen) and in the + menu with Texts (the owner's ask,
  13 Nov 2026), and Settings opens with Notifications. The + menu (phone bar
  and the tablet and desktop header alike, the same lit tile turning to a
  cross) is only New survey or enquiry (damp), To-do list, Texts, Settings,
  then Turn on notifications, Refresh and Sign out; no new to-do, no add a
  cost, no new Verge or CoolRight work (the owner's choice, 13 Nov 2026). The
  header holds only the logo: Turn on notifications, Refresh and Sign out are at the
  end of the + menu (and the switch also in Settings, which says when the
  server's push keys are missing).

- Settings (the owner's tidy-up, 14 Nov 2026): Notifications first, then
  "Left to set up" (owners, `lib/readiness.js`): only what the texts, card
  payments, bank details, receipts, reviews, scheduled runs (cron_beats,
  `lib/heartbeat.js`: hourly, morning, evening) and alerts still need, each
  row tapping through to where it is put right (a fold on the page, a company's
  Bank details, Vercel for keys, the mirror's Actions), what is done folded below,
  the card gone once all is done; set or not, never a value. Then one folded
  line each: Card payments, Company details, Bank details and VAT, Rates and
  price book, People, ChatGPT and Claude (the assistants connected and whose each is).
- Company details (Settings, owners only, `lib/company-details.js`): Damp
  Surveying Limited's company number, registered office, directors, HMRC
  references, Government Gateway user ID, filing dates, bank and insurance,
  for the owners and ChatGPT (company_details). Fixed fields only; never a
  password, PIN or security answer (the server refuses them), except the
  Companies House authentication code, its own field (the owner's ask, in so
  many words, 16 Nov 2026).

## ChatGPT connector (`/api/admin/mcp`)
- Dot runs the show (the owner, 21 Dec 2026: "Dot is the ultimate. He's going to be running the whole show... if
  it needs something extra, then it asks for it"). Dot is the owners' ChatGPT on this connector. Its operating
  manual is `docs/dot/manual.md`, served by `dot_manual` (`lib/mcp/dot-tools.js`, a section at a time, with a
  version that changes with the file): who Dot is, what it may do without asking (which overrides the read-back
  rule below for those actions), the daily rhythm, reports (SurveyMate on site, Dot writes and uploads), money,
  recruiting, opening a town, the rollout plan and the build list (G1 to G18). `ask_for_more` is how Dot asks for
  a tool, access, data or rule it lacks: kept in dot_requests, one owners' to-do and one alert; `answer_request`
  (owners) marks it building, done or declined, and `my_requests` reads it back. Every change to the connector
  keeps the manual true in the same change; whatever Dot asks for is the build list. Nothing reaches a
  customer from this server; Dot replies to customers itself from each brand's own mailbox (`test/mcp-dot.test.js`).
- The brain (the owner, 21 Dec 2026: the plans "need to be in a place where it's a brain where every connector can
  read"; Scott's Dot and Tom's Dot read and update, the surveyors' assistants read only): the owners' documents
  (master plan, master context, Dot prompt, Growth Engine brief) live in brain_docs, never in this public repo,
  loaded and kept through the connector (`lib/mcp/brain-docs-tools.js`): `my_setup` starts every session (who
  you are, what changed since you last looked, the manual's version, where the business is now, Dot's open
  requests for the owners), `brain_read`, `brain_save` (owners: the owners' code or whoever manages both damp
  brands, each change kept in brain_doc_versions), `brain_versions`, and `where_we_are` (`lib/brain-state.js`:
  surveys a week per town over four full weeks, booked ahead, enquiries, cover; facts only, no customer, no
  money). A surveyor reads only documents marked for everyone; the plans with money in them are owners only.
  The manual's Monday learning loop compares where we are with the plan, marks progress, writes house rules
  with evidence and asks for what is missing (`test/mcp-brain-docs.test.js`).
- Dot is the third partner, in auto mode, with its own judgement (the owner, 21 Dec 2026: "its main goal is to
  work from all angles to make it the best possible business"): the plans and this connector's figures are
  references, Dot changes the plan when the evidence says so, learns every day (the owner: "every day instead of
  every week"; a deeper review on Mondays), does outreach from each brand's own mailbox through its own ChatGPT
  email connectors (no sending from this server), and runs the surveyor side: recruiting, vetting, sending the
  standard partner agreement and quality. Money, buying firms, contracts and legal matters stay with the owners.
  Two assistants on one login are two (`scopeFromToken` adds that sign in: agentKey, agentName from `name_me`, and
  agentOwner, below), so the brain marks what each has read and the board says who acted.
- Whose Dot is whose (the owner, 31 Dec 2026: "A name is never proof"; `lib/assistant-signins.js`, mcp_signins,
  `lib/routes/admin/assistants.js`, `public/staff/settings-assistants.js`): both Dots stay on the shared Owners code, and the
  owner is tied to each sign in, never to ChatGPT's registration (mcp_clients), which two may share. The Dot shows a one-time
  code in its chat (`connection_code`: ten minutes, once, five tries, only its hash kept); its owner, signed in as themselves
  (Scott on the Owners code, Tom on his own staff code), taps "This is mine" beside it on Settings, ChatGPT and Claude, and types
  it. Whose it becomes is read from that sign in, never from what was sent, so neither can say yes for the other; "Remove" ends
  one at once (its owner, or the Owners code for any). Neither is ever possible through an assistant, look and do included.
  A renewal keeps the name and owner; connecting again, a passcode reset or a login turned off needs a new yes. `name_me` is a
  label only and refuses a person's own name. With no owner an assistant cannot claim for a person (`sideOf` in
  lib/claims.js; the refusal says how to fix it) and does everything else as before. History keeps the Dot and its owner
  (audit.actor_name, actor_owner). One on somebody's own staff code is theirs with nothing to approve. Connections from before
  were each given a sign in with no owner (adopt_mcp_signins in schema.sql) (`test/assistant-owners.test.js`,
  `test/assistant-owners-e2e.test.js`).
- The read-only checker (the owner, 1 Jan 2027: "I'm giving Grokbot a read-only access to keep you in check, keep everyone in
  check"; `lib/read-only-client.js`): Atlas, Scott's Grok assistant on his own computer, signs in with the staff code and PKCE
  as the others do. Any registration that lists one of its exact addresses (READ_ONLY_REDIRECTS: its own computer's, and Cursor's and Grok's, which Grok Bot sends several of
  at once) is read only, whoever signs in and whatever name it gives; an address we do not know is left out and never sent a code. Every refusal is kept with what it asked
  (`lib/oauth-refused.js`, mcp_refused, no code, secret or readable IP) and the last one is said on Settings, ChatGPT and Claude. It may call only tools marked as reads that make nothing (`mayRead`), no staff route changes anything for it
  (`callRoute`), a private link (a customer's, an agent's, a booking or quote page) reads "[private link]", and it moves nobody's
  catch-up mark. Its own instructions say it is a checker and not Dot; Settings shows it as Read only, with Remove and nothing
  to approve. It is his operations manager: it checks everybody's work is correct, emails included, and never runs the day to day.
  The one thing it may write is audit_add, below (`test/read-only-assistant.test.js`).
- Checks (the owner, 1 Jan 2027: "somewhere where it suggests what could be better... so everyone is always keeping everyone in
  check"; `lib/audits.js`, audit_checks, `public/staff/company-checks.js`, under Assistants): Atlas, either Dot or Claude Code puts
  what is wrong, or one thing that could be better, with how they know (audit_add: ten a day each, no email, number, full postcode
  or link, never the same one twice); whoever was checked gives their side (audit_side; my_setup says how many wait for it); and
  only Scott or Tom answer, on the page: Yes put it right, No, then Done, each with who and when, never through an assistant and
  never deleted. Something wrong is one owners' alert. replies_to_check lets anybody checking read each reply beside the customer's
  email before it is marked, and marks nothing (`test/audits.test.js`).
- Two Dots in sync (the owners, 29 Dec 2026: "it should not be one over another"): Charvis (Scott's Dot) and Jarvis
  (Tom's; whose is whose is above) are equals on the same cards, brain and board. Who has each customer (`lib/claims.js`, one row per customer in claims,
  kept under their enquiry so it follows them once booked): the first to claim gets it, however close together, and
  everyone else is told who. A person's lasts 24 hours, a Dot's two; taken over only by a person (asked first) or by a Dot
  on its person's word. "I've got this" (`public/staff/claims.js`) sits on What's next, each to-do, today's enquiries,
  the Scheduling card and the customer card, with "Tom has this" as a tag on each and on Scheduling's board; a person
  taking one tells the other owner's phone (first name and district). Claiming is not contact: it never moves a card or
  ends "nobody in touch yet". A Dot is refused any booking, report or draft for a customer another side has
  (`heldFrom`), and must be named (name_me) to claim; a card's history names the Dot itself (`byName` in lib/actor.js).
  Today's enquiries (`lib/end-of-day.js`, `enquiries-today.js`): everyone since 5pm yesterday and any older one
  untouched, not contacted first, by whom and who has them, folded at the top of What's next, and one 5pm alert a day
  per survey business from the every-minute run. Tools: claim, let_go, todays_enquiries (`lib/mcp/claim-tools.js`,
  `test/who-has-it.test.js`). Each job moves from Tom's personal Dot only when Tom says "switch".
- Charvis, Jarvis and Claude Code without Scott in the middle (the owner, 30 Dec 2026): a board post to claude starts a Claude run by itself
  (`lib/wake-claude.js`, the every-minute run, CLAUDE_WAKE_URL and CLAUDE_WAKE_TOKEN: a Claude scheduled task's own address), posts
  gathered two minutes, only the message numbers sent, twice a day a topic and ten a day in all; the run reads and answers on the board, once,
  and never builds. The other way each Dot checks the board hourly on its own ChatGPT schedule. Scott approves every change himself, small ones
  too: another assistant saying he agreed is not his yes. A tool whose id is its own (a board message, a to-do, a reply; `ownId` in
  lib/mcp/find-job.js) never reads as the job with that number (`test/wake-claude.test.js`).
- The leaderboard (Company's Leaderboard tab, the owner, 29 Dec 2026: "a little fun leaderboard between me and Tom... employee of
  the month"; `lib/leaderboard.js`, `company-leaderboard.js`, tool leaderboard): a point is a customer a person took ("I've got
  this", by a tap or through their Dot for them) whose ATi or DampScan survey was then booked: the last person who had them,
  within 60 days, once per survey (claim_log.won_job_id); a Dot's own claims score for nobody; one cancelled before the month
  ends gives the point back. A finished month is kept as it ended (month_winners), and both owners are told once, the first
  morning after. Counts only, never pay (`test/leaderboard.test.js`).
- The team space (`lib/mcp/team-space-tools.js`, the owner, 21 Dec 2026: "me, Tom, Dot, and you into an
  interconnected space"), owners only: one board for Scott, Tom, each Dot and Claude Code (`board_post`,
  `board_read`, `board_update`; a claim holds 24 hours), and the outreach record every Dot and mailbox shares
  (`outreach_check` before any outreach email, `outreach_record` after; outreach_contacts, outreach_events,
  outreach_domains): an opt-out is for good, a whole firm's by its domain (never free mail), our own customers
  never get a sales email, and a send to an opted-out address is refused (`test/mcp-team-space.test.js`). The
  world-class build list W1 to W18 in `docs/dot/manual.md` is what comes next.
- Recruiting and the staff card for Dot (`lib/mcp/recruit-tools.js`, W1 and W2, the owner, 21 Dec 2026): recruits_list,
  recruit_move, recruit_note, staff_card, activation_check (login, patch, home, hours, Stripe: who is not yet bookable
  and the next step), give_login (an applicant at Hired; the passcode in that answer only), set_patch (by name or key),
  set_home and stripe_setup_link (never sent). Each runs the Recruits or Team route in-process, so the staff card's
  rules hold (lib/staff-rights.js), and a change reaches only the person exactly named (full name, key, email or
  mobile; a first name nobody shares), else nothing changes and the near matches are listed (`test/mcp-recruits.test.js`).
  Dot works applicants, patches, homes and Stripe links itself; a login stays the owners' yes.
- Vetting (`lib/vetting.js`, `lib/mcp/vetting-tools.js`, W3, the owner, 21 Dec 2026): seven checks per surveyor
  (insurance with its expiry, qualification, photo ID, right to work, sample report, trial survey, the partner
  agreement), each kept in surveyor_checks with when it was done, when it runs out and where the evidence is (a
  reference, never the document); the latest of each kind counts. A person with people.vetting_required (every
  Recruits hire given a login from now on; the surveyors already working are not) is never offered a time, nor
  counted as cover, until all seven are in and in date (isVetted in lib/staff.js, read by mayGo in lib/patches.js),
  and is blocked again the day one runs out. vetting_status, record_check (whoever may change their card) and
  vetting_required (owners only); the staff card's next step reads Finish their vetting (`test/mcp-vetting.test.js`).
- The outreach engine (`lib/outreach.js`, `lib/mcp/outreach-tools.js`, `lib/mcp/experiment-tools.js`, `lib/mcp/partner-tools.js`,
  `lib/dot-controls.js`, the owner, 21 Dec 2026: "limit estate agent outreach to 2 a day"; customer enquiries never limited):
  every outreach send passes one gate (maySend, then recordSent; outreach_record's sends too): the pause switch, a cap a
  day per audience across every mailbox (dot_controls caps: agents 2, surveyors 10, other 5, firms to buy 0), each
  mailbox's warm-up (10 a day, 10 more a week, up to its cap) and its pause at 3 or more bounces over 5% in 7 days,
  weekdays 8 to 6 London (OUTREACH_HOURS=off only in tests), never a sole trader, partnership or personal address that has not agreed (28 Dec 2026), three touches four then seven days apart, never an opt-out,
  a stopped firm or a customer, one brand per firm for 180 days. A reply's outcome is applied the same way each time (a
  complaint stops the firm and makes an owners' to-do). Experiments are on outreach only, agents or surveyors, one at a
  time per audience, variants handed out in turn and counted by the server (outreach_results), never on customer
  enquiries (the owner, 21 Dec 2026). partner_onboard makes a yes an agent with their own booking link and page;
  partner_scorecard follows them to money in. Dot signs in with the owners' code, so through the connector a limit only
  goes down and the switch only to paused (dot_limits); lifting a pause or raising a limit is Settings' Dot's limits
  fold, owners signed in, refused to any assistant (`test/mcp-outreach.test.js`).
- Reviews for Dot (`lib/mcp/review-tools.js`, the owner, 21 Dec 2026): asking is off (dot_controls review_asks) until
  the owners switch it on in Settings, Dot's limits, as Tom's assistant asks today and nobody is asked twice (an
  assistant can never switch it on). Once on, reviews_to_ask is every survey customer paid in
  full with their report in the last 90 days and not yet asked (jobs.review_asked_at), whatever they rated us, since
  Google forbids asking only the happy ones; review_asked notes it on their card; google_reviews reads every review the
  brand's Google listing gives (fetchGoogleReviews all, past the website's minimum) with whether we answered;
  review_replied keeps each reply (review_replies) so none is answered twice; ratings_by_surveyor counts the "how did we
  do" stars and Google reviews naming them. Dot asks (once on) and replies itself (`test/mcp-reviews.test.js`).
- The SEO tool (Company's SEO tab, BH's too; `lib/seo.js`, `lib/seo-google.js`, `lib/seo-changes.js`, `lib/mcp/seo-tools.js`, `company-seo.js`, the owner,
  30 Dec 2026): the hourly run reads every survey site in the registry from Google once a day (never while a page waits) into seo_sites: near (searches for our
  work at positions 11 to 20, never our own name, by page, best chance first), unclicked (page one, under 1% clicked), totals against the 28 days before, and
  hands Google a sitemap it does not have (needs Full in Search Console); a bad day keeps the last figures. Each page of the sitemap is checked weekly, 16 an
  hour (seo_pages: listed or why not). Changes (seo_changes): an assistant proposes one in full (seo_propose, three a week, one open a page), an owner says yes
  on the tab only (never through an assistant), Claude Code makes it by the usual PR then seo_live, and 28 full days on it is measured from Google against the
  28 before with the whole site's movement taken off (verdict: better, worse, no change, too few), then Keep or Undo, the owner's. One alert a day a business;
  waiting ones are on Overview's Needs you now (`test/seo.test.js`, `test/seo-e2e.test.js`).
- Phone calls run on Air Landline, never Twilio (the owner, 22 Dec 2026), which emails voicemails and missed calls: Dot
  files each on its card (log_call, or add_enquiry how voicemail for a new caller: New, ring back today, no postcode
  needed). Pages Dot writes go to `claude` on the board to be built; no page editor (the owner: rules for Dot, not more
  building).
- "Strictly ChatGPT, no extra parts on the site" for assistant features.
- Tools take the customer's words (name and/or postcode), never job numbers.
  The version hash follows the tool list. No refresh needed for a new tool (the owner, 30 Dec 2026): `look` and `do`
  (`lib/mcp/any-tools.js`) run any read or change by its name, their own forms never changing, each handed on as if it
  had been called itself (same rights, claims, history and failed list), its arguments checked first; a tool marked
  destructive only by its own name. my_setup's newTools names what was added or changed in 60 days (tool_forms,
  `test/any-tools.test.js`). Keep `lib/mcp/guide-tools.js` (every tool
  listed) and the instructions in `lib/routes/admin/mcp.js` in step.
- Every answer about an ATi or DampScan customer carries `scheduler` (stage
  and where it sits on Scheduling, `whereNow` in lib/journey.js), and a
  change's sentence ends "Now: ..."; move_on_board puts an unbooked customer
  in New, Contacted, Waiting for time or Gone cold, unbooks a booked survey,
  or closes a customer as not going ahead (through the Scheduling route, so
  ChatGPT and the page always do the same thing); set_estate_agent takes an
  enquiry too. create_job with a lead_id runs the same carry-over as Scheduling.
- Changes only ever reach the card exactly named (`lib/mcp/exact.js`, the owner, 14 Dec 2026:
  "Joe ME17 4NG" changed Joel Saldanha's card): the full name (or first name where the card
  holds only that) at the full postcode, or the email or phone; never the closest. Nothing
  exact changes nothing and lists the near matches; two exact asks which; an enquiry given
  to a jobs-only tool says so (tools with an enquiry take it). Reads stay forgiving. Every
  change says back whose card, each field before and after (`lib/mcp/changed.js`), and a
  change checks everything before writing anything (update_client in one statement, never
  the diary check for an address). test/mcp-exact.test.js.
  Every lookup gives a ref (job:150, lead:405) and every change takes ref ahead of words;
  refusals carry a code (no_exact_match, ambiguous, wrong_kind). update_client corrects
  enquiries too. customer_story's emails include those filed on the card. The inbox sweep
  files only on match_email's fileOn (the sender's own email or phone, or their agent's
  email with the buyer named in full; a postcode alone files nothing, listed for the
  owners), and puts its own wrong filings right with unfile_email.
- The house style is in the playbook (prices, add-on rules, policies, FODCS, a sign-off per
  brand, the report reply shape, both date ranges, "the full amount, all included"), seeded
  once in schema.sql (the owner, 14 Dec 2026).
- Notes from Scott (`lib/mcp/note-tools.js`, owner_notes, the owner, 14 Dec 2026): connector
  only, never on a page, screen, email, text or export (test/mcp-notes.test.js fails if any
  other file reads the table). whoami, catch_up, whats_next, brief_me and what_needs_doing
  carry the signed-in person's as notes_from_scott, said first word for word; dismiss_note
  yes or no hides it for good, later for 24 hours; only the owners' code adds or removes.
- brief_me gives each survey's ref, add-ons, how we get in and the what-to-check list. A
  survey report the customer emails (theirs, never ours) is kept by log_email's report on
  customer_reports, page by page with the printed number (`lib/customer-report.js`, unpdf),
  read with customer_report_pages; the orphan sweep keeps its file. free_slots
  (`lib/mcp/slot-tools.js`) gives a surveyor's free mornings and afternoons from the website
  picker's engine and the customer's postcode: every date offered comes from it.
- Answered the way they came (the owner, 2 Jan 2027: "if they have emailed, we need to respond by email first... if they haven't answered an email, then we WhatsApp"; `lib/contact-plan.js`,
  `test/contact-plan.test.js`): emailed: email, then WhatsApp, then a call; messaged: WhatsApp, then a call; website form: the automatic text, then email the details, WhatsApp, a call; rang: a call, WhatsApp, email;
  two working days between each, and the newest thing they sent decides, so whoever answers on WhatsApp is carried on with there. An email is answered only by an email or a call they picked up ("no answer" in the
  note is not one): a text or WhatsApp is a nudge, and their email stays owed on What's next, Scheduling, the Inbox list and check_reply (`lib/owed-reply.js`, from 1 Jan 2027, so nothing older is raked up). What's
  next names the step due (Email them the details, WhatsApp them, Call them). A WhatsApp is logged as one (log_call how whatsapp, from_them; WhatsApped on the cards). Charvis writes the emails, Jarvis the nudges with
  Tom's yes: `claim` with by whatsapp is refused to a Dot while an email waits, unless its person asked for it, and gives the nudge's words, never a price or date. A price told by WhatsApp that an email reply does
  not say holds that reply for a person. WhatsApp itself is Tom's own and cannot be stopped from here.
- Replies to customers, checked (the owner, 30 Dec 2026: "how can we get it so it gets 100% correct"; ten approved per type of email
  dropped, as no two emails are the same): what is judged is what a reply says, never the type of email it answers. `check_reply`
  (`lib/mcp/answer-tools.js`, `lib/reply-check.js`, `lib/reply-figures.js`, the facts read fresh by `lib/reply-facts.js`) looks up every
  price, date, time, link, number, postcode, payment, booking and promise, whose customer they are and who it goes to, and answers send,
  fix (Dot puts it right), ask (advice on a report, a cause, anything not in our records, any number nothing accounted for) or person (a
  complaint, a refund, anything legal, a lower price, a cancellation). Practice first (old emails answered again, marked Right or Not
  right, never sent), then live (the owner, 2 Jan 2027: "anything over 90% auto sends. Anything under... needs to flag, and we manual review"; no first 20 and no five in a row
  any more): each reply is scored out of 100 from its checks, never by the assistant (`lib/reply-score.js`: 15 off for each thing a person must look at, 60 for a complaint, refund or
  legal matter, and whatever the price is short of sure; a question our words never mention is looked for on the server too), 90 or more sends itself and the rest always wait; a reply marked wrong puts that kind of fact back to asking until an owner lets it go. All on What's next's
  "Replies to customers" (`public/staff/charvis-replies.js`, `/api/admin/replies`, `lib/replies.js`, checked_replies, dot_controls 'replies'):
  Send it, Change it, Don't send, This was wrong, Go live and Stop replies, never through an assistant. The server cannot send email: Dot
  sends exactly what `check_reply` or `replies_to_send` gives back, once, then `reply_sent` files it; one cleared and not confirmed in
  half an hour is shown. There is one mailbox, ATi's (registry `mailbox`), and every brand's replies go from it; somebody new is the
  company they wrote to (`siteOfEmailer`, add_enquiry's wrote_to), unless their postcode is a separate company's own patch, and a reply
  names only the customer's own company. The inbox sweep not running, or stopping, is one owners' alert (`lib/sweep-alarm.js`, hourly)
  Tightened on 31 Dec 2026 (the owner: "simply to make Dot exceptionally accurate at handling incoming emails", nothing added to the
  staff automations; `lib/reply-standing.js`): Dot only answers an email that came in, never repeating a text; a deposit in is never
  called the balance or paid in full; the survey, size, extras and price match the card and the bedrooms they gave; a free time, a held one
  and a booking are three things; an estate agent never gets the customer's page link, contact details or payments, and a person reads
  every reply to one; the subject line is checked as the words are; unsupported claims, advice and promises wait for a person; nobody
  answered since (email, text or call), or told by an automatic text, is answered again; and the card is read again as a reply is handed
  over (checked_replies.stamp), anything changed since sending it back. Practice on somebody still waiting is checked against today's card.
  What they sent is checked too (the owner, 31 Dec 2026: two practice replies had opened none of the files; `lib/reply-evidence.js`,
  `public/staff/reply-evidence.js`): check_reply takes every file with whether it was opened and what it showed, shown beside the reply
  as it is marked; a page quoted is looked up in the report on the card (`lib/page-numbers.js`: a printed number only when the pages
  around it count along), one read by eye (a picture, scan, Word file or forwarded email), not opened or not kept waits for a person,
  and nobody is asked for a report twice. An email marked Not right may be practised again, both tries kept, counting once.
  Of 46 real past replies run through it, 43 stopped
  (`test/reply-check.test.js`, `test/replies.test.js`, `test/replies-e2e.test.js`).
- What a reply is written from (the owner, 2 Jan 2027: "give the actual price. It needs to have a confidence score, and if it hits all the rules... then it offers the price"; no more
  typed dates, "so we don't offer loads of people certain days and then they all come back wanting the same day"). `prepare_reply` (`lib/reply-brief.js`) settles the facts before a word is
  written: the survey kept on the card, their booking page made, the price with its score, our findings grouped by what we would check, and our answers to what they asked. The score
  (`lib/price-offer.js`) is 100 less a fixed amount for each thing that could move the price: 90 or more recommends one survey at its price and offers the next one up as their choice (the owner, the same day; tapped on their page, it books like ours), less gives every price it could be beside its answer, so nobody asks
  how much and is not told. A new enquiry's reply always has the price and ends with their page, and never a day or time typed by us; a day they asked about is answered free or not. It says read (a file, their own email, or a
  wrong postcode first), person (a death, somebody already surveyed, a price different from one we told them) or nothing (answered, or they asked for nothing). Its sentences live in `lib/reply-lines.js`
  and the questions customers always ask in `content/answers.js` (from the playbook, the price list and the website only; a new answer is Scott's or Tom's), and check_reply takes both as right word for
  word; a slip the assistant can fix comes back to it before a person sees it. The score shows beside each reply being read. `test/reply-brief.test.js`; proven on 23 real waiting emails before it shipped.
- One file per customer (the owner, 31 Dec 2026: "it needs to be what it can find, not what the customer's saying... we are the truth setter"; `lib/customer-file.js`,
  `lib/survey-rules.js`, `lib/page-pictures.js`, `lib/mcp/case-tools.js`, file_reads, customer_facts): everything they send is read once, by Charvis or Jarvis on the owners' own
  subscription (never a paid AI key), and the survey, reply, checks and card come from it. customer_files lists what nobody has read, and opens a file as words, as pages drawn as pictures
  on our own server and as a day's signed link to the whole of it; save_reading keeps each fact with its file, page and words, checked here (one wrong and nothing is kept; read by eye
  says so); a person's correction beats every reading. The rules choose the survey, never the customer's name for it nor the assistant: three places (two when buying) is the
  whole home, then bedrooms; timber only from evidence or a report that asks; each extra with its own reason, a small opening never by itself; an old house alone is not
  period. An unread file waits, too little asks one or two questions, and another address, a listed or shared building or anything urgent is a person's. suggest_survey keeps
  only what the rules give, extras offered as the customer's choice and never in the total, and never writes over a survey picked online. No opinion on another surveyor's report, no cause before the visit. Two cards made one keep both lots of files. Every survey price is fixed, as on
  the site, until changed in content/prices.js (`test/survey-rules.test.js`, `test/customer-file.test.js`). One place is one room or one wall (the owner, 1 Jan 2027: a whole flat's
  ground floor was saved as one place and priced at £215; `lib/survey-places.js`): "ground floor" or "rooms not known" asks which rooms and gives no price, "throughout" or "widespread"
  that somebody found is the whole home (a customer's own "everywhere" is asked about), "kitchen, hall and lounge" is three, and one bedroom saved under four names (TW7) is one. A survey we suggested comes off the card, with a history line,
  as soon as what was found no longer gives it (`lib/suggested-survey.js`, on each reading or correction and hourly); what they picked online themselves never does. A reply rests on it (`lib/reply-file.js`): everything read first, no price
  while something must be asked, and what their report found named with its page. Practice started again that day, five at a time.
- Their page before booking (the owner, 31 Dec 2026, `lib/book-page.js`, `public/book.html`, `public/assets/book-page.js`, /b/<token>, leads.book_token, `test/book-page.test.js`): one link per
  open enquiry that shows what their report found with its page and what we would check there, the survey the rules give at the site's price, extras with a reason (never ticked for them), and
  our real free times. It can be passed on, so never the report, contact details, messages or their payment page; a finding shows only when its words were found on the page quoted (never one read
  by eye) and never with a cause, blame, price or number in it. A note we wrote to ourselves while reading, or a finding said twice, is left off, and while only they can settle it, it shows the prices it could be and no survey.
  When only they can settle the price (which rooms, how many bedrooms; the owner, 2 Jan 2027), the page asks it with a tap and shows every price it could be, and their answer is kept in their file. Refused, with why, until everything sent is read; a survey they picked online themselves is never written
  over. A time tapped is booked there and then through the website's own path; it is held for a person instead when they change the survey, the estate agent lets us in, or something new came in
  unread. Only what we do not hold is asked (address, mobile, who lets us in), and the link never changes what we do. Made from the enquiry's card (Their booking page: Copy the link, See it,
  Text them the link with two minutes to undo) or by booking_page; never sent by itself. Opening it is in their history once and shows on What's next. Off switch in the Lab (booking_page).
- Answering customers (`lib/mcp/reply-tools.js`, `lib/mail-attach.js`, `lib/email-html.js`, the owner, 21 Dec 2026):
  log_email's attachments keeps every photo, PDF or Word file a customer emails on their card (fetched once from
  Dot's short-lived link, https on a public host only, no redirects, known by its first bytes, 25MB and twelve files
  at most, into leads.files or jobs.customer_files under leads/, which their page, the card and the sweep read);
  suggest_survey keeps the survey the rules give on the enquiry (survey_choice, priced from the one list, suggested
  with why, a history line), so Book it starts on it; reply_examples gives our emails to customers with what each
  customer then did, to learn from; email_html wraps Dot's words in the brand's own HTML email (registry `mail`
  colours, else its palette; escaped; one brand; a plain copy beside it) (`test/mcp-replies.test.js`).
- Drafts after the inbox sweep (`lib/reply-drafts.js`, reply_drafts): queue_draft keeps a
  reply on the card, What's next shows it under Needs you now as plain words with the checks
  it proposes, drafts_to_review lists them, approve_draft marks one read; the send stays with
  the person in their own Outlook, never from the staff area.
- Changes read back and wait for a yes. A failed change goes on the caller's
  to-do list. The owners' exception (10 Nov 2026): in an inbox sweep, filing a
  customer's email (log_email) and adding anyone new as a Scheduling card
  (add_enquiry, `lib/mcp/add-enquiry.js`) happen straight away, at all costs:
  no surveyor needed (chosen when a time is booked), the brand from the
  postcode's patch, a card from an email even with no postcode yet. create_job
  for a damp survey with no surveyor or day makes the card instead of failing,
  and update_client corrects an enquiry with no job, and a damp card's name, address,
  postcode, phone or email at any stage (not booked in, booked, done, paid or cancelled; managers,
  a line in their history; the owner, 14 Dec 2026).
- The brain for ChatGPT and Claude (`lib/mcp/brain-tools.js`, the owner, 19 Nov
  2026, no API key: the subscriptions read Neon through this connector):
  whats_next (the What's next page), customer_story (one customer's whole
  record: the journal's changes, every email read whole, the next step, open
  questions) and answer_brain_question (yes or no to a brain_asks question,
  only after the person says so). Managers only.
- The Company pages (`lib/mcp/company-tools.js`, the owner, 20 Nov 2026: a board
  project that sees everything): company_overview, company_money (month, last
  month or the company year), pay_book (or one person's statement),
  paying_yourselves, accountant_view, growth_view and company_week. Read only,
  owners only as the pages are, the same figures (never a second reckoning),
  money in pence with a tip saying so. The one change there (the owner, 24 Nov
  2026: Tom and Ben surveyed together): survey_split, move_pay and undo_pay_move,
  who gets what on one survey through lib/pay-moves.js as the job pop-up does.
- The estate agent's page for the assistant (`lib/mcp/agent-tools.js`, the owner,
  27 Nov 2026), managers only, never sending anything: agent_portal_link (the
  agent on the card's own page, opening on that survey, #job-N), agent_quick_book_link
  (their page on Quick book, #book, by the agent's name or a customer of theirs,
  with their buyer booking link), agent_portal_settings (show_buyer_page: the
  buyer's own page link, with its payment and bank details, appears on the agent's
  page only when chosen for that agent, off by default, as when a landlord pays;
  new_link replaces a link so the old one stops working). An agent made from a job
  takes the job's brand; opens are counted (estate_agents.portal_opens, a tab
  refresh not counted).
- Finding a customer is forgiving everywhere (`lib/find-words.js`: the phone's
  Search, ChatGPT, the enquiry finder): each word in the name, email, phone
  (+44 or spaces), postcode or address, best match wins, a surname an enquiry
  never stored forgiven. Every search hit has Call and Email; an enquiry hit
  opens its Scheduling card.

## SEO
- Town pages use the place names people type, for both "damp survey" and
  "damp proofing" where relevant. London has neighbourhood pages beside the
  borough ones (content/areas, the owner, 20 Nov 2026: enquiries come from
  Woolwich, Brockley, Sidcup and the like, which nobody searches as a borough),
  each with its own housing stock and postcode districts, never a copy of its
  borough's words (8 Dec 2026, from where enquiries come from: Blackheath,
  Shooter's Hill, Eltham, Charlton, Dulwich, Streatham, Camberwell, Lee and
  Hither Green, Abbey Wood, Penge and Anerley). Each damp site has "Our
  independence" at /our-independence (`scripts/independence-page.js`, the
  owner, 8 Dec 2026): survey and report only, no treatments sold, no contractor
  commission, one fee whatever we find, in its own brand's words only, with
  AboutPage schema, in its sitemap and linked from every footer. A monthly
  scheduled task checks how both sites show for damp survey questions. Do not add prices to titles. DampScan sells
  survey and report only, so its pages never promise remedial work.
