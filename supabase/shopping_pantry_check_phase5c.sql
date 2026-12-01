-- =====================================================================
-- Veldrune: add only out-of-stock ingredients to the shopping list
-- Replaces add_recipe_to_shopping(). Returns counts for each outcome.
-- =====================================================================

drop function if exists add_recipe_to_shopping(uuid, uuid);

create or replace function add_recipe_to_shopping(recipe_id_input uuid, store_id_input uuid)
returns table (added integer, in_pantry integer, already_listed integer)
language plpgsql security definer set search_path = public
as $$
declare
  r recipes%rowtype;
  caller uuid := current_person_id();
  added_count integer := 0;
  in_pantry_count integer := 0;
  listed_count integer := 0;
  ing record;
begin
  select * into r from recipes where id = recipe_id_input;
  if r.id is null or not is_active_member(r.household_id) then
    raise exception 'That recipe was not found.';
  end if;

  if store_id_input is not null and not exists (
    select 1 from stores s
    where s.id = store_id_input and s.household_id = r.household_id
  ) then
    raise exception 'That store does not belong to this household.';
  end if;

  for ing in
    select name, quantity from recipe_ingredients
    where recipe_id = r.id
    order by position
  loop
    -- Already in stock: the pantry has some of it left
    if exists (
      select 1 from pantry_items p
      where p.household_id = r.household_id
        and lower(p.name) = lower(ing.name)
        and p.quantity > 0
    ) then
      in_pantry_count := in_pantry_count + 1;
      continue;
    end if;

    -- Already waiting on the list: don't add it twice
    if exists (
      select 1 from shopping_items si
      where si.household_id = r.household_id
        and si.checked_at is null
        and lower(si.name) = lower(ing.name)
    ) then
      listed_count := listed_count + 1;
      continue;
    end if;

    insert into shopping_items (household_id, store_id, name, quantity, notes, added_by)
    values (r.household_id, store_id_input, ing.name, ing.quantity, 'From ' || r.title, caller);
    added_count := added_count + 1;
  end loop;

  return query select added_count, in_pantry_count, listed_count;
end;
$$;
