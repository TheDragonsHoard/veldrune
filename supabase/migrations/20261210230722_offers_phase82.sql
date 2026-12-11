-- =====================================================================
-- offers_phase82: the weekly offers system, part 1 (data)
-- Dec 10, 2026, owner's request: one offers table that any source adapter
-- fills, separate from the shopping list and joined to it by one function.
--
--   * retail_stores and retail_locations are a shared, read-only catalogue.
--     Households keep their own stores and store_branches rows (everything
--     that reads them is unchanged); each now links to its catalogue entry,
--     kept in step by triggers. A store a household typed itself joins the
--     catalogue by name, and a branch it typed by ZIP only (owner decision 3):
--     never who added it, never a typed street address.
--   * offers: one row per offer, from any source. `source` is free text with
--     a format check rather than a fixed list, so a new adapter needs no
--     schema change. household_id null means a shared source (a future
--     licensed feed); manual and flyer offers always carry their household.
--     Only functions write offers.
--   * offer_price_history: every price an offer was seen at, one row per
--     store, item, unit, source and day, kept after the offer itself is gone.
--     price_changes() reads it for a household; admin_price_trends() gives the
--     platform admin totals across households (owner request, Dec 10, 2026).
--   * offer_source_runs: when each adapter ran, what it found, what failed.
--   * offer_settings: the household's trend window and flyer retention.
--   * shopping_items.offer_id and offer_ends_on: the list item's link to the
--     offer it came from. add_offer_to_list() is the only bridge between the
--     two systems.
--
-- Run before the app reads offers. Nothing to redeploy: no function reads
-- these tables yet (part 2 adds the adapters).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. The shared catalogue of stores and their locations
-- ---------------------------------------------------------------------
create table if not exists retail_stores (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  -- One entry per chain however a household typed it: "Food  Lion" is "food lion"
  name_key text generated always as (lower(regexp_replace(btrim(name), '\s+', ' ', 'g'))) stored,
  created_at timestamptz not null default now()
);
create unique index if not exists retail_stores_name_key_idx on retail_stores (name_key);

create table if not exists retail_locations (
  id uuid primary key default gen_random_uuid(),
  retail_store_id uuid not null references retail_stores (id) on delete cascade,
  -- Where the location came from: 'osm', 'kroger', 'manual', or a future source
  source text not null check (source ~ '^[a-z][a-z0-9_]{1,39}$'),
  -- The source's own id for the place, when it has one
  source_id text check (source_id is null or char_length(source_id) between 1 and 120),
  address text check (address is null or char_length(address) <= 200),
  city text check (city is null or char_length(city) <= 80),
  state text check (state is null or char_length(state) <= 40),
  postal_code text check (postal_code is null or char_length(postal_code) <= 12),
  lat numeric check (lat is null or lat between -90 and 90),
  lon numeric check (lon is null or lon between -180 and 180),
  created_at timestamptz not null default now()
);
-- A place a source names is one row however many households chose it
create unique index if not exists retail_locations_source_idx
  on retail_locations (source, source_id) where source_id is not null;
-- A typed place is one row per chain, source and ZIP
create unique index if not exists retail_locations_typed_idx
  on retail_locations (retail_store_id, source, coalesce(postal_code, '')) where source_id is null;

alter table stores add column if not exists retail_store_id uuid references retail_stores (id) on delete set null;
alter table store_branches add column if not exists retail_location_id uuid references retail_locations (id) on delete set null;
create index if not exists stores_retail_store_idx on stores (retail_store_id);
create index if not exists store_branches_retail_location_idx on store_branches (retail_location_id);

comment on table retail_stores is
  'Shared catalogue of chains (offers_phase82). Any signed-in person reads it; only functions write it.';
comment on table retail_locations is
  'Shared catalogue of store locations (offers_phase82). A typed location keeps only its ZIP.';

-- The catalogue entry for a store name, added the first time it is seen. Internal.
create or replace function retail_store_for(name_input text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text := left(regexp_replace(btrim(coalesce(name_input, '')), '\s+', ' ', 'g'), 120);
  v_id uuid;
begin
  if v_name = '' then
    return null;
  end if;
  insert into retail_stores (name) values (v_name)
  on conflict (name_key) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from retail_stores where name_key = lower(v_name);
  end if;
  return v_id;
end;
$$;
revoke all on function retail_store_for(text) from public, anon, authenticated;

-- The catalogue entry for a household's branch. A place from a source keeps its
-- address; a place the household typed keeps only its ZIP (owner decision 3).
create or replace function retail_location_for(branch store_branches)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store uuid;
  v_source text := coalesce(nullif(btrim(branch.source), ''), 'manual');
  v_typed boolean := branch.source_id is null or v_source = 'manual';
  v_postal text := nullif(btrim(coalesce(branch.postal_code, '')), '');
  v_id uuid;
begin
  select retail_store_id into v_store from stores where id = branch.store_id;
  if v_store is null then
    return null;
  end if;

  if v_typed then
    select id into v_id
      from retail_locations
     where retail_store_id = v_store and source = v_source and source_id is null
       and coalesce(postal_code, '') = coalesce(v_postal, '');
    if v_id is null then
      insert into retail_locations (retail_store_id, source, postal_code)
      values (v_store, v_source, v_postal)
      on conflict do nothing
      returning id into v_id;
    end if;
    if v_id is null then
      -- Another branch added the same place a moment ago
      select id into v_id
        from retail_locations
       where retail_store_id = v_store and source = v_source and source_id is null
         and coalesce(postal_code, '') = coalesce(v_postal, '');
    end if;
    return v_id;
  end if;

  select id into v_id from retail_locations where source = v_source and source_id = branch.source_id;
  if v_id is null then
    insert into retail_locations (retail_store_id, source, source_id, address, city, state, postal_code, lat, lon)
    values (v_store, v_source, left(branch.source_id, 120), left(branch.address, 200), left(branch.city, 80),
            left(branch.state, 40), left(v_postal, 12), branch.lat, branch.lon)
    on conflict do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from retail_locations where source = v_source and source_id = branch.source_id;
    end if;
  end if;
  return v_id;
end;
$$;
revoke all on function retail_location_for(store_branches) from public, anon, authenticated;

-- Keep each household store and branch linked to the catalogue
create or replace function stores_link_retail()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.retail_store_id := retail_store_for(new.name);
  return new;
end;
$$;
revoke all on function stores_link_retail() from public, anon, authenticated;

drop trigger if exists stores_link_retail on stores;
create trigger stores_link_retail
  before insert or update of name on stores
  for each row execute function stores_link_retail();

create or replace function store_branches_link_retail()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.retail_location_id := retail_location_for(new);
  return new;
end;
$$;
revoke all on function store_branches_link_retail() from public, anon, authenticated;

drop trigger if exists store_branches_link_retail on store_branches;
create trigger store_branches_link_retail
  before insert or update of store_id, source, source_id, postal_code on store_branches
  for each row execute function store_branches_link_retail();

-- Link what is already there. These update only the new columns, so the
-- triggers above (which fire on name and place changes) don't run again.
update stores set retail_store_id = retail_store_for(name) where retail_store_id is null;
update store_branches b set retail_location_id = retail_location_for(b) where retail_location_id is null;

-- ---------------------------------------------------------------------
-- 2. Offers, from any source
-- ---------------------------------------------------------------------
create table if not exists offers (
  id uuid primary key default gen_random_uuid(),
  -- Null: a shared source every household may see. Manual and flyer offers name their household.
  household_id uuid references households (id) on delete cascade,
  source text not null check (source ~ '^[a-z][a-z0-9_]{1,39}$'),
  -- The adapter's own id for the offer, so a second run updates it instead of adding it twice
  source_ref text check (source_ref is null or char_length(source_ref) between 1 and 200),
  retail_store_id uuid references retail_stores (id) on delete set null,
  retail_location_id uuid references retail_locations (id) on delete set null,
  -- The store as the source named it, for an offer the catalogue couldn't place
  store_label text check (store_label is null or char_length(store_label) between 1 and 200),
  product_name text not null check (char_length(btrim(product_name)) between 1 and 200),
  -- Matched to list items and history the way the rest of the app matches names
  item_key text generated always as (ingredient_key(product_name)) stored,
  price_cents integer not null check (price_cents between 0 and 9999999),
  unit text not null default 'each' check (char_length(btrim(unit)) between 1 and 40),
  starts_on date,
  ends_on date,
  fetched_at timestamptz not null default now(),
  -- The flyer it was read from (flyer_uploads arrives in part 4)
  upload_id uuid,
  created_by uuid references people (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint offers_dates_check check (ends_on is null or starts_on is null or ends_on >= starts_on),
  constraint offers_store_check check (retail_store_id is not null or store_label is not null)
);
create unique index if not exists offers_source_ref_idx
  on offers (source, household_id, source_ref) nulls not distinct where source_ref is not null;
create index if not exists offers_household_dates_idx on offers (household_id, ends_on);
create index if not exists offers_item_key_idx on offers (item_key);
create index if not exists offers_store_idx on offers (retail_store_id);

comment on table offers is
  'Normalized offers from every source adapter (offers_phase82). Members read their household''s; '
  'everyone reads shared ones; only functions write.';

-- ---------------------------------------------------------------------
-- 3. Price history, kept after offers expire
-- ---------------------------------------------------------------------
create table if not exists offer_price_history (
  id bigint generated always as identity primary key,
  household_id uuid references households (id) on delete cascade,
  retail_store_id uuid references retail_stores (id) on delete cascade,
  store_label text,
  item_key text not null,
  product_name text not null,
  unit text not null,
  source text not null,
  price_cents integer not null check (price_cents >= 0),
  observed_on date not null,
  offer_id uuid references offers (id) on delete set null,
  created_at timestamptz not null default now()
);
-- One price per store, item, unit, source and day: the last one seen that day wins
create unique index if not exists offer_price_history_day_idx on offer_price_history (
  coalesce(household_id, '00000000-0000-0000-0000-000000000000'::uuid),
  coalesce(retail_store_id::text, lower(coalesce(store_label, ''))),
  item_key, unit, source, observed_on
);
create index if not exists offer_price_history_item_idx on offer_price_history (item_key, observed_on);
create index if not exists offer_price_history_household_idx on offer_price_history (household_id, observed_on);

comment on table offer_price_history is
  'Every price an offer was seen at (offers_phase82), written by trigger, read through price_changes() '
  'and admin_price_trends().';

create or replace function offers_record_price()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into offer_price_history (household_id, retail_store_id, store_label, item_key, product_name,
                                   unit, source, price_cents, observed_on, offer_id)
  values (new.household_id, new.retail_store_id, new.store_label, new.item_key, new.product_name,
          new.unit, new.source, new.price_cents,
          (new.fetched_at at time zone household_time_zone(new.household_id))::date, new.id)
  on conflict (
    coalesce(household_id, '00000000-0000-0000-0000-000000000000'::uuid),
    coalesce(retail_store_id::text, lower(coalesce(store_label, ''))),
    item_key, unit, source, observed_on
  )
  do update set price_cents = excluded.price_cents,
                product_name = excluded.product_name,
                offer_id = excluded.offer_id;
  return new;
end;
$$;
revoke all on function offers_record_price() from public, anon, authenticated;

drop trigger if exists offers_record_price on offers;
create trigger offers_record_price
  after insert or update of price_cents, unit, fetched_at on offers
  for each row execute function offers_record_price();

-- ---------------------------------------------------------------------
-- 4. Source runs and household settings
-- ---------------------------------------------------------------------
create table if not exists offer_source_runs (
  id bigint generated always as identity primary key,
  source text not null check (source ~ '^[a-z][a-z0-9_]{1,39}$'),
  -- Null: a run for a shared source, not one household
  household_id uuid references households (id) on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  offers_found integer not null default 0 check (offers_found >= 0),
  error text check (error is null or char_length(error) <= 500)
);
create index if not exists offer_source_runs_source_idx on offer_source_runs (source, started_at desc);
create index if not exists offer_source_runs_household_idx on offer_source_runs (household_id, started_at desc);

create table if not exists offer_settings (
  household_id uuid primary key references households (id) on delete cascade,
  -- How far back purchase trends look, in days (owner decision 6)
  trend_days integer not null default 90 check (trend_days between 30 and 365),
  -- How long an uploaded flyer is kept; 0 deletes it once reviewed (owner decision 5)
  flyer_retention_days integer not null default 30 check (flyer_retention_days in (0, 7, 30, 90)),
  updated_at timestamptz not null default now(),
  updated_by uuid references people (id) on delete set null
);

-- ---------------------------------------------------------------------
-- 5. The list item's link to its offer
-- ---------------------------------------------------------------------
alter table shopping_items add column if not exists offer_id uuid references offers (id) on delete set null;
-- Copied from the offer, so the item still says when the sale ended after the offer is gone
alter table shopping_items add column if not exists offer_ends_on date;
create index if not exists shopping_items_offer_idx on shopping_items (offer_id);

-- Members may update any column of a list item, so the link is checked here:
-- an item can only point at an offer its own household can see.
create or replace function shopping_items_offer_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.offer_id is not null and not exists (
    select 1 from offers o
     where o.id = new.offer_id and (o.household_id is null or o.household_id = new.household_id)
  ) then
    raise exception 'That offer isn''t one this household can see.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function shopping_items_offer_check() from public, anon, authenticated;

drop trigger if exists shopping_items_offer_check on shopping_items;
create trigger shopping_items_offer_check
  before insert or update of offer_id, household_id on shopping_items
  for each row execute function shopping_items_offer_check();

-- ---------------------------------------------------------------------
-- 6. Who reads what. Nobody writes these tables from the app.
-- ---------------------------------------------------------------------
alter table retail_stores enable row level security;
alter table retail_locations enable row level security;
alter table offers enable row level security;
alter table offer_price_history enable row level security;
alter table offer_source_runs enable row level security;
alter table offer_settings enable row level security;

drop policy if exists retail_stores_select on retail_stores;
create policy retail_stores_select on retail_stores for select to authenticated using (true);
drop policy if exists retail_locations_select on retail_locations;
create policy retail_locations_select on retail_locations for select to authenticated using (true);

drop policy if exists offers_select on offers;
create policy offers_select on offers for select to authenticated
  using (household_id is null or is_active_member(household_id));

drop policy if exists offer_price_history_select on offer_price_history;
create policy offer_price_history_select on offer_price_history for select to authenticated
  using (household_id is null or is_active_member(household_id));

drop policy if exists offer_source_runs_select on offer_source_runs;
create policy offer_source_runs_select on offer_source_runs for select to authenticated
  using (household_id is not null and is_active_member(household_id));

drop policy if exists offer_settings_select on offer_settings;
create policy offer_settings_select on offer_settings for select to authenticated
  using (is_active_member(household_id));

revoke all on retail_stores, retail_locations, offers, offer_price_history, offer_source_runs, offer_settings
  from anon, authenticated;
grant select on retail_stores, retail_locations, offers, offer_price_history, offer_source_runs, offer_settings
  to authenticated;

-- ---------------------------------------------------------------------
-- 7. The bridge: one tap puts an offer on the list
-- ---------------------------------------------------------------------
-- The household's local day, for "this week's offers" and trends
create or replace function household_today(hid uuid)
returns date
language sql
stable
security definer
set search_path = public
as $$
  select (now() at time zone household_time_zone(hid))::date
$$;
revoke all on function household_today(uuid) from public, anon;
grant execute on function household_today(uuid) to authenticated;

-- Adds the offer to the household's list and returns the item's id. Filed
-- under the store the caller chose, else the household's own store for that
-- chain (one it follows first). The offer's price fills the line as an
-- estimate, so totals include it but Spending counts it only once someone
-- saves the price they paid. Tapping twice returns the item already waiting.
create or replace function add_offer_to_list(
  household_id_input uuid,
  offer_id_input uuid,
  store_id_input uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_offer offers%rowtype;
  v_store uuid;
  v_item uuid;
  v_me uuid := current_person_id();
begin
  if not is_active_member(household_id_input) then
    raise exception 'Only someone in this household can add to its list.' using errcode = '42501';
  end if;

  select * into v_offer from offers
   where id = offer_id_input and (household_id is null or household_id = household_id_input);
  if not found then
    raise exception 'That offer isn''t available any more.' using errcode = 'P0002';
  end if;

  select id into v_item from shopping_items
   where household_id = household_id_input and offer_id = offer_id_input and checked_at is null
   limit 1;
  if v_item is not null then
    return v_item;
  end if;

  if store_id_input is not null then
    select id into v_store from stores where id = store_id_input and household_id = household_id_input;
    if v_store is null then
      raise exception 'That store isn''t one of this household''s.' using errcode = '42501';
    end if;
  elsif v_offer.retail_store_id is not null then
    select id into v_store from stores
     where household_id = household_id_input and retail_store_id = v_offer.retail_store_id
     order by following desc, created_at
     limit 1;
  end if;

  insert into shopping_items (household_id, name, store_id, added_by, price_cents, price_is_estimate,
                              offer_id, offer_ends_on)
  values (household_id_input, left(btrim(v_offer.product_name), 120), v_store, v_me, v_offer.price_cents, true,
          v_offer.id, v_offer.ends_on)
  returning id into v_item;
  return v_item;
end;
$$;
revoke all on function add_offer_to_list(uuid, uuid, uuid) from public, anon;
grant execute on function add_offer_to_list(uuid, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Reading: matches, trends and price changes
-- ---------------------------------------------------------------------
-- Items waiting on the list that a current offer matches, every match per item
create or replace function shopping_offer_matches(hid uuid)
returns table (
  item_id uuid,
  item_name text,
  offer_id uuid,
  product_name text,
  price_cents integer,
  unit text,
  starts_on date,
  ends_on date,
  source text,
  fetched_at timestamptz,
  retail_store_id uuid,
  store_name text
)
language sql
stable
security definer
set search_path = public
as $$
  select si.id, si.name, o.id, o.product_name, o.price_cents, o.unit, o.starts_on, o.ends_on,
         o.source, o.fetched_at, o.retail_store_id, coalesce(rs.name, o.store_label)
    from shopping_items si
    join offers o on o.item_key = ingredient_key(si.name)
    left join retail_stores rs on rs.id = o.retail_store_id
   where is_active_member(hid)
     and si.household_id = hid
     and si.checked_at is null
     and (o.household_id is null or o.household_id = hid)
     and (o.starts_on is null or o.starts_on <= household_today(hid))
     and (o.ends_on is null or o.ends_on >= household_today(hid))
   order by si.name, o.price_cents
$$;
revoke all on function shopping_offer_matches(uuid) from public, anon;
grant execute on function shopping_offer_matches(uuid) to authenticated;

-- Items the household buys again and again, from its own shopping history
-- (shopping_prices: checked-off prices and receipts), over a window of
-- days_input days, or the household's trend_days setting, or 90.
-- Bought on two or more days to count; the next likely day is the last
-- purchase plus the average gap.
create or replace function purchase_trends(hid uuid, days_input integer default null)
returns table (
  item_key text,
  item_name text,
  times_bought integer,
  first_bought date,
  last_bought date,
  average_gap_days numeric,
  next_likely date,
  usual_store_id uuid,
  window_days integer
)
language sql
stable
security definer
set search_path = public
as $$
  with settings as (
    select greatest(30, least(365, coalesce(
             days_input,
             (select trend_days from offer_settings where household_id = hid),
             90))) as days,
           household_time_zone(hid) as tz
  ),
  bought as (
    select p.item_key, p.item_name, p.store_id, p.recorded_at,
           (p.recorded_at at time zone s.tz)::date as day
      from shopping_prices p, settings s
     where is_active_member(hid)
       and p.household_id = hid
       and p.replaced_by_receipt is null
       and p.item_key not like '\_\_%'          -- receipts' tax line and other markers
       and p.recorded_at >= now() - make_interval(days => s.days)
  ),
  per_item as (
    select b.item_key,
           (array_agg(b.item_name order by b.recorded_at desc))[1] as item_name,
           count(distinct b.day)::integer as times_bought,
           min(b.day) as first_bought,
           max(b.day) as last_bought,
           mode() within group (order by b.store_id) filter (where b.store_id is not null) as usual_store_id
      from bought b
     group by b.item_key
    having count(distinct b.day) >= 2
  )
  select pi.item_key, pi.item_name, pi.times_bought, pi.first_bought, pi.last_bought,
         round((pi.last_bought - pi.first_bought)::numeric / (pi.times_bought - 1), 1),
         pi.last_bought + round((pi.last_bought - pi.first_bought)::numeric / (pi.times_bought - 1))::integer,
         pi.usual_store_id,
         (select days from settings)
    from per_item pi
   order by 7, pi.item_name
$$;
revoke all on function purchase_trends(uuid, integer) from public, anon;
grant execute on function purchase_trends(uuid, integer) to authenticated;

-- Every time a price the household can see moved, over the last days_input days:
-- its own offers' history and shared sources', each compared with the price
-- the same source saw before at the same store, for the same item and unit.
create or replace function price_changes(hid uuid, days_input integer default 90)
returns table (
  item_key text,
  product_name text,
  store_name text,
  unit text,
  source text,
  previous_cents integer,
  price_cents integer,
  change_cents integer,
  change_percent numeric,
  previous_on date,
  observed_on date
)
language sql
stable
security definer
set search_path = public
as $$
  with seen as (
    select h.item_key, h.product_name, coalesce(rs.name, h.store_label) as store_name, h.unit, h.source,
           h.price_cents, h.observed_on,
           lag(h.price_cents) over w as previous_cents,
           lag(h.observed_on) over w as previous_on
      from offer_price_history h
      left join retail_stores rs on rs.id = h.retail_store_id
     where is_active_member(hid)
       and (h.household_id = hid or h.household_id is null)
    window w as (
      partition by h.household_id, coalesce(h.retail_store_id::text, lower(coalesce(h.store_label, ''))),
                   h.item_key, h.unit, h.source
      order by h.observed_on
    )
  )
  select s.item_key, s.product_name, s.store_name, s.unit, s.source, s.previous_cents, s.price_cents,
         s.price_cents - s.previous_cents,
         case when s.previous_cents > 0
              then round(100.0 * (s.price_cents - s.previous_cents) / s.previous_cents, 1) end,
         s.previous_on, s.observed_on
    from seen s
   where s.previous_cents is not null
     and s.previous_cents <> s.price_cents
     and s.observed_on >= household_today(hid) - greatest(1, least(365, coalesce(days_input, 90)))
   order by s.observed_on desc, s.product_name
$$;
revoke all on function price_changes(uuid, integer) from public, anon;
grant execute on function price_changes(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------
-- 9. The Host's settings
-- ---------------------------------------------------------------------
create or replace function set_offer_settings(
  household_id_input uuid,
  trend_days_input integer,
  retention_days_input integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not has_permission(household_id_input, 'manage_household') then
    raise exception 'Only the Host can change these settings.' using errcode = '42501';
  end if;
  insert into offer_settings (household_id, trend_days, flyer_retention_days, updated_at, updated_by)
  values (household_id_input, trend_days_input, retention_days_input, now(), current_person_id())
  on conflict (household_id) do update
    set trend_days = excluded.trend_days,
        flyer_retention_days = excluded.flyer_retention_days,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;
end;
$$;
revoke all on function set_offer_settings(uuid, integer, integer) from public, anon;
grant execute on function set_offer_settings(uuid, integer, integer) to authenticated;

-- ---------------------------------------------------------------------
-- 10. The platform admin's view: counts and totals, never a household
-- ---------------------------------------------------------------------
-- Each source's last run and what it holds now. Anyone else gets no rows.
create or replace function admin_offer_sources()
returns table (
  source text,
  last_run_at timestamptz,
  last_finished_at timestamptz,
  last_offers_found integer,
  last_error text,
  runs_7d integer,
  failed_7d integer,
  households_7d integer,
  offers_current integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not is_platform_admin() then
    return;
  end if;
  return query
  with names as (
    select r.source from offer_source_runs r
    union
    select o.source from offers o
  ),
  latest as (
    select distinct on (r.source) r.source, r.started_at, r.finished_at, r.offers_found, r.error
      from offer_source_runs r
     order by r.source, r.started_at desc
  ),
  week as (
    select r.source,
           count(*)::integer as runs,
           count(*) filter (where r.error is not null)::integer as failed,
           count(distinct r.household_id)::integer as households
      from offer_source_runs r
     where r.started_at >= now() - interval '7 days'
     group by r.source
  ),
  live as (
    select o.source, count(*)::integer as offers
      from offers o
     where o.ends_on is null or o.ends_on >= current_date
     group by o.source
  )
  select n.source, l.started_at, l.finished_at, l.offers_found, l.error,
         coalesce(w.runs, 0), coalesce(w.failed, 0), coalesce(w.households, 0), coalesce(v.offers, 0)
    from names n
    left join latest l on l.source = n.source
    left join week w on w.source = n.source
    left join live v on v.source = n.source
   order by n.source;
end;
$$;
revoke all on function admin_offer_sources() from public, anon;
grant execute on function admin_offer_sources() to authenticated;

-- How prices moved across Veldrune, by store and item, over the last days_input days.
-- Shared sources always count. A household's own entries count only where at
-- least two households saw that item at that store, so no single household's
-- shopping can be read from the totals, and no household is ever named.
create or replace function admin_price_trends(days_input integer default 90)
returns table (
  store_name text,
  item_key text,
  unit text,
  observations integer,
  households integer,
  first_cents integer,
  last_cents integer,
  low_cents integer,
  high_cents integer,
  change_percent numeric,
  first_seen date,
  last_seen date
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not is_platform_admin() then
    return;
  end if;
  return query
  with recent as (
    select coalesce(h.retail_store_id::text, lower(coalesce(h.store_label, ''))) as store_key,
           coalesce(rs.name, h.store_label) as store_name,
           h.household_id, h.item_key, h.unit, h.price_cents, h.observed_on
      from offer_price_history h
      left join retail_stores rs on rs.id = h.retail_store_id
     where h.observed_on >= current_date - greatest(1, least(365, coalesce(days_input, 90)))
  ),
  reach as (
    select r.store_key, r.item_key, r.unit,
           count(distinct r.household_id)::integer as households
      from recent r
     group by r.store_key, r.item_key, r.unit
  ),
  counted as (
    select r.*, x.households
      from recent r
      join reach x on x.store_key = r.store_key and x.item_key = r.item_key and x.unit = r.unit
     where r.household_id is null or x.households >= 2
  ),
  totals as (
    select max(c.store_name) as store_name, c.item_key, c.unit,
           count(*)::integer as observations,
           max(c.households) as households,
           (array_agg(c.price_cents order by c.observed_on))[1] as first_cents,
           (array_agg(c.price_cents order by c.observed_on desc))[1] as last_cents,
           min(c.price_cents) as low_cents,
           max(c.price_cents) as high_cents,
           min(c.observed_on) as first_seen,
           max(c.observed_on) as last_seen
      from counted c
     group by c.store_key, c.item_key, c.unit
    having count(*) >= 2
  )
  select t.store_name, t.item_key, t.unit, t.observations, t.households,
         t.first_cents, t.last_cents, t.low_cents, t.high_cents,
         case when t.first_cents > 0
              then round(100.0 * (t.last_cents - t.first_cents) / t.first_cents, 1) end,
         t.first_seen, t.last_seen
    from totals t
   order by abs(t.last_cents - t.first_cents)::numeric / greatest(t.first_cents, 1) desc, t.item_key;
end;
$$;
revoke all on function admin_price_trends(integer) from public, anon;
grant execute on function admin_price_trends(integer) to authenticated;

-- ---------------------------------------------------------------------
-- Checks to run in the SQL editor after applying
-- ---------------------------------------------------------------------
--   select count(*) as stores, count(retail_store_id) as linked from stores;
--     -- linked equals stores
--   select count(*) as branches, count(retail_location_id) as linked from store_branches;
--     -- linked equals branches
--   select name, name_key from retail_stores order by name limit 20;
--   select source, count(*), count(address) as with_address from retail_locations group by source;
--     -- 'manual' rows have no address
--   select tablename, policyname, cmd from pg_policies
--    where tablename in ('retail_stores','retail_locations','offers','offer_price_history',
--                        'offer_source_runs','offer_settings') order by 1;
--     -- one SELECT policy each, nothing else
--   select has_table_privilege('authenticated', 'offers', 'insert'),
--          has_table_privilege('anon', 'offers', 'select');
--     -- false, false
--   select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon_can
--     from pg_proc p where p.proname in ('add_offer_to_list','shopping_offer_matches','purchase_trends',
--       'price_changes','set_offer_settings','admin_offer_sources','admin_price_trends','household_today');
--     -- anon_can false on every row
--   select column_name from information_schema.columns
--    where table_name = 'shopping_items' and column_name in ('offer_id', 'offer_ends_on');
--     -- two rows
--   select * from purchase_trends('<your household id>');    -- as yourself, in the app's SQL role
--   select * from admin_offer_sources();                      -- rows only for a platform admin
