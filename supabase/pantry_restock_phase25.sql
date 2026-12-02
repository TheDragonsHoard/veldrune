-- =====================================================================
-- Veldrune: restock the pantry from a shopping trip
-- Run after pantry_units_phase21.sql (it uses ingredient_key,
-- ingredient_unit and parse_ingredient_amount), and BEFORE the app that
-- reads shopping_items.restocked_at is deployed.
--
--   * plan_restock() suggests, for each checked-off item not yet put away,
--     where it goes: added to the matching pantry item (amount converted
--     into that item's unit when the units compare), or a new pantry item.
--     It changes nothing.
--   * restock_from_shopping() takes the choices the person confirmed: adds
--     to or creates pantry items, or skips an item, and marks each shopping
--     item put away (restocked_at) so it isn't offered again.
-- =====================================================================

alter table shopping_items add column if not exists restocked_at timestamptz;

-- ---------------------------------------------------------------------
-- 1. Suggestions
--    status: 'add'     adds suggested_amount (in pantry_unit) to pantry_item_id
--            'confirm' a pantry item matches, but the amounts don't compare;
--                      suggested_amount is a guess (or null) for the person to check
--            'new'     no match; a new item of suggested_amount new_unit
-- ---------------------------------------------------------------------
create or replace function plan_restock(hid uuid)
returns table (
  shopping_item_id  uuid,
  item_name         text,
  quantity          text,
  pantry_item_id    uuid,
  pantry_name       text,
  pantry_unit       text,
  pantry_quantity   numeric,
  suggested_amount  numeric,
  new_unit          text,
  status            text
)
language plpgsql stable security definer set search_path = public
as $$
declare
  si record;
  p record;
  bought_amount numeric; bought_unit text; bought_family text; bought_factor numeric;
begin
  if not is_active_member(hid) then
    raise exception 'That household was not found.';
  end if;

  for si in
    select s.id, s.name, s.quantity from shopping_items s
    where s.household_id = hid
      and s.checked_at is not null
      and s.restocked_at is null
    order by s.checked_at, s.created_at
  loop
    select a.amount, a.unit into bought_amount, bought_unit from parse_ingredient_amount(si.quantity) a;
    select u.family, u.factor into bought_family, bought_factor from ingredient_unit(bought_unit) u;

    shopping_item_id := si.id;
    item_name := si.name;
    quantity := si.quantity;
    pantry_item_id := null; pantry_name := null; pantry_unit := null; pantry_quantity := null;
    new_unit := null;

    -- The matching pantry item, preferring one whose unit compares
    select pi.id, pi.name, pi.unit, pi.quantity, u.family, u.factor into p
    from pantry_items pi
    cross join lateral ingredient_unit(pi.unit) u
    where pi.household_id = hid and ingredient_key(pi.name) = ingredient_key(si.name)
    order by (u.family = bought_family) desc, pi.expires_on nulls last, pi.created_at
    limit 1;

    if p.id is null then
      status := 'new';
      suggested_amount := coalesce(bought_amount, 1);
      new_unit := coalesce(bought_unit, 'each');
    else
      pantry_item_id := p.id;
      pantry_name := p.name;
      pantry_unit := p.unit;
      pantry_quantity := p.quantity;
      if bought_amount is not null and p.family = bought_family then
        status := 'add';
        suggested_amount := round(bought_amount * bought_factor / p.factor, 3);
      else
        status := 'confirm';
        -- A bare number ("2") is probably a count of whatever the pantry counts in
        suggested_amount := case when bought_unit is null then coalesce(bought_amount, 1) end;
      end if;
    end if;

    return next;
  end loop;
end;
$$;

grant execute on function plan_restock(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Putting it away
--    entries: [{ "shopping_item_id": uuid, "skip": bool,
--                "pantry_item_id": uuid | null, "amount": number,
--                "name": text, "unit": text, "location": text }]
--    Returns how many items went into the pantry.
-- ---------------------------------------------------------------------
create or replace function restock_from_shopping(hid uuid, entries jsonb)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  e jsonb;
  si shopping_items%rowtype;
  amt numeric;
  target uuid;
  loc text;
  put integer := 0;
begin
  if not is_active_member(hid) then
    raise exception 'That household was not found.';
  end if;
  if jsonb_typeof(entries) is distinct from 'array' then
    raise exception 'Nothing to put away.';
  end if;

  for e in select value from jsonb_array_elements(entries) loop
    select * into si from shopping_items
    where id = (e ->> 'shopping_item_id')::uuid and household_id = hid
    for update;
    if si.id is null then
      raise exception 'A shopping item was not found.';
    end if;
    if si.checked_at is null then
      raise exception '% isn''t checked off yet.', si.name;
    end if;
    -- Already put away, perhaps by someone else at the same time
    continue when si.restocked_at is not null;

    if coalesce((e ->> 'skip')::boolean, false) then
      update shopping_items set restocked_at = now() where id = si.id;
      continue;
    end if;

    amt := (e ->> 'amount')::numeric;
    if amt is null or amt <= 0 or amt > 100000 then
      raise exception 'Enter how much % to put away.', si.name;
    end if;

    target := nullif(e ->> 'pantry_item_id', '')::uuid;
    if target is not null then
      update pantry_items
      set quantity = quantity + amt, updated_at = now()
      where id = target and household_id = hid;
      if not found then
        raise exception 'The pantry item for % was not found.', si.name;
      end if;
    else
      loc := coalesce(nullif(e ->> 'location', ''), 'pantry');
      if loc not in ('pantry', 'fridge', 'freezer') then
        raise exception 'Choose pantry, fridge or freezer for %.', si.name;
      end if;
      insert into pantry_items (household_id, name, quantity, unit, location, added_by)
      values (
        hid,
        left(coalesce(nullif(trim(e ->> 'name'), ''), si.name), 120),
        amt,
        left(coalesce(nullif(trim(e ->> 'unit'), ''), 'each'), 20),
        loc,
        current_person_id()
      );
    end if;

    update shopping_items set restocked_at = now() where id = si.id;
    put := put + 1;
  end loop;

  return put;
end;
$$;

grant execute on function restock_from_shopping(uuid, jsonb) to authenticated;
