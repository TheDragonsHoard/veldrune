-- =====================================================================
-- Veldrune: meal planning
-- Run after shopping_kitchen_phase5.sql (recipes), and BEFORE the app that
-- reads meal_plan is deployed.
--
-- Owner, Dec 2, 2026:
--   * The household chooses which meals get planned on which days
--     (meal_slots: say dinner every day, lunch on Saturday and Sunday). With
--     no rows, the app plans dinner every day. Any day can still get an extra
--     meal when it needs one.
--   * Everyone in the household can plan, change and remove meals, like the
--     shopping list.
--   * A planned meal is a recipe from the book, or just a note ("Takeout",
--     "Leftovers", "Grandma's"). Only recipes feed the shopping list. The title
--     is kept, so a meal still reads right if its recipe is later deleted.
--   * Meals show on the Meals tab and on Veldrune's calendar. They aren't
--     calendar events, so they're never sent to Google.
-- =====================================================================

create table if not exists meal_slots (
  household_id  uuid not null references households(id) on delete cascade,
  meal          text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  -- 0 = Sunday ... 6 = Saturday
  weekdays      smallint[] not null default '{}' check (weekdays <@ array[0,1,2,3,4,5,6]::smallint[]),
  primary key (household_id, meal)
);

create table if not exists meal_plan (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  day           date not null,
  meal          text not null check (meal in ('breakfast', 'lunch', 'dinner', 'snack')),
  recipe_id     uuid references recipes(id) on delete set null,
  title         text not null check (char_length(trim(title)) between 1 and 120),
  notes         text check (notes is null or char_length(notes) <= 300),
  created_by    uuid references people(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists meal_plan_day_idx on meal_plan (household_id, day);

alter table meal_slots enable row level security;
alter table meal_plan enable row level security;

-- Everyone in the household reads and plans
drop policy if exists meal_slots_select on meal_slots;
create policy meal_slots_select on meal_slots for select using (is_active_member(household_id));
drop policy if exists meal_slots_insert on meal_slots;
create policy meal_slots_insert on meal_slots for insert with check (is_active_member(household_id));
drop policy if exists meal_slots_update on meal_slots;
create policy meal_slots_update on meal_slots for update
  using (is_active_member(household_id)) with check (is_active_member(household_id));
drop policy if exists meal_slots_delete on meal_slots;
create policy meal_slots_delete on meal_slots for delete using (is_active_member(household_id));

drop policy if exists meal_plan_select on meal_plan;
create policy meal_plan_select on meal_plan for select using (is_active_member(household_id));

-- A recipe must come from the same household's book
drop policy if exists meal_plan_insert on meal_plan;
create policy meal_plan_insert on meal_plan for insert
  with check (
    is_active_member(household_id)
    and created_by = current_person_id()
    and (recipe_id is null or exists (select 1 from recipes r where r.id = recipe_id and r.household_id = meal_plan.household_id))
  );

drop policy if exists meal_plan_update on meal_plan;
create policy meal_plan_update on meal_plan for update
  using (is_active_member(household_id))
  with check (
    is_active_member(household_id)
    and (recipe_id is null or exists (select 1 from recipes r where r.id = recipe_id and r.household_id = meal_plan.household_id))
  );

drop policy if exists meal_plan_delete on meal_plan;
create policy meal_plan_delete on meal_plan for delete using (is_active_member(household_id));

-- Moving a meal to another household isn't a thing
create or replace function meal_plan_keep_household()
returns trigger
language plpgsql
as $$
begin
  if new.household_id <> old.household_id then
    raise exception 'A planned meal stays in its household.';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists meal_plan_keep_household on meal_plan;
create trigger meal_plan_keep_household
  before update on meal_plan
  for each row execute function meal_plan_keep_household();
