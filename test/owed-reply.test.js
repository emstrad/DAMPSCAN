/** Who we owe a reply, and one line for each person (the owner, 31 Dec 2026): lib/owed-reply.js, lib/next-up-lines.js. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { owedReply, metSince, waitedWords, pastLines } from '../lib/owed-reply.js';
import { oneLineEach } from '../lib/next-up-lines.js';

const at = (h) => new Date(Date.parse('2026-12-23T09:00:00Z') + h * 3600000).toISOString();
const them = (h, more = {}) => ({ at: at(h), how: 'email', dir: 'in', body: 'Can you come on Monday?', ...more }), us = (h, more = {}) => ({ at: at(h), how: 'email', dir: 'out', by: 'Tom', ...more });

test('the newest thing decides, and only a person answers', () => {
  assert.equal(owedReply([us(0)]), null);
  assert.equal(owedReply([them(0), us(1)]), null);
  assert.equal(owedReply([us(0), them(1)]).since, at(1));
  assert.ok(owedReply([them(0), { at: at(1), how: 'text', dir: 'out', by: 'Automatic' }]), 'an automatic text is no answer');
  assert.ok(owedReply([them(0), { at: at(1), how: 'note', note: 'Looks like a big job' }]), 'nor is a note to ourselves');
  assert.equal(owedReply([them(0), { at: at(1), how: 'call', by: 'Scott', note: 'Rang, booked' }]), null, 'a call answers an email');
  assert.equal(owedReply([them(0), { at: at(1), how: 'note', by: 'Scott', note: 'Already answered' }]), null);
  assert.equal(owedReply([{ at: at(0), by: 'Scott', how: 'call', note: 'They rang: damp in the hall' }]), null, 'a call one of us took');
  assert.equal(owedReply([{ at: at(0), by: 'Charvis', how: 'call', dir: 'in', note: 'They rang and nobody answered.' }]).how, 'call');
  assert.ok(owedReply([them(0), { at: at(1), how: 'note', note: 'Already answered' }, them(5)]), 'they wrote again after');
  assert.equal(owedReply([{ at: at(0), by: 'Inbox', how: 'email', note: 'They emailed: Damp' }]).how, 'email', 'an old line with no direction');
});

test('a thank you needs no answer; a question in it does', () => {
  assert.equal(owedReply([us(0), them(1, { body: 'Thanks Tom, see you Tuesday.' })]), null);
  assert.ok(owedReply([us(0), them(1, { body: 'Thanks Tom. What time on Tuesday?' })]));
  assert.ok(owedReply([them(0), them(1, { body: 'Thank you!' })]), 'a thank you does not settle what they asked before');
});

test('how long, and how often they have chased; the same email filed twice is one', () => {
  const o = owedReply([them(0), them(0, { by: 'Inbox', note: 'They emailed: Damp' }), them(144)]);
  assert.equal(o.times, 2);
  assert.equal(waitedWords(o, Date.parse(at(200))), 'Waiting 8 days, chased once');
  assert.deepEqual(pastLines([them(0, { subject: 'Damp' }), us(2)]).map((l) => l.say), ['We emailed', 'They emailed: Damp']);
});

test('one line for each person: the most urgent, their others beneath; never across two companies, or on a name alone', () => {
  const r = (key, o) => ({ key, kind: 'lead', site: 'ati-london', name: 'Kim', postcode: 'SE1 1AA', lane: 'us', owedPence: 0, ...o });
  const out = oneLineEach([r('a', { email: 'K@x.com', lane: 'now' }), r('b', { email: 'k@x.com', phone: '07700 900111', postcode: 'BR6 0AA', owedPence: 100 }), r('c', { phone: '+447700900111', lane: 'booked' }), r('d', {}), r('e', { email: 'k@x.com', site: 'bh' }), r('f', { email: 'k@x.com', lane: 'missing' })]);
  assert.deepEqual(out.map((x) => x.key), ['a', 'd', 'e', 'f']);
  assert.deepEqual(out[0].also.map((x) => x.key), ['b', 'c']);
  assert.equal(out[0].owedElsewhere, 100);
  const two = oneLineEach([r('a', { name: 'Ann', phone: '07700900111' }), r('b', { name: 'Blerim', phone: '07700900111' })]);
  assert.equal(two.length, 2, 'two people on one number both need answering');
});

test('our own filing on their card is not an answer', () => {
  assert.ok(owedReply([them(0), { at: at(1), how: 'note', by: 'Charvis', note: 'Filed 2 things they sent' }]));
});

test('the line that opened their card and the email it sums up are one email, and an answer between the two counts', () => {
  const email = them(0, { subject: 'Quote', body: 'Can I have a quote for a survey, please?' }), sum = them(3, { note: 'They emailed: Wants a quote', subject: undefined, body: undefined });
  assert.equal(owedReply([email, sum]).times, 1);
  assert.equal(owedReply([email, us(1), sum]), null);
  assert.ok(owedReply([email, us(1), them(3, { subject: 'Re: Quote', body: undefined })]), 'a later email known by its subject alone is a new one');
  assert.equal(pastLines([email, sum]).length, 1);
});

test('a text is said once, with its words', () => {
  assert.deepEqual(pastLines([{ how: 'text', dir: 'out', by: 'Tom', at: at(1) }], [{ sent_at: at(1), body: 'On Monday' }]).map((l) => l.say), ['Text sent: On Monday']);
});

test('a visit made or a report done settles what they wrote before it, never what came after', () => {
  const j = { status: 'completed', date_set: true, job_date: '2026-12-23', job_time: '10:00:00', report_ready_at: null };
  assert.equal(owedReply([them(0)], metSince(j)), null);
  assert.ok(owedReply([them(5)], metSince(j)));
  assert.equal(owedReply([them(5)], metSince({ ...j, report_ready_at: at(6) })), null);
  assert.equal(metSince({ status: 'booked', job_date: '2026-12-30', job_time: '10:00:00' }), 0, 'a survey still to come settles nothing');
});
