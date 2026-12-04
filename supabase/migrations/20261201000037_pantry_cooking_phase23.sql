-- =====================================================================
-- Veldrune: making a recipe uses up the pantry
-- Run after pantry_units_phase21.sql (it uses ingredient_key,
-- ingredient_unit and parse_ingredient_amount), and BEFORE the app that
-- reads pantry_cooks and pantry_usage is deployed.
--
--   * plan_recipe_cooking() works out, without changing anything, what each
--     ingredient would take from the pantry: converted into the pantry
--     item's unit, from items that expire soonest first, never below zero.
--   * cook_recipe() does it: lowers the pantry quantities and records a
--     pantry_cooks row with one pantry_usage row per item used, so the
--     Pantry page can show what went where.
--   * undo_cooking() puts the amounts back and marks the cook undone.
--   * Ingredients with no amount ("to taste"), or whose unit can't convert
--     to the pantry's ("2 cups" against "1 bag"), are left alone.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. What was made, and what it used
-- ---------------------------------------------------------------------
create table if not exists pantry_cooks (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  recipe_id     uuid references recipes(id) on delete set null,
  recipe_title  text not null,
  multiplier    numeric not null default 1 check (multiplier > 0 and multiplier <= 20),
  cooked_by     uuid references people(id) on delete set null,
  cooked_at     timestamptz not null default clock_timestamp(),
  undone_at     timestamptz
);
create index if not exists pantry_cooks_household_idx on pantry_cooks (household_id, cooked_at desc);

create table if not exists pantry_usage (
  id               uuid primary key default gen_random_uuid(),
  cook_id          uuid not null references pantry_cooks(id) on delete cascade,
  household_id     uuid not null references households(id) on delete cascade,
  pantry_item_id   uuid references pantry_items(id) on delete set null,
  item_name        text not null,
  ingredient_name  text not null,
  amount_used      numeric not null check (amount_used > 0),
  unit             text not null,
  quantity_before  numeric not null,
  quantity_after   numeric not null
);
create index if not exists pantry_usage_cook_idx on pantry_usage (cook_id);
create index if not exists pantry_usage_item_idx on pantry_usage (pantry_item_id);

-- Everyone in the household can read both. Writes go through the functions below.
alter table pantry_cooks enable row level security;
drop policy if exists pantry_cooks_select on pantry_cooks;
create policy pantry_cooks_select on pantry_cooks for select
  using (is_active_member(household_id));

alter table pantry_usage enable row level security;
drop policy if exists pantry_usage_select on pantry_usage;
create policy pantry_usage_select on pantry_usage for select
  using (is_active_member(household_id));

-- ---------------------------------------------------------------------
-- 2. The plan: one row per pantry item an ingredient takes from, or one
--    row explaining why it takes nothing.
--    status: 'use'        takes use_amount from the item
--            'short'      takes all that's left and still needs more
--            'missing'    nothing in the pantry by that name
--            'unmeasured' in the pantry, but no amount or unit to compare
-- ---------------------------------------------------------------------
create or replace function plan_recipe_cooking(recipe_id_input uuid, multiplier_input numeric default 1)
returns table (
  ingredient_name  text,
  needed           text,
  pantry_item_id   uuid,
  item_name        text,
  unit             text,
  use_amount       numeric,
  quantity_before  numeric,
  quantity_after   numeric,
  status           text
)
language plpgsql stable security definer set search_path = public
as $$
declare
  r recipes%rowtype;
  ing record;
  p record;
  ing_key text;
  need_amount numeric; need_unit text; need_family text; need_factor numeric;
  remaining numeric;        -- still needed, in the family's base unit
  available numeric;        -- in the pantry item's own unit
  take numeric;             -- in the pantry item's own unit
  used jsonb := '{}';       -- taken so far per item, so two lines don't count the same butter twice
  took_any boolean;
  last_item uuid;
begin
  select * into r from recipes where id = recipe_id_input;
  if r.id is null or not is_active_member(r.household_id) then
    raise exception 'That recipe was not found.';
  end if;
  if multiplier_input is null or multiplier_input <= 0 or multiplier_input > 20 then
    raise exception 'Choose how much you made, between a little and 20 times the recipe.';
  end if;

  for ing in
    select ri.name, ri.quantity from recipe_ingredients ri
    where ri.recipe_id = r.id
    order by ri.position
  loop
    ing_key := ingredient_key(ing.name);
    select a.amount, a.unit into need_amount, need_unit from parse_ingredient_amount(ing.quantity) a;
    select u.family, u.factor into need_family, need_factor from ingredient_unit(need_unit) u;

    ingredient_name := ing.name;
    needed := ing.quantity;
    pantry_item_id := null; item_name := null; unit := null;
    use_amount := null; quantity_before := null; quantity_after := null;

    -- No amount to take
    if need_amount is null or need_amount <= 0 then
      select pi.id, pi.name into pantry_item_id, item_name
      from pantry_items pi
      where pi.household_id = r.household_id and ingredient_key(pi.name) = ing_key
      limit 1;
      status := case when pantry_item_id is null then 'missing' else 'unmeasured' end;
      return next;
      continue;
    end if;

    remaining := need_amount * multiplier_input * need_factor;
    took_any := false;
    last_item := null;

    for p in
      select pi.id, pi.name, pi.unit, pi.quantity, u.factor
      from pantry_items pi
      cross join lateral ingredient_unit(pi.unit) u
      where pi.household_id = r.household_id
        and ingredient_key(pi.name) = ing_key
        and u.family = need_family
        and pi.quantity > 0
      order by pi.expires_on nulls last, pi.created_at
    loop
      exit when remaining <= 0;
      available := p.quantity - coalesce((used ->> p.id::text)::numeric, 0);
      continue when available <= 0;

      -- Take the rest of the item, or just what's needed, rounded to 3 places
      if available * p.factor <= remaining * 1.0001 then
        take := available;
      else
        take := round(remaining / p.factor, 3);
      end if;
      continue when take <= 0;

      remaining := remaining - take * p.factor;
      used := jsonb_set(used, array[p.id::text], to_jsonb(coalesce((used ->> p.id::text)::numeric, 0) + take));

      pantry_item_id := p.id; item_name := p.name; unit := p.unit;
      use_amount := take;
      quantity_before := available;
      quantity_after := available - take;
      status := 'use';
      took_any := true;
      last_item := p.id;

      -- Report shortness on the last item taken from
      if remaining > need_amount * multiplier_input * need_factor * 0.0001 then
        -- Peek: is another comparable item left to take from?
        if not exists (
          select 1 from pantry_items pi2
          cross join lateral ingredient_unit(pi2.unit) u2
          where pi2.household_id = r.household_id
            and ingredient_key(pi2.name) = ing_key
            and u2.family = need_family
            and pi2.quantity - coalesce((used ->> pi2.id::text)::numeric, 0) > 0
        ) then
          status := 'short';
        end if;
      end if;
      return next;
    end loop;

    if not took_any then
      pantry_item_id := null; item_name := null; unit := null;
      use_amount := null; quantity_before := null; quantity_after := null;
      -- Something by that name, but nothing left or units that don't convert
      select pi.id, pi.name into pantry_item_id, item_name
      from pantry_items pi
      cross join lateral ingredient_unit(pi.unit) u
      where pi.household_id = r.household_id and ingredient_key(pi.name) = ing_key
      order by (u.family = need_family) desc
      limit 1;
      if pantry_item_id is null then
        status := 'missing';
      elsif exists (
        select 1 from pantry_items pi
        cross join lateral ingredient_unit(pi.unit) u
        where pi.id = pantry_item_id and u.family = need_family
      ) then
        status := 'short';          -- the right unit, but none left
      else
        status := 'unmeasured';     -- units that don't convert
      end if;
      return next;
    end if;
  end loop;
end;
$$;

grant execute on function plan_recipe_cooking(uuid, numeric) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Making it: apply the plan and record it
-- ---------------------------------------------------------------------
create or replace function cook_recipe(recipe_id_input uuid, multiplier_input numeric default 1)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  r recipes%rowtype;
  cook uuid;
  step record;
begin
  select * into r from recipes where id = recipe_id_input;
  if r.id is null or not is_active_member(r.household_id) then
    raise exception 'That recipe was not found.';
  end if;

  insert into pantry_cooks (household_id, recipe_id, recipe_title, multiplier, cooked_by)
  values (r.household_id, r.id, r.title, multiplier_input, current_person_id())
  returning id into cook;

  for step in
    select * from plan_recipe_cooking(recipe_id_input, multiplier_input)
    where use_amount > 0
  loop
    update pantry_items
    set quantity = greatest(0, quantity - step.use_amount), updated_at = now()
    where id = step.pantry_item_id;

    insert into pantry_usage (cook_id, household_id, pantry_item_id, item_name, ingredient_name,
                              amount_used, unit, quantity_before, quantity_after)
    values (cook, r.household_id, step.pantry_item_id, step.item_name, step.ingredient_name,
            step.use_amount, step.unit, step.quantity_before, step.quantity_after);
  end loop;

  return cook;
end;
$$;

grant execute on function cook_recipe(uuid, numeric) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Undo: put the amounts back. The cook or a manager can undo.
-- ---------------------------------------------------------------------
create or replace function undo_cooking(cook_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  c pantry_cooks%rowtype;
begin
  select * into c from pantry_cooks where id = cook_id_input;
  if c.id is null or not is_active_member(c.household_id) then
    raise exception 'That wasn''t found.';
  end if;
  if c.cooked_by is distinct from current_person_id()
     and not has_permission(c.household_id, 'manage_content') then
    raise exception 'Only the person who made it, or a manager, can undo this.';
  end if;
  if c.undone_at is not null then
    raise exception 'That was already undone.';
  end if;

  -- Items deleted since are skipped; there's nothing to put back into
  update pantry_items pi
  set quantity = pi.quantity + u.total, updated_at = now()
  from (
    select pantry_item_id, sum(amount_used) as total
    from pantry_usage
    where cook_id = c.id and pantry_item_id is not null
    group by pantry_item_id
  ) u
  where pi.id = u.pantry_item_id;

  update pantry_cooks set undone_at = now() where id = c.id;
end;
$$;

grant execute on function undo_cooking(uuid) to authenticated;
