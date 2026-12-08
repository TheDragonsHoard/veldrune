-- =====================================================================
-- kroger_stock_phase75: what Kroger says it has, per store
-- Dec 7, 2026, owner's request: Kroger per-store stock levels on the
-- shopping list.
--
-- Kroger's free Products API returns items[].inventory.stockLevel (HIGH,
-- LOW, TEMPORARILY_OUT_OF_STOCK) when the request carries
-- filter.locationId. find-deals already asks it that way for every chosen
-- Kroger branch, so the stock arrives with the price look: no extra request,
-- no new service.
--
-- It lives in its own table rather than on deals: most items on the list
-- aren't on sale, and a stock level belongs to an item at a branch, not to a
-- discount. A row is one item at one Kroger store, replaced all at once by
-- the look that found it (replace_household_stock), so a failed look keeps the
-- last answer instead of emptying the list.
--
-- Who reads it: any active member (select only). Who writes it: only
-- find-deals, with the service role. Only item names and Kroger store numbers
-- leave Veldrune for it.
--
-- Run before the app that reads store_stock. Then redeploy find-deals.
-- =====================================================================

create table if not exists store_stock (
  household_id  uuid not null references households (id) on delete cascade,
  -- Kroger's own locationId, the number its prices are asked at
  location_id   text not null check (char_length(btrim(location_id)) between 1 and 40),
  -- The list item's key, the same ingredient_key() find-deals matches with
  item_key      text not null check (char_length(btrim(item_key)) between 1 and 120),
  item_name     text not null check (char_length(btrim(item_name)) between 1 and 120),
  product_name  text check (product_name is null or char_length(product_name) <= 200),
  stock_level   text not null check (stock_level in ('high', 'low', 'out')),
  checked_at    timestamptz not null default now(),
  primary key (household_id, location_id, item_key)
);

alter table store_stock enable row level security;

drop policy if exists store_stock_select on store_stock;
create policy store_stock_select on store_stock
  for select using (is_active_member(household_id));

-- Nobody in the app writes it; the function below does, with the service role
revoke insert, update, delete on store_stock from anon, authenticated;

comment on table store_stock is
  'Kroger''s stock level for each watched item at each chosen Kroger store, replaced by find-deals (kroger_stock_phase75).';

-- ---------------------------------------------------------------------
-- One look replaces a household's stock in one transaction
-- ---------------------------------------------------------------------
create or replace function replace_household_stock(household_id_input uuid, rows_input jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted integer;
begin
  delete from store_stock where household_id = household_id_input;

  insert into store_stock (household_id, location_id, item_key, item_name, product_name, stock_level, checked_at)
  select household_id_input,
         left(btrim(r ->> 'location_id'), 40),
         left(btrim(r ->> 'item_key'), 120),
         left(btrim(r ->> 'item_name'), 120),
         nullif(left(btrim(coalesce(r ->> 'product_name', '')), 200), ''),
         r ->> 'stock_level',
         coalesce((r ->> 'checked_at')::timestamptz, now())
    from jsonb_array_elements(coalesce(rows_input, '[]'::jsonb)) r
   where nullif(btrim(coalesce(r ->> 'location_id', '')), '') is not null
     and nullif(btrim(coalesce(r ->> 'item_key', '')), '') is not null
     and r ->> 'stock_level' in ('high', 'low', 'out');

  get diagnostics inserted = row_count;
  return inserted;
end;
$$;
revoke all on function replace_household_stock(uuid, jsonb) from public, anon, authenticated;
grant execute on function replace_household_stock(uuid, jsonb) to service_role;

-- ---------------------------------------------------------------------
-- Checks to run in the SQL editor after applying
-- ---------------------------------------------------------------------
--   select household_id, location_id, count(*) from store_stock group by 1, 2;
--   select item_name, stock_level, checked_at from store_stock order by checked_at desc limit 10;
--   select policyname, cmd from pg_policies where tablename = 'store_stock';
--     -- one SELECT policy for members, nothing else
--   select has_function_privilege('authenticated', 'replace_household_stock(uuid, jsonb)', 'execute');
--     -- false
