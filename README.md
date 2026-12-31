# DampScan

The dampscan.co.uk marketing site, its lead capture API and the staff dashboard.

A static page plus serverless functions. No framework, no bundler, no build step:
`public/` is served as-is and `api/` becomes Node functions on Vercel.

```
public/          static sites, both served from this one deployment
  index.html     dampscan.co.uk, Kent and the South East
  london.html    atidampsurvey.co.uk, the London arm
  staff/         login page, dashboard, shared CSS
api/             serverless functions
  lead.js        POST, validates and writes the lead to Neon
  event.js       POST, records one analytics event
  notified.js    POST, records whether the browser sent the notification email
  health.js      GET, uptime check
  auth/          login and logout
  admin/         dashboard data, auth required
db/              schema.sql, migrate.js, account scripts
lib/             db, validation, throttle, session, attribution, metrics, site
test/            unit and integration tests
```

## Deployment checklist

1. **Push to GitHub.** `git init`, commit, push. `main` is production.
2. **Create the Neon project.** Copy the **pooled** connection string, the one whose
   host contains `-pooler`. The functions are stateless and short lived, so the
   pooler is what keeps connection counts sane.
3. **Create the schema.** `npm install`, then with `DATABASE_URL` set in `.env`,
   run `npm run migrate`. `schema.sql` is idempotent, so this is also how you roll
   a later schema change forward. **Do that before merging a change that adds a
   column**, not after: Vercel deploys on the push and CI applies the schema a
   minute or two later, and in between the new code runs against the old table.
   For `/api/lead` that means bookings answered with a 500. Adding a column
   first is safe, because the old code simply does not mention it.
4. **Import into Vercel.** Connect the GitHub repo. No build command and no
   framework preset are needed: `vercel.json` sets `outputDirectory` to `public`.
   Set every environment variable below for **Production and Preview**, then deploy.
5. **Check the staff dashboard.** Sign in at `https://dampscan.co.uk/staff` with the
   value you set for `STAFF_ACCESS_CODE` and confirm the dashboard loads.
6. **Add the domains.** Add `dampscan.co.uk` and `www.dampscan.co.uk` in Vercel, then
   at the registrar set apex `A` to `76.76.21.21` and `www` `CNAME` to
   `cname.vercel-dns.com`. Wait for the certificate to issue.
7. **Activate FormSubmit.** Submit the live form once from a browser. FormSubmit
   sends a one-time activation email to `tom@atidampsurvey.co.uk` that has to be
   confirmed before any notification will arrive. Leads are stored in Neon from the
   very first submission either way, so nothing is lost while this is pending.
8. **Smoke test.** Work through the list below.

### Post-deploy smoke test

| Check | Expected |
| --- | --- |
| `GET /api/health` | `{ "ok": true, "db": true }` |
| Complete step 1, then close the tab | a `partial` row appears in `leads` |
| Finish the form in the same tab | one `complete` row, and no `partial` for that `session_id` |
| The notification email | arrives with `Previous survey` populated |
| Submit with the honeypot filled | `200`, and no row written |
| Fire 10 rapid posts to `/api/lead` | the 9th and 10th return `429` |
| Click the header, mobile bar and closing CTA phone links | three `call_click` rows in the call log with placements `header`, `mobile-bar`, `closing` |
| Load `/?utm_source=google&utm_medium=cpc&utm_campaign=damp-london` and book | the lead is attributed to channel `paid` and campaign `damp-london` |
| `/staff/dashboard` while signed out | redirects to the login page, and `/api/admin/summary` returns `401` |
| 6 wrong access codes in a row | the 6th returns `429` |
| Lighthouse, mobile | performance and accessibility both 95 or higher |

Everything in this table except email delivery, the domain and Lighthouse is
covered by `npm test`. See "Running the tests".

## Environment variables

| Name | Required | What it is |
| --- | --- | --- |
| `DATABASE_URL` | yes | Neon **pooled** connection string. |
| `STAFF_ACCESS_CODE` | yes | The code typed at `/staff`. Under 4 characters and every login is refused, so it cannot be left blank by accident. |
| `OWNER_NAMES` | no | Comma separated names of the owners who use the shared code (default `Scott`). A to-do set "for Scott" lands on the owners' list. |
| `SESSION_SECRET` | yes | Signs the staff session cookie. Long random string. Changing it invalidates every active session, which is the fastest way to sign everyone out. |
| `IP_SALT` | yes | Salt for hashing visitor IPs. Raw addresses are never stored. Changing it resets the throttle counters. |
| `STAFF_URL` | no | Where a tap on a phone alert opens the staff area. Defaults to `https://dampscan.co.uk/staff`. |
| `NTFY_TOPIC` | no | An ntfy topic. With it set, a job saved, a payment recorded or a payout frozen on a quoted business pushes to every phone subscribed to the topic, and `/api/cron/digest` sends a morning summary per business. Alerts name the customer by first name and postcode district only (see `docs/notifications.md`); a new enquiry's Call button carries the phone number in its link, so keep the topic private. `NTFY_URL` points at a self-hosted server and `NTFY_TOKEN` authorises a protected topic; both are optional. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | no | Web Push keys for the installed staff app's "Turn on notifications" button (new enquiries, quotes accepted, ratings), sent only to people who hold that business. Print a pair with `npm run vapid-keys`; the subject is a `mailto:` address. Unset, the button is hidden and nothing is sent. |
| `ADDRESS_API_KEY` | no | Turns the typed address fields on step 3 into a postcode picker. With no key the form asks people to type it, which still captures the full address. See "Address lookup". |
| `ADDRESS_API_URL` | no | The lookup URL, with `{postcode}` and `{key}` substituted in. Defaults to Ideal Postcodes. Set it to use a different provider. |
| `BLOB_READ_WRITE_TOKEN` | no | Vercel Blob store for booking attachments. Set automatically once a Blob store is attached to the project. With no store the upload field takes nothing and the booking is unaffected. See "Attachments". |
| `CRON_SECRET` | no | Bearer token Vercel sends when it runs the monthly upload sweep. Unset, the sweep route refuses everyone. See "Sweeping orphaned uploads". |

Generate the two secrets with:

```sh
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

Copy `.env.example` to `.env` for local work. `.gitignore` covers `.env*` except
`.env.example`, so real values cannot be committed by accident.

## Database

### `leads`

One row per `(session_id, stage)`, enforced by a unique index. A `complete` is a
booking. A `partial` is an abandonment: the page holds the step 1 details back and
only sends them if the visitor leaves without finishing, so a visitor who books
produces one row, not two. Both stages share a `session_id`, so a partial and any
later contact still line up.

`address_line1`, `address_line2` and `town` are all nullable: a `partial` never
reaches step 3, so it has the postcode and nothing else. The upsert coalesces
them, so a partial flushing after a booking on the same session cannot blank the
address the booking gave us. `files` is a `text[]` of Blob pathnames, empty
rather than null, and validated against the exact shape this app writes so the
column cannot be used to point the dashboard at somebody else's blob.

`issues` is a `text[]` restricted to the six values the form offers. `role` is one
of the five. `previous_survey` is a nullable boolean: `null` means the visitor
never reached step 3, which is different from answering "no". `utm` is `jsonb`,
filtered to known campaign keys. `ip_hash` is `sha256(ip + IP_SALT)`, never the
address itself. `notified_at`, `notify_error` and `notify_beacon_at` record what happened
to the notification email, so a lead that saved but failed to email is visible rather
than silent.

### `events`

First-party, cookieless interaction log. `session_id` comes from the visitor's
`sessionStorage` and dies with the tab. `type` is constrained by a check
constraint, so an unknown event name cannot be stored. `channel` and `device` are
derived on the server in `lib/attribution.js`, never accepted from the client.
`detail` is capped at 1 KB and stripped to a small allow-list. When a `complete`
lead is written, `lead_id` is back-filled onto every event in that session, which
is how a booking gets credited to the channel that produced it.

`staff_login` and `staff_login_failed` share this table but are deliberately
excluded from every visitor metric, otherwise each sign in would register as a
phantom session and dilute the conversion rates.

### `staff_users`

Dormant, and superseded. Per-person sign in now lives in `people` and `grants`:
one argon2id passcode per person, which is the identity, and a row per person
per business saying what they may see. `npm run create-person` makes one. The
shared access code still works and is the owners' login, an admin over every
active business. This table and the `create-user` / `set-user` scripts stay
only because dropping a table is not something the migration does; nothing
reads them. There is no seeded account and no default passcode anywhere in this
repo.

### `rate_hits`

Supporting table for `lib/ratelimit.js`. Serverless instances do not share memory,
so an in-process counter would be bypassed by spreading requests across cold
starts. Counters live here where every instance can see them, and old rows are
pruned opportunistically.

## Staff access

Signing in at `/staff` takes a single shared access code and nothing else. The
code lives in the `STAFF_ACCESS_CODE` environment variable and is deliberately
not committed, because this repository is public and the dashboard holds customer
names, emails, phone numbers, postcodes and free-text notes.

To change the code, edit the variable in Vercel and redeploy. To sign everyone
out immediately, rotate `SESSION_SECRET` as well, which invalidates every session
cookie already issued.

A short numeric code has a small keyspace, so the route is defended by throttles
rather than by the code's strength:

- 5 failed attempts per address per 15 minutes.
- 50 failed attempts across **all** addresses per 15 minutes, because a per
  address limit alone still lets a pool of addresses walk a four digit keyspace.
- Every attempt is recorded as `staff_login` or `staff_login_failed`, so an
  attack is visible in the dashboard rather than silent.

Two honest limitations of this design:

1. A successful sign in clears the global counter. That is deliberate, otherwise
   50 failures from a stranger would lock the owner out of their own dashboard
   for 15 minutes. The cost is that an attacker gets a fresh allowance after each
   legitimate login rather than strictly one per window.
2. There is one code, so there is no per-person audit trail. Every entry in the
   log says "someone who knew the code", not who.

The dashboard now does need more than one person and a record of who changed
what. That is `people`, `grants` and `audit`: a person signs in with their own
passcode and every list route filters to the businesses they are granted, in
SQL, so a person granted roofing only cannot reach a damp row by editing a URL.
Writes to money and client records land in `audit` with before and after.

### One staff area, two brands

`/staff` and `/staff/dashboard.html` are shared by both domains, so a surveyor
arriving from the ATi footer used to land on a page wearing the DampScan name.
Both lockups now sit in the markup and a small script in the `<head>` sets
`data-brand` on `<html>` from `location.hostname`, with `staff.css` hiding the
other one. It runs before paint, so neither site flashes the other's name, and
it also swaps the title and the favicon.

The hostname is the signal rather than a referrer or a query parameter, because
those get stripped and this must not be guessable from the link that was
clicked. With JavaScript off the DampScan lockup stands: the page still works,
it is just wearing one of the two names.

The ATi login screen takes the ATi site's own palette: off white, navy ink, and
the real mark beside its strapline. The mark is dark navy artwork on
transparency, so it needs a light background to exist on at all, and someone
arriving from the ATi site expects to see that anyway. It is done by overriding
the colour tokens on `body.login`, not by restyling each component.

The dashboard is deliberately left dark for both brands. It is a dense data
tool tuned for that, and it sits behind the login where the two businesses are
already one account looking at one set of numbers. Only the header lockup
changes there.

Nothing behind the login is branded per site. It is one account, one session and
one dashboard, with the Both / Kent / London selector doing the separating.

## Jobs and earnings

Each survey is one row in `jobs`, and Money, Pay works out what each of the three
people earned. The waterfall, per survey:

1. the price
2. less the tax set aside, 20% by default
3. less the lead fee, **taken on the post-tax figure**, to Scott
4. less the surveyor fee, to whoever surveyed it
5. the remainder, 50/50, to Tom and Ben

Step 3 is the one worth stating out loud. On a 215 pound survey the lead fee is
15% of 172.00, not of 215.00: 25.80 rather than 32.25, which moves Tom and Ben
by 3.22 each.

Scott is paid the lead fee on every job whoever surveyed it, and the surveyor
fee as well when he does the survey. He does not share the remainder.

Remedial work is deliberately simpler: tax off, then the lead fee to Scott. The
balance is reported but not distributed, because Tom and Ben settle materials
and labour between themselves offline.

### Client cards

A booked job is a client. `/staff/clients.html` shows one card per job that is
not cancelled, and a card is the job joined to the enquiry it came from, so the
address, phone, email, what they said was wrong and any attachments are on it
without anyone typing them twice. Saving a job as booked on the Jobs page is
what creates the card; there is no clients table and nothing to keep in step.
A job recorded by hand still gets a card with whatever the form was given.

Clicking a card opens a native `<dialog>` with everything on it, the
attachments as download links, a Waze link for the address, and two
payment boxes: **deposit paid** and **paid in full**. The deposit is always half
the survey price. It is derived by `/api/admin/clients` rather than stored, so
correcting a price on the Jobs page corrects the deposit with it; the odd penny,
if there is one, sits on the deposit. Both boxes are timestamps on `jobs`,
`deposit_paid_at` and `paid_at`, not booleans: a tick records when, a re-save
keeps the original time, an untick clears it, and paid in full implies the
deposit. The Jobs page never writes those two columns, so editing a job cannot
unpay it.

That shape is also the point at which payment gets automated later. A Stripe or
GoCardless webhook that confirms a deposit calls the same route with
`{id, depositPaid: true}` and writes the same column a tick does. Nothing in the
dashboard needs to know which of the two happened.

The survey date on the card is the job's `job_date`, one field under two
labels, so the earnings periods and the card can never disagree about when a
survey is.

A card archives itself the day after its survey date. That is a view, not a
status change: the job stays booked until somebody marks it completed, because
a survey whose date has passed may have been rescheduled rather than done, and
a calendar should not tell the earnings tiles otherwise. Ticking **paid in
full** is what marks it completed, on the card or from a matched bank line,
provided the survey date has arrived. A customer who pays everything up front
still has a visit coming, so that job stays booked and its card stays on the
upcoming board; it completes when paid is still ticked on or after the day.
Unticking paid never un-completes a job.
An archived card that was never marked done carries a "date passed" chip, and
moving its date forward from the card brings it straight back onto the board.
"Today" is London's today, decided by the database, so every browser agrees
with the server about which board a card is on and nothing archives an hour
early in summer.

The search box looks across every client on the chosen site, whatever view is
pressed, because a name is a name whether the survey is next week or last year.
It matches name, address, postcode, email, phone, survey type, surveyor and the
card's note, with spaces ignored so `n13gz` finds `N1 3GZ` and `07700900123`
finds `07700 900123`. Every word typed must match, so `london tom` narrows to
Tom's London surveys rather than widening to both. The full list is fetched
once and filtered in the browser: at this volume that is instant, and it means
a keystroke is never a round trip.

### Why jobs store their own rates

A job row carries `tax_bp`, `lead_bp`, `lead_earner`, `partner_a`, `partner_b`
and the three payout figures. It does not derive them from the current rate card
at read time. Raising the surveyor fee next month must not silently rewrite what
everyone earned last month, and an earnings record that changes retrospectively
is worthless. Editing a job keeps the rates it was agreed at; only a new job
takes today's.

### Whole pence, and no lost pennies

Every amount is an integer number of pence, in the database, in `lib/splits.js`
and across the API. Pounds are a display format, converted at the edge of the
browser. Floating point cannot hold 0.15 exactly, so a chain of percentage steps
in floats drifts away from what anyone was actually paid.

Rounding is to the nearest penny, halves away from zero. When the remainder does
not divide evenly the odd penny goes to the first partner, in whichever
direction the amount points, so the three payouts always add back to exactly
what the job distributes. `test/splits.test.js` asserts that across 160
combinations of price, fee and remedial value, including jobs priced below their
own costs, where the split is negative and is shown that way rather than hidden.

The browser recomputes the same waterfall while you type, for immediate
feedback. The figure that gets stored is always the one the server returns, so
the two cannot drift into disagreeing about what was paid.

### The rate card

`job_rates` holds the four survey types, `job_settings` the two percentages and
who fills each role. Both are editable in the dashboard, so fees can change
without a deploy. `/api/admin/rates` refuses a percentage outside 0 to 100 and
an unknown person rather than storing it.

## Guides

`/guides/<slug>` is an article: the answer to the question people search before
"book a survey", which the Search Console data shows is mostly what does
treatment cost and do I need it. `content/guides/` is the list, one file per
site per subject, built by `npm run build:pages` into `public/guide-pages/<site>/`
and served by `middleware.js` on each host, with a hub at `/guides` so the
breadcrumb has a real middle rung. Guides carry `Article` structured data with a
publication date, which the area and service pages do not, because a guide is
an article and a service page is not.

The rule that keeps the service pages honest applies here too: a subject both
sites cover is two documents written from the two firms' positions, never one
shared between the domains, and `test/guides.test.js` fails on a shared
sentence. Service pages point at the guides that answer for them through an
optional `reading` list, rendered among the related links.

Area pages can carry an optional `towns` list. The three outer London boroughs
that get searched by town name rather than borough name (Romford, not
Havering) have one, rendered as a "By town" section with a heading per town,
and their titles name the towns.

## Quotes for roofing and air conditioning

A quoted-trade job's price is built on the Quotes page from cost lines and a
markup. Each line is a type (materials, labour, scaffolding, waste and skip,
other), a description and what it costs the business. The price net of VAT is
the costs plus the markup, VAT goes on top at the business's `vat_bp`, and the
arithmetic is in `lib/quote.js`.

- While a job is **Quoted** and has lines, its invoice is the quote's net price,
  recomputed on every change; a typed price does not stick. Once it is
  **booked**, the agreed price stands and later lines move the margin only.
- **Copy costs** puts every non-labour line into "What it cost" for the payout,
  once each. Labour is left out because the roofing payout pays owners by days.
- **Customer link** makes a random token and a page at `/quote.html?t=...` on the
  brand's own domain. It shows each line marked up by the same percentage, the
  net, VAT and total, and never a cost, the markup or an internal note. The page
  and `/api/quote` are kept out of search engines and caches, and a wrong token
  is a plain 404.

## Bank reconciliation

`/staff/bank.html` takes a Revolut statement and settles it against the jobs.
Export the account from Revolut as CSV (Transactions, Export) and upload it.
Overlapping months are fine: every line carries a fingerprint, Revolut's own
transaction ID where the export has one and the date, amount, description and
running balance where it does not, and a line already imported is skipped
rather than doubled. Pending, declined and reverted lines are left out until
they complete, because a pending line can still change and would otherwise be
imported again, differently, next month. Fees are folded into the amount, so a
line is the money that actually moved.

Each line ends up as one of two things, never both:

- **Matched to a job.** Money in is scored against every open job on amount
  (the price, the deposit, the balance, or what is still owed), the customer's
  name, the postcode, and the date. A clear winner is matched on upload; anything
  closer is offered as a suggestion at the top of the job picker for a person to
  confirm, because a wrong match marks the wrong customer as paid, which is worse
  than an unmatched line. Once a line is matched, the bank decides the job's
  paid boxes: it writes the same `deposit_paid_at` and `paid_at` columns a tick
  on the client card does, dated when the money arrived. Matching only ever
  ticks; unmatching a line, or removing the upload it came from, unticks what
  the remaining matched money no longer covers.
- **Split between people.** Everything else is shared by any of Scott, Tom and
  Ben, or belongs to the tax pot (a payment to HMRC). The chosen set gets equal
  shares in whole pence, odd pennies to the earliest, and the four share
  columns are stored on the line as a ledger, for the same reason a job stores
  its payouts. Amounts are signed, so a spend split to Tom reduces Tom's figure,
  Tom's drawings paid out to him reduce it the same way, and a top-up Tom puts
  in adds to it.

### What the importer decides for itself

A category is guessed from the merchant, Revolut's transaction type and the
card's merchant code: a garage is fuel, Screwfix is tools, HMRC is tax. The
split is guessed only where the line itself says whose money it is: a transfer
out to a partner by name is their drawings, a top-up from a partner is their
capital, a payment to HMRC is the tax pot's. A card payment to a shop with Ben
in its name is a shop, and a transfer in from a Tom is a customer until
somebody says otherwise. Everything else waits, and the page counts what is
waiting.

Choosing a category or a split by hand teaches the importer. The choice is
stored in `bank_rules` against the description with its numbers taken out, so
"BP MAIDSTONE 1234" and "BP MAIDSTONE 5678" share a key, and it is applied at
once to every other line with that key that nobody has touched, and to every
later upload. A choice made by hand on a line is never overwritten by a rule
learned from another: `category_kind` and `split_kind` record which lines a
person decided and which the importer guessed. Transfers between your own
accounts are a category of their own and are left out of every figure.

### The reconciliation

The page shows one identity, both sides of it, and whether they agree:

```
bank in, less bank out  =  Scott + Tom + Ben + tax pot
                         + remedial work settled offline between Tom and Ben
                         + deposits on jobs not yet paid in full
                         + money in not yet matched to a job or split
                         + spend not yet split
                         + difference
```

A person's figure is what the paid jobs say they earned, from the payout
ledger on `jobs`, plus their signed shares of every bank line. The tax pot is
what the paid jobs set aside less what has gone to HMRC. The only line that can
be nonzero once everything is allocated is the difference: bank money matched
to paid jobs against what those jobs are recorded as worth. A job ticked paid
by hand because the customer paid cash shows up there, and so does a customer
who paid more or less than the price. Nil means every pound in the account is
explained. `test/bank-routes.test.js` asserts the two sides agree after every
operation it performs.

The reconciliation starts where the bank data does, from the first imported
line, unless "Reconcile from" says otherwise. Jobs paid before that date are
out of scope, which is what stops years of pre-Revolut history showing up as
unexplained. Jobs paid from the bank are dated by the arrival of the money,
so the cutoff puts them on the right side.

Everything is one route, `/api/admin/bank`, inside the same serverless
function as the other admin routes. The statement is posted as text from the
browser, so there is no multipart parser, and lines are inserted in batches
because the Neon driver is one round trip per statement.

## Security notes

- The staff session cookie is the only cookie the site sets. `httpOnly`, `Secure`,
  `SameSite=Lax`, 8 hour expiry, HMAC signed and verified in constant time.
- Unknown email and wrong password do the same work and return the same message,
  so the login cannot be used to discover which addresses have accounts. A disabled
  account behaves identically.
- Throttles: 8 leads and 60 events per 10 minutes per hashed IP, 5 failed logins per
  15 minutes. The lead and event throttles fail open, because a database blip should
  not stop the phone ringing. The login throttle fails closed.
- No raw IP is ever written to the database or the logs.
- Every `/api/admin/*` route calls `requireAuth` and aggregates in SQL. No admin
  endpoint pulls a table into JavaScript to count it.
- The dashboard builds every cell with `textContent`. Lead notes and referrers are
  visitor-supplied, so rendering them as markup would make the dashboard a stored
  XSS sink. CSV export also prefixes cells starting with `=`, `+`, `-` or `@` so a
  note cannot become a spreadsheet formula.
- `/staff/*` is `noindex, nofollow` in the markup, via an `X-Robots-Tag` header, and
  disallowed in `robots.txt`.

## Lead notifications

The email is sent by `/api/lead` itself, through FormSubmit, the moment the lead
is written, and its answer stamps `notified_at` or `notify_error` straight away.
The response tells the page `emailed: true`, and the page then sends nothing. Each
brand's address and subject wording live once, in `lib/lead-email.js`, which the
build also writes into the pages.

The visitor's browser is the fallback. FormSubmit sits behind Cloudflare, which
once answered every serverless request with a bot challenge. If it does that
again, the server records "Server send" and the reason, the response says
`emailed: false`, and the page sends the email itself as it always did.

The order is deliberate. `/api/lead` stores the lead first and answers, then the
page posts to FormSubmit and reports the outcome to `/api/notified`, which stamps
`notified_at` or `notify_error` on the row. A blocked, closed or ad-blocked browser
therefore costs the email and never the enquiry, and the dashboard shows which of
the two happened instead of claiming everything was sent.

The post is form encoded rather than JSON. FormSubmit takes either, but JSON sent
across origins needs a permission check first, and some browsers refuse that check
on a request meant to outlive the page.

A step 1 dropout who leaves the page is saved by a beacon as it closes, and its
email now goes by beacon too, first, so the lead can say whether it went. A beacon
cannot read FormSubmit's answer, so these are stamped `notify_beacon_at` rather
than `notified_at`. Before this, only a dropout who sat idle with the form open for
three minutes produced an email, and one who left produced a lead and no email.

The Emailed column in the staff Leads tab turns all of this into a status and a
reason, worked out in `lib/email-status.js`:

| Status | Meaning |
|---|---|
| Sent | FormSubmit confirmed the send. |
| Failed | FormSubmit refused it, or the browser could not reach FormSubmit. The reason is shown, and the browser's own words are in the expanded row. |
| Sent on exit | A dropout's email, sent as the page closed and never confirmed. |
| Sending | Under two minutes old, the browser may still be waiting. |
| No reply | The browser never reported back, usually because the page closed first. |

Two consequences worth knowing:

- The notification addresses live in `lib/lead-email.js`. A static page cannot
  read environment variables, so changing where leads are emailed is a commit and
  a `npm run build:pages` rather than a dashboard edit.
- Delivery is best effort. Treat the dashboard as the record of what came in, and
  email as the prompt to go and look. Any lead whose `notify_error` is set is in the
  database and simply was not emailed.

## Two sites, one deployment

`dampscan.co.uk` and `atidampsurvey.co.uk` are served by the same Vercel project.
`middleware.js` rewrites the London hostname to `public/london.html`, so each domain
gets its own page, branding, phone number and inbox while `/api`, `/lib` and the
dashboard stay single-source. A fix lands on both at once instead of being applied
twice and drifting.

Routing lives in middleware rather than `vercel.json` because `vercel.json` rewrites
are evaluated **after** the filesystem, so a rewrite on `/` never fires: `/` already
matches `public/index.html`. Middleware runs first.

Because one project serves both domains, every file is otherwise reachable on both
hosts. Middleware also collapses those duplicates: `/index.html` redirects to the
root it duplicates, and `/london.html` redirects to `https://atidampsurvey.co.uk/`.
Preview deployments are exempt, since they have neither production host and would
otherwise be unable to show the London page. `middleware.js` also serves
`robots-london.txt`, `sitemap-london.xml` and `llms-london.txt` at the ordinary
paths on the London host, so each domain advertises only its own. `test/middleware.test.js`
covers all of it.

This is invisible to search engines. Google sees two independent domains; it has
no view of shared hosting, a shared repo or a shared database, and shared hosting
is explicitly fine by its own guidance. The content is genuinely different, about
4 percent overlap, which is what actually matters.

Every lead and event carries a `site` column, derived in `lib/site.js` from the
Host header and never trusted from the client, the same rule as `channel` and
`device`. The dashboard has a Both / Kent / London selector, and `?site=` on
`/api/admin/summary` and `/api/admin/leads` filters the same way. Values outside
the whitelist are ignored rather than interpolated.

Rows written before the London site existed default to `dampscan`, which is
accurate rather than merely convenient.

## Search and AI crawlers

About half the text on each page used to be built by JavaScript from `services`,
`reviews` and `faqs` arrays. Google renders JavaScript, but most AI crawlers do
not, so roughly 1,450 words per page were invisible to them. All three blocks are
now in the markup, and the JavaScript enhances what is there: the tab strip shows
one pre-rendered panel at a time instead of writing `innerHTML`, and the review
marquee duplicates its own track at runtime because the second copy is decoration
rather than content. Crawlable text went from 1,285 to 2,749 words on `index.html`
and 1,545 to 3,003 on `london.html`.

Both pages carry `FAQPage` structured data built from the same questions, next to
the existing `LocalBusiness` and `ProfessionalService` blocks.

`llms.txt` and `llms-london.txt` state the facts each business would want quoted:
areas, response times, what is included in a report, and the fact that ATi carries
out no remedial work. The convention is a proposal rather than a standard and the
major AI crawlers do not consume it yet, so this is cheap insurance, not a lever.

`robots.txt` deliberately uses a single `User-agent: *` group. Adding a named group
for a crawler makes that crawler ignore the wildcard group entirely, which would
quietly drop the `/api` and `/staff` disallows for it.

## Area and service pages

64 generated pages: 48 areas at `/damp-survey/<area>` and 16 services at
`/services/<name>`, on whichever domain the Host header names. ATi covers all 33
London boroughs, DampScan all 13 Kent districts plus Brighton and Guildford.

    content/areas/<slug>.js   one file per area, the content
    content/areas/index.js    the list
    scripts/area-template.js  the shared framing
    scripts/build-pages.js    npm run build:areas
    public/areas/<site>/      generated, committed

Vercel runs no build step, so this is an authoring tool and its output is
committed. `test/areas.test.js` rebuilds every page in memory and compares it to
the committed file, so an edit without a rebuild fails in CI rather than
shipping a stale page.

Files live under `public/areas/<site>/` and `public/service-pages/<site>/`
because one Vercel project serves both domains, so `/damp-survey/maidstone`
would otherwise be one file for both. The host picks the directory in
`middleware.js`; the visitor and Google only ever see the tidy URL, which is
what each page's canonical says, and both file directories are disallowed in
the robots files.

### Why the service pages exist twice

Both sites cover the same eight subjects. Written once and published on both,
they would be duplicates across two domains the same owner controls, and Google
would pick one and bury the other. They are written from the two businesses'
positions and places instead: both are survey only, DampScan writing for Kent
homeowners, buyers and landlords house by house, ATi writing for London buyers,
leaseholders, solicitors and disrepair claims. Kent town pages, "damp proofing
in <place>" pages and their distinctness test are described in
content/kent-towns.js and test/town-pages.test.js. `test/areas.test.js` asserts that no two paired pages share a
heading, an intro or any substantial sentence, so a future edit cannot quietly
collapse them back into one document.

### Why one file per area, and why the build can fail

The point of an area page is the part that is only true of that place. Twenty
pages with a town name swapped into the same paragraph is the doorway page
pattern, and Google demotes it, which takes the rest of the site with it. So the
generator refuses to build a page with under 250 words of area-specific copy,
and the test suite additionally asserts that no two areas share their intro and
housing stock text.

The content is the housing stock and what it does when it gets wet, because that
genuinely differs: bungaroosh and salt-contaminated seafront walls in Brighton,
ragstone repointed in cement around Maidstone, timber frame sealed up with gypsum
in Canterbury, lower ground floors and lightwells in Islington, cold bridging in
Lewisham's system build, construction moisture in Ashford's new build estates.

### What the build also writes

Adding an area updates three things automatically, so a new page cannot end up
orphaned:

- its own page
- both sitemaps
- the "Area guides" link block on each home page, between markers

A page nothing links to is a page Google treats as unimportant, so those home
page links are load bearing rather than decorative.

## The booking form is one implementation

Every page on both sites carries the same booking form, driven by the same two
scripts:

    public/assets/visit.js    session, attribution and interaction tracking
    public/assets/partial.js  the held partial: sent only if step 1 is abandoned
    public/assets/book.js     the form: stepper, validation, lead post
    public/assets/address.js  postcode to address lookup on step 3
    public/assets/upload.js   attaching a previous survey or photos
    public/assets/book.css    its styles
    scripts/book-form.js      the markup, for the generated pages

It used to be inline in both home pages, 470 near-identical lines each, differing
only in the sessionStorage keys, the dataLayer event name and the notification
subject prefix. Those three now come from `window.DS_CONFIG`, set inline just
above the script tags, because a static page cannot read environment variables.

The generated pages get the same markup and load the same files, so there is one
implementation across 66 pages rather than three copies. `book.js` exits
immediately on a page with no form, so it is safe to load everywhere.

On the generated pages the form sits in a sticky column to the right of the
content, so it follows the reader down the page and there is never a scroll back
to enquire. The content itself keeps the order and shape it had. Below 1080px
there is nowhere to put a sidebar, so the layout collapses to one column with the
form after the content, and a fixed action bar with Call and Book a survey gives
a way to reach it from anywhere on the page.

`book.css` names colour roles with fallbacks, `--card` then `--slate`, `--bg`
then `--navy`, so one stylesheet serves the dark DampScan home page, the light
ATi one and both sets of generated pages. `area.css` supplies `--card-2`,
`--card-shadow` and `--warn` per theme, which is what stops the card fading to
navy on the light pages.

### Address lookup

Step 3 asks for the address of the property, not just the postcode, because
without it every booking needed an email chasing it before a surveyor could be
sent anywhere.

Pick a **licensed** provider. The complete list of UK delivery points is Royal
Mail's Postcode Address File, and it is licensed. getAddress.io, which this
project originally called and which was the cheap option everybody reached for,
shut down on 4 February 2026 after the High Court found in October 2025 that its
data infringed the database rights and copyright of Royal Mail and of Ideal
Postcodes. A provider well under the licensed rate may be under it for the same
reason, and its customers are the ones left with a dead endpoint.

Free tiers exist and this site's volume may fit inside one. A free *unlimited*
source does not: `postcodes.io` is free but returns coordinates and
administrative areas rather than delivery points, so it cannot answer "which
flat", and the OS Places API is free only for public sector use.

The feature works with no provider at all, and the visitor never has to ask for
it either way. Arriving at step 3 runs the lookup on the postcode from step 1
by itself. With no `ADDRESS_API_KEY` set, `/api/address` answers
`configured: false`, the Find address row is removed and what is left is three
ordinary fields, which is remembered for the session so the row is not shown
again. With a key, the addresses are already listed when the step appears. The
typed fields stay either way, the picker only fills them in, and once it has,
they collapse to one line with a Change link. An automatic lookup never takes
focus from a field the visitor has moved on to, and Enter in the postcode box
looks up rather than submitting the form.

`/api/address` has a per-IP limit and a global ceiling, because it spends money
on our behalf and has no login to fail: a pool of addresses each under its own
limit is how a per-IP throttle is walked past.

`lib/address.js` is provider agnostic rather than holding an adapter each.
Nearly every UK provider returns PAF's own field names, because they are all
reselling the same file, so there is one tolerant parser: it finds the address
array under `result`, `addresses`, `results` or a bare array, accepts either
objects or comma separated strings, and title cases the all caps post town Royal
Mail hands back (Stoke-on-Trent and King's Lynn, not Stoke-On-Trent and
King'S Lynn). Point `ADDRESS_API_URL` at whichever provider you buy, with
`{postcode}` and `{key}` in it, and it should work untouched.

Every failure path, no key, no results, a timeout, a wrong key, ends at the same
sentence in front of the visitor, because to them they are the same thing. A
wrong or expired key is logged, since it would otherwise be silent.

The endpoint is rate limited and cached at the edge for a day. Both matter: it
is unauthenticated and it sits in front of somebody's metered bill.

### Attachments

The same step takes previous surveys and photos, up to ten files of 25MB each,
PDFs and images only. It is not gated behind the "I have had a survey before"
tick: a photo of the affected wall is worth having from anybody.

**The 25MB is ours. The path there exists because 4.5MB is Vercel's.** A
serverless function will not accept a request body over 4.5MB, which a previous
damp survey full of photographs comfortably exceeds, and that limit is
infrastructure level rather than something `vercel.json` can change. So there
are two upload paths, tried in order:

1. `/api/upload?mode=presign` presigns a PUT and the browser sends the file
   straight to Blob. It never passes through a function, so the platform limit
   does not apply. The pathname is generated server side and the token is
   scoped to that one path, so a presigned URL cannot be aimed at anything else
   in the store, and the content type and size ceiling are signed into the URL
   for Vercel to enforce rather than trusted from the browser.
2. `/api/upload` proxies the bytes. Capped just under 4.5MB. This is the
   fallback for when presigning is unavailable, so a store that cannot presign
   degrades to small files rather than breaking.

Photos are still re-encoded through a canvas before either path, at 2000px on
the long edge and quality 0.82, even though the size limit no longer requires
it. A 2.8MB camera JPEG goes out at around 300KB, and on a phone on mobile data
that is the difference between a booking and an abandoned form. PDFs are sent
untouched, since a survey report is the one thing here worth full quality.

Files upload on submit rather than on selection, one request each, with the
button reporting progress and a live region saying the same for anyone not
looking at it. **Nothing here can cost a booking.** `upload.js` never rejects,
a stalled upload is abandoned after a minute rather than holding the booking
open, `/api/upload` answers 200 even when the store is unreachable, and
anything that failed is reported on the confirmation as "reply to your
confirmation email with it" rather than as an error to fix. A submission the
server bounces and a second attempt does not upload the same files twice:
`upload.js` remembers what it has sent, keyed on the File itself. Validation is
duplicated in the browser and on the server; the browser copy exists to save
somebody uploading a 40MB photo before it is refused, and is not trusted. Both
upload routes carry a global ceiling as well as a per-IP limit, since they write
into a store billed by the gigabyte.

Blobs are stored **private**. A previous damp report carries an address, a
surveyor's findings and often photographs of somebody's home, and a public blob
URL is readable by anyone who ever sees it. `leads.files` therefore holds Blob
pathnames rather than URLs, and the only way to read one is
`/api/admin/attachment`, which checks the staff session and then checks the path
actually belongs to a lead. Without that second check one staff login would be
the whole store.

With no `BLOB_READ_WRITE_TOKEN` the upload answers `not configured` and the
booking is unaffected.

### Sweeping orphaned uploads

A file is uploaded before the booking is submitted, so somebody who attaches
photos and then closes the tab leaves blobs that no lead points at. Once a
month, `/api/cron/sweep-blobs` removes any blob under `leads/` that no row in
`leads.files` names and that is older than a day, so an upload in progress is
never touched. The route only answers to the `CRON_SECRET` bearer Vercel sends,
and with the secret unset it refuses everyone, so a deletion job is never
reachable on an open URL.

Two refusals are built into `lib/sweep.js` because the failure mode of a sweep
is deleting a customer's survey: a database query that fails aborts the run
before anything is treated as an orphan, and a database that names no
attachments at all while the store has blobs is taken to mean a wrong
`DATABASE_URL` rather than a store full of abandonments, and needs `--force`.
Try it by hand first: `npm run sweep-blobs -- --dry-run`.

The notification email carries `/api/admin/attachment` links rather than the
files, one field each, because FormSubmit sends it from the browser and cannot
carry a private blob. Those links open for a signed-in staff member and nobody
else, so a forwarded email does not leak somebody's survey. Opened on a phone
that has never seen the staff area, the link goes to sign in and then straight
back to the file; `next` is only honoured for a path on this site, so the login
page cannot be used as a redirector. The download is named `survey.pdf`, not
`0b21f0d4-...-survey.pdf`: the uuid stays in the pathname and comes off the
label.

The only submit button on the form is on the last step, so Enter in a field on
an earlier step reaches the submit handler as an implicit submission. It is
treated as "next": the current step is validated and the form advances, which
is what the visitor meant. A second submit while the first is in flight is
ignored, so a double tap books once. Optional fields with a format, the phone
number, are checked in the browser as well as on the server, because by the
time the server answers the photos have already been uploaded.

`book.js` is just under 400 lines, over the limit the rest of the project keeps to, and
deliberately. It is one component, and the only seam in it runs straight through
`showServerErrors`, so splitting it would add an interface without adding
clarity. It is the second documented exception, alongside the home pages.

## Reviews

The carousel on both sites is filled from the real Google listing. `/api/reviews`
reads Place Details for whichever site the Host header names and the page swaps
its cards for the result. Two things shape the design:

- Place Details returns **at most five** reviews and Google picks which five.
  There is no paging. The full set needs the Business Profile API, which is
  owner-authenticated and behind an access request.
- Places results may not be held indefinitely, so the response is cached at the
  edge for a day. Google is called roughly once a day per region rather than
  once per visitor, which also keeps it inside the free tier.

Set `GOOGLE_MAPS_API_KEY`, `GOOGLE_PLACE_ID_DAMPSCAN` and `GOOGLE_PLACE_ID_ATI`
to switch it on. Restrict the key by API rather than by HTTP referrer: the call
is made from the server, so a referrer restriction blocks it.

Unset, or rejected, or a listing with no reviews yet, all end the same way: an
empty list, and the page leaves the section alone. Nothing is ever invented, and
review text is escaped before it is inserted, because it is other people's
writing arriving over the network.

Two sources can fill the carousel and they agree on the card markup, so they are
indistinguishable on the page. `content/reviews/<site>.js` holds reviews copied
from the Business Profile by hand, and `scripts/build-pages.js` writes them into
the HTML between the `reviews:` markers. That is the one that matters for AI
crawlers, which do not run JavaScript: a review that only exists after a fetch is
a review they never see. `/api/reviews` then replaces them at runtime if the
Places key is configured.

Both obey the same floor. Fewer than `MIN_REVIEWS` (five) and the whole set is
withheld, in `lib/google-reviews.js` rather than in either page, so there is one
rule instead of one per site. Below it the carousels ship empty and `hidden`, so
a page with a thin set has no review section at all rather than a thin one, and
`/api/reviews` logs the held count so a configured but quiet feed is not mistaken
for a broken one.

Editing `content/reviews/` is the one place a fabricated quote could enter the
site, so the rules are in the file header and `test/claims.test.js` matches every
card on every shipped page back to an entry in it. Review text is reproduced
exactly, typos included, because tidying somebody's words makes them ours.

The section those quotes used to occupy now describes what the client receives.
That copy is deliberately checkable: every line in it is a statement about what
we do, not about what somebody thought of it.

There is deliberately **no `aggregateRating`** in the structured data, and no
star average or review count in the visible copy either. Google's review snippet
guidelines exclude ratings aggregated from another site, so marking up a Google
score to win stars in Google's own results is not eligible and risks a manual
action. When the feed is live, each card is labelled `Google review` and the
section links to the Business Profile, which is the attribution Google's terms
require and lets anyone check the words against the source.

`test/claims.test.js` reads the shipped HTML and fails the build on a returning
star average, review count, invented testimonial or accreditation we do not
hold. It is the reason none of that can quietly come back.

## Analytics and privacy

No third-party analytics, no advertising cookies, no cross-site tracking. The
visitor session id lives in `sessionStorage` and is gone when the tab closes.
Attribution is captured once per visit from `document.referrer` and the `utm_*`
parameters, then held for the rest of that visit so a later event still knows where
the visitor came from. The cookie notice on the page describes exactly this.

## Running the tests

56 tests: 22 unit, 28 API integration and 6 covering the migration path. The integration tests exercise the real
handlers and the real SQL, with `lib/db.js` swapped for a `pg` client pointed at a
local Postgres.

```sh
# start a throwaway Postgres and apply the schema
initdb -D /tmp/pgdata -U dampscan --auth=trust
pg_ctl -D /tmp/pgdata -o "-p 55432" start
createdb -h 127.0.0.1 -p 55432 -U dampscan dampscan
psql -h 127.0.0.1 -p 55432 -U dampscan -d dampscan -f db/schema.sql

npm test
```

Override the target with `TEST_DATABASE_URL`. Never point it at production: each run
truncates every table. No test touches the network, FormSubmit is stubbed.

The files run one at a time (`--test-concurrency=1` in the npm script). Two of
them, `integration.test.js` and `bank-routes.test.js`, truncate the same tables
between tests, so run in parallel they empty each other's data mid-test and fail
at random. The whole suite still takes a few seconds.

## Continuous integration

`.github/workflows/ci.yml` runs on every push and every pull request:

1. Shares the test files out into six parts that run side by side (`scripts/ci/shard.js`, by the timings in
   `scripts/ci/times.json`), each with its own real Postgres 16.
2. In each: checks the built pages, applies `db/schema.sql` twice to prove it is idempotent, runs its tests, each file
   on its own fresh copy of the database (`scripts/ci/run.js`), and
   fails if an em dash has crept in.
3. "Schema and tests" is green only when every part is.

After a merge the tests are not run a second time when `main` is file for file what the pull request just passed
(`scripts/ci/already-passed.js`). Any doubt, or any change to the checks themselves, runs them all again.

On a push to `main`, and only then, a second job runs `npm run migrate` against
Neon so the production schema is applied automatically. It needs one repository
secret:

- **`DATABASE_URL`**, under Settings, Secrets and variables, Actions. Use the same
  pooled Neon string that Vercel has.

Without that secret the job logs a warning and skips, so CI stays green while you
are still setting things up rather than failing on a missing credential. The
migration only ever adds tables, indexes and columns, so re-running it on every
merge cannot destroy existing leads.

## Forking this to a new GitHub account and Vercel project

The code has nothing tied to a GitHub owner, repo name or Vercel project, so a
fork works. What does not travel with the fork is the domain, the environment
variables, the database and the staff accounts. Work through this:

1. **Repoint the domain.** The site is static with no build step, so the canonical
   link, `og:url`, `og:image`, JSON-LD, `sitemap.xml`, `robots.txt` and the
   `vercel.json` www redirect all carry the domain literally.

   ```sh
   npm run set-domain -- --check                    # show what points where now
   npm run set-domain -- --domain=newdomain.co.uk   # rewrite all of it
   ```

   Do not skip this. A fork left pointing at `dampscan.co.uk` still renders
   perfectly in a browser while telling Google the real version of the page lives
   on the old domain, so the new site competes with itself and loses. It is the one
   mistake here that is invisible until rankings move.

2. **Create a Neon project** for the fork, or point at the existing one. A forked
   repo does not fork the database.

3. **Set the environment variables in the new Vercel project.** All of them, for
   Production and Preview. `SESSION_SECRET` and `IP_SALT` should be freshly
   generated, not copied: reusing them means sessions minted by the old deployment
   are still valid against the new one.

4. **Add the `DATABASE_URL` secret** to the new GitHub repo if you want the
   automatic migration job, otherwise run `npm run migrate` once by hand.

5. **Create staff accounts.** They live in the database, so a new database has
   none. `npm run create-user -- --email=... --role=admin`.

6. **Re-activate FormSubmit** if the notification address changes. Activation is
   per address, so an address that is already confirmed stays confirmed.

7. **Replace the branding** if this is a different business:
   `public/assets/dampscan-logo.svg`, `public/favicon.svg`, and the copy in
   `public/index.html`.

Vercel itself needs no special configuration on the new project. There is no build
command and no framework preset: `vercel.json` sets `outputDirectory` to `public`,
and `api/` is detected automatically.

## Front-end changes to `index.html`

The design, layout, class names and section order are untouched. The original ten
edits were:

1. `LEAD_ENDPOINT` now points at `/api/lead`.
2. A per-visit `sessionId` from `crypto.randomUUID()`, persisted in `sessionStorage`
   under `dampscan-session` and sent with both posts.
3. `sendLead(stage)` posts the JSON shape `/api/lead` expects. The partial is armed
   once when step 1 validates and sent only on abandonment, complete goes on submit,
   and a network failure still shows the success state.
4. A visually hidden honeypot input using the existing `.sr-only` class.
5. A `400` re-enables the submit button and renders the returned field errors
   through the existing `.form-row.has-err` and `.err` pattern. The server's
   messages are worded to match the static copy already on the page, so the visitor
   sees the wording the design always had.
6. `pushLeadToCRM()` is byte for byte unchanged.
7. The footer "Staff login" pill points at `/staff` with no `target="_blank"`. Every
   other SurveyMate link is untouched.
8. A `track(type, detail)` helper posting to `/api/event` with `keepalive`, fire and
   forget, wrapped in try/catch.
9. Delegated listeners for `page_view`, `call_click`, `email_click`, `cta_click`,
   `form_open`, `form_step`, `form_error` and `form_submit`. Nothing was added to the
   markup to support them.
10. The cookie notice paragraph now describes the first-party analytics, since that
    is what the site actually does.

Plus the SEO additions that were also specified: a canonical link, `og:url` and an
absolute `og:image`. The JSON-LD `image` was made absolute at the same time, because
a relative URL there is invalid, and `url` was added.

Requested since, on both `index.html` and `london.html`:

- The previous survey checkbox is optional. `validate()` used to require a tick in
  any `.form-row` holding checkboxes, which silently made it mandatory. Only a row
  marked `data-require-one` needs one now, and that is the issue picker.
- Area copy says London rather than Greater London.

Two things worth flagging:

- `public/assets/dampscan-logo.svg` did not exist in the supplied file, so it has
  been created to match the wordmark. It is referenced by `og:image`. Most social
  networks will not render an SVG preview, so replace it with a 1200x630 PNG at the
  same path when a raster asset is available.
- `index.html` is the one file over 300 lines. It arrived that way, and splitting it
  would mean restructuring the page, which was out of scope.

## Handing this to the SurveyMate CRM

Three integration points, in increasing order of usefulness:

1. **`pushLeadToCRM(payload, stage)`** in `public/index.html`. Still the untouched
   client-side hook, called for both the partial and the complete submission. Fine
   for a browser-side pixel or a tag manager push. Do not make it the only path: it
   runs in the visitor's browser, so an ad blocker or a closed tab can stop it.
2. **`session_id` on `leads` and `events`.** The join key. It ties a partial to its
   completion and a booking to the events that led to it, so the CRM can import a
   lead with its full attribution rather than just a form dump.
3. **`GET /api/admin/leads`** is the real integration surface. It returns each lead
   with every field, its resolved `channel` and `landingPage`, its `utm` object and
   its complete event `timeline`, and it accepts `range`, `stage`, `limit` and
   `offset`. A CRM sync should poll this endpoint rather than scrape the dashboard.

   It currently authenticates with the staff session cookie. For a server to server
   sync, add a bearer token check alongside `requireAuth` in `lib/session.js` rather
   than loosening the cookie rules, and give the CRM its own credential so it can be
   revoked on its own.

## One function per file, and why some files hold several routes

Vercel counts one serverless function per file under `api/`, and a deployment
on the Hobby plan takes twelve. Seventeen separate files put a deployment over
that ceiling on its own, which fails at the deploy step rather than in the
build: the build log ends cleanly at `Deploying outputs...` and the refusal is
only shown on the deployment page, so it is easy to misread as a build problem.

Three files hold more than one route to stay under it:

    api/admin/[action].js   attachment, clients, jobs, leads, rates, summary
    api/auth/[action].js    login, logout
    api/upload.js           the presign ticket and the proxied bytes

A bracketed filename is a dynamic segment on Vercel, in a plain `api/` folder
with no framework, so **no URL changed**: `/api/admin/jobs` and
`/api/auth/login` answer exactly as they did and nothing in the staff area was
touched. The handlers moved to `lib/routes/`, unedited, purely so Vercel stops
counting them; each is still a plain `(req, res)` function and each is still
imported directly by its tests. The dispatchers are a lookup and a 404, and are
covered separately in `test/integration.test.js`.

The upload merge is different in kind: those two were always two halves of one
question, sharing an origin check, a throttle and a type check, so they read
better as one file than they did as two.

The two cron jobs share one more, `api/cron/[task].js`, with their handlers in
`lib/routes/cron/`; the schedule paths in `vercel.json` are unchanged. That made
room for `api/quote.js`, the customer's view of a quote. Eleven functions now,
with one to spare; the next group of related routes wants collecting behind a
dynamic segment the same way.

## The Vertise mirror

`VERTISE-DEV/DAMPSCAN` is a standalone copy, not a GitHub fork, so it does not
track `main` here on its own. `.github/workflows/mirror-vertise.yml` keeps it in
step: every commit that reaches `main` and passes CI is force pushed there, and
the Vertise Vercel project deploys from that.

Three things worth knowing about it:

- **It is gated on CI, not on the push.** Mirroring straight from a push would
  send a red `main` to a live deployment. Vertise only ever receives code the
  suite passed on, and it receives the exact commit CI ran against rather than
  whatever `main` moved to meanwhile.
- **It force pushes.** The mirror is a copy, not a branch anyone commits to.
  Anything pushed directly to `VERTISE-DEV/main` is overwritten. This repository
  is the single source.
- **The workflow mirrors itself**, so a copy of it lands on Vertise too. The job
  is guarded on `github.repository`, without which that copy would run there and
  try to push the repository to itself, failing on every deploy for no reason.

It needs `VERTISE_SYNC_TOKEN` in this repository's Actions secrets: a
fine-grained personal access token with **Contents: Read and write** on
`VERTISE-DEV/DAMPSCAN` only. Without it the job fails loudly rather than
silently skipping, because a mirror that quietly stops mirroring is worse than
one that goes red.

Note that CI's `migrate` job runs on Vertise as well once mirrored, and will
fail there until `VERTISE-DEV/DAMPSCAN` has its own `DATABASE_URL` secret
pointing at a Vertise-owned Neon database. That failure is accurate: it means
the schema has not been applied to that deployment's database.

## A note on dependencies

Five runtime dependencies, all of them either Vercel's own or unavoidable:

- `@neondatabase/serverless`, the Neon HTTP driver.
- `@node-rs/argon2` for argon2id password hashing. Chosen over the `argon2` package
  because it ships prebuilt binaries for the Lambda platform Vercel runs on, so a
  deploy cannot fail on a native compile step. Same algorithm, same PHC hash format.
- `@vercel/edge`, for the middleware that routes the two hostnames.
- `@vercel/blob`, for booking attachments. The Blob REST API is a single `PUT`
  and writing it by hand would avoid the dependency, but it carries an API
  version header that the SDK tracks and a hand-rolled call would not. Pinning a
  version number that drifts is worse than the 950KB.
- `dotenv`, used only by the local CLI scripts.

`pg` is a dev dependency, used only by the integration tests.
