-- =====================================================================
-- Veldrune: prices, estimates and coupons on the shopping list
-- Run after pantry_units_phase21.sql (it uses ingredient_key,
-- ingredient_unit and parse_ingredient_amount), and BEFORE the app that
-- reads price_is_estimate and the coupon columns is deployed.
--
--   * shopping_items.price_cents (reserved in phase 5) is the price of the
--     line as listed. price_is_estimate marks a price the app filled in.
--   * Coupons: coupon_note (reserved in phase 5) plus coupon_cents (what it
--     saves) and coupon_expires_on.
--   * shopping_prices remembers what the household paid: a row is kept
--     whenever an item with a price someone entered is checked off. Clearing
--     checked items doesn't lose it.
--   * A new item without a price gets an estimate from that history: the
--     latest price for the same item, preferring the same store, scaled by
--     quantity when the units compare ("2 lb" from a "1 lb" price).
--   * Prices, coupons and estimates are never sent anywhere; no price APIs.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Columns on shopping items
-- ---------------------------------------------------------------------
alter table shopping_items
  add column if not exists price_is_estimate boolean not null default false,
  add column if not exists coupon_cents integer,
  add column if not exists coupon_expires_on date;

alter table shopping_items drop constraint if exists shopping_items_price_range;
alter table shopping_items add constraint shopping_items_price_range
  check (price_cents is null or price_cents between 0 and 10000000);

alter table shopping_items drop constraint if exists shopping_items_coupon_cents_range;
alter table shopping_items add constraint shopping_items_coupon_cents_range
  check (coupon_cents is null or coupon_cents between 0 and 10000000);

alter table shopping_items drop constraint if exists shopping_items_coupon_note_length;
alter table shopping_items add constraint shopping_items_coupon_note_length
  check (coupon_note is null or char_length(coupon_note) <= 120);

-- ---------------------------------------------------------------------
-- 2. Price history
-- ---------------------------------------------------------------------
create table if not exists shopping_prices (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  item_key      text not null,
  item_name     text not null,
  store_id      uuid references stores(id) on delete set null,
  quantity      text,
  price_cents   integer not null check (price_cents between 0 and 10000000),
  recorded_by   uuid references people(id) on delete set null,
  -- clock_timestamp, so two prices recorded in one transaction still have an order
  recorded_at   timestamptz not null default clock_timestamp()
);
create index if not exists shopping_prices_lookup_idx
  on shopping_prices (household_id, item_key, recorded_at desc);

-- Everyone in the household can read it. Rows are written only by the trigger below.
alter table shopping_prices enable row level security;
drop policy if exists shopping_prices_select on shopping_prices;
create policy shopping_prices_select on shopping_prices for select
  using (is_active_member(household_id));

-- ---------------------------------------------------------------------
-- 3. Estimating a price from history
-- ---------------------------------------------------------------------
create or replace function estimate_shopping_price(
  hid uuid,
  name_input text,
  quantity_input text,
  store_input uuid
)
returns integer
language plpgsql stable security definer set search_path = public
as $$
declare
  past shopping_prices%rowtype;
  want_amount numeric; want_unit text; want_family text; want_factor numeric;
  had_amount numeric; had_unit text; had_family text; had_factor numeric;
begin
  if not is_active_member(hid) then return null; end if;

  select * into past
  from shopping_prices sp
  where sp.household_id = hid
    and sp.item_key = ingredient_key(name_input)
  order by (sp.store_id is not distinct from store_input) desc, sp.recorded_at desc
  limit 1;

  if past.id is null then return null; end if;

  -- Scale by quantity when both amounts can be read in the same family
  select a.amount, a.unit into want_amount, want_unit from parse_ingredient_amount(quantity_input) a;
  select a.amount, a.unit into had_amount, had_unit from parse_ingredient_amount(past.quantity) a;
  select u.family, u.factor into want_family, want_factor from ingredient_unit(want_unit) u;
  select u.family, u.factor into had_family, had_factor from ingredient_unit(had_unit) u;

  if want_amount > 0 and had_amount > 0 and want_family = had_family then
    return round(past.price_cents * (want_amount * want_factor) / (had_amount * had_factor));
  end if;

  -- Quantities that can't be compared: the last price as it was
  return past.price_cents;
end;
$$;

grant execute on function estimate_shopping_price(uuid, text, text, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4. New items without a price get an estimate
--    (typed in, or added from a recipe by add_recipe_to_shopping)
-- ---------------------------------------------------------------------
create or replace function shopping_items_estimate()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.price_cents is null then
    new.price_cents := estimate_shopping_price(new.household_id, new.name, new.quantity, new.store_id);
    new.price_is_estimate := new.price_cents is not null;
  end if;
  return new;
end;
$$;

drop trigger if exists shopping_items_estimate on shopping_items;
create trigger shopping_items_estimate
  before insert on shopping_items
  for each row execute function shopping_items_estimate();

-- ---------------------------------------------------------------------
-- 5. Remembering prices: when an item with an entered price is checked
--    off, or its price is changed after it was checked off
-- ---------------------------------------------------------------------
create or replace function shopping_items_remember_price()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.checked_at is not null
     and new.price_cents is not null
     and not new.price_is_estimate
     and (old.checked_at is null or old.price_cents is distinct from new.price_cents)
  then
    insert into shopping_prices (household_id, item_key, item_name, store_id, quantity, price_cents, recorded_by)
    values (new.household_id, ingredient_key(new.name), new.name, new.store_id, new.quantity,
            new.price_cents, coalesce(new.checked_by, current_person_id()));
  end if;
  return new;
end;
$$;

drop trigger if exists shopping_items_remember_price on shopping_items;
create trigger shopping_items_remember_price
  after update on shopping_items
  for each row execute function shopping_items_remember_price();
