/**
 * Tests the real migration path.
 *
 * `npm run migrate` splits schema.sql into individual statements and sends them
 * one at a time, because the Neon HTTP driver runs one statement per round trip.
 * These tests exercise that exact split-and-apply sequence against Postgres, so
 * a schema change that only works as one big script cannot reach production.
 *
 * Everything runs inside a scratch schema, so it never touches the tables the
 * other tests use.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { splitStatements } from '../db/migrate.js';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL
  || 'postgresql://dampscan@127.0.0.1:55432/dampscan';

const SCRATCH = 'migrate_check';

let client;
let statements;

before(async () => {
  const schema = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
  statements = splitStatements(schema);

  client = new pg.Client({ connectionString: TEST_DATABASE_URL });
  await client.connect();
  await client.query(`drop schema if exists ${SCRATCH} cascade`);
  await client.query(`create schema ${SCRATCH}`);
  await client.query(`set search_path to ${SCRATCH}`);
});

after(async () => {
  if (!client) return;
  await client.query(`drop schema if exists ${SCRATCH} cascade`);
  await client.end();
});

test('schema.sql splits into individual, non-empty statements', () => {
  assert.ok(statements.length >= 13, `expected at least 13 statements, got ${statements.length}`);
  statements.forEach((statement, i) => {
    assert.ok(statement.trim().length > 0, `statement ${i} is empty`);
    assert.ok(!statement.trim().endsWith(';'), `statement ${i} still carries its terminator`);
    // A split that broke mid-statement would leave unbalanced parentheses.
    const open = (statement.match(/\(/g) || []).length;
    const close = (statement.match(/\)/g) || []).length;
    assert.equal(open, close, `statement ${i} has unbalanced parentheses, the split is wrong`);
  });
});

test('every statement applies individually, as the Neon driver sends them', async () => {
  for (const [i, statement] of statements.entries()) {
    try {
      await client.query(statement);
    } catch (err) {
      assert.fail(`statement ${i + 1} failed: ${err.message}\n${statement.slice(0, 200)}`);
    }
  }

  const { rows } = await client.query(
    `select table_name from information_schema.tables
      where table_schema = $1 order by table_name`,
    [SCRATCH]
  );
  assert.deepEqual(rows.map((r) => r.table_name), [
    'ac_units', 'action_snoozes', 'area_findings', 'audit', 'audit_checks', 'bank_feeds', 'bank_payers', 'bank_rules', 'bank_statements', 'bank_transactions', 'brain_asks', 'brain_doc_versions', 'brain_docs', 'brain_seen', 'businesses', 'catchups', 'check_runs', 'checked_replies', 'claim_log', 'claims', 'company_details', 'company_splits', 'competitor_checks', 'competitor_pages', 'cron_beats', 'customer_facts', 'customer_reports', 'customer_state', 'dot_controls', 'dot_requests', 'drive_times',
    'estate_agents', 'events', 'expenses', 'file_reads', 'grants', 'inbox_waiting', 'integration_keys', 'job_costs', 'job_messages', 'job_miles', 'job_owner_days', 'job_pay_moves', 'job_payments', 'job_photos', 'job_rates', 'job_ratings', 'job_settings', 'job_tasks', 'job_time', 'jobs', 'journal',
    'lab_flags', 'leads', 'mail_items', 'mail_seen', 'mcp_clients', 'mcp_codes', 'mcp_refused', 'mcp_signins', 'mcp_tokens', 'money_board', 'month_winners', 'notifications', 'outreach_calls', 'outreach_contacts', 'outreach_domains', 'outreach_events', 'outreach_experiments', 'outreach_mailboxes', 'owner_decisions', 'owner_notes', 'paid_out', 'pay_orders', 'payout_accounts', 'payout_transfers', 'payouts', 'people', 'playbook_notes', 'portal_events', 'postcode_geo', 'price_items', 'push_subscriptions', 'quote_lines', 'quote_templates', 'rate_hits', 'recruits', 'reply_drafts', 'review_replies', 'route_sent', 'run_log', 'seo_changes', 'seo_pages', 'seo_sites', 'service_contracts', 'site_errors', 'sms_outbox', 'sms_templates', 'staff_page_views', 'staff_users', 'stripe_issues', 'surveyor_checks', 'surveyor_day_set', 'surveyor_hours', 'surveyor_usual', 'team_board', 'todos', 'tool_forms', 'weather_cache'
  ]);
});

test('re-running every statement is idempotent', async () => {
  for (const [i, statement] of statements.entries()) {
    try {
      await client.query(statement);
    } catch (err) {
      assert.fail(`statement ${i + 1} is not idempotent: ${err.message}`);
    }
  }
});

test('the indexes the dashboard queries rely on all exist', async () => {
  const { rows } = await client.query(
    `select indexname from pg_indexes where schemaname = $1`, [SCRATCH]
  );
  const names = rows.map((r) => r.indexname);
  [
    'leads_session_stage_idx', 'leads_created_at_idx', 'leads_email_idx',
    'events_created_at_idx', 'events_type_idx', 'events_session_idx', 'events_channel_idx',
    'rate_hits_lookup_idx', 'rate_hits_created_at_idx'
  ].forEach((idx) => assert.ok(names.includes(idx), `missing index ${idx}`));
});

/* These arrived after the table did, so they are `alter table add column if not
   exists` rather than part of `create table`. A database created before that
   change is the normal case in production, and only the alter reaches it: this
   test is what catches a column added to the create block alone. */
test('the address and attachment columns exist and are optional', async () => {
  const { rows } = await client.query(
    `select column_name, is_nullable, data_type, column_default
       from information_schema.columns
      where table_schema = $1 and table_name = 'leads'`, [SCRATCH]
  );
  const columns = new Map(rows.map((r) => [r.column_name, r]));

  for (const name of ['address_line1', 'address_line2', 'town']) {
    assert.ok(columns.has(name), `missing column ${name}`);
    assert.equal(columns.get(name).is_nullable, 'YES', `${name} must be optional, a partial has no address`);
  }

  assert.ok(columns.has('files'), 'missing column files');
  assert.equal(columns.get('files').data_type, 'ARRAY');
  assert.equal(columns.get('files').is_nullable, 'NO', 'files is an array, so empty is {} and never null');
});

test('the payment columns on jobs exist and are optional timestamps', async () => {
  const { rows } = await client.query(
    `select column_name, is_nullable, data_type from information_schema.columns
      where table_schema = $1 and table_name = 'jobs'
        and column_name in ('deposit_paid_at', 'paid_at')`, [SCRATCH]
  );
  assert.equal(rows.length, 2, 'both columns exist');
  for (const r of rows) {
    assert.equal(r.is_nullable, 'YES', `${r.column_name}: unpaid is null, not false`);
    assert.equal(r.data_type, 'timestamp with time zone', `${r.column_name}: when, not whether`);
  }
});

test('a lead with no address and no files still inserts', async () => {
  const sid = '77777777-7777-4777-8777-777777777777';
  const { rows } = await client.query(
    `insert into leads (stage, first_name, email, postcode, session_id)
     values ('partial','A','a@b.co','SE1 2AB',$1)
     returning address_line1, files`, [sid]
  );
  assert.equal(rows[0].address_line1, null);
  assert.deepEqual(rows[0].files, []);
});

test('the unique index really does stop a duplicate (session_id, stage)', async () => {
  const sid = '99999999-9999-4999-8999-999999999999';
  const insert = `insert into leads (stage, first_name, email, postcode, session_id)
                  values ('partial','A','a@b.co','SE1 2AB', $1)`;
  await client.query(insert, [sid]);
  await assert.rejects(
    () => client.query(insert, [sid]),
    /duplicate key value violates unique constraint/,
    'a second partial for one session must be rejected, otherwise leads double-count'
  );
});

test('check constraints reject values the app would never send', async () => {
  await assert.rejects(
    () => client.query(
      `insert into leads (stage, first_name, email, postcode, session_id)
       values ('halfway','A','a@b.co','SE1 2AB','88888888-8888-4888-8888-888888888888')`
    ),
    /violates check constraint/,
    'stage is limited to partial and complete'
  );

  await assert.rejects(
    () => client.query(
      `insert into events (session_id, type) values ('88888888-8888-4888-8888-888888888888','exfiltrate')`
    ),
    /violates check constraint/,
    'event type is a closed set at the database level, not just in the handler'
  );

  await assert.rejects(
    () => client.query(
      `insert into staff_users (email, password_hash, role) values ('a@b.co','x','superuser')`
    ),
    /violates check constraint/,
    'role is limited to staff and admin'
  );
});

/* This one is deterministic all day, which the bug it guards was not. A job
   saved with no date only lands on the wrong day for the hour before midnight
   in British Summer Time, so a test that inserted a row and compared dates
   would pass twenty-three hours out of twenty-four and quietly stop meaning
   anything. Reading the column default instead holds whatever the clock says. */
test('a job with no date takes the day it is in London, not on the server', async () => {
  const { rows } = await client.query(
    `select column_default from information_schema.columns
      where table_name = 'jobs' and column_name = 'job_date'`
  );
  assert.match(
    rows[0].column_default,
    /Europe\/London/,
    'current_date is the server day, which London has already left late on a summer evening'
  );
});
