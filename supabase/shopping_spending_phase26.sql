-- =====================================================================
-- Veldrune: spending history
-- Run after shopping_prices_phase22.sql, and BEFORE the app that reads
-- shopping_prices.shopping_item_id and coupon_cents is deployed.
--
-- The Spending tab adds up shopping_prices, the prices remembered when an
-- item with an entered price is checked off. To count each purchase once:
--   * shopping_item_id links a price to the item it was paid for. It isn't a
--     foreign key, because clearing checked items must not lose the history.
--     When an item's price changes after checking, only the latest counts.
--   * Unchecking an item removes the prices recorded for it, so a tap by
--     mistake doesn't count as spending. Checking it again records it again.
--   * coupon_cents keeps what a coupon still good on the day took off.
-- Estimates keep using price_cents, the shelf price.
-- =====================================================================

alter table shopping_prices
  add column if not exists shopping_item_id uuid,
  add column if not exists coupon_cents integer check (coupon_cents is null or coupon_cents >= 0);

create index if not exists shopping_prices_item_idx on shopping_prices (shopping_item_id);
create index if not exists shopping_prices_spending_idx on shopping_prices (household_id, recorded_at desc);

create or replace function shopping_items_remember_price()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  -- Unchecked: it wasn't bought after all
  if old.checked_at is not null and new.checked_at is null then
    delete from shopping_prices where shopping_item_id = new.id;
    return new;
  end if;

  if new.checked_at is not null
     and new.price_cents is not null
     and not new.price_is_estimate
     and (old.checked_at is null or old.price_cents is distinct from new.price_cents
          or old.coupon_cents is distinct from new.coupon_cents)
  then
    insert into shopping_prices (household_id, item_key, item_name, store_id, quantity, price_cents,
                                 recorded_by, shopping_item_id, coupon_cents)
    values (
      new.household_id, ingredient_key(new.name), new.name, new.store_id, new.quantity, new.price_cents,
      coalesce(new.checked_by, current_person_id()), new.id,
      case
        when new.coupon_cents is not null
         and (new.coupon_expires_on is null or new.coupon_expires_on >= new.checked_at::date)
        then new.coupon_cents
      end
    );
  end if;
  return new;
end;
$$;
