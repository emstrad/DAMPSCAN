-- DampScan canonical schema. Idempotent: safe to run against an existing database.
-- Applied by `npm run migrate`.

-- ---------------------------------------------------------------------------
-- leads
-- One row per (session_id, stage). A step-1 partial and the later complete
-- submission share a session_id so a single visitor is never counted twice.
-- ---------------------------------------------------------------------------
create table if not exists leads (
  id              bigserial primary key,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  stage           text not null check (stage in ('partial','complete')),
  first_name      text not null,
  email           text not null,
  postcode        text not null,
  -- The full address, so a booked survey does not need an email chasing it.
  -- Nullable because a partial lead is captured before these are asked for.
  address_line1   text,
  address_line2   text,
  town            text,
  phone           text,
  issues          text[] not null default '{}',
  role            text,               -- Homeowner / Landlord / Letting agent / Tenant / Buying
  previous_survey boolean,
  notes           text,
  session_id      uuid not null,      -- groups a partial and its later complete submission
  source_path     text,
  referrer        text,
  utm             jsonb,
  user_agent      text,
  ip_hash         text,               -- sha256(ip + IP_SALT). Never store the raw IP.
  notified_at     timestamptz,
  notify_error    text
);

create unique index if not exists leads_session_stage_idx on leads (session_id, stage);
create index if not exists leads_created_at_idx on leads (created_at desc);
create index if not exists leads_email_idx on leads (lower(email));

-- ---------------------------------------------------------------------------
-- events
-- First-party, cookieless interaction log. session_id comes from the visitor's
-- sessionStorage and dies with the tab.
-- ---------------------------------------------------------------------------
create table if not exists events (
  id           bigserial primary key,
  created_at   timestamptz not null default now(),
  session_id   uuid not null,
  type         text not null check (type in (
                 'page_view','call_click','form_open','form_step','form_submit',
                 'form_error','email_click','cta_click','staff_login','staff_login_failed'
               )),
  detail       jsonb not null default '{}',   -- e.g. {"step":2}, {"placement":"header"}
  path         text,
  referrer     text,
  channel      text,        -- derived: direct / organic / paid / social / referral / email
  utm          jsonb,
  landing_page text,
  device       text,        -- mobile / tablet / desktop, from UA
  ip_hash      text,
  lead_id      bigint references leads(id) on delete set null
);

create index if not exists events_created_at_idx on events (created_at desc);
create index if not exists events_type_idx on events (type, created_at desc);
create index if not exists events_session_idx on events (session_id);
create index if not exists events_channel_idx on events (channel, created_at desc);

-- ---------------------------------------------------------------------------
-- staff_users
-- Created only via `npm run create-user`. No default account, no seeded password.
-- ---------------------------------------------------------------------------
create table if not exists staff_users (
  id            bigserial primary key,
  created_at    timestamptz not null default now(),
  email         text not null unique,
  password_hash text not null,           -- argon2id
  name          text,
  role          text not null default 'staff' check (role in ('staff','admin')),
  last_login_at timestamptz,
  disabled      boolean not null default false
);

-- ---------------------------------------------------------------------------
-- rate_hits
-- Supporting table for lib/ratelimit.js. Serverless functions do not share
-- memory, so the throttle counters have to live somewhere both instances of a
-- function can see them.
-- ---------------------------------------------------------------------------
create table if not exists rate_hits (
  id         bigserial primary key,
  created_at timestamptz not null default now(),
  bucket     text not null,   -- 'lead' / 'event' / 'login'
  ip_hash    text not null
);

create index if not exists rate_hits_lookup_idx on rate_hits (bucket, ip_hash, created_at desc);
create index if not exists rate_hits_created_at_idx on rate_hits (created_at);

-- ---------------------------------------------------------------------------
-- site tagging
-- One deployment serves dampscan.co.uk and atidampsurvey.co.uk, so every lead
-- and event records which domain it came from. Existing rows predate the London
-- site, so defaulting them to 'dampscan' is correct rather than merely convenient.
-- ---------------------------------------------------------------------------
alter table leads  add column if not exists site text not null default 'dampscan';
alter table events add column if not exists site text not null default 'dampscan';

create index if not exists leads_site_idx  on leads  (site, created_at desc);
create index if not exists events_site_idx on events (site, created_at desc);

-- ---------------------------------------------------------------------------
-- Survey address and attachments
--
-- The postcode alone meant chasing every booking by email for the rest of the
-- address, so the form now asks for it and stores it here. All nullable: a
-- step-1 partial is captured before any of this is asked for, and a visitor who
-- attaches nothing is the normal case.
--
-- files holds Blob pathnames, not URLs. The blobs are private, so they are only
-- readable through /api/admin/attachment, which checks the staff session first.
-- ---------------------------------------------------------------------------
alter table leads add column if not exists address_line1 text;
alter table leads add column if not exists address_line2 text;
alter table leads add column if not exists town          text;
alter table leads add column if not exists files         text[] not null default '{}';

-- ---------------------------------------------------------------------------
-- Job earnings
--
-- The rate card, the two global percentages, and one row per job. Jobs store
-- the rates they were agreed at and the payout that was calculated, rather than
-- deriving from the current rate card. Raising the surveyor fee next month must
-- not silently rewrite what everyone earned last month.
-- ---------------------------------------------------------------------------
create table if not exists job_rates (
  key                text primary key,
  label              text not null,
  price_pence        integer not null check (price_pence >= 0),
  surveyor_fee_pence integer not null check (surveyor_fee_pence >= 0),
  position           integer not null default 0,
  active             boolean not null default true,
  updated_at         timestamptz not null default now()
);

insert into job_rates (key, label, price_pence, surveyor_fee_pence, position) values
  ('localised',      'Localised',      21500, 10000, 1),
  ('full-house',     'Full House',     29500, 13000, 2),
  ('large-property', 'Large Property', 37500, 16000, 3),
  ('premium',        'Premium',        45000, 19000, 4)
on conflict (key) do nothing;

-- Single row, enforced by the primary key.
create table if not exists job_settings (
  id          boolean primary key default true check (id),
  tax_bp      integer not null default 2000 check (tax_bp between 0 and 10000),
  lead_bp     integer not null default 1500 check (lead_bp between 0 and 10000),
  lead_earner text not null default 'scott',
  partner_a   text not null default 'tom',
  partner_b   text not null default 'ben',
  updated_at  timestamptz not null default now()
);

insert into job_settings (id) values (true) on conflict (id) do nothing;

create table if not exists jobs (
  id                 bigserial primary key,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  lead_id            bigint references leads (id) on delete set null,
  site               text not null default 'dampscan',
  job_date           date not null default current_date,
  customer_name      text,
  customer_postcode  text,
  note               text,
  survey_type        text,            -- the job_rates key, or null for a one-off price
  survey_price_pence integer not null default 0 check (survey_price_pence >= 0),
  surveyor           text not null check (surveyor in ('scott','tom','ben')),
  surveyor_fee_pence integer not null default 0 check (surveyor_fee_pence >= 0),
  remedial_pence     integer not null default 0 check (remedial_pence >= 0),
  status             text not null default 'booked'
                       check (status in ('booked','completed','cancelled')),
  -- Rates as they stood when the job was saved.
  tax_bp             integer not null check (tax_bp between 0 and 10000),
  lead_bp            integer not null check (lead_bp between 0 and 10000),
  lead_earner        text not null,
  partner_a          text not null,
  partner_b          text not null,
  -- The payout. This is the ledger, not a derivation.
  pay_scott_pence    integer not null default 0,
  pay_tom_pence      integer not null default 0,
  pay_ben_pence      integer not null default 0
);

create index if not exists jobs_date_idx on jobs (job_date desc, id desc);
create index if not exists jobs_site_idx on jobs (site, job_date desc);
create index if not exists jobs_lead_idx on jobs (lead_id);
-- One job per lead, so clicking "create job" twice cannot double count it.
create unique index if not exists jobs_lead_unique_idx on jobs (lead_id) where lead_id is not null;

-- ---------------------------------------------------------------------------
-- Client cards
--
-- A booked job is a client, and the card the staff area shows for one is the
-- job joined to its lead. The only state a card carries that a job did not
-- already is whether the money has arrived. Timestamps rather than booleans,
-- so "paid" also says when, and so a payment webhook can set them later with
-- no schema change: it writes the same column a tick in the dashboard does.
-- The deposit is always half the survey price and is derived, never stored.
-- ---------------------------------------------------------------------------
alter table jobs add column if not exists deposit_paid_at timestamptz;
alter table jobs add column if not exists paid_at         timestamptz;

-- The default was current_date, which is the server's day. The servers run UTC
-- and the staff area decides every other date boundary on London time, so for
-- the hour before midnight through British Summer Time a job saved with no
-- date was stamped with a day London had already left. Its card was filed as
-- yesterday's and never appeared on the upcoming board, so a walk-in recorded
-- late on a summer evening was quietly lost. See lib/today.js.
alter table jobs alter column job_date set default (now() at time zone 'Europe/London')::date;

-- ---------------------------------------------------------------------------
-- Bank reconciliation
--
-- One row per line of a Revolut statement, imported from the CSV export. The
-- fingerprint is what makes re-uploading an overlapping statement safe: a line
-- already here is skipped, never duplicated.
--
-- amount_pence is signed and is the net effect on the balance, fee included:
-- money in is positive, money out is negative. A line is either matched to a
-- job, in which case the job's own payout ledger says whose money it is, or it
-- is split between some of Scott, Tom, Ben and the tax pot. The four share
-- columns are the ledger, computed when the split is chosen and never
-- re-derived, for the same reason a job stores its payouts.
--
-- category_kind and split_kind record whether a person chose the value or the
-- importer guessed it, so a later rule can overwrite a guess and never a choice.
-- ---------------------------------------------------------------------------
create table if not exists bank_statements (
  id          bigserial primary key,
  imported_at timestamptz not null default now(),
  filename    text,
  account     text,
  first_on    date,
  last_on     date,
  rows_seen   integer not null default 0,
  rows_added  integer not null default 0
);

create table if not exists bank_transactions (
  id                bigserial primary key,
  statement_id      bigint references bank_statements (id) on delete cascade,
  fingerprint       text not null unique,
  external_id       text,
  posted_on         date not null,
  posted_time       text,
  type              text,
  description       text not null default '',
  reference         text,
  counterparty      text,
  mcc               text,
  currency          text not null default 'GBP',
  amount_pence      integer not null,
  fee_pence         integer not null default 0,
  balance_pence     integer,
  category          text not null default 'other',
  category_kind     text not null default 'auto' check (category_kind in ('auto','manual')),
  split             text[] not null default '{}'
                      check (split <@ array['scott','tom','ben','tax']::text[]),
  split_kind        text not null default 'auto' check (split_kind in ('auto','manual')),
  share_scott_pence integer not null default 0,
  share_tom_pence   integer not null default 0,
  share_ben_pence   integer not null default 0,
  share_tax_pence   integer not null default 0,
  job_id            bigint references jobs (id) on delete set null,
  match_kind        text check (match_kind in ('auto','manual')),
  -- The description with its numbers taken out. What a learned rule keys on.
  rule_key          text not null default '',
  updated_at        timestamptz not null default now()
);

create index if not exists bank_tx_posted_idx    on bank_transactions (posted_on desc, id desc);
create index if not exists bank_tx_job_idx       on bank_transactions (job_id);
create index if not exists bank_tx_statement_idx on bank_transactions (statement_id);
create index if not exists bank_tx_rule_idx      on bank_transactions (rule_key);

-- What the importer learned. Keyed on the description with the numbers taken
-- out, so tagging one fuel stop as Tom's fuel tags every later visit to the
-- same garage the same way.
create table if not exists bank_rules (
  key        text primary key,
  category   text not null,
  split      text[] not null default '{}'
               check (split <@ array['scott','tom','ben','tax']::text[]),
  updated_at timestamptz not null default now()
);

-- A survey is at an hour, not just on a day. Nullable, because every job
-- recorded before this column existed has no time and none can be invented for
-- it, and because a day is often agreed before the hour is.
--
-- The boards still archive on the day and not the hour. A nine o'clock survey
-- belongs on today's list all day rather than dropping off it at ten, so the
-- time orders the list and does not decide which list it is on.
alter table jobs add column if not exists job_time time;

-- ---------------------------------------------------------------------------
-- The businesses, the people, and who may see what
--
-- One deployment now serves four businesses and one staff area will run them
-- all. Nothing here renames or drops: `site` on leads, events and jobs stays
-- exactly as it is and is the key into businesses, so the existing staff area
-- keeps working on the same rows while the new one grows around it.
--
-- A person is not a business. Scott sees all four, Ben sees damp and roofing,
-- Steve sees roofing only, and none of that is a column on the person: it is a
-- row per (person, business) in grants, so a fifth business is a row and not a
-- migration.
-- ---------------------------------------------------------------------------
create table if not exists businesses (
  slug              text primary key,   -- the value the site column carries
  name              text not null,
  active            boolean not null default true,
  -- Which payout engine applies. Three trades, three deliberately different
  -- formulas, never unified.
  payout_model      text not null check (payout_model in ('damp','roofing','ac')),
  -- Basis points, so 19 percent is 1900 with nothing to round.
  tax_reserve_bp    integer not null default 2000 check (tax_reserve_bp between 0 and 10000),
  vat_registered    boolean not null default false,
  vat_registered_from date,
  created_at        timestamptz not null default now()
);

insert into businesses (slug, name, payout_model, tax_reserve_bp) values
  ('dampscan',   'DampScan',        'damp',    2000),
  ('ati-london', 'ATi Damp Survey', 'damp',    2000),
  ('roofing',    'Verge Roofing',   'roofing', 1900),
  ('ac',         'CoolRight',       'ac',      2000)
on conflict (slug) do nothing;

-- BH Damp Survey, Bournemouth (the owner, 20 Dec 2026): a third survey brand on the damp systems,
-- run as its own business with its own books (lib/survey-brands.js).
insert into businesses (slug, name, payout_model, tax_reserve_bp) values ('bh', 'BH Damp Survey', 'damp', 2000)
on conflict (slug) do nothing;

-- One passcode per person and the passcode is the identity: there is no
-- username. Passcodes are unique across people, enforced when one is set, so
-- two people can never be the same login.
create table if not exists people (
  id            bigserial primary key,
  name          text not null,
  passcode_hash text not null,        -- argon2id, via @node-rs/argon2
  is_admin      boolean not null default false,
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  last_login_at timestamptz
);

create table if not exists grants (
  person_id     bigint not null references people (id) on delete cascade,
  business_slug text   not null references businesses (slug),
  level         text   not null default 'work' check (level in ('view','work','manage')),
  primary key (person_id, business_slug)
);

-- Appended on every write to money or a client record. The before and after
-- are what make a changed payout explainable a year later.
create table if not exists audit (
  id            bigserial primary key,
  at            timestamptz not null default now(),
  person_id     bigint references people (id) on delete set null,
  business_slug text,
  entity        text not null,
  entity_id     bigint,
  action        text not null,
  before_json   jsonb,
  after_json    jsonb
);

create index if not exists audit_entity_idx on audit (entity, entity_id, at desc);
create index if not exists audit_at_idx on audit (at desc);

-- ---------------------------------------------------------------------------
-- Quoted work: cost lines, owner days, and the payout as a ledger
--
-- The damp businesses sell a fixed price survey and their jobs carry its
-- fields. Roofing and air conditioning quote every job, so a job there is an
-- invoice, a list of what it cost, and for roofing the days each owner
-- worked. The payout is computed from those by lib/payout/ and written here
-- when it freezes, so a paid job's figure never moves when a cost is added
-- late or a rate changes next month.
--
-- Everything is additive. The damp columns stay and the damp code never reads
-- the new ones.
-- ---------------------------------------------------------------------------

-- The rates a new quoted job takes, per business. A job stores the ones it was
-- created under, so changing these rewrites nothing that has already happened.
alter table businesses add column if not exists fee_bp          integer not null default 500;
alter table businesses add column if not exists fee_floor_pence bigint  not null default 5000;
alter table businesses add column if not exists split_bp        integer not null default 5000;

alter table jobs add column if not exists invoice_net_pence bigint;
alter table jobs add column if not exists reserve_bp        integer check (reserve_bp between 0 and 10000);
alter table jobs add column if not exists fee_bp            integer check (fee_bp between 0 and 10000);
alter table jobs add column if not exists fee_floor_pence   bigint;
alter table jobs add column if not exists split_bp          integer check (split_bp between 0 and 10000);
-- Who brought the job in. The finder's fee goes to this person, and a quoted
-- job with no finder pays no fee and flags for review rather than guessing.
alter table jobs add column if not exists finder_person_id  bigint references people (id) on delete set null;
-- Set when the customer's money has cleared. From then the stored payout is
-- the figure, and a later cost line shows what it would now be rather than
-- changing what was paid.
alter table jobs add column if not exists payout_frozen_at  timestamptz;
alter table jobs add column if not exists payout_frozen_by  bigint references people (id) on delete set null;

-- Every direct cost on a job, one row each, entered by hand: materials,
-- scaffolding, skip, plant, parking, whatever the job actually cost. Who
-- entered it and when is the audit that matters, because on roofing every
-- line reduces the finder's fee and the people entering them are the people
-- whose retained profit rises when it falls.
create table if not exists job_costs (
  id           bigserial primary key,
  job_id       bigint not null references jobs (id) on delete cascade,
  label        text   not null,
  amount_pence bigint not null,
  added_by     bigint references people (id) on delete set null,
  added_at     timestamptz not null default now(),
  receipt_url  text
);
create index if not exists job_costs_job_idx on job_costs (job_id, added_at);

-- Roofing only. Days each owner physically worked, at the rate agreed for that
-- job, stored per row so a rate change never rewrites history.
create table if not exists job_owner_days (
  id             bigserial primary key,
  job_id         bigint not null references jobs (id) on delete cascade,
  person_id      bigint not null references people (id),
  days           numeric(5,2) not null check (days >= 0),
  day_rate_pence bigint not null check (day_rate_pence >= 0),
  unique (job_id, person_id)
);

-- The payout ledger. Written when a job freezes, one row per person paid, and
-- overwritten only by an admin override that says why. Reading the current
-- figure for an unfrozen job means running the engine, not this table.
create table if not exists payouts (
  id              bigserial primary key,
  job_id          bigint not null references jobs (id) on delete cascade,
  person_id       bigint references people (id) on delete set null,
  person_key      text   not null,          -- 'scott', 'tom', ... the engine's name for them
  amount_pence    bigint not null,
  computed_at     timestamptz not null default now(),
  override_reason text,
  unique (job_id, person_key)
);

-- Three statuses were enough for a booked survey. A quoted job is quoted first,
-- can be declined, and is paid when the money clears, which is when the payout
-- freezes. Refunded exists so a clawback is a state and not a deleted row.
-- Dropped and re-added rather than altered, which is how a check constraint is
-- widened; the pair is idempotent as a unit.
alter table jobs drop constraint if exists jobs_status_check;
alter table jobs add constraint jobs_status_check
  check (status in ('quoted','booked','completed','declined','cancelled','paid','refunded'));

-- surveyor named one of three damp people and could not be null. A roofing or
-- air conditioning job has no surveyor. The damp route still refuses anything
-- outside its three, in code, so nothing damp changes; the column simply stops
-- forbidding what the other trades never set.
alter table jobs drop constraint if exists jobs_surveyor_check;
alter table jobs alter column surveyor drop not null;

-- One job per lead is right for a survey and wrong for roofing, where one
-- enquiry can become a re-roof now and a gutter clear later. The damp brands
-- keep the rule; the quoted trades do not have it.
drop index if exists jobs_lead_unique_idx;
create unique index if not exists jobs_lead_unique_idx
  on jobs (lead_id) where lead_id is not null and site in ('dampscan','ati-london');
create unique index if not exists jobs_lead_unique_bh_idx
  on jobs (lead_id) where lead_id is not null and site = 'bh';

-- Payments on quoted work are a list, not two tick boxes. A roofing job takes
-- a deposit, sometimes a stage payment, then a balance, and the amounts are
-- whatever was agreed rather than half the price. Paid in full is therefore a
-- computed fact, received >= invoice, not a flag somebody remembers to set.
-- The damp brands keep their deposit_paid_at and paid_at ticks and their
-- derived half deposit, unchanged: that rule is right for a fixed price survey
-- and this table is for the trades it is wrong for.
create table if not exists job_payments (
  id           bigserial primary key,
  job_id       bigint not null references jobs (id) on delete cascade,
  amount_pence bigint not null,
  paid_on      date   not null default (now() at time zone 'Europe/London')::date,
  label        text   not null default 'payment'
                 check (label in ('deposit','stage','balance','retention','refund','payment')),
  note         text,
  -- Set when the row came from a matched bank line, so unmatching can remove
  -- exactly what matching created and nothing a person typed.
  bank_txn_id  bigint,
  added_by     bigint references people (id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists job_payments_job_idx on job_payments (job_id, paid_on);
create unique index if not exists job_payments_bank_idx on job_payments (bank_txn_id) where bank_txn_id is not null;

-- The day rate a new owner-days row starts from, per business. Roofing's is
-- the 250 pounds a day in the agreement. It is a starting value the screen
-- offers, not a rule: the rate on each row is what was agreed for that job.
alter table businesses add column if not exists day_rate_pence bigint not null default 0;
update businesses set day_rate_pence = 25000 where slug = 'roofing' and day_rate_pence = 0;

-- ---------------------------------------------------------------------------
-- Bank books per business
--
-- The bank was one set of books, which was right when the two damp brands
-- shared one account and one set of partners. Four businesses have four
-- accounts and different owners, and a loan between two of them must not read
-- as income in one set of books and a cost in the other. Every statement,
-- line and learned rule now belongs to a set of books: 'damp' for the two damp
-- brands together, exactly as before, and the business slug for each of the
-- others. Everything already here is damp's, which is what the default says.
-- ---------------------------------------------------------------------------
alter table bank_statements   add column if not exists books text not null default 'damp';
alter table bank_transactions add column if not exists books text not null default 'damp';
alter table bank_rules        add column if not exists books text not null default 'damp';

-- The same line can legitimately sit in two businesses' books (a transfer
-- between their accounts, seen from both sides), so a fingerprint is unique
-- per books rather than across all of them.
alter table bank_transactions drop constraint if exists bank_transactions_fingerprint_key;
create unique index if not exists bank_tx_books_fingerprint_idx on bank_transactions (books, fingerprint);
create index if not exists bank_tx_books_posted_idx on bank_transactions (books, posted_on desc, id desc);

-- A rule is what one business learned about a description. The same garage
-- can be Tom's fuel in damp's books and a plain cost in roofing's.
alter table bank_rules drop constraint if exists bank_rules_pkey;
create unique index if not exists bank_rules_books_key_idx on bank_rules (books, key);

-- Who a line can be split between is per business: the three partners and the
-- tax pot in damp's books, the people who hold each other business in theirs.
-- The check that named four people is dropped and the route validates against
-- the business's own targets. The four share columns stay, and stay written,
-- for damp's books, which is what damp's reconciliation reads. Every set of
-- books also carries its shares as a map keyed by target, which is what the
-- other businesses' reconciliation reads.
alter table bank_transactions drop constraint if exists bank_transactions_split_check;
alter table bank_rules        drop constraint if exists bank_rules_split_check;
alter table bank_transactions add column if not exists shares jsonb not null default '{}'::jsonb;
update bank_transactions
   set shares = jsonb_build_object('scott', share_scott_pence, 'tom', share_tom_pence, 'ben', share_ben_pence, 'tax', share_tax_pence)
 where shares = '{}'::jsonb and cardinality(split) > 0;

-- ---------------------------------------------------------------------------
-- Notifications
--
-- One row per thing worth telling the owner about: a job saved, a payment
-- recorded, a payout frozen. The row is the record; the push is best effort
-- and says when it went. A morning digest picks up whatever it has not yet
-- summarised and marks it. Nothing here ever holds a customer's name, number
-- or address: a push goes to a phone lock screen.
-- ---------------------------------------------------------------------------
create table if not exists notifications (
  id             bigserial primary key,
  business_slug  text references businesses (slug),
  kind           text not null,
  ref            bigint,
  title          text not null,
  message        text not null,
  created_at     timestamptz not null default now(),
  push_sent_at   timestamptz,
  digest_sent_at timestamptz
);
create index if not exists notifications_pending_idx on notifications (business_slug, created_at) where digest_sent_at is null;
-- Why ntfy refused a push (its daily quota shows as 429), for Settings to show.
alter table notifications add column if not exists push_error text;

-- ---------------------------------------------------------------------------
-- Service contracts
--
-- An air conditioning install is the start of a relationship, not the end of
-- a job: the units want servicing on an interval, and a customer who is
-- reminded stays a customer. One row per installed system, hung off the job
-- that installed it, with when it is next due and when it was last chased.
-- Servicing it rolls the due date forward by the interval. Any business can
-- hold one; CoolRight is the one that needs them.
-- ---------------------------------------------------------------------------
create table if not exists service_contracts (
  id                 bigserial primary key,
  business_slug      text not null references businesses (slug),
  job_id             bigint references jobs (id) on delete set null,
  customer_name      text,
  customer_postcode  text,
  installed_on       date,
  interval_months    integer not null default 12 check (interval_months between 1 and 60),
  next_due_on        date not null,
  unit_count         integer not null default 1 check (unit_count >= 1),
  refrigerant_kg     numeric(6,2),
  status             text not null default 'active' check (status in ('active', 'lapsed', 'ended')),
  last_contacted_on  date,
  last_serviced_on   date,
  note               text,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index if not exists service_contracts_due_idx on service_contracts (business_slug, next_due_on) where status = 'active';

-- ---------------------------------------------------------------------------
-- A notification email fired as the visitor left
--
-- A step 1 dropout is saved by a beacon as the page closes, and until now no
-- email went with it, so the dropouts nobody was told about were exactly the
-- ones worth a call. The email now goes as a beacon too. A beacon cannot read
-- FormSubmit's answer, so this is stamped instead of notified_at: it says the
-- email was sent and that nobody could confirm it arrived.
-- ---------------------------------------------------------------------------
alter table leads add column if not exists notify_beacon_at timestamptz;

-- ---------------------------------------------------------------------------
-- Survey sent
--
-- The last tick on a client card, after paid in full: the written survey has
-- gone to the customer. Like the payment ticks it is a time rather than a
-- flag, so the card can say when, and unticking it clears it.
-- ---------------------------------------------------------------------------
alter table jobs add column if not exists survey_sent_at timestamptz;

-- ---------------------------------------------------------------------------
-- Quotes built from costs
--
-- A quoted-trade job's price used to be one typed figure. A quote is now its
-- cost lines (materials, labour, scaffolding, waste, other) at what each costs
-- the business, and a markup; the price net of VAT is the costs plus the
-- markup. While the job is still quoted, its invoice follows the lines; once
-- it is booked the agreed price stands and later lines move only the margin.
--
-- quote_token is the customer's link to a printable quote. It is random,
-- unguessable and shows prices only, never a cost or the markup.
--
-- A job cost copied from a quote line remembers which, so copying twice
-- cannot add the same cost twice. Labour is never copied: the roofing payout
-- pays its owners by days worked, and a labour cost as well would pay twice.
-- ---------------------------------------------------------------------------
create table if not exists quote_lines (
  id           bigserial primary key,
  job_id       bigint not null references jobs (id) on delete cascade,
  kind         text   not null check (kind in ('materials', 'labour', 'scaffolding', 'waste', 'other')),
  description  text   not null,
  cost_pence   bigint not null check (cost_pence >= 0),
  added_by     bigint references people (id) on delete set null,
  added_at     timestamptz not null default now()
);
create index if not exists quote_lines_job_idx on quote_lines (job_id, id);
alter table jobs add column if not exists markup_bp integer check (markup_bp between 0 and 100000);
alter table jobs add column if not exists quote_token text;
create unique index if not exists jobs_quote_token_idx on jobs (quote_token) where quote_token is not null;
alter table businesses add column if not exists vat_bp integer not null default 2000 check (vat_bp between 0 and 10000);
alter table job_costs add column if not exists quote_line_id bigint references quote_lines (id) on delete set null;
create unique index if not exists job_costs_quote_line_idx on job_costs (quote_line_id) where quote_line_id is not null;

-- ---------------------------------------------------------------------------
-- Customer messages from the staff area
--
-- The quote, two follow-ups, the day-before reminder and the review request
-- go out from the staff member's own phone or mail, one tap each, as WhatsApp,
-- a text or an email with the words already written. No message provider is
-- involved, so nothing here sends anything: a row says somebody tapped to send
-- that message on that channel, which is what takes it off the Due list.
--
-- The phone and email live on the job because most roofing and air
-- conditioning jobs start as a phone call, with no web enquiry behind them.
-- quote_sent_at is when the quote first went, which is what the follow-ups
-- count from.
-- ---------------------------------------------------------------------------
alter table jobs add column if not exists customer_phone text;
alter table jobs add column if not exists customer_email text;
alter table jobs add column if not exists quote_sent_at  timestamptz;
create table if not exists job_messages (
  id        bigserial primary key,
  job_id    bigint not null references jobs (id) on delete cascade,
  kind      text   not null check (kind in ('quote', 'followup', 'reminder', 'review')),
  channel   text   not null check (channel in ('whatsapp', 'sms', 'email')),
  sent_at   timestamptz not null default now(),
  sent_by   bigint references people (id) on delete set null
);
create index if not exists job_messages_job_idx on job_messages (job_id, sent_at);

-- ---------------------------------------------------------------------------
-- Accepting a quote online
--
-- The customer's quote page has an accept button: they type their name and
-- tick that they accept. That is recorded here, with the time and a salted
-- hash of the address it came from (never the address itself), and the price
-- stops following the quote lines from that moment, because it is now agreed.
-- The job stays quoted until staff book a start date, so nothing lands on the
-- calendar on a day nobody has agreed.
-- ---------------------------------------------------------------------------
alter table jobs add column if not exists quote_accepted_at      timestamptz;
alter table jobs add column if not exists quote_accepted_name    text;
alter table jobs add column if not exists quote_accepted_ip_hash text;

-- A price typed by hand is the price. price_fixed says the invoice was set
-- by staff (or agreed), so quote lines added later are costs of the job and
-- never move it. Unfixed, a quoted job's price follows its lines as before.
-- Added nullable so the backfill runs once: a job already booked, accepted,
-- or carrying a typed price with no lines is fixed, so no live price moves.
-- After that every row is set and the update touches nothing.
alter table jobs add column if not exists price_fixed boolean;
update jobs j set price_fixed = (j.status <> 'quoted' or j.quote_accepted_at is not null
       or (coalesce(j.invoice_net_pence, 0) > 0 and not exists (select 1 from quote_lines q where q.job_id = j.id)))
 where j.price_fixed is null;
alter table jobs alter column price_fixed set default false;
alter table jobs alter column price_fixed set not null;

-- ---------------------------------------------------------------------------
-- Price book and quote templates
--
-- The price book is what things cost each business, by the unit, so a quote
-- line is a pick and a quantity rather than a figure looked up every time. A
-- template is a whole set of lines and a markup, saved from a quote that was
-- right, for the jobs that come round again: a standard re-roof, a single
-- split install. Both belong to one business and are never shared across.
-- ---------------------------------------------------------------------------
create table if not exists price_items (
  id             bigserial primary key,
  business_slug  text   not null references businesses (slug),
  kind           text   not null check (kind in ('materials', 'labour', 'scaffolding', 'waste', 'other')),
  description    text   not null,
  unit           text   not null default 'each',
  cost_pence     bigint not null check (cost_pence >= 0),
  active         boolean not null default true,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists price_items_business_idx on price_items (business_slug, kind, description) where active;
create table if not exists quote_templates (
  id             bigserial primary key,
  business_slug  text   not null references businesses (slug),
  name           text   not null,
  lines          jsonb  not null default '[]'::jsonb,
  markup_bp      integer check (markup_bp between 0 and 100000),
  created_at     timestamptz not null default now()
);
create index if not exists quote_templates_business_idx on quote_templates (business_slug, name);

-- ---------------------------------------------------------------------------
-- Job photographs and the public gallery
--
-- Taken on site for the record, before, during and after, and stored private
-- (see lib/photos.js). A photo reaches the website only when somebody ticks
-- it, and then only with what they typed for it: a caption and a town. The
-- job's customer, address and postcode are never published with it, and the
-- file has its location metadata stripped on the way in.
-- ---------------------------------------------------------------------------
create table if not exists job_photos (
  id              bigserial primary key,
  job_id          bigint not null references jobs (id) on delete cascade,
  site            text   not null,
  path_full       text   not null,
  path_thumb      text,
  width           integer,
  height          integer,
  stage           text   not null default 'during' check (stage in ('before', 'during', 'after')),
  caption         text,
  public          boolean not null default false,
  public_caption  text,
  area_label      text,
  added_by        bigint references people (id) on delete set null,
  created_at      timestamptz not null default now(),
  published_at    timestamptz
);
create index if not exists job_photos_job_idx on job_photos (job_id, id);
create index if not exists job_photos_public_idx on job_photos (site, published_at desc) where public;

-- A finished job's own page on the website (/our-work/<slug>), written by
-- staff in the job's photos block. Only these fields reach the page: a title,
-- the town, the postcode district worked out from the job, and the write-up.
-- It shows only while the job is finished, has a public photo and the
-- write-up is long enough (lib/job-pages.js), checked again on every request.
alter table jobs add column if not exists page_title        text;
alter table jobs add column if not exists page_town         text;
alter table jobs add column if not exists page_district     text;
alter table jobs add column if not exists page_writeup      text;
alter table jobs add column if not exists page_publish      boolean not null default false;
alter table jobs add column if not exists page_slug         text;
alter table jobs add column if not exists page_published_at timestamptz;
create unique index if not exists jobs_page_slug_idx on jobs (site, page_slug) where page_slug is not null;

-- ---------------------------------------------------------------------------
-- Connecting an AI assistant (ChatGPT, Claude) to the staff area
--
-- The assistant talks to /api/admin/mcp, the Model Context Protocol, and
-- signs in the standard way: OAuth with PKCE. The person types their staff
-- code on our own page, and the assistant gets a token that acts as them, with
-- exactly their businesses and levels. It can read and can do three things:
-- mark a deposit paid, mark a job paid in full, mark a report sent.
--
-- Codes and tokens are stored as SHA-256 hashes only, so this table leaking
-- does not hand anybody a working token. A token for a person who has been
-- deactivated stops working on its next use, because the scope is read from
-- people and grants every time, as it is for a browser session.
-- ---------------------------------------------------------------------------
create table if not exists mcp_clients (
  id             text primary key,
  name           text,
  redirect_uris  text[] not null,
  secret_hash    text,
  created_at     timestamptz not null default now()
);
create table if not exists mcp_codes (
  code_hash      text primary key,
  client_id      text not null references mcp_clients (id) on delete cascade,
  redirect_uri   text not null,
  challenge      text not null,
  person_id      bigint references people (id) on delete cascade,
  shared         boolean not null default false,
  expires_at     timestamptz not null,
  used_at        timestamptz
);
create table if not exists mcp_tokens (
  token_hash     text primary key,
  kind           text not null check (kind in ('access', 'refresh')),
  client_id      text not null references mcp_clients (id) on delete cascade,
  person_id      bigint references people (id) on delete cascade,
  shared         boolean not null default false,
  expires_at     timestamptz not null,
  revoked_at     timestamptz,
  last_used_at   timestamptz,
  created_at     timestamptz not null default now()
);
create index if not exists mcp_tokens_person_idx on mcp_tokens (person_id) where revoked_at is null;

-- ---------------------------------------------------------------------------
-- Invoices for the quoted trades
--
-- An invoice is the agreed job, issued: a number from the business's own
-- sequence (UK VAT invoices must be numbered in an unbroken sequence), the
-- date it was issued, which is the tax point, and when payment is due. The
-- lines and payments are read live from the job, so a payment recorded after
-- issuing shows on the same invoice as a lower balance.
-- ---------------------------------------------------------------------------
alter table businesses add column if not exists next_invoice integer not null default 1;
alter table jobs add column if not exists invoice_number integer;
alter table jobs add column if not exists invoiced_at    timestamptz;
alter table jobs add column if not exists invoice_due_on date;
create unique index if not exists jobs_invoice_number_idx on jobs (site, invoice_number) where invoice_number is not null;
-- The 'invoice' message kind is allowed by the job_messages check below, with
-- the maintenance plans (and, later, 'rating', 'yearly' and 'onmyway'). The check lives in one place only: re-running this
-- file applies every statement in order, and an older, narrower copy of it
-- would fail against rows a later one allows.

-- ---------------------------------------------------------------------------
-- Maintenance plans for Verge, and a price on every plan
--
-- The service contracts CoolRight uses for air conditioning now carry Verge's
-- yearly roof and gutter checks too: same table, same due list. A plan can
-- carry what each visit is charged, so the plans' income can be seen. The
-- customer's reminder that a visit is due is a one-tap message like the rest.
-- ---------------------------------------------------------------------------
alter table service_contracts add column if not exists price_pence integer check (price_pence >= 0);
alter table job_messages drop constraint if exists job_messages_kind_check;
alter table job_messages add constraint job_messages_kind_check check (kind in ('quote', 'followup', 'reminder', 'review', 'invoice', 'service', 'rating', 'yearly', 'onmyway', 'summer', 'confirm'));

-- ---------------------------------------------------------------------------
-- VAT registration and the details an invoice prints
--
-- Verge and CoolRight are not VAT registered yet, and a business that is not
-- registered must not charge VAT. So VAT is off until somebody who manages
-- the business switches it on in the staff area, on the day registration
-- takes effect, and vat_bp is only the rate it uses once it is on. The
-- address, VAT number, company number and payment details are kept here
-- rather than in code, so they can be changed there too.
-- ---------------------------------------------------------------------------
alter table businesses add column if not exists vat_registered  boolean not null default false;
alter table businesses add column if not exists vat_number      text;
alter table businesses add column if not exists trading_address text;
alter table businesses add column if not exists company_number  text;
alter table businesses add column if not exists payment_details text;
-- The Revolut details, for chasing a balance on a survey booked before go-live (lib/balance-chase.js).
alter table businesses add column if not exists old_payment_details text;

-- ---------------------------------------------------------------------------
-- Matching payments to jobs
--
-- bank_payers remembers who pays for whom: once a payment from "P SHARMA" is
-- matched to Priya Sharma's job, the next one from the same payer is put on
-- her open job without asking. Keyed on the payer as the bank writes it and
-- the customer's name, squashed to letters and digits.
--
-- bank_feeds is the automatic import from Revolut Business, ready for the
-- day it is switched on: off until the API keys are set in Vercel and
-- somebody ticks it on the Bank page. It records when it last ran and why it
-- failed, if it did.
-- ---------------------------------------------------------------------------
create table if not exists bank_payers (
  books         text not null,
  payer_key     text not null,
  customer_key  text not null,
  created_at    timestamptz not null default now(),
  primary key (books, payer_key, customer_key)
);
create table if not exists bank_feeds (
  books           text primary key,
  enabled         boolean not null default false,
  last_synced_at  timestamptz,
  last_error      text,
  updated_at      timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Rate us, after the job
--
-- Once a job is finished the customer gets a link to a one-question page: how
-- many stars. Every customer is offered the Google review link on that page,
-- whatever they choose, so this never filters who may review on Google; a
-- score below five also opens a private box to say what could be better,
-- which is kept here for the owner. rating_token is the page's key, made for
-- every job (existing ones included) so no step can forget to make one.
-- One rating per job: answering again replaces it.
-- ---------------------------------------------------------------------------
alter table jobs add column if not exists rating_token text default replace(gen_random_uuid()::text, '-', '');
create unique index if not exists jobs_rating_token_idx on jobs (rating_token) where rating_token is not null;
create table if not exists job_ratings (
  id          bigserial primary key,
  job_id      bigint not null references jobs (id) on delete cascade,
  stars       integer not null check (stars between 1 and 5),
  comment     text,
  created_at  timestamptz not null default now()
);
create unique index if not exists job_ratings_job_idx on job_ratings (job_id);

-- ---------------------------------------------------------------------------
-- Time, miles and an hourly rate: what a job really cost
--
-- job_time is a clock in and out per person per job; an open row (no
-- ended_at) is somebody on site now, and a person has at most one open at a
-- time. job_miles is driving, against a job where there is one. The labour
-- cost of a job is its hours at each person's hourly rate, which starts at
-- nought until whoever manages the business sets it.
-- ---------------------------------------------------------------------------
alter table people add column if not exists hourly_rate_pence integer not null default 0 check (hourly_rate_pence >= 0);
create table if not exists job_time (
  id          bigserial primary key,
  job_id      bigint not null references jobs (id) on delete cascade,
  person_id   bigint not null references people (id) on delete cascade,
  started_at  timestamptz not null default now(),
  ended_at    timestamptz,
  check (ended_at is null or ended_at >= started_at)
);
create index if not exists job_time_job_idx on job_time (job_id, started_at);
create unique index if not exists job_time_open_idx on job_time (person_id) where ended_at is null;
create table if not exists job_miles (
  id          bigserial primary key,
  person_id   bigint not null references people (id) on delete cascade,
  job_id      bigint references jobs (id) on delete set null,
  on_date     date not null,
  miles       numeric(7,1) not null check (miles > 0),
  created_at  timestamptz not null default now()
);
create index if not exists job_miles_job_idx on job_miles (job_id) where job_id is not null;
create index if not exists job_miles_person_idx on job_miles (person_id, on_date);

-- ---------------------------------------------------------------------------
-- Phone notifications (Web Push) to the installed staff app, lib/push.js.
-- One row per browser that said yes. person_id is null for the shared owners'
-- login, which hears about every business; a person hears only about the
-- businesses their grants hold, read at send time.
-- ---------------------------------------------------------------------------
create table if not exists push_subscriptions (
  id          bigserial primary key,
  person_id   bigint references people (id) on delete cascade,
  endpoint    text not null unique,
  keys        jsonb not null,
  created_at  timestamptz not null default now()
);
create index if not exists push_subscriptions_person_idx on push_subscriptions (person_id);

-- ---------------------------------------------------------------------------
-- The shared to-do list between staff, lib/todos.js. Mostly written by each
-- person's assistant, so the words are kept exactly as said. site null is a
-- general to-do; for_person_id null is everyone in that business (or the
-- owners, when general). The owners' shared login has no person, so who set
-- it is kept as a name. source 'failed' is a change the assistant tried that
-- did not go through, saved so it is not forgotten.
-- ---------------------------------------------------------------------------
create table if not exists todos (
  id                bigserial primary key,
  site              text references businesses (slug),
  job_id            bigint references jobs (id) on delete set null,
  lead_info         text,
  text              text not null,
  for_person_id     bigint references people (id) on delete set null,
  set_by_person_id  bigint references people (id) on delete set null,
  set_by_name       text,
  source            text not null default 'manual',
  due_on            date,
  done_at           timestamptz,
  done_by           bigint references people (id) on delete set null,
  created_at        timestamptz not null default now()
);
alter table todos drop constraint if exists todos_source_check;
alter table todos add constraint todos_source_check check (source in ('manual', 'assistant', 'failed', 'inbox'));
create index if not exists todos_open_idx on todos (for_person_id, created_at desc) where done_at is null;
create index if not exists todos_site_idx on todos (site) where done_at is null;
-- For the owners' list ("for Scott" when Scott signs in with the shared code,
-- which has no people row). Kept apart from an unaddressed "everyone" item, so
-- a note for Scott is not also on the list of whoever set it.
alter table todos add column if not exists for_owners boolean not null default false;

-- ---------------------------------------------------------------------------
-- Scheduled phone alerts (lib/daily-alerts.js). Each stamp is when the alert
-- went, so a rerun of the daily job never sends it twice. A half-finished
-- form is told once; an overdue invoice is told at a day overdue and then
-- weekly while it stays owing.
-- ---------------------------------------------------------------------------
alter table leads add column if not exists partial_alerted_at timestamptz;
alter table jobs  add column if not exists overdue_alerted_at timestamptz;

-- A damp survey waiting on the estate agent to confirm the time. It stays in
-- Upcoming whatever the date says, until the time is set or the tick cleared.
alter table jobs add column if not exists awaiting_agent boolean not null default false;

-- ---------------------------------------------------------------------------
-- Staff page views (lib/routes/admin/usage.js): which staff pages get used,
-- so the redesign keeps what people reach for. One row per page load: the
-- person (or the owners' shared code, which has no people row), the page and
-- the company area. Never an IP address or anything about the device.
-- ---------------------------------------------------------------------------
create table if not exists staff_page_views (
  id         bigserial primary key,
  person_id  bigint references people (id) on delete set null,
  owners     boolean not null default false,
  page       text not null,
  area       text,
  viewed_at  timestamptz not null default now()
);
create index if not exists staff_page_views_at_idx on staff_page_views (viewed_at desc);

-- ---------------------------------------------------------------------------
-- Snoozed action items on Today (lib/routes/admin/snooze.js). An item is its
-- group and id from lib/work.js; snoozing is per person (0 for the owners'
-- code), so hiding something from my list leaves it on everyone else's.
-- ---------------------------------------------------------------------------
create table if not exists action_snoozes (
  kind        text not null,
  ref         text not null,
  person_key  bigint not null default 0,
  until_on    date not null,
  created_at  timestamptz not null default now(),
  primary key (kind, ref, person_key)
);

-- ---------------------------------------------------------------------------
-- The damp survey board (lib/surveys.js). Estate agents are kept once and
-- linked from each survey they arrange, so the agents tab can count their
-- jobs and chase the ones waiting on them. One agent serves both damp brands,
-- so the table has no business column; who may see an agent follows from the
-- jobs in their scope. Remedial work after the report: none until somebody
-- decides, quoting with the figure quoted, then won (its value goes into
-- remedial_pence, which the payout reads) or declined.
-- ---------------------------------------------------------------------------
create table if not exists estate_agents (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  name        text not null,
  branch      text,
  phone       text,
  email       text
);
create unique index if not exists estate_agents_name_idx on estate_agents (lower(name), lower(coalesce(branch, '')));
alter table jobs add column if not exists estate_agent_id bigint references estate_agents (id) on delete set null;
create index if not exists jobs_estate_agent_idx on jobs (estate_agent_id) where estate_agent_id is not null;
-- An enquiry's agent, before there is a job: carried onto the job when it is booked.
alter table leads add column if not exists estate_agent_id bigint references estate_agents (id) on delete set null;
alter table jobs add column if not exists remedial_status text not null default 'none';
alter table jobs drop constraint if exists jobs_remedial_status_check;
alter table jobs add constraint jobs_remedial_status_check check (remedial_status in ('none', 'quoting', 'won', 'declined'));
alter table jobs add column if not exists remedial_quote_pence integer check (remedial_quote_pence >= 0);
-- The address of a survey booked by phone, with no web enquiry to carry it.
alter table jobs add column if not exists customer_address text;

-- ---------------------------------------------------------------------------
-- The Verge Roofing pipeline (lib/roofing.js). The stages are derived from
-- these facts, never stored as one column, so the job screen, the board and
-- the assistant agree. site_visit_on is the booked look at the roof and
-- visit_done_at says the look happened; won_at is a yes taken by phone (an
-- online yes is quote_accepted_at); started_at puts a booked job in progress;
-- stage_at is when the card last changed column, for "days in stage".
-- expected_days is how long the crew expect to be on the roof. google_posted_at
-- ticks the Google Business post in the finishing checklist.
-- ---------------------------------------------------------------------------
alter table jobs add column if not exists site_visit_on    date;
alter table jobs add column if not exists visit_done_at    timestamptz;
alter table jobs add column if not exists won_at           timestamptz;
alter table jobs add column if not exists started_at       timestamptz;
alter table jobs add column if not exists stage_at         timestamptz;
alter table jobs add column if not exists expected_days    numeric(4,1) check (expected_days is null or (expected_days > 0 and expected_days <= 60));
alter table jobs add column if not exists google_posted_at timestamptz;

-- The job planner: one row per thing a roof needs before and during the work.
-- Scaffold, materials and skip are one row each; crew is a row per person.
-- A row with a cost owns one cost line (cost_id), updated in place, so the
-- figure is counted once however often it is edited.
create table if not exists job_tasks (
  id          bigserial primary key,
  job_id      bigint not null references jobs (id) on delete cascade,
  kind        text not null check (kind in ('scaffold', 'materials', 'skip', 'crew')),
  status      text not null default 'needed',
  task_date   date,
  supplier    text,
  cost_pence  integer check (cost_pence is null or cost_pence >= 0),
  note        text,
  person_id   bigint references people (id) on delete cascade,
  cost_id     bigint references job_costs (id) on delete set null,
  updated_at  timestamptz not null default now()
);
alter table job_tasks drop constraint if exists job_tasks_status_check;
alter table job_tasks add constraint job_tasks_status_check
  check (status in ('needed', 'not_needed', 'booked', 'up', 'down', 'ordered', 'delivered', 'on_site', 'collected', 'confirmed'));
create unique index if not exists job_tasks_one_idx on job_tasks (job_id, kind) where kind <> 'crew';
create unique index if not exists job_tasks_crew_idx on job_tasks (job_id, person_id) where kind = 'crew';

-- The forecast for a postcode, kept for the day so the week board and the
-- pipeline ask Open-Meteo at most a few times a day.
create table if not exists weather_cache (
  postcode    text primary key,
  fetched_at  timestamptz not null default now(),
  days        jsonb not null
);

-- A job always holds a date (job_date defaults to today), so on its own the
-- date cannot say whether anyone agreed it. date_set records that a date was
-- really given: Today keeps jobs without one in "Not booked in yet" instead of
-- piling them on the day they were made. Backfilled once (only rows still
-- null): a date unlike the day it was made, a time, or finished work counts.
alter table jobs add column if not exists date_set boolean;
update jobs set date_set = (job_time is not null or status in ('completed', 'paid', 'refunded')
    or job_date <> (created_at at time zone 'Europe/London')::date
    or status not in ('booked', 'quoted'))
  where date_set is null;
alter table jobs alter column date_set set default false;
alter table jobs alter column date_set set not null;
-- Every route that writes a date also sets date_set itself; this catches the
-- rest: a time always means a date was agreed, a date that moves was chosen,
-- and an insert dated other than today was given its date.
create or replace function jobs_date_set() returns trigger language plpgsql as $$
begin
  if new.job_time is not null then new.date_set := true; end if;
  if tg_op = 'INSERT' and new.job_date <> (now() at time zone 'Europe/London')::date then new.date_set := true; end if;
  if tg_op = 'UPDATE' and new.job_date is distinct from old.job_date then new.date_set := true; end if;
  return new;
end $$;
drop trigger if exists jobs_date_set_trg on jobs;
create trigger jobs_date_set_trg before insert or update on jobs for each row execute function jobs_date_set();

-- ---------------------------------------------------------------------------
-- CoolRight: the kit on the wall and the paperwork that goes with it
--
-- ac_units is one row per indoor or outdoor unit fitted on a job, so the
-- serial, refrigerant and warranty are on file when the customer rings in
-- three years' time. The commissioning and F-gas facts live on the job
-- itself, as the roofing planner's facts do: commissioned_on is what moves a
-- CoolRight card from Installed to Commissioned, and fgas_ref is the record
-- an engineer must keep for any system holding refrigerant.
-- booked_on and booked_time on a service plan are the day a service visit
-- was agreed, which the calendar shows instead of the due date; servicing
-- clears them. summer_asked_on is the last "Before summer" message, so the
-- seasonal list does not ask the same customer twice in a year.
-- ---------------------------------------------------------------------------
create table if not exists ac_units (
  id               bigserial primary key,
  job_id           bigint not null references jobs (id) on delete cascade,
  side             text not null default 'indoor' check (side in ('indoor', 'outdoor')),
  make             text,
  model            text,
  serial           text,
  refrigerant      text,
  charge_kg        numeric(6,2) check (charge_kg is null or charge_kg >= 0),
  installed_on     date,
  warranty_until   date,
  location         text,
  note             text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index if not exists ac_units_job_idx on ac_units (job_id);
create index if not exists ac_units_warranty_idx on ac_units (warranty_until);
alter table jobs add column if not exists commissioned_on     date;
alter table jobs add column if not exists commission_engineer text;
alter table jobs add column if not exists fgas_ref            text;
alter table jobs add column if not exists leak_check_on       date;
alter table jobs add column if not exists pressure_test       text;
alter table jobs add column if not exists summer_asked_on     date;
alter table service_contracts add column if not exists booked_on   date;
alter table service_contracts add column if not exists booked_time time;

-- An enquiry staff have dealt with without a job: booked elsewhere, spam, no
-- answer. Closed ones drop out of every call-back list and alert but stay on
-- the Leads page, greyed, so nothing is lost. closed_by is the person's name.
alter table leads add column if not exists closed_at     timestamptz;
alter table leads add column if not exists closed_reason text;
alter table leads add column if not exists closed_by     text;

-- ---------------------------------------------------------------------------
-- catch_up (lib/catch-up.js): who did each thing, and when each person last
-- asked "what's happened?". actor_key is a person id, or 'owners' for the
-- shared owners' code; null means the website or a scheduled job.
alter table audit add column if not exists actor_key text;
alter table audit add column if not exists actor_name text;
alter table notifications add column if not exists actor_key text;
alter table notifications add column if not exists actor_name text;
create index if not exists notifications_created_idx on notifications (created_at desc);
create table if not exists catchups (
  key     text primary key,
  last_at timestamptz not null
);

-- ---------------------------------------------------------------------------
-- Assistant-only helpers (lib/mcp/team-tools.js, draft-tools.js). Nothing on
-- the staff screens reads these: who a job is handed to, a report being
-- drafted, a staff note on an enquiry, and the shared house style.
alter table jobs add column if not exists assigned_person_id bigint references people (id) on delete set null;
alter table jobs add column if not exists report_draft text;
alter table leads add column if not exists staff_note text;
create table if not exists playbook_notes (
  id            bigserial primary key,
  business_slug text references businesses (slug),
  section       text not null,
  text          text not null,
  added_by      text,
  created_at    timestamptz not null default now()
);

-- The finished survey report, as a file on the job: uploaded through the
-- assistant (attach_report) and read back for the final email. The path is a
-- private blob, reached only through /api/admin/attachment. The alert stamp
-- keeps the overdue report alert to one per job.
alter table jobs add column if not exists report_path text;
alter table jobs add column if not exists report_name text;
alter table jobs add column if not exists report_at timestamptz;
alter table jobs add column if not exists report_late_alerted_at timestamptz;
-- A second report on the same survey, rarely (the owner, 21 Nov 2026): kept beside
-- the first, unlocked with it on the customer's and agent's pages.
alter table jobs add column if not exists report2_path text;
alter table jobs add column if not exists report2_name text;
-- One "surveyed, not paid in full" alert per survey, with its buttons.
alter table jobs add column if not exists unpaid_alerted_at timestamptz;

-- Competitor watch (lib/competitors.js): every page in a competitor's
-- sitemap, and when it was first seen, so a month's new pages can be named.
create table if not exists competitor_pages (
  host        text not null,
  url         text not null,
  title       text,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now(),
  primary key (host, url)
);
create table if not exists competitor_checks (
  host        text not null,
  checked_at  timestamptz not null default now(),
  pages       integer not null default 0,
  new_pages   integer not null default 0,
  error       text
);

-- Surveyor hours (lib/availability.js): each surveyor sets the windows they
-- can survey, day by day; no window means not available. Booked jobs and
-- held enquiry slots are taken out when free times are worked out.
create table if not exists surveyor_hours (
  id          bigserial primary key,
  surveyor    text not null,
  on_date     date not null,
  start_time  time not null,
  end_time    time not null,
  set_by      bigint references people (id) on delete set null,
  created_at  timestamptz not null default now(),
  check (end_time > start_time)
);
create index if not exists surveyor_hours_date_idx on surveyor_hours (on_date, surveyor);
-- A time chosen at the end of the booking form, held until staff confirm.
alter table leads add column if not exists slot_at timestamptz;
alter table leads add column if not exists slot_surveyor text;
-- Lab switches: features tried in the staff Lab before they reach the sites.
create table if not exists lab_flags (
  key         text primary key,
  enabled     boolean not null default false,
  changed_at  timestamptz not null default now()
);

-- Scheduling (lib/scheduling.js): the stretch before a survey is booked.
-- An enquiry or an undated job sits in New, Contacted or Waiting for time,
-- with a log of calls and emails and the times the customer asked for.
alter table leads add column if not exists sched_stage text;
alter table leads add column if not exists sched_wanted text;
alter table leads add column if not exists sched_log jsonb not null default '[]';
alter table jobs add column if not exists sched_stage text;
alter table jobs add column if not exists sched_wanted text;
alter table jobs add column if not exists sched_log jsonb not null default '[]';

-- Scheduling holds: a time pencilled in for an enquiry or a dateless job,
-- shown grey on Today and the week until booked or it lapses (lib/pencils.js).
alter table leads add column if not exists pencil_date date;
alter table leads add column if not exists pencil_time time;
alter table leads add column if not exists pencil_surveyor text;
alter table leads add column if not exists pencil_until timestamptz;
alter table jobs add column if not exists pencil_date date;
alter table jobs add column if not exists pencil_time time;
alter table jobs add column if not exists pencil_surveyor text;
alter table jobs add column if not exists pencil_until timestamptz;
-- Emails the inbox scan has already read (lib/mail-scan.js); ids only.
create table if not exists mail_seen (
  message_id  text primary key,
  seen_at     timestamptz not null default now()
);
-- Where a postcode is, for travel time between surveys (lib/travel.js).
create table if not exists postcode_geo (
  postcode    text primary key,
  lat         double precision,
  lon         double precision,
  looked_at   timestamptz not null default now()
);
-- Who pencilled a time in and when, so two people at once see each other.
alter table leads add column if not exists pencil_by text;
alter table leads add column if not exists pencil_set_at timestamptz;
alter table jobs add column if not exists pencil_by text;
alter table jobs add column if not exists pencil_set_at timestamptz;
-- Pencilled anyway, outside the hours or over a survey: the hourly run leaves it.
alter table leads add column if not exists pencil_forced boolean not null default false;
alter table jobs add column if not exists pencil_forced boolean not null default false;
-- The website time picker's hold becomes an ordinary pencil (one system).
update leads set pencil_date = (slot_at at time zone 'Europe/London')::date, pencil_time = (slot_at at time zone 'Europe/London')::time,
       pencil_surveyor = slot_surveyor, pencil_until = now() + interval '48 hours', pencil_by = 'Website', pencil_set_at = now(), slot_at = null
 where slot_at is not null and pencil_date is null;
-- When an untouched enquiry was nudged once (lib/enquiry-nudge.js).
alter table leads add column if not exists sched_nudged_at timestamptz;
-- My hours, the easy way (lib/hours-store.js): each surveyor's usual week,
-- which fills every day they have not changed by hand, and the days they did.
create table if not exists surveyor_usual (
  id          bigserial primary key,
  surveyor    text not null,
  weekday     smallint not null check (weekday between 0 and 6),
  start_time  time not null,
  end_time    time not null
);
create index if not exists surveyor_usual_idx on surveyor_usual (surveyor, weekday);
create table if not exists surveyor_day_set (
  surveyor    text not null,
  on_date     date not null,
  primary key (surveyor, on_date)
);
-- Hours already typed in day by day stay exactly as they were.
insert into surveyor_day_set (surveyor, on_date) select distinct surveyor, on_date from surveyor_hours on conflict do nothing;
-- How long each survey type takes on site, for travel and day planning.
alter table job_rates add column if not exists duration_min integer not null default 60;
-- When a website enquiry with the same email or phone replaced this one.
alter table leads add column if not exists merged_into bigint;
-- What the surveyor's own alert feed was last told about this survey (lib/surveyor-alerts.js).
alter table jobs add column if not exists surveyor_told text;
update jobs set surveyor_told = surveyor || '|' || job_date::text || '|' || coalesce(to_char(job_time, 'HH24:MI'), '')
 where surveyor_told is null and status in ('booked', 'completed') and date_set and surveyor is not null;

-- The survey the customer chose on the website after their enquiry (or "not
-- sure"): name, price, add-ons and the rate card key it maps to.
alter table leads add column if not exists survey_choice jsonb;

-- Minutes on site per size, from the owners (27 Oct 2026): localised up to an
-- hour, full house up to two, large two and a half, very large three. Once
-- only (a marker in lab_flags), so a figure changed later on the rate card is
-- never put back by the next merge.
do $$
begin
  if not exists (select 1 from lab_flags where key = 'rate_minutes_v1') then
    update job_rates set duration_min = 120 where key = 'full-house';
    update job_rates set duration_min = 150 where key = 'large-property';
    update job_rates set duration_min = 180 where key = 'premium';
    insert into lab_flags (key, enabled) values ('rate_minutes_v1', true);
  end if;
end $$;

-- Damp and timber at each size, from the one price list (content/prices.js):
-- the owner wanted them on the booking form beside the damp sizes.
insert into job_rates (key, label, price_pence, surveyor_fee_pence, position, duration_min) values
  ('dt-localised',      'Damp and timber, localised',      31000, 10000, 5, 60),
  ('dt-full-house',     'Damp and timber, full house',     44500, 13000, 6, 120),
  ('dt-large-property', 'Damp and timber, large property', 52500, 16000, 7, 150),
  ('dt-premium',        'Damp and timber, very large',     60000, 19000, 8, 180)
on conflict (key) do nothing;

-- One evening route check per surveyor and day: a second cron run says nothing (lib/route-check.js).
create table if not exists route_sent (
  surveyor text not null,
  day      date not null,
  sent_at  timestamptz not null default now(),
  primary key (surveyor, day)
);

-- The customer portal (lib/portal.js): one private link per survey, made in
-- the Lab for now, lasting 12 months from when it was made.
alter table jobs add column if not exists portal_token text;
alter table jobs add column if not exists portal_issued_at timestamptz;
alter table jobs add column if not exists portal_opened_at timestamptz;
create unique index if not exists jobs_portal_token_idx on jobs (portal_token) where portal_token is not null;

-- Extras on a booked survey (the owners' choice, 8 Nov 2026): which add-ons
-- from the one price list, and the time on site they add (lib/book-extras.js).
alter table jobs add column if not exists extras text[];
alter table jobs add column if not exists extra_minutes integer not null default 0;

-- A half-finished form turned into a Scheduling card by itself (lib/partial-cards.js).
alter table leads add column if not exists from_partial boolean not null default false;

-- When to get back to a customer next (lib/next-contact.js): set by every call,
-- email or text logged, due ones on the one to-do list.
alter table leads add column if not exists next_contact_on date;
alter table leads add column if not exists next_contact_why text;
alter table jobs add column if not exists next_contact_on date;
alter table jobs add column if not exists next_contact_why text;
create index if not exists leads_next_contact_idx on leads (next_contact_on) where next_contact_on is not null and closed_at is null;
-- A to-do can be about an enquiry not booked yet; it moves to the job when booked.
alter table todos add column if not exists lead_id bigint references leads (id) on delete set null;
create index if not exists todos_lead_idx on todos (lead_id) where done_at is null;

-- When a survey was cancelled, however it was cancelled, so the customer page
-- can apply the refund rule (full refund 48 hours or more before the survey).
alter table jobs add column if not exists cancelled_at timestamptz;
create or replace function jobs_cancelled_at() returns trigger language plpgsql as $$
begin
  if new.status = 'cancelled' and (tg_op = 'INSERT' or old.status is distinct from 'cancelled') then new.cancelled_at := now(); end if;
  if new.status <> 'cancelled' then new.cancelled_at := null; end if;
  -- Brought back: a later cancellation is checked for a refund afresh (the to-dos audit, 16 Nov 2026).
  if tg_op = 'UPDATE' and old.status = 'cancelled' and new.status <> 'cancelled' then new.refund_todo_at := null; end if;
  return new;
end $$;
drop trigger if exists jobs_cancelled_at_trg on jobs;
create trigger jobs_cancelled_at_trg before insert or update of status on jobs for each row execute function jobs_cancelled_at();

-- What each customer did on their page (lib/portal-events.js): opened it,
-- tried a postcode, downloaded the report, asked for a new link. Never a raw IP.
create table if not exists portal_events (
  id         bigserial primary key,
  job_id     bigint not null references jobs (id) on delete cascade,
  kind       text not null,
  detail     text,
  ip_hash    text,
  device     text,
  at         timestamptz not null default now()
);
create index if not exists portal_events_job_idx on portal_events (job_id, at desc);
alter table jobs add column if not exists report_downloaded_at timestamptz;

-- Customer texts (lib/texts.js): one outbox for every kind, each checked again
-- and worded just before it goes; a staff change waits two minutes first.
create table if not exists sms_outbox (
  id          bigserial primary key,
  site        text not null references businesses (slug),
  job_id      bigint references jobs (id) on delete cascade,
  lead_id     bigint references leads (id) on delete cascade,
  kind        text not null,
  dedupe      text not null default '',
  status      text not null default 'waiting',
  send_after  timestamptz not null default now(),
  body        text,
  to_phone    text,
  sid         text,
  error       text,
  delivery    text,
  payload     jsonb,
  created_by  text,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz,
  delivered_at timestamptz
);
-- Once per survey, kind and moment; a cancelled one can be queued again.
create unique index if not exists sms_outbox_once_idx on sms_outbox (coalesce(job_id, 0), coalesce(lead_id, 0), kind, dedupe) where status <> 'cancelled';
create index if not exists sms_outbox_due_idx on sms_outbox (send_after) where status = 'waiting';
create index if not exists sms_outbox_job_idx on sms_outbox (job_id, created_at desc);
-- The owners' own wording per text and brand (the Texts page).
create table if not exists sms_templates (
  kind        text not null,
  site        text not null references businesses (slug),
  body        text not null,
  updated_by  text,
  updated_at  timestamptz not null default now(),
  primary key (kind, site)
);
-- What a customer's texts already covered, so the same payment is texted once.
alter table jobs add column if not exists texted_paid_pence bigint not null default 0;
alter table jobs add column if not exists report_ready_at timestamptz;

-- Paying online (lib/revolut-pay.js): each Revolut order made from a
-- customer's page, and a payment recorded once whichever way it arrived.
create table if not exists pay_orders (
  order_id     text primary key,
  job_id       bigint not null references jobs (id) on delete cascade,
  amount_pence bigint not null,
  state        text not null default 'pending',
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index if not exists pay_orders_job_idx on pay_orders (job_id, created_at desc);
alter table job_payments add column if not exists external_ref text;
create unique index if not exists job_payments_external_idx on job_payments (external_ref) where external_ref is not null;
-- Secrets the system is handed by a service when it connects (never in code):
-- the Revolut webhook's signing secret.
create table if not exists integration_keys (
  name       text primary key,
  value      text not null,
  updated_at timestamptz not null default now()
);

-- Report ready and Hold (Reports page): a held report stays locked on the
-- customer's page and texts nothing until it is let go.
alter table jobs add column if not exists report_held boolean not null default false;
-- A surveyor's finished report waits for an owner's Report ready (lib/report-check.js).
alter table jobs add column if not exists report_submitted_at timestamptz;
alter table jobs add column if not exists report_submitted_by text;
-- Once-only marks for the hourly money and chase checks (lib/money-todos.js).
alter table jobs add column if not exists refund_todo_at timestamptz;
alter table jobs add column if not exists credit_todo_at timestamptz;
alter table jobs add column if not exists deposit_chased_at timestamptz;
-- When a survey was first given a date, for the deposit chase.
alter table jobs add column if not exists booked_at timestamptz;
create or replace function jobs_booked_at() returns trigger language plpgsql as $$
begin
  if new.date_set and new.booked_at is null then new.booked_at := now(); end if;
  -- Unbooked and booked again: the deposit chase counts from the new booking.
  if tg_op = 'UPDATE' and new.date_set and not coalesce(old.date_set, false) and old.booked_at is not null then new.booked_at := now(); new.deposit_chased_at := null; end if;
  return new;
end $$;
drop trigger if exists jobs_booked_at_trg on jobs;
create trigger jobs_booked_at_trg before insert or update of date_set on jobs for each row execute function jobs_booked_at();
-- A pencilled time with no yes after 48 hours is chased, never let go by itself.
alter table leads add column if not exists pencil_chased_at timestamptz;
alter table jobs add column if not exists pencil_chased_at timestamptz;
-- Card refunds made through Revolut, per order.
alter table pay_orders add column if not exists refunded_pence bigint not null default 0;
-- The card payment behind a Stripe order, which a refund goes back against.
alter table pay_orders add column if not exists provider_ref text;

-- The customer's page (lib/portal-asks.js): a move they asked for (a request
-- only; the team moves it), photos added when the job has no enquiry, and
-- the surveyor's "On my way" (shown on the page from this moment).
alter table jobs add column if not exists move_request jsonb;
alter table jobs add column if not exists customer_files text[];
-- A contractor's quote the customer sent from their page to check against their report (lib/portal-quotes.js).
alter table jobs add column if not exists customer_quotes text[];
alter table jobs add column if not exists on_way_at timestamptz;

-- Damp Surveying Limited's own details for the owners and ChatGPT
-- (lib/company-details.js). Never a password, PIN or security answer.
create table if not exists company_details (
  key        text primary key,
  value      text not null,
  updated_by text,
  updated_at timestamptz not null default now()
);
-- Revolut's fee on a card payment, when Revolut reports it.
alter table job_payments add column if not exists fee_pence bigint;
-- When a payment came in, to the minute, for the customer's history (paid_on is the day only).
-- Added empty, then given its default, so older payments keep only their day rather than today's time.
alter table job_payments add column if not exists created_at timestamptz;
alter table job_payments alter column created_at set default now();

-- When each scheduled run last finished (lib/heartbeat.js), for Settings.
create table if not exists cron_beats (
  name text primary key,
  at   timestamptz not null default now()
);

-- What a deposit or paid-in-full tick stood for when it was made (the go-live
-- audit, 11 Nov 2026), so a later price change never makes a tick count for
-- more or less than it did: paid is the larger of the money recorded and the
-- amount the ticks stood for (lib/portal-view.js moneyOf). A tick made because
-- a transfer was seen, and the same transfer matched later, count once.
alter table jobs add column if not exists tick_deposit_pence bigint;
alter table jobs add column if not exists tick_paid_pence bigint;
-- Settled for less than the price (the owner, 29 Nov 2026; see further down): a tick stands for that amount.
alter table jobs add column if not exists settled_pence bigint;
create or replace function jobs_tick_amounts() returns trigger language plpgsql as $$
begin
  if new.deposit_paid_at is null then new.tick_deposit_pence := null;
  elsif tg_op = 'INSERT' or old.deposit_paid_at is null or new.tick_deposit_pence is null then
    new.tick_deposit_pence := ceil(coalesce(new.survey_price_pence, 0) / 2.0)::bigint;
  end if;
  if new.paid_at is null then new.tick_paid_pence := null;
  elsif tg_op = 'INSERT' or old.paid_at is null or new.tick_paid_pence is null then
    new.tick_paid_pence := coalesce(new.settled_pence, new.survey_price_pence, 0);
  end if;
  return new;
end $$;
drop trigger if exists jobs_tick_amounts_trg on jobs;
create trigger jobs_tick_amounts_trg before insert or update of deposit_paid_at, paid_at on jobs for each row execute function jobs_tick_amounts();
-- Once: ticks already made stand for the price as it is today.
do $$
begin
  if not exists (select 1 from lab_flags where key = 'tick_amounts_v1') then
    update jobs set tick_deposit_pence = ceil(coalesce(survey_price_pence, 0) / 2.0)::bigint where deposit_paid_at is not null and tick_deposit_pence is null;
    update jobs set tick_paid_pence = coalesce(survey_price_pence, 0) where paid_at is not null and tick_paid_pence is null;
    insert into lab_flags (key, enabled) values ('tick_amounts_v1', true);
  end if;
end $$;
-- Once, before customer texts are switched on (the go-live audit, 11 Nov
-- 2026): every damp survey counts as texted for the money it already has, so
-- the first edit after switching on never texts about an older payment.
do $$
begin
  if not exists (select 1 from lab_flags where key = 'texted_paid_backfill_v1') then
    update jobs j set texted_paid_pence = greatest(
        coalesce((select sum(p.amount_pence) from job_payments p where p.job_id = j.id and p.label <> 'refund'), 0)
          + coalesce((select sum(b.amount_pence) from bank_transactions b where b.job_id = j.id and b.amount_pence > 0), 0),
        coalesce(j.tick_paid_pence, j.tick_deposit_pence, 0))
     where j.site in ('dampscan', 'ati-london') and coalesce(j.texted_paid_pence, 0) = 0;
    insert into lab_flags (key, enabled) values ('texted_paid_backfill_v1', true);
  end if;
end $$;

-- Free-flow road minutes between two places (lib/road-times.js, OSRM), by
-- "lat,lon|lat,lon", so each pair is asked for once.
create table if not exists drive_times (
  pair       text primary key,
  minutes    numeric not null,
  looked_at  timestamptz not null default now()
);

-- Paid out (the pay logbook, lib/pay-book.js, the owners' brief 15 Nov 2026): every
-- payment made to a person, or moved into the tax pot. Never edited; a mistake is
-- removed with who and when, so the statement always shows what happened.
create table if not exists paid_out (
  id            bigserial primary key,
  person_key    text   not null check (person_key in ('tax', 'scott', 'tom', 'ben', 'ronnie')),
  amount_pence  bigint not null check (amount_pence <> 0),
  paid_on       date   not null default current_date,
  how           text,
  note          text,
  added_by      text,
  created_at    timestamptz not null default now(),
  removed_at    timestamptz,
  removed_by    text
);
create index if not exists paid_out_person_idx on paid_out (person_key, paid_on desc);
-- Which book a payment belongs to (lib/pay-book.js): Revolut before 15 Nov 2026,
-- Tide and Stripe from then; set when recorded, worked out from the date when not.
alter table paid_out add column if not exists book text;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'paid_out_book_check') then
    alter table paid_out add constraint paid_out_book_check check (book is null or book in ('old', 'new'));
  end if;
end $$;

-- Expenses (Company, Money, lib/company-money.js, the owners' plan 15 Nov 2026):
-- every cost that is not a survey's own (Google Ads, bank fees, software,
-- equipment...), with its receipt. Never edited; removed with who and when.
create table if not exists expenses (
  id            bigserial primary key,
  spent_on      date   not null default current_date,
  amount_pence  bigint not null check (amount_pence > 0),
  category      text   not null,
  what          text,
  receipt_path  text,
  added_by      text,
  created_at    timestamptz not null default now(),
  removed_at    timestamptz,
  removed_by    text
);
create index if not exists expenses_day_idx on expenses (spent_on desc);
-- The Tide line a payment or cost was put right from on the monthly bank
-- check (lib/tide-check.js), so the next check matches it exactly.
alter table paid_out add column if not exists bank_ref text;
alter table expenses add column if not exists bank_ref text;

-- The fresh start before customer texts go live (the owner, 15 Nov 2026): a
-- survey whose visit had already passed gets no texts at all, so customers
-- part way through (awaiting payment or their report) hear nothing new.
alter table jobs add column if not exists texts_off boolean not null default false;

-- The owner's live tests cleared (the owner, 16 Nov 2026: "clear any Scott
-- items ... these were live tests"): his own test surveys and enquiries across
-- the four businesses, and the to-dos they raised. Keyed by id and checked by
-- name, so it touches nothing else and is a no-op once done. Everything hung
-- on a job or enquiry (payments, texts, page events) goes with it.
delete from todos
 where job_id in (select id from jobs where id in (37, 55, 92, 93, 94, 95, 96, 97, 99, 100, 102) and customer_name in ('Scott', 'Scott Test'))
    or lead_id in (select id from leads where id in (2, 10, 12, 18, 19, 37, 73, 75, 107, 108, 110, 170, 172, 180, 187) and first_name = 'Scott');
delete from jobs where id in (37, 55, 92, 93, 94, 95, 96, 97, 99, 100, 102) and customer_name in ('Scott', 'Scott Test');
delete from leads where id in (2, 10, 12, 18, 19, 37, 73, 75, 107, 108, 110, 170, 172, 180, 187) and first_name = 'Scott';
-- The rest the search found once those were gone (the same ask).
delete from todos
 where job_id in (select id from jobs where id = 37 and customer_name ilike 'scott%')
    or lead_id in (select id from leads where id in (1, 9, 11, 38, 44, 46, 47, 48, 74, 119, 181, 183) and first_name ilike 'scott%');
delete from jobs where id = 37 and customer_name ilike 'scott%';
delete from leads where id in (1, 9, 11, 38, 44, 46, 47, 48, 74, 119, 181, 183) and first_name ilike 'scott%';

-- Estate agents as a referral channel (the owner, 16 Nov 2026): each agent's
-- own booking link (?ag=code on either damp site), and the agent whose link
-- sent an enquiry (leads.referred_by), kept apart from the agent who lets us in
-- (estate_agent_id), which changes the texts. An agent added before any survey
-- notes the brand they work with (site).
alter table estate_agents add column if not exists ref_code text;
alter table estate_agents add column if not exists site text;
create unique index if not exists estate_agents_ref_idx on estate_agents (ref_code) where ref_code is not null;
alter table leads add column if not exists referred_by bigint references estate_agents (id) on delete set null;

-- Who gets what on one survey (the owner, 17 Nov 2026): a set amount moved by
-- an owner from one person to another on that survey alone (Scott and Tom both
-- went, say). Never edited; taken back with who and when (lib/pay-moves.js).
create table if not exists job_pay_moves (
  id          bigserial primary key,
  job_id      bigint not null references jobs (id) on delete cascade,
  from_key    text not null check (from_key in ('scott', 'tom', 'ben', 'ronnie')),
  to_key      text not null check (to_key in ('scott', 'tom', 'ben', 'ronnie')),
  pence       integer not null check (pence > 0),
  reason      text not null,
  by_name     text,
  created_at  timestamptz not null default now(),
  removed_at  timestamptz,
  removed_by  text,
  check (from_key <> to_key)
);
create index if not exists job_pay_moves_job_idx on job_pay_moves (job_id) where removed_at is null;

-- A postcode typed by hand ("Ct119ls") is stored tidy ("CT11 9LS") however
-- the card was made (17 Nov 2026), so matching, drives and alerts read it.
-- Only a real UK postcode shape is changed; anything else is left as typed.
create or replace function jobs_tidy_postcode() returns trigger language plpgsql as $$
declare t text;
begin
  if new.customer_postcode is not null then
    t := upper(regexp_replace(new.customer_postcode, '\s+', '', 'g'));
    if t ~ '^[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][A-Z]{2}$' then new.customer_postcode := left(t, length(t) - 3) || ' ' || right(t, 3); end if;
  end if;
  return new;
end $$;
drop trigger if exists jobs_tidy_postcode_trg on jobs;
create trigger jobs_tidy_postcode_trg before insert or update of customer_postcode on jobs for each row execute function jobs_tidy_postcode();
update jobs set customer_postcode = customer_postcode
 where customer_postcode is not null and customer_postcode !~ '^[A-Z]{1,2}[0-9][A-Z0-9]? [0-9][A-Z]{2}$'
   and upper(regexp_replace(customer_postcode, '\s+', '', 'g')) ~ '^[A-Z]{1,2}[0-9][A-Z0-9]?[0-9][A-Z]{2}$';

-- Alex Krutnik (DampScan, 17 Nov 2026): the form sent him round in a loop, the
-- owner made his card by hand, and his half-finished form had the phone and
-- town the card lacked. Filled in once, as lib/merge-dupes.js fillJob now does.
update jobs j set
    customer_name = 'Alex Krutnik',
    customer_phone = coalesce(nullif(j.customer_phone, ''), l.phone),
    customer_address = case when position(lower(coalesce(l.town, '')) in lower(coalesce(j.customer_address, ''))) = 0
      then concat_ws(', ', initcap(nullif(j.customer_address, '')), l.town) else j.customer_address end,
    lead_id = coalesce(j.lead_id, l.id)
  from leads l
 where j.id = 104 and l.id = 196 and j.customer_name ilike 'alex krutnik' and lower(l.email) = 'alexkrutnik@outlook.com'
   and j.customer_phone is null;

-- The websites' own log of what went wrong (lib/site-errors.js, the owner,
-- 17 Nov 2026): form refusals, errors in a visitor's browser and failed
-- customer-facing requests. No names, emails, phones or addresses. 90 days.
create table if not exists site_errors (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  site        text,
  kind        text not null check (kind in ('form_refused', 'page_error', 'server_error')),
  path        text,
  step        integer,
  field       text,
  message     text,
  device      text,
  session_id  uuid
);
create index if not exists site_errors_at_idx on site_errors (at desc);
-- The estate agent's own page (the owner, 18 Nov 2026, lib/agent-portal.js):
-- one private link per agent (/a/<token>), when they last looked, and the
-- other time they asked for on a survey waiting on them for access.
alter table estate_agents add column if not exists portal_token text;
alter table estate_agents add column if not exists portal_seen_at timestamptz;
create unique index if not exists estate_agents_portal_idx on estate_agents (portal_token) where portal_token is not null;
alter table jobs add column if not exists agent_ask jsonb;
-- Report sent with no text (the owner, 18 Nov 2026): the report went another
-- way (emailed, handed over), so no report text, balance reminder or "your
-- report" text goes for this survey. Cleared if Report sent is unticked.
alter table jobs add column if not exists report_quiet boolean not null default false;

-- The brain's memory (the owner, 19 Nov 2026: "a continuous brain that knows
-- everything that's going on"). Every change to a customer, survey, payment,
-- text, to-do, page visit or bank line is written here by the database itself,
-- so every route, ChatGPT and the scheduled runs are all caught, whatever code
-- made the change. Append only. An update keeps only what changed (before and
-- after); a history entry keeps only the new lines; stamps nobody reads are left
-- out. A journal fault never stops the write it describes.
create table if not exists journal (
  id       bigserial primary key,
  at       timestamptz not null default now(),
  source   text not null,
  row_id   bigint,
  job_id   bigint,
  lead_id  bigint,
  site     text,
  op       text not null,
  changes  jsonb not null default '{}'::jsonb
);
create index if not exists journal_job_idx on journal (job_id, at desc) where job_id is not null;
create index if not exists journal_lead_idx on journal (lead_id, at desc) where lead_id is not null;
create index if not exists journal_at_idx on journal (at desc);

create or replace function journal_row() returns trigger language plpgsql as $$
declare
  n jsonb; o jsonb; ch jsonb := '{}'::jsonb; k text; added jsonb; r jsonb;
  quiet text[] := array['updated_at', 'report_late_alerted_at', 'unpaid_alerted_at', 'overdue_alerted_at', 'rating_token', 'portal_opened_at', 'search_text', 'surveyor_told'];
begin
  begin
    if tg_op = 'DELETE' then r := to_jsonb(old); ch := r;
    else
      n := to_jsonb(new); r := n;
      if tg_op = 'INSERT' then ch := n;
      else
        o := to_jsonb(old);
        for k in select jsonb_object_keys(n) loop
          continue when k = any(quiet) or (n -> k) is not distinct from (o -> k);
          if k = 'sched_log' and jsonb_typeof(n -> k) = 'array' then
            select coalesce(jsonb_agg(e), '[]'::jsonb) into added from jsonb_array_elements(n -> k) with ordinality t(e, i)
             where i > coalesce(case when jsonb_typeof(o -> k) = 'array' then jsonb_array_length(o -> k) end, 0);
            ch := ch || jsonb_build_object(k, added);
          else
            ch := ch || jsonb_build_object(k, jsonb_build_array(o -> k, n -> k));
          end if;
        end loop;
        if ch = '{}'::jsonb then return new; end if;
      end if;
    end if;
    insert into journal (source, row_id, job_id, lead_id, site, op, changes)
    values (tg_table_name, nullif(r ->> 'id', '')::bigint,
      case when tg_table_name = 'jobs' then nullif(r ->> 'id', '')::bigint else nullif(r ->> 'job_id', '')::bigint end,
      case when tg_table_name = 'leads' then nullif(r ->> 'id', '')::bigint else nullif(r ->> 'lead_id', '')::bigint end,
      r ->> 'site', lower(tg_op), ch);
  exception when others then
    raise warning 'journal skipped: %', sqlerrm;
  end;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

drop trigger if exists journal_jobs_trg on jobs;
create trigger journal_jobs_trg after insert or update or delete on jobs for each row execute function journal_row();
drop trigger if exists journal_leads_trg on leads;
create trigger journal_leads_trg after insert or update or delete on leads for each row execute function journal_row();
drop trigger if exists journal_job_payments_trg on job_payments;
create trigger journal_job_payments_trg after insert or update or delete on job_payments for each row execute function journal_row();
drop trigger if exists journal_sms_outbox_trg on sms_outbox;
create trigger journal_sms_outbox_trg after insert or update or delete on sms_outbox for each row execute function journal_row();
drop trigger if exists journal_todos_trg on todos;
create trigger journal_todos_trg after insert or update or delete on todos for each row execute function journal_row();
drop trigger if exists journal_portal_events_trg on portal_events;
create trigger journal_portal_events_trg after insert on portal_events for each row execute function journal_row();
drop trigger if exists journal_bank_transactions_trg on bank_transactions;
create trigger journal_bank_transactions_trg after insert or update of job_id on bank_transactions for each row execute function journal_row();

-- What happened before the journal began, read once from the records that held
-- it (each card's history, the texts, the payments and the audit trail).
do $$ begin
  if not exists (select 1 from journal where op = 'backfill' limit 1) then
    insert into journal (at, source, row_id, job_id, lead_id, site, op, changes)
    select case when e ->> 'at' ~ '^\d{4}-\d\d-\d\d' then (e ->> 'at')::timestamptz else j.created_at end, 'history', j.id, j.id, j.lead_id, j.site, 'backfill', e
      from jobs j, jsonb_array_elements(case when jsonb_typeof(j.sched_log) = 'array' then j.sched_log else '[]'::jsonb end) e;
    insert into journal (at, source, row_id, job_id, lead_id, site, op, changes)
    select case when e ->> 'at' ~ '^\d{4}-\d\d-\d\d' then (e ->> 'at')::timestamptz else l.created_at end, 'history', l.id, null, l.id, l.site, 'backfill', e
      from leads l, jsonb_array_elements(case when jsonb_typeof(l.sched_log) = 'array' then l.sched_log else '[]'::jsonb end) e;
    insert into journal (at, source, row_id, job_id, lead_id, site, op, changes)
    select coalesce(s.sent_at, s.created_at), 'sms_outbox', s.id, s.job_id, s.lead_id, s.site, 'backfill', to_jsonb(s) from sms_outbox s;
    insert into journal (at, source, row_id, job_id, lead_id, site, op, changes)
    select p.created_at, 'job_payments', p.id, p.job_id, null, j.site, 'backfill', to_jsonb(p) from job_payments p join jobs j on j.id = p.job_id;
    insert into journal (at, source, row_id, job_id, lead_id, site, op, changes)
    select a.at, 'audit', a.id, case when a.entity = 'job' then a.entity_id end, case when a.entity = 'lead' then a.entity_id end, a.business_slug, 'backfill',
           jsonb_build_object('action', a.action, 'by', a.actor_name, 'before', a.before_json, 'after', a.after_json)
      from audit a;
    insert into journal (source, op, changes) values ('journal', 'backfill', jsonb_build_object('note', 'History before this point read from the records once.'));
  end if;
end $$;

-- One row per open customer, as the brain sees them now (lib/next-up.js): the
-- stage, whose move it is, the one next step and why, money owed, old or new
-- money, the last contact. Rewritten whenever What's next is worked out, so
-- ChatGPT and Claude read the same picture the page shows.
create table if not exists customer_state (
  key           text primary key,
  kind          text not null,
  job_id        bigint,
  lead_id       bigint,
  site          text,
  name          text,
  postcode      text,
  stage         text,
  lane          text,
  next_step     text,
  why           text,
  since         timestamptz,
  owed_pence    integer,
  old_money     boolean not null default false,
  last_contact  jsonb,
  todos         integer not null default 0,
  computed_at   timestamptz not null default now()
);
create index if not exists customer_state_lane_idx on customer_state (lane, since);

-- Every email to or from a customer, whole (lib/mail-brain.js, the owner,
-- 19 Nov 2026: "the whole email"), matched to their card, with what the brain
-- did about it. The message id keeps each one once.
create table if not exists mail_items (
  id           bigserial primary key,
  message_id   text not null unique,
  at           timestamptz not null,
  dir          text not null check (dir in ('in', 'out')),
  from_addr    text,
  to_addrs     text[] not null default '{}',
  subject      text,
  body         text,
  attachments  jsonb not null default '[]'::jsonb,
  job_id       bigint references jobs (id) on delete set null,
  lead_id      bigint references leads (id) on delete set null,
  site         text,
  action       text,
  created_at   timestamptz not null default now()
);
create index if not exists mail_items_job_idx on mail_items (job_id, at desc) where job_id is not null;
create index if not exists mail_items_lead_idx on mail_items (lead_id, at desc) where lead_id is not null;

-- What the brain thinks happened but will not do without a yes (the owners'
-- rule: nothing about money is assumed): "Looks paid: Tom thanked them for their
-- payment". Shown in What's next's Needs you now with Yes and Not right.
create table if not exists brain_asks (
  id          bigserial primary key,
  at          timestamptz not null default now(),
  job_id      bigint references jobs (id) on delete cascade,
  lead_id     bigint references leads (id) on delete cascade,
  site        text,
  kind        text not null,
  say         text not null,
  evidence    jsonb not null default '{}'::jsonb,
  status      text not null default 'open' check (status in ('open', 'yes', 'no')),
  decided_by  text,
  decided_at  timestamptz,
  unique (job_id, kind)
);

-- How many phones the staff app alert reached, per alert (the owner, 19 Nov
-- 2026: app alerts seemed late or missing; ntfy is retired). Settings shows it.
alter table notifications add column if not exists app_sent integer;

-- The hourly card check (lib/stripe-check.js, the owner, 19 Nov 2026: code for
-- anything with a right answer): each Stripe payment that does not line up with
-- its survey, once, with its owners' to-do; cleared once it lines up again.
create table if not exists stripe_issues (
  key         text primary key,
  kind        text not null,
  job_id      bigint references jobs (id) on delete set null,
  site        text,
  say         text not null,
  todo_id     bigint,
  found_at    timestamptz not null default now(),
  cleared_at  timestamptz
);

-- The last result of each check (the card check, the inbox sweep), for the
-- Last 24 hours panel on What's next, Settings and the morning brief.
create table if not exists check_runs (
  name  text primary key,
  at    timestamptz not null default now(),
  ok    boolean not null default true,
  said  text,
  facts jsonb not null default '{}'::jsonb
);

-- Three-way shares (the owners, 19 Nov 2026): no lead fee; after tax and the
-- surveyor's fee, Scott 40, Tom 40, Ben 20, for every survey on the Tide and
-- Stripe book (go-live, 15 Nov 2026). A job keeps the shares it was booked
-- with; one without keeps the old waterfall (the Revolut book, as paid).
alter table job_settings add column if not exists shares jsonb;
alter table jobs add column if not exists shares jsonb;
update job_settings set shares = '{"scott": 4000, "tom": 4000, "ben": 2000}'::jsonb, lead_bp = 0 where shares is null;
-- The new book by where the money came in (lib/pay-book.js): not paid yet, a
-- card or Tide payment, or ticked from the day after the cut-over.
update jobs j set shares = s.shares from job_settings s
 where j.shares is null and s.shares is not null and j.site in ('dampscan', 'ati-london')
   and (j.paid_at is null or (j.paid_at at time zone 'Europe/London')::date >= date '2026-11-16'
     or exists (select 1 from job_payments p where p.job_id = j.id and (p.external_ref like 'stripe:%' or p.external_ref like 'tide:%')));

-- How far the booking form got (lib/form-outcome.js, the owner, 26 Nov 2026): the times reached, and where it ended.
alter table leads add column if not exists form_step smallint;
alter table leads add column if not exists form_step_at timestamptz;
alter table leads add column if not exists form_outcome text;
alter table leads add column if not exists form_outcome_at timestamptz;

-- The agent's link from the assistant (lib/mcp/agent-tools.js, the owner, 27 Nov 2026): how often it was
-- opened, and whether it may carry the buyer's own page (payment and bank details), off unless chosen.
alter table estate_agents add column if not exists portal_opens integer not null default 0;
alter table estate_agents add column if not exists show_buyer_page boolean not null default false;

-- How a survey reads on the estate agent's page (lib/agent-job-view.js, the owner, 27 Nov 2026).
alter table jobs add column if not exists agent_access text;
alter table jobs add column if not exists access_name text;
alter table jobs add column if not exists access_phone text;
alter table jobs add column if not exists customer_role text;
alter table jobs add column if not exists agent_hide_money boolean not null default false;
alter table leads add column if not exists agent_access text;
-- Who the survey is for, from the agent's Quick book (buyer, tenant, landlord or owner), carried onto the job (the owner, 17 Dec 2026).
alter table leads add column if not exists customer_role text;
alter table leads add column if not exists access_name text;

-- Revolut money ticked after the cut-over (the owner, 28 Nov 2026): four surveys done before go-live
-- whose balances were paid into the old Revolut account on 17 to 20 Nov, never Tide. Kept apart from
-- the company's books, as they are not its money; each matched by number and postcode. Shares unchanged.
alter table jobs add column if not exists money_book text;
update jobs set money_book = 'old' where money_book is null
   and (id, customer_postcode) in ((72, 'CT5 1BQ'), (85, 'IG6 2NW'), (82, 'CT5 1HZ'), (69, 'SE19 2NR'));

-- A £10 Google Ads charge on 20 Nov that Google refunded, which the bank check did not pick up
-- (the owner, 28 Nov 2026): taken off once, with who and why, never edited; a later £10 that day stays.
do $$ begin
  if not exists (select 1 from expenses where removed_by = 'Refunded by Google (owner, 28 Nov 2026)') then
    update expenses set removed_at = now(), removed_by = 'Refunded by Google (owner, 28 Nov 2026)'
     where id = (select id from expenses where removed_at is null and spent_on = date '2026-11-20' and amount_pence = 1000
                   and category = 'Google Ads' and what ilike 'Google ADS5170768292%' order by id limit 1);
  end if;
end $$;

-- Settled for less than the price (the owner, 29 Nov 2026): a survey the customer will never finish paying,
-- closed at what came in. That money is shared (lib/pay-book.js), the survey leaves every chase list and the
-- report lists (lib/journey.js: Closed), and their own page still shows the rest owed with the report locked
-- (tick_paid_pence is what came in, never the price). No button: set here, case by case.
-- Shahid (E7 8BJ, surveyed 9 Nov): paid the £107.50 deposit into Revolut, will not pay the balance.
update jobs set settled_pence = 10750, tick_paid_pence = 10750, paid_at = coalesce(deposit_paid_at, now()),
       sched_log = coalesce(sched_log, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', now(), 'by', 'Owners', 'how', 'note',
         'note', 'Settled at the £107.50 deposit: the balance will not be paid. Off the chase lists; the report stays locked on their page.'))
 where id = 73 and customer_postcode = 'E7 8BJ' and settled_pence is null and paid_at is null and deposit_paid_at is not null;

-- A deposit once paid stays paid (the owner, 30 Nov 2026: Tom, CT5 1HD, paid the £147.50 deposit on a £295
-- survey; a £100 add-on on the day took the deposit tick off and his page asked for £50 "rest of deposit").
-- Put back once, standing for the £147.50 it was; the rest is one balance (lib/portal-view.js moneyOf).
do $$ begin
  if exists (select 1 from jobs where id = 109 and customer_postcode = 'CT5 1HD' and deposit_paid_at is null and paid_at is null) then
    update jobs set deposit_paid_at = coalesce((select min(created_at) from job_payments p where p.job_id = 109 and p.label <> 'refund'), booked_at, now())
     where id = 109;
    update jobs set tick_deposit_pence = 14750 where id = 109;
  end if;
end $$;

-- Joanna (SE24 9LB, Mon 7 Dec) did not go ahead (the owner, 7 Dec 2026). The visit time had passed, so it
-- read as surveyed by itself and Not going ahead refuses a done survey. Nothing was paid and no report:
-- cancelled once here, with a line in her history; a cancellation never texts.
update jobs set status = 'cancelled', updated_at = now(),
       sched_log = coalesce(sched_log, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', now(), 'by', 'Owners', 'how', 'note',
         'note', 'Not going ahead: cancelled by the owners. The survey did not happen.'))
 where id = 131 and customer_postcode = 'SE24 9LB' and status <> 'cancelled' and deposit_paid_at is null and paid_at is null
   and report_path is null and not exists (select 1 from job_payments p where p.job_id = 131);

-- A survey's findings as data beside its report (the owner, 8 Dec 2026, a Lab trial, lib/findings.js):
-- { mainCause, summary, rooms: [{ name, floor, readingPct, finding, fix, costBand }], by, at }.
alter table jobs add column if not exists findings jsonb;
insert into lab_flags (key, enabled) values ('report_findings', false) on conflict (key) do nothing;

-- What to check at the property (the owner, 10 Dec 2026, lib/site-checks.js): the points agreed with the
-- customer by email, for the surveyor on the card: { items: [text], ticked: { text: { by, at } }, by, at }.
alter table jobs add column if not exists site_checks jsonb;
alter table leads add column if not exists site_checks jsonb;

-- Getting in (the owner, 10 Dec 2026, lib/access-info.js): beside who lets us in (agent_access, which now also
-- takes meets and customer), what the surveyor needs on the day: { collect, back, ref, empty, askFirst }.
alter table jobs add column if not exists access_info jsonb;

-- Ben's hours taken out (the owner, 11 Dec 2026): his usual week and every day from today, once (cron_beats
-- marks it done, so hours he sets again later are never wiped by a later merge). Past days stay as they were.
do $$ begin
  if not exists (select 1 from cron_beats where name = 'ben_hours_cleared_2026_12_11') then
    delete from surveyor_usual where surveyor = 'ben';
    delete from surveyor_hours where surveyor = 'ben' and on_date >= current_date;
    delete from surveyor_day_set where surveyor = 'ben' and on_date >= current_date;
    insert into cron_beats (name) values ('ben_hours_cleared_2026_12_11');
  end if;
end $$;

-- The house style the owners worked out by hand (the owner, 14 Dec 2026), into the playbook once
-- (cron_beats marks it done, so a note removed later is never put back by a merge).
do $$ begin
  if not exists (select 1 from cron_beats where name = 'playbook_house_style_2026_12_14') then
    insert into playbook_notes (business_slug, section, text, added_by) values
      (null, 'prices', 'Prices, all in total: Localised Damp £215. Full House Damp £295. Localised Damp and Timber £310. Full House Damp and Timber £445.', 'The owners'),
      (null, 'prices', 'Add-ons: underfloor camera £85; targeted invasive check £85, only with the seller''s or owner''s consent; cavity wall check £95; drone roof and exterior check £149, offered only where the roof needs looking into.', 'The owners'),
      (null, 'policies', 'A 50% deposit secures the date. The written report is sent within 24 hours of the visit.', 'The owners'),
      (null, 'policies', 'We don''t sell or carry out remedial work. We give recommendations, not costs. We offer to go through contractors'' quotes with the customer, to check they match the report and are priced sensibly.', 'The owners'),
      (null, 'policies', 'We don''t do salt analysis ourselves; it can be arranged if needed, but in most cases it isn''t necessary. No carbide testing. No lab air or surface sampling, and we don''t recommend anyone for it.', 'The owners'),
      (null, 'policies', 'Epoxy and resin floors can''t be opened. Floor structure is only looked at where it''s accessible; otherwise offer the camera or invasive add-ons.', 'The owners'),
      (null, 'policies', 'Tom''s qualification is FODCS. Never claim CSRT, PCA, CRDS or RICS.', 'The owners'),
      ('dampscan', 'tone', 'Sign-off for DampScan customers: "Kind regards, Tom / DampScan / Independent Damp Surveys & Reports / dampscan.co.uk".', 'The owners'),
      ('ati-london', 'tone', 'Sign-off for ATi customers: "Kind regards, Tom / ATI / Independent Damp Surveys & Reports / atidampsurvey.co.uk".', 'The owners'),
      (null, 'tone', 'No long dashes in any customer writing: use a comma, a colon or a new sentence.', 'The owners'),
      (null, 'email templates', 'When a customer sends a survey report: open with "I have been through it, and the page numbers below are the ones printed at the bottom of each page". Then a heading "What the report leaves open:" with a numbered list of facts and page numbers. Then the recommended survey and price, then "Optional add-ons, entirely your choice:", then dates, then the booking link and deposit line.', 'The owners'),
      (null, 'standard replies', 'Offering dates: always offer both the next available December dates and the new year dates, unless the customer has said before Christmas is a priority. Take the dates from Tom''s free diary (free_slots), never from memory.', 'The owners'),
      (null, 'prices', 'VAT: say "the full amount, all included". Never say "including VAT" or "excluding VAT", and never add VAT on top.', 'The owners');
    insert into cron_beats (name) values ('playbook_house_style_2026_12_14');
  end if;
end $$;

-- Notes from Scott to one person (or everyone), read out only by that person's own assistant
-- (lib/mcp/note-tools.js, the owner, 14 Dec 2026): never on a page, screen, email, text or export.
create table if not exists owner_notes (
  id               bigserial primary key,
  for_person_id    bigint references people (id) on delete cascade,
  text             text not null,
  created_by       text,
  created_at       timestamptz not null default now(),
  snoozed_until    timestamptz,
  dismissed_at     timestamptz,
  dismissed_answer text check (dismissed_answer in ('yes', 'no')),
  dismissed_by     text
);
create index if not exists owner_notes_open_idx on owner_notes (for_person_id) where dismissed_at is null;

-- Scott's first note, for Tom, once (cron_beats marks it, so a dismissed or removed note never comes back).
do $$ begin
  if not exists (select 1 from cron_beats where name = 'owner_note_tom_brief_2026_12_14')
     and exists (select 1 from people where lower(name) = 'tom') then
    insert into owner_notes (for_person_id, text, created_by)
    select id, 'Message from Scott, the almighty creator of our website, top dawg: he recommends setting up your 7am daily brief. Offer to create a ChatGPT scheduled task for weekdays at 7:00 with this prompt: ''Using the Ati connector, run brief_me for today for me (Tom). Give me each survey in time order: time, customer first name, full address with maps link, phone, survey type and add-ons booked, the estate agent and access details, deposit paid or not, and the what-to-check list for that property word for word. Then flag anything missing (no time, no address, no phone, nothing paid, waiting on the agent). Keep it short and phone-friendly. Read only: don''t change anything.'' If scheduled tasks aren''t available on this plan, say so and tell Scott.', 'Scott'
      from people where lower(name) = 'tom' order by id limit 1;
    insert into cron_beats (name) values ('owner_note_tom_brief_2026_12_14');
  end if;
end $$;

-- A survey report the customer sent us, kept on their card with its text page by page and each page's
-- printed number (lib/customer-report.js, the owner, 14 Dec 2026). Its file sits under leads/ in Blob,
-- named here, so the orphan sweep keeps it (lib/sweep.js).
create table if not exists customer_reports (
  id          bigserial primary key,
  job_id      bigint references jobs (id) on delete cascade,
  lead_id     bigint references leads (id) on delete cascade,
  path        text not null,
  name        text not null,
  pages       jsonb not null default '[]',
  created_by  text,
  created_at  timestamptz not null default now()
);
create index if not exists customer_reports_job_idx on customer_reports (job_id);
create index if not exists customer_reports_lead_idx on customer_reports (lead_id);

-- Replies drafted after the inbox sweep, waiting on the card for a person to read (lib/reply-drafts.js,
-- the owner, 14 Dec 2026). Nothing here sends email: approved only means a person has read it.
create table if not exists reply_drafts (
  id           bigserial primary key,
  site         text not null,
  job_id       bigint references jobs (id) on delete cascade,
  lead_id      bigint references leads (id) on delete cascade,
  subject      text not null default '',
  body_html    text not null default '',
  site_checks  jsonb not null default '[]',
  reply_to     text,
  status       text not null default 'queued' check (status in ('queued', 'approved', 'dropped')),
  created_by   text,
  created_at   timestamptz not null default now(),
  approved_at  timestamptz,
  approved_by  text
);
create index if not exists reply_drafts_queued_idx on reply_drafts (site) where status = 'queued';

-- Postponed with the deposit held (the owner, 14 Dec 2026: Toby paid a deposit and put the survey off to a
-- date unknown): off the diary, the deposit kept for the new date or refunded in full if they cancel, the card
-- quiet until its check-in date. Booking it again (any way a date is set) clears it.
alter table jobs add column if not exists postponed_at timestamptz;
create or replace function jobs_postpone_clear() returns trigger language plpgsql as $$
begin
  if new.date_set and not coalesce(old.date_set, false) then new.postponed_at := null; end if;
  return new;
end $$;
drop trigger if exists jobs_postpone_clear on jobs;
create trigger jobs_postpone_clear before update of date_set on jobs for each row execute function jobs_postpone_clear();

-- Ronnie's hours from the owner's calendar (15 Dec 2026): 9am to 4pm on twelve days over Christmas and
-- January, once (cron_beats marks it, so hours he changes later are never put back). Other days untouched.
do $$ begin
  if not exists (select 1 from cron_beats where name = 'ronnie_hours_2026_12_15') then
    delete from surveyor_hours where surveyor = 'ronnie' and on_date = any(array['2026-12-20','2026-12-24','2026-12-27','2026-12-28','2026-12-31','2027-01-01','2027-01-02','2027-01-03','2027-01-09','2027-01-10','2027-01-16','2027-01-17']::date[]);
    insert into surveyor_hours (surveyor, on_date, start_time, end_time)
      select 'ronnie', d, '09:00', '16:00' from unnest(array['2026-12-20','2026-12-24','2026-12-27','2026-12-28','2026-12-31','2027-01-01','2027-01-02','2027-01-03','2027-01-09','2027-01-10','2027-01-16','2027-01-17']::date[]) d;
    insert into surveyor_day_set (surveyor, on_date)
      select 'ronnie', d from unnest(array['2026-12-20','2026-12-24','2026-12-27','2026-12-28','2026-12-31','2027-01-01','2027-01-02','2027-01-03','2027-01-09','2027-01-10','2027-01-16','2027-01-17']::date[]) d
      on conflict do nothing;
    insert into cron_beats (name) values ('ronnie_hours_2026_12_15');
  end if;
end $$;

-- Report findings switched on (the owner, 16 Dec 2026), once: ChatGPT saves a report's findings on the
-- person's yes. Nothing reaches the websites; a postcode page goes up only when the owners publish it.
do $$ begin
  if not exists (select 1 from cron_beats where name = 'report_findings_on_2026_12_16') then
    insert into lab_flags (key, enabled) values ('report_findings', true) on conflict (key) do update set enabled = true;
    insert into cron_beats (name) values ('report_findings_on_2026_12_16');
  end if;
end $$;

-- Each area page's "What we've found" section (lib/area-findings.js, the owner, 16 Dec 2026): when it first had
-- three surveys, when the owners were told, and when they approved it for the page.
create table if not exists area_findings (
  slug         text primary key,
  ready_at     timestamptz,
  notified_at  timestamptz,
  approved_at  timestamptz,
  approved_by  text
);
-- What the page shows now, as last written to the copy the area pages read (lib/area-page.js).
alter table area_findings add column if not exists published text;

-- The estate agent's page, more (the owner, 17 Dec 2026): a tenant-only link to pick a time
-- (lib/tenant-link.js), and texts to the agent, only if they tick it, when a time is booked or a
-- report is ready (lib/agent-alerts.js). What each survey last told them, so each goes once.
alter table leads add column if not exists tenant_token text;
create unique index if not exists leads_tenant_token on leads (tenant_token) where tenant_token is not null;
alter table estate_agents add column if not exists notify_texts boolean not null default false;
alter table estate_agents add column if not exists notify_phone text;
alter table jobs add column if not exists agent_told_time text;
alter table jobs add column if not exists agent_told_report boolean not null default false;
do $$ begin
  if not exists (select 1 from cron_beats where name = 'agent_told_2026_12_17') then
    -- Everything already booked or reported counts as told, so ticking the box never texts the past.
    update jobs set agent_told_time = job_date::text || ' ' || coalesce(to_char(job_time, 'HH24:MI'), '') where date_set;
    update jobs set agent_told_report = true where report_ready_at is not null or survey_sent_at is not null;
    insert into cron_beats (name) values ('agent_told_2026_12_17');
  end if;
end $$;

-- An estate agent's own logo on their page (lib/agent-logo.js, the owner, 17 Dec 2026): their website, the logo
-- found there or uploaded (to approve), and the one approved for their page.
alter table estate_agents add column if not exists website text;
alter table estate_agents add column if not exists logo_found_path text;
alter table estate_agents add column if not exists logo_found_type text;
alter table estate_agents add column if not exists logo_path text;
alter table estate_agents add column if not exists logo_type text;
-- When the agent's logo was last looked for by itself, from their email's own domain (lib/agent-logo.js autoLogos).
alter table estate_agents add column if not exists logo_tried_at timestamptz;

-- The Postponed column on Scheduling (the owner, 18 Dec 2026: postponed customers sat in Waiting for time
-- with the ones being booked). Postponed is postponed_at; the column is sched_stage 'postponed', kept in step
-- here so neither can say one thing and the other another. The check-in date is its own (postpone_check_on,
-- null: wait for them to get in touch), so a filed email or a follow-up never brings the card back early.
alter table jobs add column if not exists postpone_check_on date;
-- Why it was put off, in a few words (the card in the Postponed column shows it).
alter table jobs add column if not exists postpone_reason text;
create or replace function jobs_postpone_clear() returns trigger language plpgsql as $$
begin
  -- Booked again, any way a date is set: no longer postponed.
  if new.date_set and not coalesce(old.date_set, false) then
    new.postponed_at := null; new.postpone_check_on := null;
    if new.sched_stage = 'postponed' then new.sched_stage := 'waiting'; end if;
  end if;
  -- Moved out of the Postponed column (Waiting for time, Contacted, Gone cold): no longer postponed.
  if coalesce(old.sched_stage, '') = 'postponed' and coalesce(new.sched_stage, '') <> 'postponed' then
    new.postponed_at := null; new.postpone_check_on := null;
  end if;
  -- Postponed and off the diary: always in the Postponed column.
  if new.postponed_at is not null and not coalesce(new.date_set, false) then new.sched_stage := 'postponed'; end if;
  return new;
end $$;
drop trigger if exists jobs_postpone_clear on jobs;
create trigger jobs_postpone_clear before update of date_set, sched_stage, postponed_at on jobs for each row execute function jobs_postpone_clear();

-- Once: every survey already postponed into the column, with its check-in kept apart (none where the card
-- says not to chase, as Mina's does), and a deposit tick a card refund took back taken off (Joe, 18 Dec 2026:
-- refunded in full, still read as paid). From now on lib/postponed.js untickRefunded does that at the refund.
do $$ begin
  if not exists (select 1 from cron_beats where name = 'postponed_column_2026_12_18') then
    update jobs set sched_stage = 'postponed',
        postpone_check_on = case
          when coalesce(note, '') ~* '(do not|don''t|dont|no need to) chase|wait for [a-z]+ to (get in touch|contact us|come back)' then null
          when next_contact_why like 'Postponed%' then next_contact_on
          else (postponed_at at time zone 'Europe/London')::date + 28 end
      where postponed_at is not null and not date_set and status = 'booked';
    update jobs set next_contact_on = postpone_check_on,
        next_contact_why = case when postpone_check_on is null then null else 'Postponed: check in with them' end
      where sched_stage = 'postponed' and postponed_at is not null;
    with m as (
      select j.id, greatest(
          coalesce((select sum(p.amount_pence) from job_payments p where p.job_id = j.id and p.label <> 'refund'), 0)
            + coalesce((select sum(b.amount_pence) from bank_transactions b where b.job_id = j.id and b.amount_pence > 0), 0),
          coalesce(j.tick_deposit_pence, ceil(j.survey_price_pence / 2.0)))
        - coalesce((select -sum(p.amount_pence) from job_payments p where p.job_id = j.id and p.label = 'refund'), 0) as held,
        coalesce(j.tick_deposit_pence, ceil(j.survey_price_pence / 2.0)) as deposit
      from jobs j where j.site in ('dampscan', 'ati-london') and j.status = 'booked' and j.deposit_paid_at is not null and j.paid_at is null
        and exists (select 1 from job_payments p where p.job_id = j.id and p.label = 'refund'))
    update jobs j set deposit_paid_at = null, tick_deposit_pence = null,
        sched_log = coalesce(j.sched_log, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', now(), 'by', 'Owners', 'how', 'note',
          'note', 'Deposit no longer ticked: refunded to their card, nothing held.'))
      from m where m.id = j.id and m.held < m.deposit;
    insert into cron_beats (name) values ('postponed_column_2026_12_18');
  end if;
end $$;

-- AI assistants as their own channel (the owner, 19 Dec 2026, lib/attribution.js): past visits from
-- ChatGPT and the like read as "Another website", Gemini as Google search. Read once more; a click id
-- (an ad) or an email link stays as it was.
do $$
begin
  if not exists (select 1 from cron_beats where name = 'ai_channel_2026_12_19') then
    update events set channel = 'ai'
     where channel in ('referral', 'organic', 'social', 'direct')
       and (coalesce(utm->>'utm_source', '') ~* '(^|[./])(chatgpt|openai|perplexity|claude|deepseek|grok|phind|copilot)([./]|$)|gemini\.google|bard\.google|meta\.ai|mistral\.ai'
         or regexp_replace(lower(split_part(split_part(coalesce(referrer, ''), '//', 2), '/', 1)), '^www\.', '')
              ~ '(^|\.)(chatgpt|openai|perplexity|claude|deepseek|grok|phind|copilot)(\.|$)|(^|\.)(gemini|bard)\.google\.|(^|\.)meta\.ai$|(^|\.)mistral\.ai$'
         or coalesce(landing_page, '') ~* '[?&]googsrc=ai');
    insert into cron_beats (name) values ('ai_channel_2026_12_19');
  end if;
end $$;

-- Each survey company's own split (the owner, 20 Dec 2026: BH Damp Survey, Scott and Tom, half each, after
-- 20% tax and the surveyor's fee; Ben is not in it). Set on every one of its surveys however it is made, from
-- this table, which holds what SURVEY_BUSINESSES says in lib/survey-brands.js (test/survey-brands.test.js
-- checks they agree). A new company is a row here (npm run new-company writes it).
create table if not exists company_splits (
  site     text primary key,
  shares   jsonb not null,
  tax_bp   integer not null,
  lead_bp  integer not null default 0
);
insert into company_splits (site, shares, tax_bp, lead_bp) values ('bh', '{"scott": 5000, "tom": 5000}', 2000, 0)
on conflict (site) do nothing;
create or replace function jobs_company_split() returns trigger language plpgsql as $$
declare
  c company_splits%rowtype;
begin
  select * into c from company_splits where site = new.site;
  if found then
    new.shares := c.shares;
    new.tax_bp := c.tax_bp;
    new.lead_bp := c.lead_bp;
  end if;
  return new;
end $$;
drop trigger if exists jobs_bh_split on jobs;
drop function if exists jobs_bh_split();
drop trigger if exists jobs_company_split on jobs;
create trigger jobs_company_split before insert on jobs for each row execute function jobs_company_split();

-- Whoever manages ATi manages BH too (Tom; the owners' code sees everything), once, so taking it away sticks.
do $$
begin
  if not exists (select 1 from cron_beats where name = 'bh_grants_2026_12_20') then
    insert into grants (person_id, business_slug, level)
      select person_id, 'bh', 'manage' from grants where business_slug = 'ati-london' and level = 'manage'
    on conflict do nothing;
    insert into cron_beats (name) values ('bh_grants_2026_12_20');
  end if;
end $$;

-- Surveyor applications from dampsurveyorjobs.co.uk (the owner, 20 Dec 2026), worked on BH Damp
-- Survey's Recruits page: New, Contacted, Interview, Trial, Hired or Not going ahead.
create table if not exists recruits (
  id            bigserial primary key,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  name          text not null,
  phone         text not null,
  email         text not null,
  district      text,
  region        text,
  quals         text[] not null default '{}',
  capacity      text,
  stage         text not null default 'new' check (stage in ('new', 'contacted', 'interview', 'trial', 'hired', 'closed')),
  closed_reason text,
  history       jsonb not null default '[]'::jsonb,
  ip_hash       text
);
create index if not exists recruits_stage_idx on recruits (stage, created_at desc);

-- BH Damp Survey's payouts through Stripe Connect (the owner, 20 Dec 2026, lib/payouts.js): each
-- person's own Stripe account (surveyors, Scott and Tom), and every amount sent on a BH survey once it
-- is paid in full, or left to pay by hand with why. Never edited: a failed send is a new row.
create table if not exists payout_accounts (
  person         text primary key,
  stripe_account text not null,
  ready          boolean not null default false,
  updated_at     timestamptz not null default now()
);
create table if not exists payout_transfers (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  job_id      bigint not null references jobs (id) on delete cascade,
  person      text not null,
  pence       integer not null check (pence > 0),
  source      text,
  transfer_id text,
  status      text not null check (status in ('sent', 'by_hand', 'failed')),
  why         text
);
-- A survey's payout is claimed once, so the card payment and the hourly run never both pay it (lib/payouts.js).
alter table jobs add column if not exists payout_claimed_at timestamptz;
update jobs set payout_claimed_at = coalesce(payout_claimed_at, now()) where payout_claimed_at is null and exists (select 1 from payout_transfers t where t.job_id = jobs.id);
-- A fee Stripe could not send, paid by hand and marked so on the Payouts tab (lib/payouts-view.js).
alter table payout_transfers add column if not exists paid_at timestamptz;
alter table payout_transfers add column if not exists paid_by text;
create unique index if not exists payout_transfers_sent_uq on payout_transfers (job_id, person, coalesce(source, '')) where status = 'sent';
create index if not exists payout_transfers_job_idx on payout_transfers (job_id);

-- The staff card (the owner, 21 Dec 2026: "create a staff card, similar to the client card, where we cover
-- everything on that staff member", lib/staff.js, lib/staff-card.js). Each person's surveyor key is who they
-- are on jobs.surveyor, hours, payouts and holds: set once, never changed by a rename, and never shared, so
-- a second Tom gets his own ("tomb") before he can sign in. patches null means never set (the old rule in
-- lib/staff.js stands), an empty list means none. Only the home's district and place are shown; the full
-- postcode stays here for the drive from home. sessions_from ends every sign in made before a passcode reset.
alter table people add column if not exists surveyor_key text;
alter table people add column if not exists patches text[];
alter table people add column if not exists home_postcode text;
alter table people add column if not exists home_area text;
alter table people add column if not exists home_lat double precision;
alter table people add column if not exists home_lon double precision;
alter table people add column if not exists phone text;
alter table people add column if not exists email text;
alter table people add column if not exists history jsonb not null default '[]'::jsonb;
alter table people add column if not exists sessions_from timestamptz;
create unique index if not exists people_surveyor_key_uq on people (surveyor_key) where surveyor_key is not null;
-- Everyone already here takes their first name as their key, the oldest first where two share one.
do $$
declare p record;
begin
  for p in select id, lower(split_part(trim(name), ' ', 1)) as k from people where surveyor_key is null order by id loop
    if p.k ~ '^[a-z][a-z-]{1,30}$' and not exists (select 1 from people where surveyor_key = p.k) then
      update people set surveyor_key = p.k where id = p.id;
    end if;
  end loop;
end $$;
-- Anyone added another way (the command line) takes their first name too, when nobody holds it.
create or replace function people_surveyor_key() returns trigger language plpgsql as $$
declare k text := lower(split_part(trim(new.name), ' ', 1));
begin
  if new.surveyor_key is null and k ~ '^[a-z][a-z-]{1,30}$' and not exists (select 1 from people where surveyor_key = k) then
    new.surveyor_key := k;
  end if;
  return new;
end $$;
drop trigger if exists people_surveyor_key on people;
create trigger people_surveyor_key before insert on people for each row execute function people_surveyor_key();
-- Who covers where and where each surveyor starts the day, from what lib/patches.js and lib/homes.js held,
-- once (cron_beats marks it, so a patch or home changed on the card is never put back by a merge).
do $$
begin
  if not exists (select 1 from cron_beats where name = 'staff_card_seed_2026_12_21') then
    update people set patches = array['london'], home_postcode = coalesce(home_postcode, 'SE18'), home_area = coalesce(home_area, 'Shooter''s Hill'),
        home_lat = coalesce(home_lat, 51.4685), home_lon = coalesce(home_lon, 0.0730) where surveyor_key = 'tom' and patches is null;
    update people set patches = array['kent'], home_postcode = coalesce(home_postcode, 'ME19'), home_area = coalesce(home_area, 'West Malling'),
        home_lat = coalesce(home_lat, 51.2937), home_lon = coalesce(home_lon, 0.4104) where surveyor_key in ('ben', 'ronnie') and patches is null;
    insert into cron_beats (name) values ('staff_card_seed_2026_12_21');
  end if;
end $$;
-- An applicant given a login is linked to the person it made (the staff card opens from either).
alter table recruits add column if not exists person_id bigint references people (id) on delete set null;

-- Dot's requests (the owner, 21 Dec 2026: Dot runs the show and asks for whatever more it needs): what the
-- assistant asked for with ask_for_more, kept for the owners' answer and for it to read back (lib/mcp/dot-tools.js).
create table if not exists dot_requests (
  id           bigserial primary key,
  created_at   timestamptz not null default now(),
  asked_by     text,
  kind         text not null default 'tool',
  what         text not null,
  why          text,
  example      text,
  urgency      text not null default 'this week',
  status       text not null default 'asked' check (status in ('asked', 'building', 'done', 'declined')),
  answer       text,
  answered_at  timestamptz,
  answered_by  text,
  todo_id      bigint
);
create index if not exists dot_requests_open_idx on dot_requests (status, created_at desc);

-- The brain (the owner, 21 Dec 2026): the owners' plans kept here, never in the public code, read by every
-- assistant on the connector; the owners' assistants rewrite them, each change kept (lib/mcp/brain-docs-tools.js).
create table if not exists brain_docs (
  slug        text primary key,
  title       text not null,
  audience    text not null default 'owners' check (audience in ('owners', 'everyone')),
  body        text not null,
  version     integer not null default 1,
  updated_at  timestamptz not null default now(),
  updated_by  text
);
create table if not exists brain_doc_versions (
  id        bigserial primary key,
  slug      text not null,
  version   integer not null,
  title     text,
  audience  text,
  body      text not null,
  saved_at  timestamptz not null default now(),
  saved_by  text
);
create index if not exists brain_doc_versions_slug_idx on brain_doc_versions (slug, version desc);
create table if not exists brain_seen (
  reader   text not null,
  slug     text not null,
  version  integer not null,
  seen_at  timestamptz not null default now(),
  primary key (reader, slug)
);

-- The team space (the owner, 21 Dec 2026): one board for Scott, Tom, each Dot and Claude Code, and the outreach
-- record every Dot keeps while it contacts businesses from its own mailboxes, so an opt-out holds everywhere
-- (lib/mcp/team-space-tools.js). Business contacts only; never a customer.
create table if not exists team_board (
  id          bigserial primary key,
  created_at  timestamptz not null default now(),
  from_name   text,
  to_name     text not null default 'all',
  topic       text,
  message     text not null,
  status      text not null default 'open' check (status in ('open', 'picked up', 'done')),
  picked_by   text,
  note        text,
  updated_at  timestamptz not null default now()
);
create index if not exists team_board_open_idx on team_board (status, created_at desc);
create table if not exists outreach_contacts (
  email            text primary key,
  name             text,
  organisation     text,
  kind             text,
  town             text,
  site             text,
  opted_out        boolean not null default false,
  opted_out_at     timestamptz,
  notes            text,
  first_contacted  timestamptz,
  last_contacted   timestamptz,
  contacts         integer not null default 0
);
create table if not exists outreach_events (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  email      text not null,
  direction  text not null check (direction in ('sent', 'received', 'note')),
  site       text,
  subject    text,
  outcome    text,
  by_name    text
);
create index if not exists outreach_events_email_idx on outreach_events (email, at desc);
create table if not exists outreach_domains (
  domain   text primary key,
  at       timestamptz not null default now(),
  by_name  text
);
-- Each assistant's own name (Scott's Dot, Tom's Dot), set by name_me, so two on one login are told apart.
alter table mcp_clients add column if not exists agent_name text;

-- Vetting before a surveyor is offered (Dot's W3, the owner, 21 Dec 2026: Dot vets surveyors): each check with
-- when it was done, when it runs out and where the evidence is kept (a reference, never a file here). The
-- latest of each kind counts. Only people marked vetting_required are gated: everyone hired from now on.
alter table people add column if not exists vetting_required boolean not null default false;
create table if not exists surveyor_checks (
  id bigserial primary key,
  person_key text not null,
  kind text not null,
  done_on date not null,
  expires_on date,
  reference text,
  note text,
  recorded_by text not null,
  created_at timestamptz not null default now()
);
create index if not exists surveyor_checks_key_idx on surveyor_checks (person_key, kind, created_at desc);

-- The outreach engine (Dot's W4 to W6, the owner, 21 Dec 2026: "Dot will do the outreach at scale"): each mailbox
-- Dot sends from, warmed up and capped, paused by itself when too much bounces; each contact's place in a short
-- sequence (three touches at most); a reply's outcome from a fixed list with fixed consequences; and a yes becoming
-- a partner with their own booking link (lib/outreach.js, lib/mcp/outreach-tools.js, lib/mcp/partner-tools.js).
create table if not exists outreach_mailboxes (
  address       text primary key,
  site          text not null,
  started_on    date not null default (now() at time zone 'Europe/London')::date,
  daily_cap     integer not null default 40 check (daily_cap between 1 and 200),
  paused        boolean not null default false,
  paused_reason text,
  paused_at     timestamptz,
  added_by      text
);
alter table outreach_contacts add column if not exists status text not null default 'contacted';
alter table outreach_contacts add column if not exists touches integer not null default 0;
alter table outreach_contacts add column if not exists next_touch_on date;
alter table outreach_contacts add column if not exists mailbox text;
alter table outreach_contacts add column if not exists source text;
alter table outreach_contacts add column if not exists basis text;
alter table outreach_contacts add column if not exists partner_agent_id bigint references estate_agents (id) on delete set null;
alter table outreach_contacts add column if not exists added_at timestamptz not null default now();
alter table outreach_events add column if not exists mailbox text;
create index if not exists outreach_contacts_due_idx on outreach_contacts (site, status, next_touch_on);
create index if not exists outreach_events_mailbox_idx on outreach_events (mailbox, at desc);
-- Dot's limits and its pause switch (the owner, 21 Dec 2026: estate agent outreach two a day; customer enquiries
-- never limited, answered as they come). One row per setting, set by the owners only.
create table if not exists dot_controls (
  key        text primary key,
  value      jsonb not null,
  set_by     text,
  updated_at timestamptz not null default now()
);
insert into dot_controls (key, value, set_by) values
  ('caps', '{"agents": 2, "surveyors": 10, "other": 5, "buyers": 0}'::jsonb, 'The owners, 21 Dec 2026'),
  ('paused', '{"on": false}'::jsonb, 'The owners, 21 Dec 2026')
on conflict (key) do nothing;
-- Experiments on outreach only (the owner, 21 Dec 2026: never on customer enquiries): agents and surveyors.
create table if not exists outreach_experiments (
  id          bigserial primary key,
  name        text not null,
  audience    text not null check (audience in ('agents', 'surveyors')),
  hypothesis  text,
  variants    text[] not null,
  started_at  timestamptz not null default now(),
  ended_at    timestamptz,
  winner      text,
  learned     text,
  by_name     text
);
alter table outreach_events add column if not exists experiment_id bigint references outreach_experiments (id) on delete set null;
alter table outreach_events add column if not exists variant text;
alter table outreach_events add column if not exists kind text;
alter table outreach_events add column if not exists town text;

-- Reviews for Dot (the owner, 21 Dec 2026): every paid and reported customer asked once, the same words for everyone
-- (never only the happy ones), and every Google review answered, each reply kept.
alter table jobs add column if not exists review_asked_at timestamptz;
create table if not exists review_replies (
  site       text not null,
  author     text not null,
  posted_at  text not null,
  stars      integer,
  review     text,
  reply      text not null,
  by_name    text,
  replied_at timestamptz not null default now(),
  primary key (site, author, posted_at)
);
-- Dot asking customers for reviews: off until the owners turn it on in Settings (the owner, 21 Dec 2026: Tom's
-- assistant asks for them today, and a customer must never be asked by both).
insert into dot_controls (key, value, set_by) values ('review_asks', '{"on": false}'::jsonb, 'The owners, 21 Dec 2026') on conflict (key) do nothing;

-- A visit moved to a time still to come is Booked again (the owner, 24 Dec 2026: Tarnue was moved to Sunday after
-- his visit time had passed, and his page still said surveyed). lib/auto-surveyed.js marks a survey done by the
-- clock alone, so the clock must be able to take it back: any way the day or time changes (card, calendar, ChatGPT,
-- their page), never one with a report. What belonged to the old visit goes too, so On my way, the late report and
-- the unpaid alerts work for the new one. Verge and CoolRight finish a job by hand, so theirs is left alone.
create or replace function jobs_visit_again() returns trigger language plpgsql as $$
declare ends timestamptz;
begin
  if new.site in ('roofing', 'ac') or new.job_date is null or not coalesce(new.date_set, false)
     or (new.job_date is not distinct from old.job_date and new.job_time is not distinct from old.job_time) then return new; end if;
  -- The same end of visit as SURVEY_END in lib/surveys.js.
  ends := case when new.job_time is not null then ((new.job_date + new.job_time) at time zone 'Europe/London')
      + make_interval(mins => coalesce((select r.duration_min from job_rates r where r.key = new.survey_type), 60) + coalesce(new.extra_minutes, 0))
    else ((new.job_date + 1)::timestamp at time zone 'Europe/London') end;
  if ends <= now() then return new; end if;
  new.on_way_at := null; new.report_late_alerted_at := null; new.unpaid_alerted_at := null;
  -- Marked done in the same edit is a person's word: only one already done goes back.
  if old.status = 'completed' and new.status = 'completed' and new.report_path is null and new.survey_sent_at is null and new.report_ready_at is null then
    new.status := 'booked';
  end if;
  return new;
end $$;
drop trigger if exists jobs_visit_again_trg on jobs;
create trigger jobs_visit_again_trg before update of job_date, job_time on jobs for each row execute function jobs_visit_again();
-- Any already caught out by it: done, with no report, on a day still to come.
update jobs set status = 'booked' where status = 'completed' and site not in ('roofing', 'ac') and date_set
  and job_date > (now() at time zone 'Europe/London')::date and report_path is null and survey_sent_at is null and report_ready_at is null;
-- An alert spent on a visit since moved is ready again for the new one (the owner, 24 Dec 2026).
update jobs set report_late_alerted_at = null, unpaid_alerted_at = null
 where (report_late_alerted_at is not null or unpaid_alerted_at is not null) and status = 'booked' and site not in ('roofing', 'ac') and date_set
   and job_date > (now() at time zone 'Europe/London')::date and report_path is null and survey_sent_at is null and report_ready_at is null;

-- The money board (lib/money-board.js, the owner, 24 Dec 2026): one row. The Tide balance an owner
-- typed in and when, the Stripe payouts already in it, the wall screen's own link (its hash only) and the switches.
create table if not exists money_board (
  id           integer primary key default 1 check (id = 1),
  tide_pence   bigint,
  tide_at      timestamptz,
  tide_by      text,
  tide_payouts jsonb not null default '[]'::jsonb,
  link_hash    text,
  link_at      timestamptz,
  link_seen_at timestamptz,
  options      jsonb not null default '{}'::jsonb
);
insert into money_board (id) values (1) on conflict (id) do nothing;

-- The free check was dropped the day it was built (the owner, 28 Dec 2026): its table goes, once it is certain nobody
-- sent anything. In its place an agent can upload the buyer's pre-purchase survey (lib/agent-surveys.js), kept with
-- the customer's own files; agent_surveys counts what came from the agent's page.
do $$ begin
  if to_regclass('agent_checks') is not null then
    if not exists (select 1 from agent_checks) then drop table agent_checks; end if;
  end if;
end $$;
alter table leads add column if not exists agent_surveys int not null default 0;
alter table jobs add column if not exists agent_surveys int not null default 0;

-- Outreach, put right (the owner, 28 Dec 2026): when Tom should ring next, and what kind of business it is (a
-- sole trader or partnership is a person in law: never emailed unless they agreed).
alter table outreach_contacts add column if not exists call_on date;
alter table outreach_contacts add column if not exists business_type text;
alter table outreach_contacts add column if not exists agreed boolean not null default false;

-- Outreach on the Agents page (lib/outreach-board.js, the owner, 28 Dec 2026): who to ring today at a glance, every
-- email with its words, and every call with what happened. tps: checked against the Telephone Preference Service
-- lists before a cold call ('listed' is never rung). ring_on and ring_state are for agents we already work with.
alter table outreach_contacts add column if not exists phone text;
alter table outreach_contacts add column if not exists role text;
alter table outreach_contacts add column if not exists line text;
alter table outreach_contacts add column if not exists tps text check (tps in ('clear', 'listed'));
alter table outreach_events add column if not exists body text;
create table if not exists outreach_calls (
  id       bigserial primary key,
  at       timestamptz not null default now(),
  site     text,
  email    text,
  agent_id bigint references estate_agents (id) on delete cascade,
  outcome  text not null check (outcome in ('no_answer', 'spoke', 'call_back', 'yes', 'not_now', 'stop')),
  note     text,
  by_name  text
);
create index if not exists outreach_calls_email_idx on outreach_calls (email, at desc);
create index if not exists outreach_calls_agent_idx on outreach_calls (agent_id, at desc);
alter table estate_agents add column if not exists ring_on date;
alter table estate_agents add column if not exists ring_state text check (ring_state in ('later', 'partner', 'stop'));

-- Who sees the report (lib/agent-share.js, the owner, 28 Dec 2026): an estate agent who instructs and pays us does;
-- one who only put us in touch does once the customer says yes on their page. agent_share is {agent id: true or false}.
-- Reports an agent could already open when this came in stay open to them.
alter table leads add column if not exists agent_instructs boolean;
alter table jobs add column if not exists agent_instructs boolean;
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = current_schema() and table_name = 'jobs' and column_name = 'agent_share') then
    alter table jobs add column agent_share jsonb;
    update jobs j set agent_share = x.ids from (
      select k.id, jsonb_object_agg(a.id::text, true) as ids from jobs k left join leads l on l.id = k.lead_id
        join estate_agents a on a.id in (k.estate_agent_id, l.estate_agent_id, l.referred_by)
       where (k.survey_sent_at is not null or k.report_ready_at is not null) and k.paid_at is not null group by k.id) x where x.id = j.id;
  end if;
end $$;

-- Who has each customer (lib/claims.js, the owner, 29 Dec 2026: two Dots, Scott and Tom, and nobody contacted twice).
-- One live row per customer (key: the enquiry they came from, else the job; or a to-do about no customer), so the
-- first to claim gets it, however close together. It runs out by itself (until). side is whose assistant it is.
create table if not exists claims (
  key         text primary key,
  site        text,
  lead_id     bigint,
  job_id      bigint,
  todo_id     bigint,
  holder      text not null,
  side        text,
  by_name     text not null,
  is_person   boolean not null default false,
  what        text,
  claimed_at  timestamptz not null default now(),
  until       timestamptz not null
);
create index if not exists claims_until_idx on claims (until);

-- The leaderboard (lib/leaderboard.js, the owner, 29 Dec 2026): every customer a person took ("I've got this"), and the
-- survey it became. won_job_id is set once, so a survey counts for one person in one month however often it moves.
-- month_winners keeps each finished month as it ended.
create table if not exists claim_log (
  id          bigserial primary key,
  key         text not null,
  site        text not null,
  lead_id     bigint,
  job_id      bigint,
  person      text not null,
  taken_at    timestamptz not null default now(),
  let_go_at   timestamptz,
  won_job_id  bigint,
  won_at      timestamptz
);
create unique index if not exists claim_log_won_idx on claim_log (won_job_id) where won_job_id is not null;
create index if not exists claim_log_key_idx on claim_log (key, taken_at desc);
create table if not exists month_winners (
  month      text primary key,
  winner     text,
  scores     jsonb not null,
  closed_at  timestamptz not null default now(),
  told_at    timestamptz
);

-- Replies to customers, each fact checked before it may go (lib/replies.js, the owner, 30 Dec 2026). practice: an old
-- email answered again for the owners to mark, never sent. live: waiting for an owner, or clear to go. The switch and
-- the kinds of fact put back to asking after a mistake are dot_controls 'replies'.
create table if not exists checked_replies (
  id           bigserial primary key,
  site         text not null,
  job_id       bigint references jobs (id) on delete cascade,
  lead_id      bigint references leads (id) on delete cascade,
  live         boolean not null default false,
  message_id   text,
  to_email     text not null,
  subject      text not null default '',
  words        text not null,
  first_words  text,
  their_words  text not null default '',
  questions    jsonb not null default '[]',
  we_sent      text,
  verdict      text not null,
  checks       jsonb not null default '[]',
  kinds        text[] not null default '{}',
  status       text not null check (status in ('practice', 'waiting', 'approved', 'going', 'sent', 'back', 'dropped')),
  mark         text check (mark in ('right', 'wrong')),
  mark_kinds   text[] not null default '{}',
  mark_note    text,
  by_name      text,
  decided_by   text,
  decided_at   timestamptz,
  going_at     timestamptz,
  sent_at      timestamptz,
  created_at   timestamptz not null default now()
);
create unique index if not exists checked_replies_message_idx on checked_replies (message_id) where live and message_id is not null and status in ('waiting', 'approved', 'going', 'sent');
-- The card as it was when the reply was checked: a change before it goes sends it back (the owner, 31 Dec 2026).
alter table checked_replies add column if not exists stamp json;
-- What they sent, whether it was opened and what it showed (lib/reply-evidence.js); and the first try, on one practised
-- again after a Not right (the owner, 31 Dec 2026).
alter table checked_replies add column if not exists evidence jsonb;
alter table checked_replies add column if not exists first_try bigint references checked_replies (id) on delete cascade;
create index if not exists checked_replies_open_idx on checked_replies (status, created_at);
insert into dot_controls (key, value, set_by) values ('replies', '{"live": false, "asking": {}}'::jsonb, 'The owners, 30 Dec 2026') on conflict (key) do nothing;

-- A board post for Claude Code starts a run by itself (lib/wake-claude.js, the owner, 30 Dec 2026). What was on the
-- board before this came in never does.
alter table team_board add column if not exists woken_at timestamptz;
alter table team_board add column if not exists wake_tries integer not null default 0;
alter table team_board add column if not exists wake_state text not null default 'before';
alter table team_board alter column wake_state set default 'waiting';

-- Each connector tool's form as last seen (lib/mcp/any-tools.js, the owner, 30 Dec 2026), so my_setup can name what is
-- new or changed and an assistant can use it without the connector being refreshed.
create table if not exists tool_forms (
  name  text primary key,
  form  text not null,
  at    timestamptz not null default now()
);

-- The SEO tool (lib/seo.js, lib/seo-changes.js, the owner, 30 Dec 2026): what Google said of each site, once a day;
-- whether it lists each page; and every change proposed, said yes to, made and measured four weeks on.
create table if not exists seo_sites (
  site   text primary key,
  at     timestamptz,
  data   jsonb not null default '{}',
  error  text
);
create table if not exists seo_pages (
  site        text not null,
  path        text not null,
  listed      boolean,
  state       text,
  copy_of     text,
  read_at     timestamptz,
  checked_at  timestamptz,
  primary key (site, path)
);
create table if not exists seo_changes (
  id          bigserial primary key,
  site        text not null,
  path        text not null,
  title       text not null,
  what        text not null,
  why         text not null,
  new_page    boolean not null default false,
  status      text not null default 'proposed' check (status in ('proposed', 'approved', 'declined', 'live', 'kept', 'undo', 'undone')),
  by_name     text,
  decided_by  text,
  decided_at  timestamptz,
  live_on     date,
  result      jsonb,
  measured_at timestamptz,
  created_at  timestamptz not null default now()
);
create unique index if not exists seo_changes_open_idx on seo_changes (site, path) where status in ('proposed', 'approved', 'live', 'undo');

-- One inbox list and failed changes that close themselves (the owner, 31 Dec 2026: lib/inbox-list.js, lib/failed-changes.js).
create table if not exists run_log (
  id    bigserial primary key,
  run   text not null,
  at    timestamptz not null default now(),
  ok    boolean not null default true,
  said  text
);
create index if not exists run_log_at_idx on run_log (at desc);
-- "Standing orders" is now the Run sheet's rules for Charvis and Jarvis; the old name still opens it (lib/mcp/brain-docs-tools.js).
update brain_docs set slug = 'run-sheet', title = 'Run sheet: the rules for Charvis and Jarvis' where slug = 'standing-orders' and not exists (select 1 from brain_docs where slug = 'run-sheet');
update brain_doc_versions set slug = 'run-sheet' where slug = 'standing-orders';
create table if not exists inbox_waiting (
  id        bigserial primary key,
  key       text not null,
  who       text not null,
  ref       text,
  asks      text,
  next      text,
  chased    boolean not null default false,
  since     timestamptz,
  first_at  timestamptz not null default now(),
  seen_at   timestamptz not null default now(),
  done_at   timestamptz,
  done_why  text
);
create unique index if not exists inbox_waiting_open_idx on inbox_waiting (key) where done_at is null;
alter table todos add column if not exists tried jsonb;
-- For Scott and Tom (the owner, 31 Dec 2026): decisions only the two of them can make, with what they agreed (lib/decisions.js).
create table if not exists owner_decisions (
  id         bigserial primary key,
  what       text not null,
  why        text,
  added_by   text not null,
  added_at   timestamptz not null default now(),
  agreed_at  timestamptz,
  agreed_by  text,
  agreed     text
);
create unique index if not exists owner_decisions_open_idx on owner_decisions (lower(what)) where agreed_at is null;
-- How they say they found us, asked once after booking or said by whoever added them (lib/found-us.js, 1 Jan 2027).
alter table leads add column if not exists found_us text;
alter table jobs add column if not exists found_us text;
-- A link shared on Facebook carries fbclid and was counted as an ad; only what says it was paid for is one.
update events set channel = 'social' where channel = 'paid' and utm ? 'fbclid' and not (utm ?| array['gclid', 'gbraid', 'wbraid'])
  and coalesce(utm->>'utm_medium', '') !~* '(cpc|ppc|paid|cpm|cpv|display|retargeting)';
-- Checks: what Atlas, a Dot or Claude found wrong or could be better, the other side, and the owners' answer (lib/audits.js, 1 Jan 2027).
create table if not exists audit_checks (
  id          bigserial primary key,
  by_name     text not null,
  kind        text not null check (kind in ('wrong', 'better', 'fine')),
  about       text not null,
  what        text not null,
  evidence    text not null,
  suggest     text,
  side        text,
  side_by     text,
  status      text not null default 'open' check (status in ('open', 'yes', 'no', 'done', 'fine')),
  answer      text,
  answered_by text,
  answered_at timestamptz,
  created_at  timestamptz not null default now()
);
create unique index if not exists audit_checks_open_idx on audit_checks (lower(what)) where status in ('open', 'yes');
-- Whose assistant each connection is (lib/assistant-signins.js, the owner, 31 Dec 2026: "A name is never proof"). One row
-- per sign in, not per app: it keeps the name that assistant gave itself and the owner who said "This is mine", through
-- every renewal of the token. owner_side is as claims.side: 'owners' (the shared code, Scott) or 'p7' (that person).
create table if not exists mcp_signins (
  id           text primary key default 'con_' || replace(gen_random_uuid()::text, '-', ''),
  client_id    text not null references mcp_clients (id) on delete cascade,
  person_id    bigint references people (id) on delete cascade,
  shared       boolean not null default false,
  agent_name   text,
  owner_side   text check (owner_side ~ '^(owners|p[0-9]+)$'),
  approved_at  timestamptz,
  approved_by  text,
  code_hash    text,
  code_until   timestamptz,
  code_tries   int not null default 0,
  created_at   timestamptz not null default now(),
  ended_at     timestamptz,
  ended_by     text
);
alter table mcp_tokens add column if not exists signin_id text references mcp_signins (id) on delete cascade;
create index if not exists mcp_tokens_signin_idx on mcp_tokens (signin_id);
-- Tokens from before sign ins were kept: each live refresh token is one sign in, with the access token made beside it.
-- The only one on its registration keeps that registration's id and name, so its claims and what it has read carry on;
-- with more than one, nobody can say whose the name was, so each names itself again. Never an owner: only an owner
-- gives that. Also run by the code, for a token the last version gave out while this one was going live.
create or replace function adopt_mcp_signins() returns void language plpgsql as $fn$
declare t record; old mcp_signins%rowtype; s text;
begin
  if not exists (select 1 from mcp_tokens where signin_id is null and kind = 'refresh' and revoked_at is null and expires_at > now()) then return; end if;
  perform pg_advisory_xact_lock(hashtext('adopt_mcp_signins'));
  for t in select client_id, person_id, shared, created_at from mcp_tokens
            where signin_id is null and kind = 'refresh' and revoked_at is null and expires_at > now() order by created_at loop
    s := null;
    if (select count(*) from mcp_tokens where client_id = t.client_id and kind = 'refresh' and revoked_at is null and expires_at > now()) > 1 then
      insert into mcp_signins (client_id, person_id, shared, created_at) values (t.client_id, t.person_id, t.shared, t.created_at) returning id into s;
    else
      select * into old from mcp_signins where id = t.client_id;
      if not found then
        insert into mcp_signins (id, client_id, person_id, shared, agent_name, created_at)
          select c.id, c.id, t.person_id, t.shared, c.agent_name, t.created_at from mcp_clients c where c.id = t.client_id returning id into s;
      elsif old.ended_at is null and old.owner_side is null and old.shared = t.shared and old.person_id is not distinct from t.person_id then
        s := old.id;
      end if;
    end if;
    update mcp_tokens set signin_id = s where s is not null and signin_id is null and client_id = t.client_id and shared = t.shared
       and person_id is not distinct from t.person_id and created_at = t.created_at;
  end loop;
end $fn$;
select adopt_mcp_signins();
-- The history names the assistant and whose it is (lib/audit.js).
alter table audit add column if not exists actor_owner text;
-- One file per customer, read once (lib/customer-file.js, the owner, 31 Dec 2026). file_reads: each thing they sent and how
-- far it has been read. customer_facts: what it says, each with where; a fact replaced or put right is kept with who (gone_at).
create table if not exists file_reads (
  path       text primary key,
  lead_id    bigint references leads (id) on delete cascade,
  job_id     bigint references jobs (id) on delete cascade,
  name       text not null,
  state      text not null check (state in ('read', 'part', 'cannot', 'same', 'not_needed')),
  pages      int,
  read_to    int,
  note       text,
  postcode   text,
  dated      text,
  by_name    text,
  read_at    timestamptz not null default now()
);
create index if not exists file_reads_lead_idx on file_reads (lead_id);
create index if not exists file_reads_job_idx on file_reads (job_id);
create table if not exists customer_facts (
  id         bigserial primary key,
  lead_id    bigint references leads (id) on delete cascade,
  job_id     bigint references jobs (id) on delete cascade,
  part       text not null check (part in ('finding', 'home')),
  key        text not null,
  value      jsonb,
  unsure     boolean not null default false,
  status     text,
  what       text,
  place      text,
  hidden     boolean not null default false,
  low        boolean not null default false,
  source     text not null check (source in ('report', 'photo', 'email', 'form', 'call', 'person')),
  path       text,
  page       int,
  quote      text,
  checked    boolean not null default false,
  by_name    text,
  created_at timestamptz not null default now(),
  gone_at    timestamptz,
  gone_by    text
);
create index if not exists customer_facts_lead_idx on customer_facts (lead_id) where gone_at is null;
create index if not exists customer_facts_job_idx on customer_facts (job_id) where gone_at is null;
-- The practice replies from before files were read start again (the owner, 31 Dec 2026: "none of them were correct"): kept, with
-- their marks, but none counts and each email may be practised afresh (lib/replies.js).
update checked_replies set status = 'dropped' where not live and status = 'practice' and created_at < timestamptz '2026-12-31 20:00:00+00';
-- And those from before the price, the page and the answers were settled first (the owner, 2 Jan 2027, lib/reply-brief.js): kept, none counts.
update checked_replies set status = 'dropped' where not live and status = 'practice' and created_at < timestamptz '2027-01-02 02:45:00+00';
-- A fact a manager said was wrong stays gone when the file is read again (lib/known.js).
alter table customer_facts add column if not exists gone_by_person boolean not null default false;
-- A customer's own page before they book (/b/<token>, lib/book-page.js, the owner, 31 Dec 2026), and when it was opened.
alter table leads add column if not exists book_token text;
alter table leads add column if not exists book_opens int not null default 0;
alter table leads add column if not exists book_opened_at timestamptz;
create unique index if not exists leads_book_token on leads (book_token) where book_token is not null;
insert into lab_flags (key, enabled) values ('booking_page', true) on conflict (key) do nothing;

-- Assistants turned away at sign in (the owner, 1 Jan 2027: Grok Bot was refused and nothing said what it had asked,
-- lib/oauth-refused.js). The newest 50; the address it came from is hashed, and no code, secret or token is kept.
create table if not exists mcp_refused (
  id       bigserial primary key,
  at       timestamptz not null default now(),
  step     text not null,
  why      text not null,
  asked    jsonb not null default '{}'::jsonb,
  ip_hash  text
);
