-- Schedules the daily feedback summary emails (Edge Function "daily-feedback-email").
--   Lunch summary : 16:00 IST = 10:30 UTC
--   Dinner summary: 23:00 IST = 17:30 UTC
-- pg_cron runs in UTC. Run this in the Supabase SQL Editor AFTER deploying the function
-- and setting its secrets. Replace <CRON_SECRET> with the same value as the CRON_SECRET secret.
-- Safe to re-run: existing jobs with these names are replaced.

create extension if not exists pg_cron;
create extension if not exists pg_net;

select cron.unschedule(jobname) from cron.job
where jobname in ('canteen-lunch-feedback-email', 'canteen-dinner-feedback-email');

select cron.schedule(
  'canteen-lunch-feedback-email',
  '30 10 * * *',
  $$
  select net.http_post(
    url     := 'https://kjrxmtwuwxrkqnvyezvs.supabase.co/functions/v1/daily-feedback-email',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', '<CRON_SECRET>'),
    body    := '{"meal": "lunch"}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);

select cron.schedule(
  'canteen-dinner-feedback-email',
  '30 17 * * *',
  $$
  select net.http_post(
    url     := 'https://kjrxmtwuwxrkqnvyezvs.supabase.co/functions/v1/daily-feedback-email',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-secret', '<CRON_SECRET>'),
    body    := '{"meal": "dinner"}'::jsonb,
    timeout_milliseconds := 30000
  );
  $$
);

-- Check:   select jobname, schedule, active from cron.job;
-- History: select * from cron.job_run_details order by start_time desc limit 10;
-- Replies: select id, status_code, content from net._http_response order by created desc limit 10;
