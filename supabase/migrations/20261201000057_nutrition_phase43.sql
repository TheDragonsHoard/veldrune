-- =====================================================================
-- Veldrune: nutrition on recipes, the household's USDA matches
-- Run after messaging_plus_phase42.sql, and BEFORE the app that reads
-- nutrition_matches is deployed.
--
-- Owner, Dec 3, 2026: nutrition per serving as % Daily Value, from a
-- built-in table of common ingredients (in the app) plus USDA FoodData
-- Central for anything else. A USDA match is remembered here for the whole
-- household, by the ingredient's name, so it's looked up once. The
-- nutrition-lookup Edge Function saves matches as the signed-in person, so
-- these policies are the real check. A row with no fdc_id means "don't count
-- this ingredient" (someone chose that, or USDA had nothing).
-- =====================================================================

-- Values per 100 g, or grams per unit: an object of known keys with numbers
create or replace function nutrition_values_ok(values_input jsonb, keys_input text[])
returns boolean
language sql
immutable
as $$
  select jsonb_typeof(values_input) = 'object'
    and not exists (
      select 1 from jsonb_each(values_input) e
      where not (e.key = any (keys_input))
         or jsonb_typeof(e.value) <> 'number'
         or (e.value)::numeric < 0
         or (e.value)::numeric > 100000
    );
$$;

create table if not exists nutrition_matches (
  household_id  uuid not null references households(id) on delete cascade,
  -- The ingredient name, lowercased with spaces tidied (nameKey in nutritionMath.ts)
  name_key      text not null check (char_length(name_key) between 1 and 200 and name_key = lower(name_key)),
  fdc_id        integer check (fdc_id is null or fdc_id > 0),
  description   text check (description is null or char_length(description) <= 300),
  per100        jsonb check (per100 is null or nutrition_values_ok(per100, array['kcal','protein','carbs','fiber','sugar','fat','satFat','sodium','potassium'])),
  grams         jsonb not null default '{}'::jsonb check (nutrition_values_ok(grams, array['cup','each','clove','slice','stick','can','stalk','head','bunch','sprig','leaf','ear','packet','jar','inch'])),
  chosen_by     uuid references people(id) on delete set null,
  updated_at    timestamptz not null default now(),
  primary key (household_id, name_key),
  -- A match has its values; "don't count" has neither
  check ((fdc_id is null) = (per100 is null))
);

alter table nutrition_matches enable row level security;

drop policy if exists nutrition_matches_select on nutrition_matches;
create policy nutrition_matches_select on nutrition_matches for select using (is_active_member(household_id));
drop policy if exists nutrition_matches_insert on nutrition_matches;
create policy nutrition_matches_insert on nutrition_matches for insert
  with check (is_active_member(household_id) and chosen_by = current_person_id());
drop policy if exists nutrition_matches_update on nutrition_matches;
create policy nutrition_matches_update on nutrition_matches for update
  using (is_active_member(household_id))
  with check (is_active_member(household_id) and chosen_by = current_person_id());
drop policy if exists nutrition_matches_delete on nutrition_matches;
create policy nutrition_matches_delete on nutrition_matches for delete using (is_active_member(household_id));

-- Matches stay in their household and keep their name
create or replace function nutrition_matches_keep_key()
returns trigger
language plpgsql
as $$
begin
  if new.household_id <> old.household_id or new.name_key <> old.name_key then
    raise exception 'A match can''t move to another household or name';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists nutrition_matches_keep_key on nutrition_matches;
create trigger nutrition_matches_keep_key before update on nutrition_matches
  for each row execute function nutrition_matches_keep_key();

grant select, insert, update, delete on nutrition_matches to authenticated;

-- ---------------------------------------------------------------------
-- Check queries (run after applying)
-- ---------------------------------------------------------------------
-- select relrowsecurity from pg_class where relname = 'nutrition_matches';            -- true
-- select policyname, cmd from pg_policies where tablename = 'nutrition_matches' order by 1; -- 4 rows
-- select nutrition_values_ok('{"kcal": 52, "fat": 0.2}', array['kcal','fat']);         -- true
-- select nutrition_values_ok('{"kcal": "52"}', array['kcal']);                          -- false
