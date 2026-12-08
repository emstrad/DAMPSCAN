/** On the way shows by itself 30 minutes before a booked survey's start, until an hour after (the owner, 8 Dec 2026). */
import { test } from 'node:test';
import assert from 'node:assert/strict';
const { onWayNow } = await import('../lib/on-way.js');
const { startOf } = await import('../lib/portal-view.js');

const job = { status: 'booked', dateSet: true, day: '2026-12-08', time: '13:00:00', awaitingAgent: false, onWayAt: null };
const at = (hhmm) => startOf('2026-12-08', hhmm).getTime();

test('from 30 minutes before the start until an hour after, by itself', () => {
  assert.equal(onWayNow(job, at('12:29')), false);
  assert.equal(onWayNow(job, at('12:30')), true);
  assert.equal(onWayNow(job, at('13:59')), true);
  assert.equal(onWayNow(job, at('14:00')), false);
});

test('never for a survey with no time, waiting on the agent, or no longer booked', () => {
  for (const x of [{ time: null }, { dateSet: false }, { awaitingAgent: true }, { status: 'cancelled' }, { status: 'completed' }]) assert.equal(onWayNow({ ...job, ...x }, at('12:45')), false, JSON.stringify(x));
});

test('the surveyor\'s own tap still shows it, earlier, for four hours', () => {
  const tapped = { ...job, onWayAt: new Date(at('11:00')).toISOString() };
  assert.equal(onWayNow(tapped, at('11:05')), true);
  assert.equal(onWayNow(tapped, at('10:59')), false);
});
