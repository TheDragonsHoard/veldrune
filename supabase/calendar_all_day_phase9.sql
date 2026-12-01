-- =====================================================================
-- Veldrune: all-day calendar events
-- All-day Google events were stored as midnight UTC and then shown in
-- local time, which moved them to the previous evening in US time zones.
-- The new all_day flag lets the app place them by calendar date instead.
-- Run after push_chores_phase8.sql. Redeploy google-calendar-pull after.
-- =====================================================================

alter table events
  add column if not exists all_day boolean not null default false;

-- Backfill imported all-day events already in the table.
-- They are the Google rows that start and end exactly on a UTC midnight
-- and span whole days. The next calendar pull sets the flag from Google
-- directly, so this only covers the time until then.
update events
set all_day = true
where source = 'google'
  and all_day = false
  and starts_at = date_trunc('day', starts_at at time zone 'UTC') at time zone 'UTC'
  and ends_at is not null
  and ends_at = date_trunc('day', ends_at at time zone 'UTC') at time zone 'UTC'
  and ends_at > starts_at;

-- ---------------------------------------------------------------------
-- Check queries: run these after the migration
-- ---------------------------------------------------------------------

-- 1. The column exists, is not null, and defaults to false
-- select column_name, data_type, is_nullable, column_default
-- from information_schema.columns
-- where table_schema = 'public' and table_name = 'events' and column_name = 'all_day';

-- 2. How many events are flagged, by source
-- select source, all_day, count(*) from events group by source, all_day order by 1, 2;

-- 3. Flagged events, with their calendar dates
-- select title, (starts_at at time zone 'UTC')::date as first_day,
--        (ends_at at time zone 'UTC')::date - 1 as last_day
-- from events where all_day order by starts_at;
