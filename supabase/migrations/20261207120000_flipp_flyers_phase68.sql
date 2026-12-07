-- =====================================================================
-- Veldrune: Flipp flyers (phase 68, Dec 7, 2026)
-- Run BEFORE the app that reads flipp_flyers is deployed, then deploy the
-- flipp-flyers function. Regenerate src/lib/database.types.ts afterwards.
--
-- Owner's ask: bring in deals and flyers from anything Flipp provides, on the
-- Weekly ad tab. Flipp is the aggregator behind most grocery stores' weekly ad
-- pages; its two JSON endpoints answer for US ZIPs (checked live for 37203 and
-- 90210) and Canadian postal codes, and hand back a store's flyers and each
-- flyer's priced items. The endpoints are undocumented and the data belongs to
-- Flipp and the stores, so:
--
--   * the feature is OFF until a Host turns it on (flipp_settings.enabled),
--   * only a ZIP code leaves Veldrune, once a day or on a Host's refresh,
--   * the app shows the store's own thumbnail and item images, and credits
--     Flipp on the tab.
--
-- flipp_flyers and flipp_items are replaced whole on each look by the
-- flipp-flyers function (service role), exactly as find-deals replaces
-- weekly_ad_items.
-- =====================================================================

create table if not exists flipp_settings (
  household_id  uuid primary key references households(id) on delete cascade,
  -- Off until the Host says yes: no ZIP leaves Veldrune before that
  enabled       boolean not null default false,
  -- The postal code sent to Flipp; empty means the garden's own ZIP
  zip           text check (zip is null or zip ~ '^\d{5}$'),
  updated_at    timestamptz not null default now()
);

create table if not exists flipp_flyers (
  household_id   uuid not null references households(id) on delete cascade,
  flyer_id       bigint not null,
  merchant       text not null check (char_length(merchant) between 1 and 120),
  merchant_logo  text check (merchant_logo is null or merchant_logo ~ '^https://'),
  thumbnail      text check (thumbnail is null or thumbnail ~ '^https://'),
  valid_from     timestamptz,
  valid_to       timestamptz,
  item_count     integer not null default 0 check (item_count >= 0),
  fetched_at     timestamptz not null default now(),
  primary key (household_id, flyer_id)
);
create index if not exists flipp_flyers_household_idx on flipp_flyers (household_id, merchant);

create table if not exists flipp_items (
  household_id  uuid not null references households(id) on delete cascade,
  item_id       bigint not null,
  flyer_id      bigint not null,
  name          text not null check (char_length(name) between 1 and 200),
  brand         text check (brand is null or char_length(brand) <= 80),
  price_cents   integer not null check (price_cents > 0),
  image_url     text check (image_url is null or image_url ~ '^https://'),
  valid_from    timestamptz,
  valid_to      timestamptz,
  primary key (household_id, item_id)
);
create index if not exists flipp_items_flyer_idx on flipp_items (household_id, flyer_id, price_cents);

alter table flipp_settings enable row level security;
alter table flipp_flyers enable row level security;
alter table flipp_items enable row level security;

drop policy if exists flipp_settings_select on flipp_settings;
create policy flipp_settings_select on flipp_settings for select using (is_active_member(household_id));

drop policy if exists flipp_flyers_select on flipp_flyers;
create policy flipp_flyers_select on flipp_flyers for select using (is_active_member(household_id));

drop policy if exists flipp_items_select on flipp_items;
create policy flipp_items_select on flipp_items for select using (is_active_member(household_id));
-- No insert, update or delete policies: only the flipp-flyers function writes,
-- and only the Host changes the settings, through set_flipp_settings below.

alter table deal_runs add column if not exists flipp_run_at timestamptz;
alter table deal_runs add column if not exists flipp_flyers integer not null default 0;
alter table deal_runs add column if not exists flipp_items integer not null default 0;
alter table deal_runs add column if not exists flipp_error text;

-- ---------------------------------------------------------------------
-- The Host turns flyers on (or off) and may name a different ZIP
-- ---------------------------------------------------------------------
create or replace function set_flipp_settings(household_id_input uuid, enabled_input boolean, zip_input text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not has_permission(household_id_input, 'manage_household') then
    raise exception 'Only the Host can turn flyers on.';
  end if;

  insert into flipp_settings (household_id, enabled, zip, updated_at)
  values (household_id_input, coalesce(enabled_input, false), nullif(trim(zip_input), ''), now())
  on conflict (household_id) do update
    set enabled = excluded.enabled,
        zip = excluded.zip,
        updated_at = now();

  -- Turning it off takes the flyers with it: nothing fetched from Flipp stays
  if not coalesce(enabled_input, false) then
    delete from flipp_flyers where household_id = household_id_input;
    delete from flipp_items where household_id = household_id_input;
  end if;
end;
$$;

grant execute on function set_flipp_settings(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- The function replaces a household's flyers in one transaction
-- ---------------------------------------------------------------------
create or replace function replace_household_flipp(household_id_input uuid, flyers_input jsonb, items_input jsonb)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  flyer_rows integer;
  item_rows integer;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the flipp-flyers function replaces the flyers.';
  end if;

  delete from flipp_items where household_id = household_id_input;
  delete from flipp_flyers where household_id = household_id_input;

  insert into flipp_flyers (household_id, flyer_id, merchant, merchant_logo, thumbnail, valid_from, valid_to, item_count, fetched_at)
  select household_id_input, f.flyer_id, f.merchant, f.merchant_logo, f.thumbnail, f.valid_from, f.valid_to, coalesce(f.item_count, 0), now()
    from jsonb_to_recordset(coalesce(flyers_input, '[]'::jsonb)) as f(
      flyer_id bigint,
      merchant text,
      merchant_logo text,
      thumbnail text,
      valid_from timestamptz,
      valid_to timestamptz,
      item_count integer
    );
  get diagnostics flyer_rows = row_count;

  insert into flipp_items (household_id, item_id, flyer_id, name, brand, price_cents, image_url, valid_from, valid_to)
  select household_id_input, i.item_id, i.flyer_id, i.name, i.brand, i.price_cents, i.image_url, i.valid_from, i.valid_to
    from jsonb_to_recordset(coalesce(items_input, '[]'::jsonb)) as i(
      item_id bigint,
      flyer_id bigint,
      name text,
      brand text,
      price_cents integer,
      image_url text,
      valid_from timestamptz,
      valid_to timestamptz
    );
  get diagnostics item_rows = row_count;

  return jsonb_build_object('flyers', flyer_rows, 'items', item_rows);
end;
$$;

revoke all on function replace_household_flipp(uuid, jsonb, jsonb) from public, anon, authenticated;
grant execute on function replace_household_flipp(uuid, jsonb, jsonb) to service_role;

-- ---------------------------------------------------------------------
-- Check queries
-- ---------------------------------------------------------------------
-- select relrowsecurity from pg_class
--   where relname in ('flipp_settings', 'flipp_flyers', 'flipp_items');             -- three true
-- select tablename, policyname, cmd from pg_policies
--   where tablename like 'flipp%';                                                 -- three SELECT policies
-- select proname from pg_proc where proname in ('set_flipp_settings', 'replace_household_flipp');
-- select column_name from information_schema.columns
--   where table_name = 'deal_runs' and column_name like 'flipp\_%' order by 1;      -- 4 columns
