-- =====================================================================
-- Veldrune: the garden almanac and tracker
-- Run after push_phase34.sql, push_prefs_phase37.sql and deals_phase38.sql,
-- and BEFORE the app that reads garden_settings is deployed.
--
-- Owner, Dec 3, 2026: a digital farmer's almanac on a Garden tab. The Host
-- enters the garden's ZIP; the hardiness zone and coordinates come from free
-- USDA zone data, and frost dates are estimated from the zone (the Host can
-- adjust them). The household picks its crops; the tab shows each month's
-- jobs, a planting calendar, beds and plantings, frost warnings, moon phases
-- and daylight. The crop guide itself lives in
-- supabase/functions/_shared/gardenGuide.ts, read by the app and garden-check.
--
--   * Everyone in the household picks crops and keeps beds and plantings.
--   * garden-check (Edge Function), called daily at 20:00 UTC by pg_cron
--     through run_garden_check() and the Vault entries garden_function_url
--     and garden_hook_secret, sends:
--       - frost warnings from the National Weather Service forecast
--         (kind 'garden_frost', once per cold night), and
--       - reminders as jobs for the household's crops come due
--         (kind 'garden_task', each job once).
--     Both go under a new 'garden' switch for phones.
-- =====================================================================

create table if not exists garden_settings (
  household_id  uuid primary key references households(id) on delete cascade,
  zip           text not null check (zip ~ '^\d{5}$'),
  zone          text check (zone is null or zone ~ '^\d{1,2}[ab]?$'),
  lat           numeric check (lat is null or lat between -90 and 90),
  lon           numeric check (lon is null or lon between -180 and 180),
  -- MM-DD; null in frost-free zones
  last_frost    text check (last_frost is null or last_frost ~ '^\d{2}-\d{2}$'),
  first_frost   text check (first_frost is null or first_frost ~ '^\d{2}-\d{2}$'),
  -- false once the Host sets their own dates
  frost_estimated boolean not null default true,
  updated_at    timestamptz not null default now()
);

create table if not exists garden_crops (
  household_id  uuid not null references households(id) on delete cascade,
  crop_key      text not null check (crop_key ~ '^[a-z][a-z-]{1,29}$'),
  added_by      uuid references people(id) on delete set null,
  created_at    timestamptz not null default now(),
  primary key (household_id, crop_key)
);

create table if not exists garden_beds (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  name          text not null check (char_length(trim(name)) between 1 and 60),
  notes         text check (notes is null or char_length(notes) <= 300),
  created_at    timestamptz not null default now()
);

create table if not exists garden_plantings (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  bed_id        uuid references garden_beds(id) on delete set null,
  crop_key      text not null check (crop_key ~ '^[a-z][a-z-]{1,29}$'),
  variety       text check (variety is null or char_length(variety) <= 60),
  method        text not null check (method in ('seeded_indoors', 'direct_sown', 'transplanted')),
  planted_on    date not null,
  quantity      text check (quantity is null or char_length(quantity) <= 40),
  harvest_from  date,
  harvest_to    date,
  status        text not null default 'growing' check (status in ('growing', 'harvested', 'removed')),
  harvested_on  date,
  notes         text check (notes is null or char_length(notes) <= 500),
  created_by    uuid references people(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists garden_plantings_household_idx on garden_plantings (household_id, status);

-- What garden-check has already told a household about, so nothing repeats
create table if not exists garden_alerts (
  household_id  uuid not null references households(id) on delete cascade,
  kind          text not null check (kind in ('frost', 'task')),
  alert_key     text not null,
  created_at    timestamptz not null default now(),
  primary key (household_id, kind, alert_key)
);

alter table garden_settings enable row level security;
alter table garden_crops enable row level security;
alter table garden_beds enable row level security;
alter table garden_plantings enable row level security;
alter table garden_alerts enable row level security;

drop policy if exists garden_settings_select on garden_settings;
create policy garden_settings_select on garden_settings for select using (is_active_member(household_id));

drop policy if exists garden_crops_select on garden_crops;
create policy garden_crops_select on garden_crops for select using (is_active_member(household_id));
drop policy if exists garden_crops_insert on garden_crops;
create policy garden_crops_insert on garden_crops for insert
  with check (is_active_member(household_id) and added_by = current_person_id());
drop policy if exists garden_crops_delete on garden_crops;
create policy garden_crops_delete on garden_crops for delete using (is_active_member(household_id));

drop policy if exists garden_beds_select on garden_beds;
create policy garden_beds_select on garden_beds for select using (is_active_member(household_id));
drop policy if exists garden_beds_insert on garden_beds;
create policy garden_beds_insert on garden_beds for insert with check (is_active_member(household_id));
drop policy if exists garden_beds_update on garden_beds;
create policy garden_beds_update on garden_beds for update
  using (is_active_member(household_id)) with check (is_active_member(household_id));
drop policy if exists garden_beds_delete on garden_beds;
create policy garden_beds_delete on garden_beds for delete using (is_active_member(household_id));

drop policy if exists garden_plantings_select on garden_plantings;
create policy garden_plantings_select on garden_plantings for select using (is_active_member(household_id));
drop policy if exists garden_plantings_insert on garden_plantings;
create policy garden_plantings_insert on garden_plantings for insert
  with check (
    is_active_member(household_id)
    and created_by = current_person_id()
    and (bed_id is null or exists (select 1 from garden_beds b where b.id = bed_id and b.household_id = garden_plantings.household_id))
  );
drop policy if exists garden_plantings_update on garden_plantings;
create policy garden_plantings_update on garden_plantings for update
  using (is_active_member(household_id))
  with check (
    is_active_member(household_id)
    and (bed_id is null or exists (select 1 from garden_beds b where b.id = bed_id and b.household_id = garden_plantings.household_id))
  );
drop policy if exists garden_plantings_delete on garden_plantings;
create policy garden_plantings_delete on garden_plantings for delete using (is_active_member(household_id));

-- Rows stay in their household; updated_at keeps itself current
create or replace function garden_keep_household()
returns trigger
language plpgsql
as $$
begin
  if new.household_id <> old.household_id then
    raise exception 'Garden records stay in their household.';
  end if;
  if tg_table_name = 'garden_plantings' then
    new.updated_at := now();
  end if;
  return new;
end;
$$;

drop trigger if exists garden_beds_keep_household on garden_beds;
create trigger garden_beds_keep_household before update on garden_beds
  for each row execute function garden_keep_household();
drop trigger if exists garden_plantings_keep_household on garden_plantings;
create trigger garden_plantings_keep_household before update on garden_plantings
  for each row execute function garden_keep_household();

-- ---------------------------------------------------------------------
-- The Host sets where the garden is, and the frost dates
-- ---------------------------------------------------------------------
create or replace function set_garden_location(
  household_id_input uuid, zip_input text, zone_input text, lat_input numeric, lon_input numeric,
  last_frost_input text, first_frost_input text, estimated_input boolean)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not has_permission(household_id_input, 'manage_household') then
    raise exception 'Only the Host can set where the garden is.';
  end if;
  insert into garden_settings (household_id, zip, zone, lat, lon, last_frost, first_frost, frost_estimated, updated_at)
  values (household_id_input, zip_input, nullif(lower(trim(zone_input)), ''), lat_input, lon_input,
          nullif(last_frost_input, ''), nullif(first_frost_input, ''), coalesce(estimated_input, true), now())
  on conflict (household_id) do update
    set zip = excluded.zip, zone = excluded.zone, lat = excluded.lat, lon = excluded.lon,
        last_frost = excluded.last_frost, first_frost = excluded.first_frost,
        frost_estimated = excluded.frost_estimated, updated_at = now();
end;
$$;

grant execute on function set_garden_location(uuid, text, text, numeric, numeric, text, text, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- Telling the household (called by garden-check with the service role)
-- ---------------------------------------------------------------------
create or replace function notify_garden(household_id_input uuid, kind_input text, alert_key_input text, title_input text, body_input text)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  person uuid;
  sent integer := 0;
begin
  if kind_input not in ('frost', 'task') then
    raise exception 'Unknown garden alert.';
  end if;
  -- Each frost night and each job is announced once
  insert into garden_alerts (household_id, kind, alert_key) values (household_id_input, kind_input, alert_key_input)
  on conflict do nothing;
  if not found then
    return 0;
  end if;

  for person in
    select m.person_id from memberships m join people p on p.id = m.person_id
    where m.household_id = household_id_input and p.user_id is not null
      and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
  loop
    insert into notifications (person_id, household_id, kind, title, body)
    values (person, household_id_input, 'garden_' || kind_input, left(title_input, 120), left(body_input, 300));
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;

revoke execute on function notify_garden(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function notify_garden(uuid, text, text, text, text) to service_role;

-- ---------------------------------------------------------------------
-- Every afternoon (20:00 UTC, 2 or 3 pm Central): ask garden-check to look
-- ---------------------------------------------------------------------
create or replace function run_garden_check()
returns void
language plpgsql security definer set search_path = public
as $$
declare
  fn_url text;
  hook_secret text;
begin
  select decrypted_secret into fn_url from vault.decrypted_secrets where name = 'garden_function_url';
  select decrypted_secret into hook_secret from vault.decrypted_secrets where name = 'garden_hook_secret';
  if fn_url is null or hook_secret is null then
    return;
  end if;
  perform net.http_post(
    url := fn_url,
    body := jsonb_build_object('action', 'all'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-garden-secret', hook_secret),
    timeout_milliseconds := 120000
  );
end;
$$;

revoke execute on function run_garden_check() from public, anon, authenticated;

select cron.unschedule('garden-check') where exists (select 1 from cron.job where jobname = 'garden-check');
select cron.schedule('garden-check', '0 20 * * *', 'select run_garden_check()');

-- ---------------------------------------------------------------------
-- Garden notifications get their own switch for phones
-- ---------------------------------------------------------------------
alter table push_preferences drop constraint if exists push_preferences_muted_check;
alter table push_preferences add constraint push_preferences_muted_check
  check (muted <@ array['message_direct', 'message_household', 'recipe_comment', 'chores', 'budget_due', 'chores_done', 'deals', 'garden', 'other']::text[]);

create or replace function push_category(n notifications)
returns text
language sql stable security definer set search_path = public
as $$
  select case
    when n.kind = 'message' then
      case when (select c.kind from conversations c where c.id = n.conversation_id) = 'household'
           then 'message_household' else 'message_direct' end
    when n.kind = 'recipe_comment' then 'recipe_comment'
    when n.kind in ('chore_pushed', 'chore_scheduled') then 'chores'
    when n.kind = 'budget_due' then 'budget_due'
    when n.kind = 'chores_done' then 'chores_done'
    when n.kind = 'deals' then 'deals'
    when n.kind in ('garden_frost', 'garden_task') then 'garden'
    else 'other'
  end
$$;

revoke execute on function push_category(notifications) from public, anon, authenticated;
