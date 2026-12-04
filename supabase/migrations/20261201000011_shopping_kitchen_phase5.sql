-- =====================================================================
-- Veldrune: shopping, pantry, and recipes
-- Run after the roles migration (roles_members_phase4b.sql).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Stores: shared per household
-- ---------------------------------------------------------------------
create table stores (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  name          text not null check (char_length(trim(name)) between 1 and 60),
  created_by    uuid references people(id) on delete set null,
  created_at    timestamptz not null default now()
);
create unique index stores_name_idx on stores (household_id, lower(name));

alter table stores enable row level security;
create policy stores_select on stores for select
  using (is_active_member(household_id));
create policy stores_insert on stores for insert
  with check (is_active_member(household_id) and created_by = current_person_id());
create policy stores_delete on stores for delete
  using (created_by = current_person_id() or has_permission(household_id, 'manage_content'));

-- ---------------------------------------------------------------------
-- Shopping items
-- price_cents and coupon_note are reserved for budgets and coupons.
-- The app doesn't read or show them yet.
-- ---------------------------------------------------------------------
create table shopping_items (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  store_id      uuid references stores(id) on delete set null,
  name          text not null check (char_length(trim(name)) between 1 and 120),
  quantity      text check (quantity is null or char_length(quantity) <= 40),
  notes         text check (notes is null or char_length(notes) <= 500),
  price_cents   integer check (price_cents is null or price_cents >= 0),
  coupon_note   text,
  added_by      uuid references people(id) on delete set null,
  created_at    timestamptz not null default now(),
  checked_at    timestamptz,
  checked_by    uuid references people(id) on delete set null
);
create index shopping_items_household_idx on shopping_items (household_id, checked_at);

alter table shopping_items enable row level security;
create policy shopping_items_select on shopping_items for select
  using (is_active_member(household_id));
create policy shopping_items_insert on shopping_items for insert
  with check (is_active_member(household_id) and added_by = current_person_id());
-- Any member can check items off. Editing other fields goes through the app.
create policy shopping_items_update on shopping_items for update
  using (is_active_member(household_id))
  with check (is_active_member(household_id));
create policy shopping_items_delete on shopping_items for delete
  using (added_by = current_person_id() or has_permission(household_id, 'manage_content'));

-- ---------------------------------------------------------------------
-- Pantry
-- ---------------------------------------------------------------------
create table pantry_items (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  name          text not null check (char_length(trim(name)) between 1 and 120),
  quantity      numeric not null default 0 check (quantity >= 0),
  unit          text not null default 'each' check (char_length(unit) <= 20),
  low_at        numeric check (low_at is null or low_at >= 0),
  location      text not null default 'pantry'
                check (location in ('pantry', 'fridge', 'freezer')),
  expires_on    date,
  added_by      uuid references people(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index pantry_items_household_idx on pantry_items (household_id);

alter table pantry_items enable row level security;
create policy pantry_items_select on pantry_items for select
  using (is_active_member(household_id));
create policy pantry_items_insert on pantry_items for insert
  with check (is_active_member(household_id) and added_by = current_person_id());
create policy pantry_items_update on pantry_items for update
  using (is_active_member(household_id))
  with check (is_active_member(household_id));
create policy pantry_items_delete on pantry_items for delete
  using (added_by = current_person_id() or has_permission(household_id, 'manage_content'));

-- ---------------------------------------------------------------------
-- Recipes
-- 'to_try' is open to everyone. 'house' needs the Everyone's items permission.
-- ---------------------------------------------------------------------
create table recipes (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references households(id) on delete cascade,
  title          text not null check (char_length(trim(title)) between 1 and 120),
  status         text not null default 'to_try' check (status in ('to_try', 'house')),
  servings       integer check (servings is null or servings > 0),
  instructions   text check (instructions is null or char_length(instructions) <= 10000),
  created_by     uuid references people(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index recipes_household_idx on recipes (household_id, status);

create table recipe_ingredients (
  id          uuid primary key default gen_random_uuid(),
  recipe_id   uuid not null references recipes(id) on delete cascade,
  name        text not null check (char_length(trim(name)) between 1 and 120),
  quantity    text check (quantity is null or char_length(quantity) <= 60),
  position    integer not null default 0
);
create index recipe_ingredients_recipe_idx on recipe_ingredients (recipe_id, position);

alter table recipes enable row level security;
create policy recipes_select on recipes for select
  using (is_active_member(household_id));
-- Creators can edit their own to-try recipes. Managers can edit any recipe.
create policy recipes_update on recipes for update
  using (
    (created_by = current_person_id() and status = 'to_try')
    or has_permission(household_id, 'manage_content')
  )
  with check (
    is_active_member(household_id)
    and (status = 'to_try' or has_permission(household_id, 'manage_content'))
  );
create policy recipes_delete on recipes for delete
  using (created_by = current_person_id() or has_permission(household_id, 'manage_content'));
-- No insert policy: recipes are created through save_recipe() below.

alter table recipe_ingredients enable row level security;
create policy recipe_ingredients_select on recipe_ingredients for select
  using (exists (
    select 1 from recipes r
    where r.id = recipe_ingredients.recipe_id
      and is_active_member(r.household_id)
  ));

-- ---------------------------------------------------------------------
-- Functions
-- ---------------------------------------------------------------------

-- Creates a recipe and its ingredients in one step.
-- ingredients_input is a JSON array of { "name": "...", "quantity": "..." }.
create or replace function save_recipe(
  hid uuid,
  title_input text,
  status_input text,
  servings_input integer,
  instructions_input text,
  ingredients_input jsonb
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  new_id uuid;
  ing jsonb;
  pos integer := 0;
begin
  if caller is null then raise exception 'Create a profile first.'; end if;
  if not is_active_member(hid) then
    raise exception 'You are not a member of this household.';
  end if;
  if status_input not in ('to_try', 'house') then
    raise exception 'Unknown recipe type.';
  end if;
  if status_input = 'house' and not has_permission(hid, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to add a house recipe.';
  end if;
  if char_length(trim(coalesce(title_input, ''))) = 0 then
    raise exception 'Give the recipe a title.';
  end if;

  insert into recipes (household_id, title, status, servings, instructions, created_by)
  values (
    hid,
    trim(title_input),
    status_input,
    servings_input,
    nullif(trim(coalesce(instructions_input, '')), ''),
    caller
  )
  returning id into new_id;

  for ing in select value from jsonb_array_elements(coalesce(ingredients_input, '[]'::jsonb)) loop
    if char_length(trim(coalesce(ing ->> 'name', ''))) > 0 then
      insert into recipe_ingredients (recipe_id, name, quantity, position)
      values (
        new_id,
        trim(ing ->> 'name'),
        nullif(trim(coalesce(ing ->> 'quantity', '')), ''),
        pos
      );
      pos := pos + 1;
    end if;
  end loop;

  return new_id;
end;
$$;

-- Adds a recipe's ingredients to the shopping list. Skips anything already
-- unchecked on the list. Returns how many items were added.
create or replace function add_recipe_to_shopping(recipe_id_input uuid, store_id_input uuid)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  r recipes%rowtype;
  caller uuid := current_person_id();
  added integer := 0;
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
    if not exists (
      select 1 from shopping_items si
      where si.household_id = r.household_id
        and si.checked_at is null
        and lower(si.name) = lower(ing.name)
    ) then
      insert into shopping_items (household_id, store_id, name, quantity, notes, added_by)
      values (r.household_id, store_id_input, ing.name, ing.quantity, 'From ' || r.title, caller);
      added := added + 1;
    end if;
  end loop;

  return added;
end;
$$;

-- Removes every checked item in a household. Limited to the Everyone's items
-- permission, so one member can't wipe another's checked items by accident.
create or replace function clear_checked_items(hid uuid)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  removed integer;
begin
  if not has_permission(hid, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to clear checked items.';
  end if;

  delete from shopping_items
  where household_id = hid and checked_at is not null;
  get diagnostics removed = row_count;
  return removed;
end;
$$;
