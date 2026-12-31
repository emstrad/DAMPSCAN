/**
 * Runs one part of the tests (scripts/ci/shard.js), each file on a fresh copy of the database, so no file ever sees
 * what another left behind and the order never matters (31 Dec 2026: a test failed only when it followed another).
 *
 *   node scripts/ci/run.js 2 6      TEST_DATABASE_URL names the database with the schema in it, copied for each file
 */
import { spawnSync } from 'node:child_process';
import { shards, testFiles, times } from './shard.js';

const [n, of] = process.argv.slice(2).map(Number), url = new URL(process.env.TEST_DATABASE_URL || '');
if (!(n >= 1 && n <= of)) { console.error('Which part, of how many?'); process.exit(1); }
const from = url.pathname.slice(1), copy = `${from}_file`, admin = new URL(url); admin.pathname = '/postgres';
const sql = (...lines) => { const r = spawnSync('psql', [admin.href, '-qv', 'ON_ERROR_STOP=1', ...lines.flatMap((l) => ['-c', l])], { stdio: ['ignore', 'ignore', 'inherit'] }); if (r.status) { console.error('The database would not copy.'); process.exit(1); } };
const failed = [], own = new URL(url); own.pathname = `/${copy}`;
for (const f of shards(testFiles(), times(), of)[n - 1]) {
  sql(`drop database if exists "${copy}" with (force)`, `create database "${copy}" template "${from}"`);
  console.log(`\n# ${f}`);
  const r = spawnSync(process.execPath, ['--experimental-test-module-mocks', '--test', '--test-concurrency=1', `test/${f}`], { stdio: 'inherit', env: { ...process.env, TEST_DATABASE_URL: own.href } });
  if (r.status) failed.push(f);
}
sql(`drop database if exists "${copy}" with (force)`);
console.log(failed.length ? `\nFailed: ${failed.join(', ')}` : '\nEvery file passed.');
process.exit(failed.length ? 1 : 0);
