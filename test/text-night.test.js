/**
 * The every-minute texts call rests overnight (the owner, 29 Nov 2026: the
 * database's awake time is billed, and the free hours ran out): 9pm to 8:15
 * London it answers without touching the database, and a rest is never
 * reported as the call having stopped.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isNight, runnerOk, isEarly } from '../lib/text-times.js';

const at = (iso) => new Date(iso);

test('night is 9pm to 8:15 London, in winter and summer, and the early morning text is outside it', () => {
  assert.equal(isNight(at('2026-11-29T20:59:00Z')), false);
  assert.equal(isNight(at('2026-11-29T21:00:00Z')), true);
  assert.equal(isNight(at('2026-11-30T08:14:00Z')), true);
  assert.equal(isNight(at('2026-11-30T08:15:00Z')), false);
  assert.equal(isEarly(at('2026-11-30T08:15:00Z')), true, 'the 8:15 text still goes');
  assert.equal(isNight(at('2026-07-01T19:59:00Z')), false, '8:59pm British Summer Time');
  assert.equal(isNight(at('2026-07-01T20:00:00Z')), true, '9pm British Summer Time');
});

test('resting overnight is fine; stopped in the day, or before the night began, is not', () => {
  const lastBefore = '2026-11-29T20:59:00Z';
  assert.equal(runnerOk(lastBefore, at('2026-11-30T03:00:00Z')), true, 'asleep since 9pm');
  assert.equal(runnerOk(lastBefore, at('2026-11-30T08:10:00Z')), true);
  assert.equal(runnerOk(lastBefore, at('2026-11-30T08:40:00Z')), false, 'it should have woken at 8:15');
  assert.equal(runnerOk('2026-11-29T18:00:00Z', at('2026-11-29T23:00:00Z')), false, 'stopped before the night');
  assert.equal(runnerOk('2026-11-30T10:00:00Z', at('2026-11-30T10:10:00Z')), true);
  assert.equal(runnerOk(null), false);
});
