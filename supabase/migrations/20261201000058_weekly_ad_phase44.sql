-- =====================================================================
-- Veldrune: the weekly ad
-- Run after deals_phase38.sql, and BEFORE the app that reads
-- weekly_ad_items is deployed. Redeploy find-deals after.
--
-- Owner, Dec 3, 2026: pull in the week's sales to look through. Kroger's free
-- Products API has no circular, so find-deals searches about 90 kinds of
-- groceries at the household's Kroger store (deal_settings) and keeps every
-- product with a sale price. Walmart and Aldi have no free API (Walmart's is
-- for approved affiliates only, Aldi has none), so the app links to their own
-- ad pages instead.
--
--   * weekly_ad_items: the household's current sale items, replaced on each
--     look; readable by members, written only by find-deals.
--   * deal_runs gains when the ad was last fetched, for which store, how
--     many items, and what failed. The daily job refreshes it with the
--     deals; Refresh on the tab works at most once an hour.
-- =====================================================================

create table if not exists weekly_ad_items (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references households(id) on delete cascade,
  product_id     text not null check (char_length(product_id) between 1 and 40),
  department     text not null check (department in (
                   'Produce', 'Meat & Seafood', 'Deli', 'Dairy & Eggs', 'Bakery', 'Pantry', 'Snacks',
                   'Drinks', 'Frozen', 'Household', 'Personal care', 'Baby', 'Pets')),
  name           text not null check (char_length(name) between 1 and 200),
  brand          text check (brand is null or char_length(brand) <= 80),
  size           text check (size is null or char_length(size) <= 40),
  sale_cents     integer not null check (sale_cents > 0),
  regular_cents  integer not null check (regular_cents > sale_cents),
  image_url      text check (image_url is null or image_url ~ '^https://'),
  link           text check (link is null or link ~ '^https://'),
  unique (household_id, product_id)
);
create index if not exists weekly_ad_items_household_idx on weekly_ad_items (household_id, department);

alter table weekly_ad_items enable row level security;
drop policy if exists weekly_ad_items_select on weekly_ad_items;
create policy weekly_ad_items_select on weekly_ad_items for select using (is_active_member(household_id));
-- No insert, update or delete policies: only find-deals (the service role) writes them

alter table deal_runs add column if not exists ad_run_at timestamptz;
alter table deal_runs add column if not exists ad_location_id text;
alter table deal_runs add column if not exists ad_store_label text;
alter table deal_runs add column if not exists ad_items integer not null default 0;
alter table deal_runs add column if not exists ad_error text;

-- ---------------------------------------------------------------------
-- Check queries
-- ---------------------------------------------------------------------
-- select relrowsecurity from pg_class where relname = 'weekly_ad_items';                  -- true
-- select policyname, cmd from pg_policies where tablename = 'weekly_ad_items';            -- one select policy
-- select column_name from information_schema.columns
--   where table_name = 'deal_runs' and column_name like 'ad\_%' order by 1;              -- 5 columns
