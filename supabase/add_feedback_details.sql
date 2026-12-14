-- Adds per-submission details to feedback: which session (lunch/dinner) it was for,
-- the exact time it was given, the optional employee details, and a submission id
-- that groups the rows one person created (one row per item they rated).
-- Safe to run more than once. Run it in the Supabase SQL Editor BEFORE using the
-- updated kiosk: until then the kiosk's new rows stay queued on the device and are
-- retried every 30 seconds, so nothing is lost.

alter table feedback add column if not exists submission_id       uuid;
alter table feedback add column if not exists meal_type           text;
alter table feedback add column if not exists submitted_at        timestamptz;
alter table feedback add column if not exists employee_id         text;
alter table feedback add column if not exists employee_name       text;
alter table feedback add column if not exists employee_department text;

alter table feedback drop constraint if exists feedback_meal_type_check;
alter table feedback add constraint feedback_meal_type_check
  check (meal_type is null or meal_type in ('lunch', 'dinner'));

create index if not exists feedback_submission_idx on feedback (submission_id);
create index if not exists feedback_date_meal_idx  on feedback (feedback_date, meal_type);

-- Make PostgREST see the new columns immediately (avoids PGRST204 errors)
notify pgrst, 'reload schema';
