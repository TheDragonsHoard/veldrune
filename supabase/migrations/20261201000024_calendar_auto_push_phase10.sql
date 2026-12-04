-- =====================================================================
-- Veldrune: automatic push to the household calendar
-- Household events made in Veldrune now go to the household's Google
-- calendar automatically, so the per-event "Share to Google" menu and its
-- share list are retired.
--
-- Run AFTER the app without the share menu is live on Vercel and
-- google-calendar-push and google-calendar-pull have been redeployed.
-- The older app and push function still read event_shares.
-- =====================================================================

-- Per-person share list for the old menu. Its policies go with it.
drop table if exists event_shares cascade;

-- Only the old menu used this, to show who had connected a calendar.
drop function if exists household_members_calendar_status(uuid);

-- sync_links stays: it maps each event to its Google copy, for pushed
-- events and imported ones alike.

-- ---------------------------------------------------------------------
-- Check queries: run these after the migration
-- ---------------------------------------------------------------------

-- 1. Both are gone (expect: f, f)
-- select to_regclass('public.event_shares') is not null as event_shares_exists,
--        exists (select 1 from pg_proc where proname = 'household_members_calendar_status') as function_exists;

-- 2. sync_links is untouched (expect: t)
-- select to_regclass('public.sync_links') is not null as sync_links_exists;
