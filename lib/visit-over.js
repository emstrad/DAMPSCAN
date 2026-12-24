/** When a damp survey's visit is over, in SQL: kept apart so any route can read it (lib/surveys.js says what follows from it). */
/* When the survey ends: start plus the rate card's minutes, or the end of an untimed day. */
export const SURVEY_END = `(case when j.job_time is not null
    then ((j.job_date + j.job_time) at time zone 'Europe/London')
      + make_interval(mins => coalesce((select rr.duration_min from job_rates rr where rr.key = j.survey_type), 60) + coalesce(j.extra_minutes, 0))
    else ((j.job_date + 1)::timestamp at time zone 'Europe/London') end)`;
/* The same, for an update of jobs with no alias: the visit is over. */
export const VISIT_OVER = `(${SURVEY_END.replaceAll('j.', '')} <= now())`;
