-- =====================================================================
-- one_location_phase74: one place for the whole app
-- Dec 7, 2026, owner's request: a ZIP code and a search radius in the
-- Manage tab, and every feature reads them.
--
--   * garden_settings is the household's one location row. It already held
--     the ZIP, coordinates and USDA zone that the garden, houseplant advice
--     and the weather read, so the radius joins it instead of a second table
--     holding a second copy of the setting. It is presented as "Household
--     location" in Manage; the garden still reads the same row.
--   * store_branches learns its opening hours (OpenStreetMap's tag) and which
--     branch the household is shopping at now (one per household).
--   * zip_lookups caches a ZIP's coordinates and zone on the server, so the
--     map service is asked once per ZIP rather than once per household. No
--     client reads it: the location-lookup function owns it with the service
--     role.
--   * set_household_location() is the Host's one write for ZIP + radius.
--     set_current_branch() is any member's one tap.
--
-- Run before the app that reads garden_settings.radius_miles or
-- store_branches.is_current. Then redeploy store-directory and location-lookup.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. The one location row gains its radius and a readable label
-- ---------------------------------------------------------------------
alter table garden_settings add column if not exists radius_miles integer;
update garden_settings set radius_miles = 25 where radius_miles is null;
alter table garden_settings alter column radius_miles set default 25;
alter table garden_settings alter column radius_miles set not null;

alter table garden_settings drop constraint if exists garden_settings_radius_check;
alter table garden_settings add constraint garden_settings_radius_check
  check (radius_miles between 1 and 100);

alter table garden_settings add column if not exists place_label text;
alter table garden_settings drop constraint if exists garden_settings_label_check;
alter table garden_settings add constraint garden_settings_label_check
  check (place_label is null or char_length(place_label) between 1 and 160);

comment on column garden_settings.radius_miles is
  'How far from the ZIP''s centre the household looks for stores, in miles (one_location_phase74).';
comment on column garden_settings.place_label is
  'What the map service calls the ZIP ("37203, Nashville, Tennessee"), for the Manage tab.';

-- A change made on one phone reaches every other open copy
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'garden_settings'
  ) then
    alter publication supabase_realtime add table public.garden_settings;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Branches: hours, and where the household shops now
-- ---------------------------------------------------------------------
alter table store_branches add column if not exists opening_hours text;
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'store_branches_hours_check') then
    alter table store_branches add constraint store_branches_hours_check
      check (opening_hours is null or char_length(opening_hours) <= 160);
  end if;
end;
$$;

alter table store_branches add column if not exists is_current boolean not null default false;

-- One current branch per household, whichever member tapped it
create unique index if not exists store_branches_current_idx
  on store_branches (household_id) where is_current;

-- Start every household at its oldest branch, so a location is always shown
with first_branch as (
  select distinct on (household_id) id
    from store_branches
   order by household_id, created_at, id
)
update store_branches b
   set is_current = true
  from first_branch f
 where b.id = f.id;

-- ---------------------------------------------------------------------
-- 3. ZIP lookups: the server's cache of where a ZIP is
-- ---------------------------------------------------------------------
create table if not exists zip_lookups (
  zip         text primary key check (zip ~ '^\d{5}$'),
  label       text check (label is null or char_length(label) between 1 and 160),
  lat         double precision not null check (lat between -90 and 90),
  lon         double precision not null check (lon between -180 and 180),
  zone        text check (zone is null or zone ~ '^\d{1,2}[ab]?$'),
  fetched_at  timestamptz not null default now()
);

alter table zip_lookups enable row level security;
-- The app never reads it; location-lookup writes it with the service role
revoke all on table zip_lookups from public, anon, authenticated;

comment on table zip_lookups is
  'Each ZIP''s coordinates and USDA zone, asked of the map service once (one_location_phase74).';

do $$
begin
  perform cron.unschedule('zip-lookups-tidy');
exception when others then null;
end;
$$;
select cron.schedule(
  'zip-lookups-tidy',
  '55 5 * * *',
  $$ delete from zip_lookups where fetched_at < now() - interval '365 days' $$
);

-- ---------------------------------------------------------------------
-- 4. The Host's one write: ZIP, radius and the place it came from
-- ---------------------------------------------------------------------
create or replace function set_household_location(
  household_id_input uuid,
  zip_input text,
  radius_input integer,
  lat_input numeric,
  lon_input numeric,
  label_input text,
  zone_input text,
  last_frost_input text,
  first_frost_input text,
  estimated_input boolean
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_zip text := btrim(coalesce(zip_input, ''));
  v_radius integer := coalesce(radius_input, 25);
begin
  if not has_permission(household_id_input, 'manage_household') then
    raise exception 'Only the Host can change the household location.' using errcode = '42501';
  end if;
  if v_zip !~ '^\d{5}$' then
    raise exception 'A ZIP code is 5 digits, like 37203.' using errcode = '22023';
  end if;
  if v_radius < 1 or v_radius > 100 then
    raise exception 'Choose a search radius between 1 and 100 miles.' using errcode = '22023';
  end if;
  if lat_input is null or lon_input is null
     or lat_input not between -90 and 90 or lon_input not between -180 and 180 then
    raise exception 'That place has no coordinates. Look the ZIP up again.' using errcode = '22023';
  end if;

  insert into garden_settings (
    household_id, zip, zone, lat, lon, last_frost, first_frost, frost_estimated,
    radius_miles, place_label, updated_at
  )
  values (
    household_id_input, v_zip, nullif(lower(btrim(coalesce(zone_input, ''))), ''),
    lat_input, lon_input,
    nullif(btrim(coalesce(last_frost_input, '')), ''),
    nullif(btrim(coalesce(first_frost_input, '')), ''),
    coalesce(estimated_input, true), v_radius,
    nullif(left(btrim(coalesce(label_input, '')), 160), ''), now()
  )
  on conflict (household_id) do update
    set zip = excluded.zip,
        -- A ZIP that didn't give a zone keeps the one already known
        zone = coalesce(excluded.zone, garden_settings.zone),
        lat = excluded.lat,
        lon = excluded.lon,
        -- Frost dates are only replaced when this save brings new ones
        last_frost = coalesce(excluded.last_frost, garden_settings.last_frost),
        first_frost = coalesce(excluded.first_frost, garden_settings.first_frost),
        frost_estimated = coalesce(estimated_input, garden_settings.frost_estimated),
        radius_miles = excluded.radius_miles,
        place_label = coalesce(excluded.place_label, garden_settings.place_label),
        updated_at = now();
end;
$$;
revoke all on function set_household_location(uuid, text, integer, numeric, numeric, text, text, text, text, boolean)
  from public, anon;
grant execute on function set_household_location(uuid, text, integer, numeric, numeric, text, text, text, text, boolean)
  to authenticated;

-- ---------------------------------------------------------------------
-- 5. Any member's one tap: where we're shopping
-- ---------------------------------------------------------------------
create or replace function set_current_branch(branch_id_input uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household uuid;
begin
  select household_id into v_household from store_branches where id = branch_id_input;
  if v_household is null then
    raise exception 'That store location is no longer saved.' using errcode = '22023';
  end if;
  if not is_active_member(v_household) then
    raise exception 'Only someone in this household can choose where it shops.' using errcode = '42501';
  end if;

  -- Two statements, so the one-per-household index is never asked to hold two
  update store_branches set is_current = false
   where household_id = v_household and is_current;
  update store_branches set is_current = true
   where id = branch_id_input;
end;
$$;
revoke all on function set_current_branch(uuid) from public, anon;
grant execute on function set_current_branch(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. A branch keeps the hours the map lists for it
-- ---------------------------------------------------------------------
drop function if exists add_store_branch(
  uuid, text, text, text, text, text, text, text, double precision, double precision
);

create or replace function add_store_branch(
  store_id_input uuid,
  source_input text,
  source_id_input text,
  name_input text,
  address_input text,
  city_input text,
  state_input text,
  postal_code_input text,
  lat_input double precision,
  lon_input double precision,
  hours_input text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household uuid;
  v_source text := coalesce(source_input, '');
  v_source_id text := nullif(left(btrim(coalesce(source_id_input, '')), 80), '');
  v_name text := left(btrim(coalesce(name_input, '')), 120);
  v_postal text := nullif(btrim(coalesce(postal_code_input, '')), '');
  v_hours text := nullif(left(btrim(coalesce(hours_input, '')), 160), '');
  v_id uuid;
begin
  select household_id into v_household from stores where id = store_id_input;
  if v_household is null or not is_active_member(v_household) then
    raise exception 'Only someone in this household can choose its stores.' using errcode = '42501';
  end if;
  if v_source not in ('osm', 'kroger', 'manual') then
    raise exception 'Unknown store source.' using errcode = '22023';
  end if;
  if v_source = 'manual' then
    v_source_id := null;
  elsif v_source_id is null then
    raise exception 'Pick one of the branches.' using errcode = '22023';
  end if;
  if v_name = '' then
    raise exception 'Name the branch.' using errcode = '22023';
  end if;
  if v_postal is not null and v_postal !~ '^\d{5}(-\d{4})?$' then
    raise exception 'A ZIP code is 5 digits.' using errcode = '22023';
  end if;

  -- Already chosen: refresh its details and keep its id
  select id into v_id from store_branches
   where store_id = store_id_input and source = v_source and source_id = v_source_id;

  if v_id is null then
    if (select count(*) from store_branches where store_id = store_id_input) >= 10 then
      raise exception 'A store can have up to 10 branches. Remove one first.' using errcode = '22023';
    end if;
    if v_source = 'kroger'
       and (select count(*) from store_branches where household_id = v_household and source = 'kroger') >= 3 then
      raise exception 'Up to three Kroger branches can be priced. Remove one first.' using errcode = '22023';
    end if;
    insert into store_branches (household_id, store_id, source, source_id, name, address, city, state,
                                postal_code, lat, lon, opening_hours, added_by)
    values (v_household, store_id_input, v_source, v_source_id, v_name,
            nullif(left(btrim(coalesce(address_input, '')), 160), ''),
            nullif(left(btrim(coalesce(city_input, '')), 80), ''),
            nullif(left(btrim(coalesce(state_input, '')), 40), ''),
            v_postal, lat_input, lon_input, v_hours, current_person_id())
    returning id into v_id;
  else
    update store_branches
       set name = v_name,
           address = nullif(left(btrim(coalesce(address_input, '')), 160), ''),
           city = nullif(left(btrim(coalesce(city_input, '')), 80), ''),
           state = nullif(left(btrim(coalesce(state_input, '')), 40), ''),
           postal_code = v_postal,
           lat = lat_input,
           lon = lon_input,
           opening_hours = coalesce(v_hours, store_branches.opening_hours)
     where id = v_id;
  end if;

  update stores set following = true where id = store_id_input and not following;
  perform sync_kroger_deal_store(v_household);
  return v_id;
end;
$$;
revoke all on function add_store_branch(
  uuid, text, text, text, text, text, text, text, double precision, double precision, text
) from public, anon;
grant execute on function add_store_branch(
  uuid, text, text, text, text, text, text, text, double precision, double precision, text
) to authenticated;

-- ---------------------------------------------------------------------
-- Checks to run in the SQL editor after applying
-- ---------------------------------------------------------------------
--   select household_id, zip, radius_miles, place_label, lat, lon
--     from garden_settings;
--   select id, store_id, name, opening_hours, is_current
--     from store_branches order by household_id, created_at;
--   select count(*) from zip_lookups;
--   select policyname, cmd from pg_policies where tablename = 'zip_lookups';
--     -- none: the function owns it
--   select proname, proacl from pg_proc
--    where proname in ('set_household_location', 'set_current_branch', 'add_store_branch');
--     -- authenticated only, never anon or public
