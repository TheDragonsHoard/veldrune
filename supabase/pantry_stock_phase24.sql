-- =====================================================================
-- Veldrune: pantry stock on the recipe page
-- Run after pantry_units_phase21.sql. Adds recipe_pantry_stock(), which the
-- recipe page uses to tag each ingredient. It follows the same rules as
-- add_recipe_to_shopping(), so the tags match what "Add missing items to
-- list" will do:
--   enough   the pantry has at least the amount the recipe needs
--   short    some, but less than needed (have_amount is in the recipe's unit)
--   out      in the pantry by name, but none left
--   have     in the pantry, but the amounts can't be compared; counts as stocked
--   missing  nothing in the pantry by that name
-- Read-only; works with the app before or after.
-- =====================================================================

create or replace function recipe_pantry_stock(recipe_id_input uuid)
returns table (
  ingredient_position integer,
  ingredient_name     text,
  status              text,
  have_amount         numeric,
  have_unit           text,
  item_name           text
)
language plpgsql stable security definer set search_path = public
as $$
declare
  r recipes%rowtype;
  ing record;
  ing_key text;
  need_amount numeric; need_unit text; need_family text; need_factor numeric;
  have_base numeric;
  comparable integer;
begin
  select * into r from recipes where id = recipe_id_input;
  if r.id is null or not is_active_member(r.household_id) then
    raise exception 'That recipe was not found.';
  end if;

  for ing in
    select ri.position, ri.name, ri.quantity from recipe_ingredients ri
    where ri.recipe_id = r.id
    order by ri.position
  loop
    ing_key := ingredient_key(ing.name);
    ingredient_position := ing.position;
    ingredient_name := ing.name;
    have_amount := null; have_unit := null; item_name := null;
    comparable := 0;

    select a.amount, a.unit into need_amount, need_unit from parse_ingredient_amount(ing.quantity) a;
    select u.family, u.factor into need_family, need_factor from ingredient_unit(need_unit) u;

    -- The pantry item by this name, preferring one with some left
    select pi.name into item_name
    from pantry_items pi
    where pi.household_id = r.household_id and ingredient_key(pi.name) = ing_key
    order by (pi.quantity > 0) desc, pi.expires_on nulls last
    limit 1;

    if item_name is null then
      status := 'missing';
      return next;
      continue;
    end if;

    if need_amount is not null and need_amount > 0 then
      select coalesce(sum(pi.quantity * u.factor), 0), count(*)
        into have_base, comparable
      from pantry_items pi
      cross join lateral ingredient_unit(pi.unit) u
      where pi.household_id = r.household_id
        and ingredient_key(pi.name) = ing_key
        and u.family = need_family;
    end if;

    if comparable > 0 then
      if have_base >= need_amount * need_factor * 0.999 then
        status := 'enough';
      elsif have_base > 0 then
        status := 'short';
        have_amount := round(have_base / need_factor, 2);
        have_unit := need_unit;
      else
        status := 'out';
      end if;
    elsif exists (
      select 1 from pantry_items pi
      where pi.household_id = r.household_id
        and ingredient_key(pi.name) = ing_key
        and pi.quantity > 0
    ) then
      status := 'have';
    else
      status := 'out';
    end if;

    return next;
  end loop;
end;
$$;

grant execute on function recipe_pantry_stock(uuid) to authenticated;
