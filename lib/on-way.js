/**
 * "On the way" on the customer's page and the agent's (the owner, 8 Dec 2026: it
 * should not wait for a surveyor to remember to tap it). It shows by itself from
 * 30 minutes before a booked survey's start until an hour after it (the arrival
 * window the page states), worked out from the booking, so nothing is stored and
 * nothing is sent. The surveyor's own tap still works too, from two minutes after
 * it for four hours. Never for a survey with no time, one waiting on the estate
 * agent, or one no longer booked. Never a text.
 */
import { startOf } from './portal-view.js';

export const BEFORE_MIN = 30;
export const AFTER_MIN = 60;

/** True when the page should say the surveyor is on the way. day is YYYY-MM-DD, time HH:MM. */
export function onWayNow({ status, dateSet, day, time, awaitingAgent, onWayAt }, now = Date.now()) {
  if (status !== 'booked') return false;
  if (onWayAt) { const t = new Date(onWayAt).getTime(); if (now >= t && now - t < 4 * 3600000) return true; }
  if (!dateSet || !day || !time || awaitingAgent) return false;
  const start = startOf(String(day).slice(0, 10), time).getTime();
  return now >= start - BEFORE_MIN * 60000 && now < start + AFTER_MIN * 60000;
}
