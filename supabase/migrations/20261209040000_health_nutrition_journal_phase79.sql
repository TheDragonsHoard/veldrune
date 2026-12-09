-- =====================================================================
-- health_nutrition_journal_phase79: what one person ate
-- Dec 8, 2026, part 2 of the Health fitness and nutrition build.
--
-- Every row here belongs to one person and is readable by that person alone.
-- No caregiver, manager or Host sees a food log — that is the rule the owner
-- set, and it is stricter than medicines (which a chosen caregiver may see).
-- The one thing a Host ever sees from this part is a count, added in phase 81.
--
--   * food_log_entries keeps a **snapshot** of the nutrition at the moment it
--     was logged. USDA may correct a food later; a person's history must not
--     change under them. The fdc_id is kept beside it for reference only.
--   * custom_foods and custom_recipes are a person's own foods; a recipe's
--     nutrition is worked out from its ingredients (foodMath.ts), and each
--     ingredient keeps the values per 100 g it was built from.
--   * food_favorites is the row behind "log this again".
--
-- USDA FoodData Central is public domain (CC0 1.0), so keeping these values is
-- allowed; the app credits USDA where it shows them.
--
-- Run before the app that reads food_log_entries. Then regenerate the types.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. A person's own foods and recipes (referenced by the log below)
-- ---------------------------------------------------------------------
create table if not exists custom_foods (
  id                uuid primary key default gen_random_uuid(),
  person_id         uuid not null references people (id) on delete cascade,
  name              text not null check (char_length(name) between 1 and 200),
  brand             text check (brand is null or char_length(brand) <= 200),
  serving_amount    numeric not null default 1 check (serving_amount > 0 and serving_amount <= 10000),
  serving_unit      text not null default 'serving' check (char_length(serving_unit) between 1 and 40),
  grams_per_serving numeric check (grams_per_serving > 0 and grams_per_serving <= 10000),
  -- The 15 values, per serving as the person entered them
  kcal              numeric check (kcal >= 0 and kcal <= 100000),
  protein_g         numeric check (protein_g >= 0 and protein_g <= 10000),
  carbs_g           numeric check (carbs_g >= 0 and carbs_g <= 10000),
  fat_g             numeric check (fat_g >= 0 and fat_g <= 10000),
  fiber_g           numeric check (fiber_g >= 0 and fiber_g <= 10000),
  sugar_g           numeric check (sugar_g >= 0 and sugar_g <= 10000),
  sat_fat_g         numeric check (sat_fat_g >= 0 and sat_fat_g <= 10000),
  cholesterol_mg    numeric check (cholesterol_mg >= 0 and cholesterol_mg <= 100000),
  sodium_mg         numeric check (sodium_mg >= 0 and sodium_mg <= 1000000),
  potassium_mg      numeric check (potassium_mg >= 0 and potassium_mg <= 1000000),
  calcium_mg        numeric check (calcium_mg >= 0 and calcium_mg <= 1000000),
  iron_mg           numeric check (iron_mg >= 0 and iron_mg <= 100000),
  vitamin_c_mg      numeric check (vitamin_c_mg >= 0 and vitamin_c_mg <= 100000),
  vitamin_a_ug      numeric check (vitamin_a_ug >= 0 and vitamin_a_ug <= 1000000),
  vitamin_d_ug      numeric check (vitamin_d_ug >= 0 and vitamin_d_ug <= 100000),
  barcode           text check (barcode is null or char_length(barcode) <= 40),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

-- One food per person per name, whatever the case
create unique index if not exists custom_foods_name_idx
  on custom_foods (person_id, lower(name), coalesce(lower(brand), ''));

create table if not exists custom_recipes (
  id         uuid primary key default gen_random_uuid(),
  person_id  uuid not null references people (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 200),
  servings   numeric not null default 1 check (servings > 0 and servings <= 200),
  notes      text check (notes is null or char_length(notes) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists custom_recipe_ingredients (
  id             uuid primary key default gen_random_uuid(),
  recipe_id      uuid not null references custom_recipes (id) on delete cascade,
  position       integer not null default 0 check (position between 0 and 200),
  name           text not null check (char_length(name) between 1 and 200),
  grams          numeric not null check (grams > 0 and grams <= 100000),
  fdc_id         bigint,
  custom_food_id uuid references custom_foods (id) on delete set null,
  -- The values per 100 g this ingredient was counted from, so a later USDA
  -- correction cannot change a saved recipe
  per_100g       jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now()
);

create index if not exists custom_recipe_ingredients_recipe_idx
  on custom_recipe_ingredients (recipe_id, position);

-- ---------------------------------------------------------------------
-- 2. The log itself, with its snapshot
-- ---------------------------------------------------------------------
create table if not exists food_log_entries (
  id               uuid primary key default gen_random_uuid(),
  person_id        uuid not null references people (id) on delete cascade,
  day              date not null,
  meal             text not null default 'other' check (meal in ('breakfast', 'lunch', 'dinner', 'snack', 'other')),
  meal_label       text check (meal_label is null or char_length(meal_label) <= 60),
  source           text not null check (source in ('usda', 'custom', 'recipe', 'manual')),
  fdc_id           bigint,
  custom_food_id   uuid references custom_foods (id) on delete set null,
  custom_recipe_id uuid references custom_recipes (id) on delete set null,
  description      text not null check (char_length(description) between 1 and 300),
  brand            text check (brand is null or char_length(brand) <= 200),
  amount           numeric not null check (amount > 0 and amount <= 100000),
  unit             text not null check (char_length(unit) between 1 and 40),
  grams            numeric check (grams > 0 and grams <= 100000),
  -- The snapshot: what this portion held when it was logged
  kcal           numeric check (kcal >= 0 and kcal <= 100000),
  protein_g      numeric check (protein_g >= 0 and protein_g <= 10000),
  carbs_g        numeric check (carbs_g >= 0 and carbs_g <= 10000),
  fat_g          numeric check (fat_g >= 0 and fat_g <= 10000),
  fiber_g        numeric check (fiber_g >= 0 and fiber_g <= 10000),
  sugar_g        numeric check (sugar_g >= 0 and sugar_g <= 10000),
  sat_fat_g      numeric check (sat_fat_g >= 0 and sat_fat_g <= 10000),
  cholesterol_mg numeric check (cholesterol_mg >= 0 and cholesterol_mg <= 100000),
  sodium_mg      numeric check (sodium_mg >= 0 and sodium_mg <= 1000000),
  potassium_mg   numeric check (potassium_mg >= 0 and potassium_mg <= 1000000),
  calcium_mg     numeric check (calcium_mg >= 0 and calcium_mg <= 1000000),
  iron_mg        numeric check (iron_mg >= 0 and iron_mg <= 100000),
  vitamin_c_mg   numeric check (vitamin_c_mg >= 0 and vitamin_c_mg <= 100000),
  vitamin_a_ug   numeric check (vitamin_a_ug >= 0 and vitamin_a_ug <= 1000000),
  vitamin_d_ug   numeric check (vitamin_d_ug >= 0 and vitamin_d_ug <= 100000),
  logged_at        timestamptz not null default now()
);

create index if not exists food_log_entries_person_day_idx
  on food_log_entries (person_id, day, logged_at);

-- ---------------------------------------------------------------------
-- 3. "Log this again"
-- ---------------------------------------------------------------------
create table if not exists food_favorites (
  id               uuid primary key default gen_random_uuid(),
  person_id        uuid not null references people (id) on delete cascade,
  name             text not null check (char_length(name) between 1 and 200),
  source           text not null check (source in ('usda', 'custom', 'recipe', 'manual')),
  fdc_id           bigint,
  custom_food_id   uuid references custom_foods (id) on delete set null,
  custom_recipe_id uuid references custom_recipes (id) on delete set null,
  default_amount   numeric not null default 1 check (default_amount > 0 and default_amount <= 100000),
  default_unit     text not null default 'serving' check (char_length(default_unit) between 1 and 40),
  created_at       timestamptz not null default now(),
  unique (person_id, name)
);

-- ---------------------------------------------------------------------
-- 4. Row-level security: the person, and nobody else
-- ---------------------------------------------------------------------
alter table custom_foods enable row level security;
alter table custom_recipes enable row level security;
alter table custom_recipe_ingredients enable row level security;
alter table food_log_entries enable row level security;
alter table food_favorites enable row level security;

create policy custom_foods_own on custom_foods
  for all using (person_id = current_person_id())
  with check (person_id = current_person_id());

create policy custom_recipes_own on custom_recipes
  for all using (person_id = current_person_id())
  with check (person_id = current_person_id());

create policy food_log_entries_own on food_log_entries
  for all using (person_id = current_person_id())
  with check (person_id = current_person_id());

create policy food_favorites_own on food_favorites
  for all using (person_id = current_person_id())
  with check (person_id = current_person_id());

-- An ingredient belongs to its recipe's owner. Security definer, so the policy
-- doesn't re-read custom_recipes through row-level security (which recurses).
create or replace function owns_custom_recipe(recipe uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from custom_recipes r
     where r.id = recipe and r.person_id = current_person_id()
  )
$$;

revoke all on function owns_custom_recipe(uuid) from public, anon;
grant execute on function owns_custom_recipe(uuid) to authenticated;

create policy custom_recipe_ingredients_own on custom_recipe_ingredients
  for all using (owns_custom_recipe(recipe_id))
  with check (owns_custom_recipe(recipe_id));

comment on function owns_custom_recipe(uuid) is
  'Whether the signed-in person owns this recipe, for its ingredients'' policy (health_nutrition_journal_phase79).';

-- ---------------------------------------------------------------------
-- 5. Grants: signed-in people only, and row-level security does the rest
-- ---------------------------------------------------------------------
revoke all on table custom_foods from public, anon;
revoke all on table custom_recipes from public, anon;
revoke all on table custom_recipe_ingredients from public, anon;
revoke all on table food_log_entries from public, anon;
revoke all on table food_favorites from public, anon;

grant select, insert, update, delete on table custom_foods to authenticated;
grant select, insert, update, delete on table custom_recipes to authenticated;
grant select, insert, update, delete on table custom_recipe_ingredients to authenticated;
grant select, insert, update, delete on table food_log_entries to authenticated;
grant select, insert, update, delete on table food_favorites to authenticated;

comment on table food_log_entries is
  'One person''s food, with the nutrition as it was when logged. Never read by anyone else (health_nutrition_journal_phase79).';
comment on column food_log_entries.fdc_id is
  'The USDA food this came from, for reference only: the values beside it are the snapshot and never change.';

-- ---------------------------------------------------------------------
-- Checks to run in the SQL editor after applying
-- ---------------------------------------------------------------------
--   select relname, relrowsecurity from pg_class
--    where relname in ('custom_foods', 'custom_recipes', 'custom_recipe_ingredients',
--                      'food_log_entries', 'food_favorites');
--     -- all five true
--   select tablename, policyname from pg_policies
--    where tablename in ('custom_foods', 'custom_recipes', 'custom_recipe_ingredients',
--                        'food_log_entries', 'food_favorites');
--     -- one policy per table
--   select has_table_privilege('anon', 'food_log_entries', 'select') as signed_out_reads;
--     -- false
--   select proname, proacl from pg_proc where proname = 'owns_custom_recipe';
--     -- authenticated only
