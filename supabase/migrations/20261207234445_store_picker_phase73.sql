-- store_picker_phase73: the stores a household shops, and their exact branches, in one place.
--
-- Dec 7, 2026, owner's request (Shopping > Our stores): any member chooses the
-- stores the household shops and the branch or branches of each, every member
-- sees the same, and the shopping list, the pantry, the kitchen, the overview
-- and the deals all read the same rows.
--
-- Owner decisions, Dec 7, 2026:
--   * Stores and branches come from OpenStreetMap, read by the store-directory
--     Edge Function (never the browser), near the flyers ZIP or else the
--     garden's, or a city or ZIP typed in. Kroger's branches come from
--     Kroger's own API when its keys are set, since its prices need its ids.
--   * Removing a store stops following it: the stores row stays, so list
--     items, prices, receipts, pantry items and rewards cards keep their
--     store; its branches are dropped. Choosing it again brings it back.
--   * Kroger prices come from every chosen Kroger branch, up to three; the
--     weekly ad from the first one chosen (deal_settings, kept in step here).
--
-- What it replaces: flipp_store_locations (one branch per chain, phase71/72)
-- is copied into store_branches and no longer written. set_flipp_branch() and
-- the Host's set_deal_store() stay only as wrappers over the new functions,
-- for the app deployed before this one; the new app never calls them.

-- ---------------------------------------------------------------------
-- 1. Following a store
-- ---------------------------------------------------------------------
alter table stores add column if not exists following boolean not null default true;
comment on column stores.following is
  'Shown in Our stores, the deals and the store choices. False keeps the row for history (store_picker_phase73).';

-- ---------------------------------------------------------------------
-- 2. Branches: one row per shop a household goes to
-- ---------------------------------------------------------------------
create table if not exists store_branches (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households (id) on delete cascade,
  store_id      uuid not null references stores (id) on delete cascade,
  -- Where it came from: OpenStreetMap ("node/123"), Kroger's locationId, or typed in
  source        text not null check (source in ('osm', 'kroger', 'manual')),
  source_id     text check (source_id is null or char_length(source_id) between 1 and 80),
  name          text not null check (char_length(btrim(name)) between 1 and 120),
  address       text check (address is null or char_length(address) <= 160),
  city          text check (city is null or char_length(city) <= 80),
  state         text check (state is null or char_length(state) <= 40),
  postal_code   text check (postal_code is null or postal_code ~ '^\d{5}(-\d{4})?$'),
  lat           double precision check (lat is null or lat between -90 and 90),
  lon           double precision check (lon is null or lon between -180 and 180),
  added_by      uuid references people (id) on delete set null,
  created_at    timestamptz not null default now(),
  check ((source = 'manual') = (source_id is null))
);
create unique index if not exists store_branches_source_idx
  on store_branches (store_id, source, source_id) where source_id is not null;
create index if not exists store_branches_household_idx on store_branches (household_id, store_id);

alter table store_branches enable row level security;

-- Members read; every write goes through the functions below.
drop policy if exists store_branches_select on store_branches;
create policy store_branches_select on store_branches
  for select using (is_active_member(household_id));

-- Every open copy of the picker, the list and the deals updates live
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'store_branches'
  ) then
    alter publication supabase_realtime add table public.store_branches;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Deals carry the branch they were priced at
-- ---------------------------------------------------------------------
alter table deals add column if not exists branch_id uuid references store_branches (id) on delete cascade;
create index if not exists deals_branch_idx on deals (branch_id) where branch_id is not null;

create or replace function replace_household_deals(household_id_input uuid, rows_input jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted integer;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the daily deals job replaces the deals.';
  end if;

  delete from deals where household_id = household_id_input;
  insert into deals (household_id, item_key, item_name, reason, source, product_name, brand, size, store_label,
                     sale_cents, regular_cents, seen_on, link, branch_id)
  select household_id_input, r.item_key, r.item_name, r.reason, r.source, r.product_name, r.brand, r.size, r.store_label,
         r.sale_cents, r.regular_cents, r.seen_on, r.link,
         -- Only a branch of this household; anything else is kept without one
         (select b.id from store_branches b where b.id = r.branch_id and b.household_id = household_id_input)
    from jsonb_to_recordset(coalesce(rows_input, '[]'::jsonb)) as r(
      item_key text,
      item_name text,
      reason text,
      source text,
      product_name text,
      brand text,
      size text,
      store_label text,
      sale_cents integer,
      regular_cents integer,
      seen_on date,
      link text,
      branch_id uuid
    );
  get diagnostics inserted = row_count;
  return inserted;
end;
$$;
revoke all on function replace_household_deals(uuid, jsonb) from public, anon, authenticated;
grant execute on function replace_household_deals(uuid, jsonb) to service_role;

-- ---------------------------------------------------------------------
-- 4. The weekly ad's Kroger store follows the first Kroger branch chosen
-- ---------------------------------------------------------------------
create or replace function sync_kroger_deal_store(household_id_input uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id text;
  v_label text;
begin
  select b.source_id, left(b.name || coalesce(', ' || b.address, ''), 120)
    into v_id, v_label
    from store_branches b
    join stores s on s.id = b.store_id
   where b.household_id = household_id_input and b.source = 'kroger' and s.following
   order by b.created_at, b.id
   limit 1;

  insert into deal_settings (household_id, kroger_location_id, kroger_store_label, updated_at)
  values (household_id_input, v_id, v_label, now())
  on conflict (household_id) do update
    set kroger_location_id = excluded.kroger_location_id,
        kroger_store_label = excluded.kroger_store_label,
        updated_at = now()
    where deal_settings.kroger_location_id is distinct from excluded.kroger_location_id
       or deal_settings.kroger_store_label is distinct from excluded.kroger_store_label;
end;
$$;
revoke all on function sync_kroger_deal_store(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. Choosing: any active member
-- ---------------------------------------------------------------------

-- Follow a store by name, adding it to the household's stores if it's new.
create or replace function follow_store(household_id_input uuid, name_input text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := left(btrim(regexp_replace(coalesce(name_input, ''), '\s+', ' ', 'g')), 60);
  v_id uuid;
begin
  if not is_active_member(household_id_input) then
    raise exception 'Only someone in this household can choose its stores.' using errcode = '42501';
  end if;
  if v_name = '' then
    raise exception 'Name the store.' using errcode = '22023';
  end if;

  select id into v_id from stores where household_id = household_id_input and lower(name) = lower(v_name);
  if v_id is null then
    insert into stores (household_id, name, created_by, following)
    values (household_id_input, v_name, current_person_id(), true)
    returning id into v_id;
  else
    update stores set following = true where id = v_id and not following;
  end if;
  return v_id;
end;
$$;
revoke all on function follow_store(uuid, text) from public, anon;
grant execute on function follow_store(uuid, text) to authenticated;

-- Stop following: the store stays for history, its branches go.
create or replace function unfollow_store(store_id_input uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household uuid;
begin
  select household_id into v_household from stores where id = store_id_input;
  if v_household is null or not is_active_member(v_household) then
    raise exception 'Only someone in this household can choose its stores.' using errcode = '42501';
  end if;

  update stores set following = false where id = store_id_input;
  delete from store_branches where store_id = store_id_input;
  perform sync_kroger_deal_store(v_household);
end;
$$;
revoke all on function unfollow_store(uuid) from public, anon;
grant execute on function unfollow_store(uuid) to authenticated;

-- Add a branch (or update the one already chosen from the same source).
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
  lon_input double precision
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
                                postal_code, lat, lon, added_by)
    values (v_household, store_id_input, v_source, v_source_id, v_name,
            nullif(left(btrim(coalesce(address_input, '')), 160), ''),
            nullif(left(btrim(coalesce(city_input, '')), 80), ''),
            nullif(left(btrim(coalesce(state_input, '')), 40), ''),
            v_postal, lat_input, lon_input, current_person_id())
    returning id into v_id;
  else
    update store_branches
       set name = v_name,
           address = nullif(left(btrim(coalesce(address_input, '')), 160), ''),
           city = nullif(left(btrim(coalesce(city_input, '')), 80), ''),
           state = nullif(left(btrim(coalesce(state_input, '')), 40), ''),
           postal_code = v_postal,
           lat = lat_input,
           lon = lon_input
     where id = v_id;
  end if;

  update stores set following = true where id = store_id_input and not following;
  perform sync_kroger_deal_store(v_household);
  return v_id;
end;
$$;
revoke all on function add_store_branch(uuid, text, text, text, text, text, text, text, double precision, double precision)
  from public, anon;
grant execute on function add_store_branch(uuid, text, text, text, text, text, text, text, double precision, double precision)
  to authenticated;

create or replace function remove_store_branch(branch_id_input uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_household uuid;
begin
  select household_id into v_household from store_branches where id = branch_id_input;
  if v_household is null or not is_active_member(v_household) then
    raise exception 'Only someone in this household can choose its stores.' using errcode = '42501';
  end if;
  delete from store_branches where id = branch_id_input;
  perform sync_kroger_deal_store(v_household);
end;
$$;
revoke all on function remove_store_branch(uuid) from public, anon;
grant execute on function remove_store_branch(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Copy the branches chosen before, then retire the old paths
-- ---------------------------------------------------------------------

-- Every chain someone gave a branch is a store the household follows
insert into stores (household_id, name, created_by, following)
select distinct on (l.household_id, lower(left(btrim(l.merchant), 60)))
       l.household_id, left(btrim(l.merchant), 60), l.updated_by, true
  from flipp_store_locations l
 where (l.location_id is not null or l.store_name is not null or l.address is not null)
   and not exists (select 1 from stores s where s.household_id = l.household_id and lower(s.name) = lower(left(btrim(l.merchant), 60)))
on conflict do nothing;

insert into store_branches (household_id, store_id, source, source_id, name, address, postal_code, added_by, created_at)
select l.household_id, s.id,
       case when l.location_id is not null then 'kroger' else 'manual' end,
       l.location_id,
       left(coalesce(nullif(btrim(l.location_label), ''), nullif(btrim(l.store_name), ''), l.merchant), 120),
       case when l.location_id is null then nullif(left(btrim(coalesce(l.address, '')), 160), '') end,
       case when l.postal_code ~ '^\d{5}(-\d{4})?$' then l.postal_code end,
       l.updated_by, l.updated_at
  from flipp_store_locations l
  join stores s on s.household_id = l.household_id and lower(s.name) = lower(left(btrim(l.merchant), 60))
 where l.location_id is not null or l.store_name is not null or l.address is not null
on conflict do nothing;

-- A Kroger store the Host chose on the Deals tab, with no branch copied above
insert into stores (household_id, name, following)
select d.household_id, 'Kroger', true
  from deal_settings d
 where d.kroger_location_id is not null
   and not exists (select 1 from stores s where s.household_id = d.household_id and lower(s.name) = 'kroger')
on conflict do nothing;

insert into store_branches (household_id, store_id, source, source_id, name)
select d.household_id, s.id, 'kroger', d.kroger_location_id, left(coalesce(nullif(btrim(d.kroger_store_label), ''), 'Kroger'), 120)
  from deal_settings d
  join stores s on s.household_id = d.household_id and lower(s.name) = 'kroger'
 where d.kroger_location_id is not null
   and not exists (select 1 from store_branches b where b.household_id = d.household_id and b.source = 'kroger')
on conflict do nothing;

comment on table flipp_store_locations is
  'Superseded by store_branches (store_picker_phase73); copied there and no longer written.';

-- The app deployed before this one still calls these two. Until it is
-- replaced they write through store_branches, so both apps agree; a later
-- migration drops them once nothing calls them.
create or replace function set_flipp_branch(
  p_household uuid,
  p_merchant text,
  p_location_id text,
  p_location_label text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store uuid;
begin
  if not is_active_member(p_household) then
    raise exception 'Only someone in this household can choose its store.' using errcode = '42501';
  end if;
  if nullif(btrim(coalesce(p_location_id, '')), '') is null then
    raise exception 'Pick one of the branches.' using errcode = '22023';
  end if;
  v_store := follow_store(p_household, p_merchant);
  if lower(p_merchant) like '%kroger%' then
    -- The old picker meant one branch per chain
    delete from store_branches where store_id = v_store and source = 'kroger' and source_id <> btrim(p_location_id);
    perform add_store_branch(v_store, 'kroger', p_location_id, coalesce(nullif(btrim(p_location_label), ''), p_merchant),
                             null, null, null, null, null, null);
    delete from deals where household_id = p_household and source = 'kroger';
  end if;
end;
$$;
revoke all on function set_flipp_branch(uuid, text, text, text) from public, anon;
grant execute on function set_flipp_branch(uuid, text, text, text) to authenticated;

create or replace function set_deal_store(household_id_input uuid, location_id_input text, label_input text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store uuid;
begin
  if not has_permission(household_id_input, 'manage_household') then
    raise exception 'Only the Host can choose the store for deals.';
  end if;
  v_store := follow_store(household_id_input, 'Kroger');
  delete from store_branches where household_id = household_id_input and source = 'kroger';
  if nullif(btrim(coalesce(location_id_input, '')), '') is not null then
    perform add_store_branch(v_store, 'kroger', location_id_input, coalesce(nullif(btrim(label_input), ''), 'Kroger'),
                             null, null, null, null, null, null);
  else
    perform sync_kroger_deal_store(household_id_input);
  end if;
  delete from deals where household_id = household_id_input and source = 'kroger';
end;
$$;
revoke all on function set_deal_store(uuid, text, text) from public, anon;
grant execute on function set_deal_store(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 7. The store directory: OpenStreetMap answers kept per area
-- ---------------------------------------------------------------------
-- Written and read only by the store-directory function (service role), so a
-- ZIP's stores are asked about at most once a month however often anyone
-- opens the picker.
create table if not exists store_directory (
  area_key    text primary key check (char_length(area_key) between 3 and 120),
  label       text check (label is null or char_length(label) <= 160),
  zip         text check (zip is null or zip ~ '^\d{5}$'),
  lat         double precision not null check (lat between -90 and 90),
  lon         double precision not null check (lon between -180 and 180),
  places      jsonb not null default '[]'::jsonb,
  fetched_at  timestamptz not null default now()
);
alter table store_directory enable row level security;
revoke all on store_directory from anon, authenticated;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'store-directory-tidy') then
    perform cron.unschedule('store-directory-tidy');
  end if;
  perform cron.schedule('store-directory-tidy', '50 5 * * *',
    $c$delete from public.store_directory where fetched_at < now() - interval '60 days'$c$);
end;
$$;

-- ---------------------------------------------------------------------
-- Check queries (run in the SQL editor after applying)
-- ---------------------------------------------------------------------
-- select column_name, data_type, column_default from information_schema.columns
--  where table_name = 'stores' and column_name = 'following';                      -- boolean | true
-- select relrowsecurity from pg_class where relname in ('store_branches', 'store_directory'); -- t, t
-- select policyname, cmd from pg_policies where tablename = 'store_branches';     -- store_branches_select | SELECT (only)
-- select count(*) from pg_policies where tablename = 'store_directory';           -- 0
-- select has_table_privilege('authenticated', 'store_directory', 'select');       -- false
-- select tablename from pg_publication_tables
--  where pubname = 'supabase_realtime' and tablename = 'store_branches';          -- store_branches
-- select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon,
--        has_function_privilege('authenticated', p.oid, 'execute') as signed_in
--   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--  where n.nspname = 'public'
--    and p.proname in ('follow_store', 'unfollow_store', 'add_store_branch', 'remove_store_branch',
--                      'sync_kroger_deal_store', 'replace_household_deals')
--  order by 1;  -- anon false everywhere; signed_in true for the four choosing functions only
-- select proname, has_function_privilege('anon', oid, 'execute') from pg_proc
--  where proname in ('set_flipp_branch', 'set_deal_store');                     -- both present, anon false
-- select column_name from information_schema.columns where table_name = 'deals' and column_name = 'branch_id'; -- branch_id
-- select (select count(*) from flipp_store_locations where location_id is not null or store_name is not null or address is not null) as old_rows,
--        (select count(*) from store_branches) as branches;                       -- branches >= old_rows
-- select d.household_id, d.kroger_location_id, b.source_id
--   from deal_settings d left join store_branches b on b.household_id = d.household_id and b.source = 'kroger'
--  where d.kroger_location_id is not null;                                         -- source_id matches on every row
-- select jobname, schedule from cron.job where jobname = 'store-directory-tidy';   -- 50 5 * * *
