/**
 * The tests split into parts that run side by side in CI (the owner, 31 Dec 2026: "can we make it quicker?").
 *
 *   node scripts/ci/shard.js 2 6    prints the files of part 2 of 6
 *
 * Shared out by how long each took when last timed (times.json, seconds), longest first, each to the lightest part. A
 * file not timed yet counts as three seconds. The timings only even the parts out: every test file on disk is always
 * in exactly one part, whatever they say.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../../', import.meta.url);
export function shards(files, times, of) {
  const parts = Array.from({ length: of }, () => ({ files: [], secs: 0 })), secs = (f) => times[f] ?? 3;
  for (const f of [...files].sort((a, b) => secs(b) - secs(a) || a.localeCompare(b))) {
    const p = parts.reduce((least, x) => (x.secs < least.secs ? x : least));
    p.files.push(f); p.secs += secs(f);
  }
  return parts.map((p) => p.files.sort());
}
export const testFiles = () => readdirSync(new URL('test/', root)).filter((f) => f.endsWith('.test.js'));
export const times = () => JSON.parse(readFileSync(new URL('scripts/ci/times.json', root), 'utf8'));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [n, of] = process.argv.slice(2).map(Number);
  if (!(n >= 1 && n <= of)) { console.error('Which part, of how many?'); process.exit(1); }
  console.log(shards(testFiles(), times(), of)[n - 1].map((f) => `test/${f}`).join('\n'));
}
