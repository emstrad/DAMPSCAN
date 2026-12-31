/* CI in parts, and once rather than twice: no test is ever left out, and the second run is only skipped when it would check the very same files. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { shards, testFiles, times } from '../scripts/ci/shard.js';
import { alreadyPassed, CHECK } from '../scripts/ci/already-passed.js';

test('every test file is in exactly one part, timed or not', async () => {
  const yml = await readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
  const parts = /part: \[([\d, ]+)\]/.exec(yml)[1].split(',').map(Number), of = Number(/shard\.js \$\{\{ matrix\.part \}\} (\d+)/.exec(yml)[1]);
  assert.deepEqual(parts, Array.from({ length: of }, (_, i) => i + 1), 'CI runs every part there is');
  for (const t of [times(), {}, { 'gone.test.js': 99 }]) assert.deepEqual(shards(testFiles(), t, of).flat().sort(), testFiles().sort());
  assert.ok(shards(testFiles(), times(), of).every((p) => p.length > 0));
  assert.match(yml, new RegExp(`name: ${CHECK}\\n`));
});

test('the checks are only skipped for the same files, passed by GitHub Actions, and never for a change to the checks', () => {
  const run = (o) => ({ name: CHECK, app: { id: 15368 }, status: 'completed', conclusion: 'success', ...o });
  const good = { tree: 'a', headTree: 'a', runs: [run()], files: ['lib/x.js'] };
  assert.equal(alreadyPassed(good), true);
  for (const bad of [{ headTree: 'b' }, { tree: '' , headTree: '' }, { runs: [] }, { runs: [run({ conclusion: 'failure' })] }, { runs: [run({ status: 'in_progress', conclusion: null })] }, { runs: [run(), run({ conclusion: 'cancelled' })] },
    { runs: [run({ app: { id: 1 } })] }, { runs: [run({ name: 'Other' })] }, { files: ['.github/workflows/ci.yml'] }, { files: ['scripts/ci/shard.js'] }, { files: [] }]) assert.equal(alreadyPassed({ ...good, ...bad }), false, JSON.stringify(bad));
});
