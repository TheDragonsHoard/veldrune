-- =====================================================================
-- health_foundation_phase78: one person's own fitness and nutrition
-- Dec 8, 2026, part 1 of the Health fitness and nutrition build.
--
-- The rule this migration exists to enforce: diet, weight, body measurements,
-- goals and (from phase 80) workout logs belong to one person. No caregiver,
-- no manager and no Host reads them, with one deliberate exception added in
-- phase 81: a Host sees a member's *goals* only while that member has turned
-- sharing on. Even then a Host never sees a food log or a measurement.
--
--   * health_settings is one row per person: units, the sharing switch, the
--     "I'd rather not see targets" switch, the daily targets, and when they
--     first read the notice. It is the only place the safety choice lives.
--   * health_measurements is weight, waist and the rest, one row per day.
--   * food_search_cache and gymfit_cache are the two services' answers, held
--     for the shortest time each service allows (USDA: brief; GymFit: one
--     hour, their limit). No client may read either: only the functions do,
--     with the service role, and both are purged hourly.
--
-- Nothing is published to Realtime on purpose: a change event carries a row,
-- and delete events ignore row-level security.
--
-- Run before the app that reads health_settings. Then deploy health-food and
-- health-workouts, set GYMFIT_API_KEY, and regenerate the types.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. One person's settings, targets and safety switch
-- ---------------------------------------------------------------------
create table if not exists health_settings (
  person_id         uuid primary key references people (id) on delete cascade,
  unit_system       text not null default 'imperial' check (unit_system in ('imperial', 'metric')),
  -- Show my goals to the household's Host. Off unless the person turns it on.
  share_goals       boolean not null default false,
  -- "I'd rather not see calorie or weight targets." The whole safety
  -- mechanism: a boolean the person sets, and the only thing recorded.
  targets_hidden    boolean not null default false,
  disclaimer_ack_at timestamptz,
  target_calories   integer check (target_calories between 800 and 8000),
  target_protein_g  numeric check (target_protein_g between 0 and 500),
  target_carbs_g    numeric check (target_carbs_g between 0 and 1000),
  target_fat_g      numeric check (target_fat_g between 0 and 500),
  target_fiber_g    numeric check (target_fiber_g between 0 and 200),
  target_sodium_mg  integer check (target_sodium_mg between 0 and 10000),
  target_water_ml   integer check (target_water_ml between 0 and 10000),
  targets_source    text not null default 'manual' check (targets_source in ('manual', 'suggested')),
  updated_at        timestamptz not null default now()
);

alter table health_settings enable row level security;

-- Your row, and only your row, for every verb
create policy health_settings_own on health_settings
  for all
  using (person_id = current_person_id())
  with check (person_id = current_person_id());

revoke all on table health_settings from public, anon;
grant select, insert, update, delete on table health_settings to authenticated;

comment on table health_settings is
  'One person''s units, targets and sharing switch. Never read by anyone else (health_foundation_phase78).';
comment on column health_settings.targets_hidden is
  'The person asked not to see calorie or weight targets. Set only by them; no symptom, reason or history is kept.';
comment on column health_settings.share_goals is
  'The person chose to let the household''s Host see their goals. Off by default; food logs are never shared.';

-- ---------------------------------------------------------------------
-- 2. Weight and measurements, one row a day
-- ---------------------------------------------------------------------
create table if not exists health_measurements (
  id          uuid primary key default gen_random_uuid(),
  person_id   uuid not null references people (id) on delete cascade,
  day         date not null,
  weight_kg   numeric check (weight_kg between 20 and 500),
  waist_cm    numeric check (waist_cm between 30 and 300),
  body_fat_pct numeric check (body_fat_pct between 1 and 75),
  resting_hr  integer check (resting_hr between 25 and 250),
  notes       text check (notes is null or char_length(notes) <= 2000),
  created_at  timestamptz not null default now(),
  unique (person_id, day)
);

create index if not exists health_measurements_person_day_idx
  on health_measurements (person_id, day desc);

alter table health_measurements enable row level security;

create policy health_measurements_own on health_measurements
  for all
  using (person_id = current_person_id())
  with check (person_id = current_person_id());

revoke all on table health_measurements from public, anon;
grant select, insert, update, delete on table health_measurements to authenticated;

comment on table health_measurements is
  'Weight, waist and the rest, per day, for one person alone (health_foundation_phase78).';

-- ---------------------------------------------------------------------
-- 3. The two services' answers, kept for the shortest time they allow
-- ---------------------------------------------------------------------
-- USDA FoodData Central is public domain (CC0 1.0): keeping an answer for a
-- day is allowed. GymFit's terms allow a technical cache of up to one hour and
-- no other durable copy, so the functions ignore anything older than that and
-- this table is purged every hour.
create table if not exists food_search_cache (
  cache_key   text primary key,
  body        jsonb not null,
  fetched_at  timestamptz not null default now()
);

create table if not exists gymfit_cache (
  cache_key   text primary key,
  body        jsonb not null,
  fetched_at  timestamptz not null default now()
);

alter table food_search_cache enable row level security;
alter table gymfit_cache enable row level security;

-- No policies at all: the functions write and read these with the service role
revoke all on table food_search_cache from public, anon, authenticated;
revoke all on table gymfit_cache from public, anon, authenticated;

comment on table food_search_cache is
  'USDA answers, so a search costs one request. Only health-food reads it (health_foundation_phase78).';
comment on table gymfit_cache is
  'GymFit answers, never older than an hour (their terms cap a technical cache at one hour). Only health-workouts reads it.';

do $$
begin
  perform cron.unschedule('health-cache-tidy');
exception when others then null;
end;
$$;
select cron.schedule(
  'health-cache-tidy',
  '20 * * * *',
  $job$
    delete from food_search_cache where fetched_at < now() - interval '25 hours';
    delete from gymfit_cache where fetched_at < now() - interval '2 hours';
  $job$
);

-- ---------------------------------------------------------------------
-- Checks to run in the SQL editor after applying
-- ---------------------------------------------------------------------
--   select relname, relrowsecurity
--     from pg_class
--    where relname in ('health_settings', 'health_measurements',
--                      'food_search_cache', 'gymfit_cache');
--     -- all four true
--   select tablename, policyname, cmd from pg_policies
--    where tablename in ('health_settings', 'health_measurements');
--     -- one policy each (ALL), no policy on either cache
--   select tablename from pg_publication_tables
--    where pubname = 'supabase_realtime'
--      and tablename in ('health_settings', 'health_measurements');
--     -- nothing
--   select has_table_privilege('authenticated', 'health_settings', 'select') as app_reads,
--          has_table_privilege('anon', 'health_settings', 'select') as signed_out_reads,
--          has_table_privilege('authenticated', 'gymfit_cache', 'select') as app_reads_cache;
--     -- true, false, false
--   select jobname, schedule from cron.job where jobname = 'health-cache-tidy';
