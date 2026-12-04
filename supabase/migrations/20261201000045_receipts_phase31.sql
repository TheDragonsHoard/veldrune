-- =====================================================================
-- Veldrune: receipts
-- Run after budget_reminders_phase29.sql, and BEFORE the app that saves
-- receipts or reads shopping_prices.replaced_by_receipt is deployed.
--
--   * A receipt is read on the phone (free text recognition, or an AI reader
--     later), checked by the person, and saved with save_receipt(): the store,
--     the date, who paid, and each item with its price and coupons.
--   * Each item becomes a remembered price (shopping_prices, receipt_id set), so
--     it counts in Spending, in the budget's Groceries for whoever paid, and in
--     price estimates. Tax is kept as its own line so totals match what was paid.
--   * A receipt is the true record of a trip: shopping-list prices from the same
--     store on the same day are marked replaced_by_receipt, so the trip isn't
--     counted twice. Deleting the receipt puts them back.
--   * Only what the person confirmed is stored; the photo isn't kept.
-- =====================================================================

create table if not exists receipts (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references households(id) on delete cascade,
  store_id        uuid references stores(id) on delete set null,
  -- The store as printed, kept even if the household has no store by that name
  store_name      text check (store_name is null or char_length(store_name) <= 60),
  purchased_on    date not null,
  paid_by         uuid references people(id) on delete set null,
  subtotal_cents  integer check (subtotal_cents is null or subtotal_cents between 0 and 100000000),
  tax_cents       integer not null default 0 check (tax_cents between 0 and 100000000),
  total_cents     integer not null check (total_cents between 0 and 100000000),
  -- How it was read: 'device' (free, on the phone), 'ai' (later), 'manual'
  source          text not null default 'device' check (source in ('device', 'ai', 'manual')),
  created_by      uuid references people(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index if not exists receipts_household_idx on receipts (household_id, purchased_on desc);

create table if not exists receipt_items (
  id            uuid primary key default gen_random_uuid(),
  receipt_id    uuid not null references receipts(id) on delete cascade,
  position      integer not null,
  name          text not null check (char_length(trim(name)) between 1 and 120),
  quantity      text check (quantity is null or char_length(quantity) <= 40),
  price_cents   integer not null check (price_cents between 0 and 100000000),
  coupon_cents  integer not null default 0 check (coupon_cents between 0 and 100000000)
);
create index if not exists receipt_items_receipt_idx on receipt_items (receipt_id, position);

alter table shopping_prices
  add column if not exists receipt_id uuid references receipts(id) on delete cascade,
  add column if not exists replaced_by_receipt uuid references receipts(id) on delete set null;
create index if not exists shopping_prices_receipt_idx on shopping_prices (receipt_id);

alter table receipts enable row level security;
alter table receipt_items enable row level security;

drop policy if exists receipts_select on receipts;
create policy receipts_select on receipts for select
  using (is_active_member(household_id));

drop policy if exists receipt_items_select on receipt_items;
create policy receipt_items_select on receipt_items for select
  using (exists (select 1 from receipts r where r.id = receipt_id and is_active_member(r.household_id)));

-- ---------------------------------------------------------------------
-- Saving a receipt
-- items_input: [{ "name": text, "quantity": text|null, "price_cents": int, "coupon_cents": int }]
-- ---------------------------------------------------------------------
create or replace function save_receipt(
  hid uuid,
  store_input uuid,
  store_name_input text,
  purchased_on_input date,
  paid_by_input uuid,
  subtotal_input integer,
  tax_input integer,
  total_input integer,
  source_input text,
  items_input jsonb,
  tz_input text
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := current_person_id();
  payer uuid := coalesce(paid_by_input, current_person_id());
  rid uuid;
  item jsonb;
  pos integer := 0;
  at_noon timestamptz;
  item_name text;
  price integer;
  coupon integer;
begin
  if not is_active_member(hid) then
    raise exception 'That household was not found.';
  end if;
  if not budget_is_member(hid, payer) then
    raise exception 'Choose who paid from the household.';
  end if;
  if store_input is not null and not exists (select 1 from stores where id = store_input and household_id = hid) then
    raise exception 'That store isn''t one of this household''s.';
  end if;
  if purchased_on_input is null or purchased_on_input > current_date + 1 then
    raise exception 'Enter the date on the receipt.';
  end if;
  if jsonb_typeof(items_input) is distinct from 'array' or jsonb_array_length(items_input) = 0 then
    raise exception 'A receipt needs at least one item.';
  end if;
  if jsonb_array_length(items_input) > 300 then
    raise exception 'That''s more items than one receipt holds.';
  end if;
  perform now() at time zone tz_input;  -- an unknown time zone stops here

  insert into receipts (household_id, store_id, store_name, purchased_on, paid_by, subtotal_cents, tax_cents,
                        total_cents, source, created_by)
  values (hid, store_input, nullif(left(trim(coalesce(store_name_input, '')), 60), ''), purchased_on_input, payer,
          subtotal_input, greatest(coalesce(tax_input, 0), 0), total_input,
          coalesce(nullif(source_input, ''), 'device'), me)
  returning id into rid;

  -- Midday on the receipt's date, in the household's time zone, so it lands on the right day and month
  at_noon := (purchased_on_input + time '12:00') at time zone tz_input;

  for item in select value from jsonb_array_elements(items_input) loop
    item_name := left(trim(coalesce(item ->> 'name', '')), 120);
    price := (item ->> 'price_cents')::int;
    coupon := coalesce((item ->> 'coupon_cents')::int, 0);
    if char_length(item_name) = 0 then
      raise exception 'Every item needs a name.';
    end if;
    if price is null or price < 0 or coupon < 0 then
      raise exception 'Prices and coupons can''t be negative.';
    end if;
    pos := pos + 1;
    insert into receipt_items (receipt_id, position, name, quantity, price_cents, coupon_cents)
    values (rid, pos, item_name, nullif(left(trim(coalesce(item ->> 'quantity', '')), 40), ''), price, coupon);

    insert into shopping_prices (household_id, item_key, item_name, store_id, quantity, price_cents,
                                 coupon_cents, recorded_by, recorded_at, receipt_id)
    values (hid, ingredient_key(item_name), item_name, store_input, nullif(item ->> 'quantity', ''), price,
            nullif(coupon, 0), payer, at_noon, rid);
  end loop;

  -- Tax as its own line, so spending matches what was paid. Its key never matches an item.
  if coalesce(tax_input, 0) > 0 then
    insert into shopping_prices (household_id, item_key, item_name, store_id, price_cents, recorded_by,
                                 recorded_at, receipt_id)
    values (hid, '__tax', 'Tax', store_input, tax_input, payer, at_noon, rid);
  end if;

  -- The receipt replaces list prices from the same store that day, so the trip counts once
  if store_input is not null then
    update shopping_prices sp set replaced_by_receipt = rid
    where sp.household_id = hid
      and sp.receipt_id is null
      and sp.replaced_by_receipt is null
      and sp.store_id = store_input
      and (sp.recorded_at at time zone tz_input)::date = purchased_on_input;
  end if;

  return rid;
end;
$$;

-- Whoever saved it, or someone with Everyone's items, can remove a receipt.
-- Its prices go with it, and list prices it replaced count again.
create or replace function delete_receipt(receipt_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  r receipts%rowtype;
begin
  select * into r from receipts where id = receipt_id_input;
  if r.id is null or not is_active_member(r.household_id) then
    raise exception 'That receipt was not found.';
  end if;
  if r.created_by is distinct from current_person_id() and not has_permission(r.household_id, 'manage_content') then
    raise exception 'Only whoever saved a receipt, or a manager, can remove it.';
  end if;
  update shopping_prices set replaced_by_receipt = null where replaced_by_receipt = r.id;
  delete from receipts where id = r.id;
end;
$$;

grant execute on function
  save_receipt(uuid, uuid, text, date, uuid, integer, integer, integer, text, jsonb, text),
  delete_receipt(uuid)
to authenticated;

-- ---------------------------------------------------------------------
-- Budget groceries: unchanged from budget_phase28.sql, except list prices a
-- receipt replaced are left out, so a trip isn't counted twice.
-- ---------------------------------------------------------------------
create or replace function refresh_budget_groceries(hid uuid, month_input text, tz_input text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  month_start date := to_date(month_input || '-01', 'YYYY-MM-DD');
  from_ts timestamptz;
  to_ts timestamptz;
  total integer;
  cid uuid;
  split_total integer := 0;
  biggest uuid;
begin
  from_ts := month_start::timestamp at time zone tz_input;
  to_ts := (month_start + interval '1 month')::timestamp at time zone tz_input;

  -- Each purchase once: the latest price recorded for each shopping item
  create temp table if not exists pg_temp.budget_purchases (person_id uuid, net integer) on commit drop;
  truncate pg_temp.budget_purchases;
  insert into pg_temp.budget_purchases
  select distinct on (coalesce(sp.shopping_item_id, sp.id)) sp.recorded_by,
         greatest(0, sp.price_cents - coalesce(sp.coupon_cents, 0))
  from shopping_prices sp
  where sp.household_id = hid and sp.recorded_at >= from_ts and sp.recorded_at < to_ts
    and sp.replaced_by_receipt is null
  order by coalesce(sp.shopping_item_id, sp.id), sp.recorded_at desc;

  select coalesce(sum(net), 0) into total from pg_temp.budget_purchases;

  -- No split set, or nothing bought: no groceries charge this month
  if total = 0 or not exists (select 1 from budget_grocery_shares where household_id = hid) then
    delete from budget_charges where household_id = hid and kind = 'groceries' and period = month_input;
    return;
  end if;

  insert into budget_charges (household_id, kind, period, title, category, amount_cents, due_on)
  values (hid, 'groceries', month_input, 'Groceries', 'groceries', total,
          (month_start + interval '1 month' - interval '1 day')::date)
  on conflict (household_id, period) where kind = 'groceries'
    do update set amount_cents = excluded.amount_cents
  returning id into cid;

  delete from budget_charge_shares where charge_id = cid;

  -- Shares by percentage; any rounding cent goes to the largest share
  insert into budget_charge_shares (charge_id, person_id, share_cents)
  select cid, gs.person_id, floor(total * gs.percent / 100)::int
  from budget_grocery_shares gs where gs.household_id = hid;
  select coalesce(sum(share_cents), 0) into split_total from budget_charge_shares where charge_id = cid;
  select gs.person_id into biggest from budget_grocery_shares gs
  where gs.household_id = hid order by gs.percent desc, gs.person_id limit 1;
  update budget_charge_shares set share_cents = share_cents + (total - split_total)
  where charge_id = cid and person_id = biggest;

  -- What each person paid at the store
  insert into budget_charge_shares (charge_id, person_id, paid_cents)
  select cid, p.person_id, sum(p.net)::int
  from pg_temp.budget_purchases p
  where p.person_id is not null and budget_is_member(hid, p.person_id)
  group by p.person_id
  on conflict (charge_id, person_id) do update set paid_cents = excluded.paid_cents;
end;
$$;

-- Still not for the app to call directly
revoke execute on function refresh_budget_groceries(uuid, text, text) from public, anon, authenticated;
