-- =====================================================================
-- Veldrune: unit-aware pantry matching
-- Replaces add_recipe_to_shopping() from shopping_pantry_check_phase5c.sql.
--
-- Before: an ingredient counted as "in the pantry" when a pantry item with
-- exactly the same name had any quantity left.
-- Now:
--   * Names match singular to plural and ignore case and spacing
--     ("Eggs" = "egg", "Tomatoes" = "tomato").
--   * The recipe's amount ("1 1/2 cups", "1½ cups", "2-3 lb", "6") is read
--     and compared with what the pantry holds, converting within a family:
--     volume (tsp, tbsp, cup, fl oz, pint, quart, gallon, ml, l),
--     weight (g, kg, oz, lb), and counts (each, whole, large, ...).
--     Other units compare only with the same unit ("2 cans" vs "3 can").
--   * Enough on hand: skipped as in the pantry.
--     Some but not enough: only the shortfall goes on the list, in the
--     recipe's unit, and it's counted as partly stocked.
--     Can't compare (no amount, or units from different families such as
--     "2 cups flour" vs "1 bag"): the old rule, any left counts as stocked.
--
-- Returns a fourth count, partly_stocked. The app reads it when present, so
-- this can run before or after the app is deployed.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Matching names: lower case, single spaces, last word singular
-- ---------------------------------------------------------------------
create or replace function ingredient_key(name_input text)
returns text
language sql immutable set search_path = public
as $$
  select case
    when w ~ '[a-z]{2}ies$' then regexp_replace(w, 'ies$', 'y')          -- berries -> berry
    when w ~ '(ss|x|ch|sh|o)es$' then regexp_replace(w, 'es$', '')       -- tomatoes -> tomato
    when w ~ '[a-z]{2}[^s]s$' then regexp_replace(w, 's$', '')           -- eggs -> egg (not glass)
    else w
  end
  from (select regexp_replace(lower(trim(coalesce(name_input, ''))), '\s+', ' ', 'g') as w) t;
$$;

-- ---------------------------------------------------------------------
-- 2. Units: which family a unit belongs to, and its size in that
--    family's base (ml for volume, g for weight, 1 for counts)
-- ---------------------------------------------------------------------
create or replace function ingredient_unit(unit_input text, out family text, out factor numeric)
language plpgsql immutable set search_path = public
as $$
declare
  u text := regexp_replace(lower(trim(coalesce(unit_input, ''))), '[.]', '', 'g');
begin
  u := regexp_replace(u, '\s+', ' ', 'g');
  factor := 1;

  if u in ('', 'each', 'ea', 'whole', 'piece', 'pieces', 'pc', 'pcs', 'item', 'items',
           'count', 'ct', 'large', 'medium', 'small') then
    family := 'count';
  elsif u in ('tsp', 'tsps', 'teaspoon', 'teaspoons') then
    family := 'volume'; factor := 4.92892;
  elsif u in ('tbsp', 'tbsps', 'tbs', 'tbl', 'tablespoon', 'tablespoons') then
    family := 'volume'; factor := 14.7868;
  elsif u in ('cup', 'cups') then
    family := 'volume'; factor := 236.588;
  elsif u in ('fl oz', 'floz', 'fluid ounce', 'fluid ounces') then
    family := 'volume'; factor := 29.5735;
  elsif u in ('pint', 'pints', 'pt') then
    family := 'volume'; factor := 473.176;
  elsif u in ('quart', 'quarts', 'qt') then
    family := 'volume'; factor := 946.353;
  elsif u in ('gallon', 'gallons', 'gal') then
    family := 'volume'; factor := 3785.41;
  elsif u in ('ml', 'milliliter', 'milliliters', 'millilitre', 'millilitres') then
    family := 'volume';
  elsif u in ('l', 'liter', 'liters', 'litre', 'litres') then
    family := 'volume'; factor := 1000;
  elsif u in ('g', 'gr', 'gram', 'grams') then
    family := 'weight';
  elsif u in ('kg', 'kilogram', 'kilograms') then
    family := 'weight'; factor := 1000;
  elsif u in ('oz', 'ounce', 'ounces') then
    family := 'weight'; factor := 28.3495;
  elsif u in ('lb', 'lbs', 'pound', 'pounds') then
    family := 'weight'; factor := 453.592;
  else
    -- Bags, cans, cloves, bunches: only the same unit compares
    family := 'unit:' || ingredient_key(u);
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Reading a recipe amount: "1 1/2 cups", "1½ cups", "1/2 tsp",
--    "1.5 lb", "2-3 cloves" (the larger number), "6". amount is null when
--    there's no number to read.
-- ---------------------------------------------------------------------
create or replace function parse_ingredient_amount(quantity_input text, out amount numeric, out unit text)
language plpgsql immutable set search_path = public
as $$
declare
  s text := lower(trim(coalesce(quantity_input, '')));
  m text[];
  rest text;
begin
  if s = '' then return; end if;

  s := replace(s, '⁄', '/');
  s := replace(s, '½', ' 1/2'); s := replace(s, '¼', ' 1/4'); s := replace(s, '¾', ' 3/4');
  s := replace(s, '⅓', ' 1/3'); s := replace(s, '⅔', ' 2/3'); s := replace(s, '⅛', ' 1/8');
  s := replace(s, '⅜', ' 3/8'); s := replace(s, '⅝', ' 5/8'); s := replace(s, '⅞', ' 7/8');
  s := replace(s, '⅕', ' 1/5'); s := replace(s, '⅙', ' 1/6');
  s := trim(regexp_replace(s, '\s+', ' ', 'g'));

  -- A range keeps its larger end, so the check asks for enough
  s := regexp_replace(s, '^[0-9][0-9./ ]*?\s*(-|–|—|to)\s*(?=[0-9])', '');

  -- The whole number can't run into a slash, so "1/2" is a half, not 1 and then "/2"
  m := regexp_match(s, '^(?:([0-9]+(?:\.[0-9]+)?)(?![0-9./]))?(?:\s*([0-9]+)/([0-9]+))?\s*(.*)$');
  if m is null or (m[1] is null and m[2] is null) then return; end if;
  if m[3] is not null and m[3]::numeric = 0 then return; end if;

  amount := coalesce(m[1]::numeric, 0) + coalesce(m[2]::numeric / m[3]::numeric, 0);
  rest := m[4];

  if rest ~ '^(fl\.? ?oz|fluid ounces?)\M' then
    unit := 'fl oz';
  else
    unit := substring(rest from '^([a-z]+)');
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Adding a recipe's ingredients to the shopping list
-- ---------------------------------------------------------------------
drop function if exists add_recipe_to_shopping(uuid, uuid);

create or replace function add_recipe_to_shopping(recipe_id_input uuid, store_id_input uuid)
returns table (added integer, in_pantry integer, already_listed integer, partly_stocked integer)
language plpgsql security definer set search_path = public
as $$
declare
  r recipes%rowtype;
  caller uuid := current_person_id();
  added_count integer := 0;
  in_pantry_count integer := 0;
  listed_count integer := 0;
  partly_count integer := 0;
  ing record;
  ing_key text;
  need_amount numeric;
  need_unit text;
  need_family text;
  need_factor numeric;
  have_base numeric;
  comparable integer;
  short_amount numeric;
  list_quantity text;
  is_partly boolean;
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
    ing_key := ingredient_key(ing.name);
    list_quantity := ing.quantity;
    is_partly := false;
    comparable := 0;

    select a.amount, a.unit into need_amount, need_unit from parse_ingredient_amount(ing.quantity) a;
    select u.family, u.factor into need_family, need_factor from ingredient_unit(need_unit) u;

    -- What the pantry holds in a unit that compares with the recipe's
    if need_amount is not null and need_amount > 0 then
      select coalesce(sum(p.quantity * u.factor), 0), count(*)
        into have_base, comparable
      from pantry_items p
      cross join lateral ingredient_unit(p.unit) u
      where p.household_id = r.household_id
        and ingredient_key(p.name) = ing_key
        and u.family = need_family;
    end if;

    if comparable > 0 then
      -- Enough on hand (a hair of rounding allowed)
      if have_base >= need_amount * need_factor * 0.999 then
        in_pantry_count := in_pantry_count + 1;
        continue;
      end if;

      -- Some on hand: only the shortfall goes on the list, in the recipe's unit
      if have_base > 0 then
        short_amount := (need_amount * need_factor - have_base) / need_factor;
        short_amount := case
          when need_family = 'count' then ceil(short_amount)
          else ceil(short_amount * 100) / 100
        end;
        if short_amount <= 1 and need_unit ~ '[a-z]{2}s$' then
          need_unit := regexp_replace(need_unit, 's$', '');   -- "1 cup", not "1 cups"
        end if;
        list_quantity := btrim(to_char(short_amount, 'FM999999990.99'), '.')
          || coalesce(' ' || need_unit, '');
        is_partly := true;
      end if;
    elsif exists (
      -- Can't compare amounts: any left counts as in stock, as before
      select 1 from pantry_items p
      where p.household_id = r.household_id
        and ingredient_key(p.name) = ing_key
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
        and ingredient_key(si.name) = ing_key
    ) then
      listed_count := listed_count + 1;
      continue;
    end if;

    insert into shopping_items (household_id, store_id, name, quantity, notes, added_by)
    values (
      r.household_id, store_id_input, ing.name, list_quantity,
      'From ' || r.title || case when is_partly then ' (the rest is in the pantry)' else '' end,
      caller
    );
    added_count := added_count + 1;
    if is_partly then partly_count := partly_count + 1; end if;
  end loop;

  return query select added_count, in_pantry_count, listed_count, partly_count;
end;
$$;

grant execute on function add_recipe_to_shopping(uuid, uuid) to authenticated;
