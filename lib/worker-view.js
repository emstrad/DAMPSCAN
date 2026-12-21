/**
 * A surveyor's own view (work level everywhere, such as Ronnie and Ben, the
 * owner's choice): Today lists only their own jobs, holds and work, never the
 * company's. Customer details elsewhere stay open to them (lib/figures.js),
 * so a survey handed over at short notice can still be reached.
 */
import { ownJobs } from './figures.js';
import { keyOf } from './staff.js';

/** True for someone who manages nothing: the surveyors' view. */
export const isWorker = (scope) => Boolean(scope) && !scope.isAdmin && !Object.values(scope.levels || {}).includes('manage');

/** A survey on a surveyor's own route with its money left off (My route, the 19 Nov 2026 sweep). */
export function routeStop(s) {
  const { deposit, paid, remedial, ...rest } = s;
  return { ...rest, remedial: remedial && { status: remedial.status } };
}

/** Today's answer cut down to the person's own jobs. */
export async function ownDay(scope, data) {
  if (!isWorker(scope)) return data;
  const owned = await ownJobs(scope);
  const key = keyOf(scope);
  const job = (e) => (e.kind === 'job' ? owned.has(Number(e.id)) : e.jobId != null && owned.has(Number(e.jobId)));
  /* Surveyors never see money: no deposit or paid flags, so no money tags on their Today. */
  const noMoney = (e) => { const { depositPaid, paid, ...rest } = e; return rest; };
  return {
    ...data,
    events: (data.events || []).filter(job).map(noMoney),
    todayEvents: (data.todayEvents || []).filter(job).map(noMoney),
    unbooked: (data.unbooked || []).filter(job),
    pencils: (data.pencils || []).filter((p) => String(p.surveyor || '').toLowerCase() === key),
    work: data.work && ownWork(data.work, owned)
  };
}

/* Their own to-dos, and only the work on their own jobs (the report to send); empty groups go. */
function ownWork(work, owned) {
  const keep = (i) => i.group === 'todos' || (i.jobId != null && owned.has(Number(i.jobId)));
  const groups = (work.groups || []).map((g) => {
    const items = (g.items || []).filter(keep);
    return { ...g, items, count: items.length };
  }).filter((g) => g.items.length);
  return { ...work, groups, total: groups.reduce((s, g) => s + g.count, 0) };
}
