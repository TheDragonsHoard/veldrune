-- =====================================================================
-- Veldrune: the recipe book, elevated
--   * Categories: cuisine, dietary tags, prep and cook time, description
--   * Variations: a recipe can be saved as a new recipe based on another
--   * Photos: one private photo per recipe
--   * Discussion: comments on each recipe, live, with notifications for the
--     recipe's author and anyone who has commented
-- Who can edit a recipe is unchanged: managers (Everyone's items) can edit
-- any recipe; creators can edit their own to-try recipes.
-- Run after messaging_notify_phase18.sql, and BEFORE the app that reads the
-- new recipe columns is deployed.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Categories and details
-- ---------------------------------------------------------------------
alter table recipes add column if not exists description text;
alter table recipes add column if not exists cuisine text;
alter table recipes add column if not exists diets text[] not null default '{}';
alter table recipes add column if not exists prep_minutes integer;
alter table recipes add column if not exists cook_minutes integer;
alter table recipes add column if not exists photo_path text;
alter table recipes add column if not exists based_on_id uuid references recipes(id) on delete set null;

alter table recipes drop constraint if exists recipes_description_check;
alter table recipes add constraint recipes_description_check
  check (description is null or char_length(description) <= 500);

-- If you change these lists, change src/features/kitchen/categories.ts too
alter table recipes drop constraint if exists recipes_cuisine_check;
alter table recipes add constraint recipes_cuisine_check check (cuisine is null or cuisine in (
  'american', 'southern', 'cajun_creole', 'tex_mex', 'mexican', 'latin_american',
  'italian', 'french', 'spanish', 'greek', 'mediterranean', 'middle_eastern',
  'indian', 'chinese', 'japanese', 'korean', 'thai', 'vietnamese',
  'british_irish', 'german', 'other'
));

alter table recipes drop constraint if exists recipes_diets_check;
alter table recipes add constraint recipes_diets_check check (diets <@ array[
  'vegetarian', 'vegan', 'gluten_free', 'dairy_free', 'nut_free', 'low_carb'
]::text[]);

alter table recipes drop constraint if exists recipes_minutes_check;
alter table recipes add constraint recipes_minutes_check check (
  (prep_minutes is null or prep_minutes between 0 and 2880)
  and (cook_minutes is null or cook_minutes between 0 and 2880)
);

create index if not exists recipes_based_on_idx on recipes (based_on_id) where based_on_id is not null;

-- ---------------------------------------------------------------------
-- 2. Who can edit a recipe (same rule as update_recipe and recipes_update)
-- ---------------------------------------------------------------------
create or replace function can_edit_recipe(rid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from recipes r
    where r.id = rid
      and is_active_member(r.household_id)
      and (
        has_permission(r.household_id, 'manage_content')
        or (r.created_by = current_person_id() and r.status = 'to_try')
      )
  )
$$;

-- Checks the new details. Raises a readable message for anything invalid.
create or replace function check_recipe_details(
  cuisine_value text,
  diets_value text[],
  prep_value integer,
  cook_value integer,
  description_value text
)
returns void
language plpgsql immutable
as $$
begin
  if cuisine_value is not null and cuisine_value not in (
    'american', 'southern', 'cajun_creole', 'tex_mex', 'mexican', 'latin_american',
    'italian', 'french', 'spanish', 'greek', 'mediterranean', 'middle_eastern',
    'indian', 'chinese', 'japanese', 'korean', 'thai', 'vietnamese',
    'british_irish', 'german', 'other'
  ) then
    raise exception 'Choose a cuisine from the list.';
  end if;
  if not coalesce(diets_value, '{}') <@ array['vegetarian', 'vegan', 'gluten_free', 'dairy_free', 'nut_free', 'low_carb']::text[] then
    raise exception 'Choose dietary tags from the list.';
  end if;
  if (prep_value is not null and (prep_value < 0 or prep_value > 2880))
     or (cook_value is not null and (cook_value < 0 or cook_value > 2880)) then
    raise exception 'Times must be between 0 and 2,880 minutes.';
  end if;
  if description_value is not null and char_length(description_value) > 500 then
    raise exception 'Keep the description to 500 characters.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. save_recipe: same as before, plus details and an optional original.
--    The old eight-argument version is replaced; callers that only pass the
--    first eight still work, since the new ones have defaults.
-- ---------------------------------------------------------------------
drop function if exists save_recipe(uuid, text, text, integer, text, jsonb, text, text);

create or replace function save_recipe(
  hid uuid,
  title_input text,
  status_input text,
  servings_input integer,
  instructions_input text,
  ingredients_input jsonb,
  source_url_input text default null,
  course_input text default null,
  description_input text default null,
  cuisine_input text default null,
  diets_input text[] default '{}',
  prep_minutes_input integer default null,
  cook_minutes_input integer default null,
  based_on_input uuid default null
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  new_id uuid;
  ing jsonb;
  pos integer := 0;
  course_value text := nullif(trim(coalesce(course_input, '')), '');
  cuisine_value text := nullif(trim(coalesce(cuisine_input, '')), '');
  description_value text := nullif(trim(coalesce(description_input, '')), '');
  diets_value text[] := coalesce((select array_agg(distinct d order by d) from unnest(coalesce(diets_input, '{}')) d), '{}');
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
  if course_value is not null and course_value not in (
    'main_course', 'side_dish', 'appetizer', 'soup_salad', 'bread',
    'breakfast', 'dessert', 'snack', 'beverage', 'sauce'
  ) then
    raise exception 'Choose a course from the list.';
  end if;
  perform check_recipe_details(cuisine_value, diets_value, prep_minutes_input, cook_minutes_input, description_value);
  if based_on_input is not null and not exists (
    select 1 from recipes r where r.id = based_on_input and r.household_id = hid
  ) then
    raise exception 'The original recipe was not found in this household.';
  end if;

  insert into recipes (
    household_id, title, status, servings, instructions, source_url, course, created_by,
    description, cuisine, diets, prep_minutes, cook_minutes, based_on_id
  )
  values (
    hid,
    trim(title_input),
    status_input,
    servings_input,
    nullif(trim(coalesce(instructions_input, '')), ''),
    nullif(trim(coalesce(source_url_input, '')), ''),
    course_value,
    caller,
    description_value,
    cuisine_value,
    diets_value,
    prep_minutes_input,
    cook_minutes_input,
    based_on_input
  )
  returning id into new_id;

  for ing in select value from jsonb_array_elements(coalesce(ingredients_input, '[]'::jsonb)) loop
    if char_length(trim(coalesce(ing ->> 'name', ''))) > 0 then
      insert into recipe_ingredients (recipe_id, name, quantity, position)
      values (new_id, trim(ing ->> 'name'), nullif(trim(coalesce(ing ->> 'quantity', '')), ''), pos);
      pos := pos + 1;
    end if;
  end loop;

  return new_id;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. update_recipe: same as before, plus details. details_provided_input
--    tells it the caller sent the details; older callers that don't send
--    them leave the existing details alone instead of clearing them.
-- ---------------------------------------------------------------------
drop function if exists update_recipe(uuid, text, text, integer, text, jsonb, text, text);

create or replace function update_recipe(
  recipe_id_input uuid,
  title_input text,
  status_input text,
  servings_input integer,
  instructions_input text,
  ingredients_input jsonb,
  source_url_input text default null,
  course_input text default null,
  description_input text default null,
  cuisine_input text default null,
  diets_input text[] default '{}',
  prep_minutes_input integer default null,
  cook_minutes_input integer default null,
  details_provided_input boolean default false
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  r recipes%rowtype;
  caller uuid := current_person_id();
  course_value text := nullif(trim(coalesce(course_input, '')), '');
  cuisine_value text := nullif(trim(coalesce(cuisine_input, '')), '');
  description_value text := nullif(trim(coalesce(description_input, '')), '');
  diets_value text[] := coalesce((select array_agg(distinct d order by d) from unnest(coalesce(diets_input, '{}')) d), '{}');
  ing jsonb;
  pos integer := 0;
begin
  select * into r from recipes where id = recipe_id_input;
  if r.id is null then
    raise exception 'That recipe was not found.';
  end if;
  if caller is null or not is_active_member(r.household_id) then
    raise exception 'You are not a member of this household.';
  end if;

  -- Managers can edit any recipe. Creators can edit their own to-try recipes.
  if not can_edit_recipe(r.id) then
    raise exception 'You can only edit your own to-try recipes.';
  end if;

  if status_input not in ('to_try', 'house') then
    raise exception 'Unknown recipe type.';
  end if;

  -- Moving a recipe onto or off the house list needs the Everyone's items permission
  if (status_input = 'house' or r.status = 'house')
     and not has_permission(r.household_id, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to change house recipes.';
  end if;

  if char_length(trim(coalesce(title_input, ''))) = 0 then
    raise exception 'Give the recipe a title.';
  end if;

  if course_value is not null and course_value not in (
    'main_course', 'side_dish', 'appetizer', 'soup_salad', 'bread',
    'breakfast', 'dessert', 'snack', 'beverage', 'sauce'
  ) then
    raise exception 'Choose a course from the list.';
  end if;

  if details_provided_input then
    perform check_recipe_details(cuisine_value, diets_value, prep_minutes_input, cook_minutes_input, description_value);
  end if;

  update recipes
  set title = trim(title_input),
      status = status_input,
      servings = servings_input,
      instructions = nullif(trim(coalesce(instructions_input, '')), ''),
      source_url = nullif(trim(coalesce(source_url_input, '')), ''),
      course = course_value,
      description = case when details_provided_input then description_value else description end,
      cuisine = case when details_provided_input then cuisine_value else cuisine end,
      diets = case when details_provided_input then diets_value else diets end,
      prep_minutes = case when details_provided_input then prep_minutes_input else prep_minutes end,
      cook_minutes = case when details_provided_input then cook_minutes_input else cook_minutes end
  where id = r.id;

  -- Replace the ingredient list with the edited one
  delete from recipe_ingredients where recipe_id = r.id;

  for ing in select value from jsonb_array_elements(coalesce(ingredients_input, '[]'::jsonb)) loop
    if char_length(trim(coalesce(ing ->> 'name', ''))) > 0 then
      insert into recipe_ingredients (recipe_id, name, quantity, position)
      values (r.id, trim(ing ->> 'name'), nullif(trim(coalesce(ing ->> 'quantity', '')), ''), pos);
      pos := pos + 1;
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Photos: private bucket, files at <household_id>/<recipe_id>/<name>
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recipe-photos', 'recipe-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- The household and recipe a stored photo belongs to: the first two folders.
-- Returns null for anything that isn't an id.
create or replace function recipe_photo_folder(object_name text, part integer)
returns uuid
language plpgsql immutable
as $$
begin
  return split_part(object_name, '/', part)::uuid;
exception when others then
  return null;
end;
$$;

-- Anyone in the household can see photos
drop policy if exists recipe_photos_select on storage.objects;
create policy recipe_photos_select on storage.objects for select to authenticated
  using (
    bucket_id = 'recipe-photos'
    and is_active_member(recipe_photo_folder(name, 1))
  );

-- Upload only into a recipe you can edit, in its own household's folder
drop policy if exists recipe_photos_insert on storage.objects;
create policy recipe_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'recipe-photos'
    and can_edit_recipe(recipe_photo_folder(name, 2))
    and exists (
      select 1 from recipes r
      where r.id = recipe_photo_folder(name, 2)
        and r.household_id = recipe_photo_folder(name, 1)
    )
  );

-- Delete photos you uploaded, or any photo with Everyone's items
drop policy if exists recipe_photos_delete on storage.objects;
create policy recipe_photos_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'recipe-photos'
    and (
      owner_id = auth.uid()::text
      or has_permission(recipe_photo_folder(name, 1), 'manage_content')
    )
  );

-- Sets or clears a recipe's photo. Returns the previous photo's path, so the
-- app can delete the old file.
create or replace function set_recipe_photo(recipe_id_input uuid, photo_path_input text)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  r recipes%rowtype;
  previous text;
begin
  select * into r from recipes where id = recipe_id_input;
  if r.id is null or not can_edit_recipe(r.id) then
    raise exception 'You can''t change this recipe''s photo.';
  end if;

  if photo_path_input is not null and not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'recipe-photos'
      and o.name = photo_path_input
      and recipe_photo_folder(o.name, 1) = r.household_id
      and recipe_photo_folder(o.name, 2) = r.id
  ) then
    raise exception 'The photo didn''t finish uploading. Try again.';
  end if;

  previous := r.photo_path;
  update recipes set photo_path = photo_path_input where id = r.id;
  return case when previous is distinct from photo_path_input then previous end;
end;
$$;

-- ---------------------------------------------------------------------
-- 6. Discussion
-- ---------------------------------------------------------------------
create table if not exists recipe_comments (
  id            uuid primary key default gen_random_uuid(),
  recipe_id     uuid not null references recipes(id) on delete cascade,
  household_id  uuid not null references households(id) on delete cascade,
  person_id     uuid not null references people(id) on delete cascade,
  body          text not null check (char_length(body) between 1 and 2000),
  created_at    timestamptz not null default now(),
  edited_at     timestamptz
);
create index if not exists recipe_comments_recipe_idx on recipe_comments (recipe_id, created_at);

-- Everyone in the household reads the discussion. Changes go through the functions below.
alter table recipe_comments enable row level security;
drop policy if exists recipe_comments_select on recipe_comments;
create policy recipe_comments_select on recipe_comments for select
  using (is_active_member(household_id));

create or replace function add_recipe_comment(recipe_id_input uuid, body_input text)
returns recipe_comments
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := current_person_id();
  r recipes%rowtype;
  new_body text := trim(coalesce(body_input, ''));
  c recipe_comments%rowtype;
begin
  select * into r from recipes where id = recipe_id_input;
  if me is null or r.id is null or not is_active_member(r.household_id) then
    raise exception 'That recipe was not found.';
  end if;
  if char_length(new_body) = 0 then
    raise exception 'Write a comment first.';
  end if;
  if char_length(new_body) > 2000 then
    raise exception 'Comments can be up to 2,000 characters.';
  end if;

  insert into recipe_comments (recipe_id, household_id, person_id, body)
  values (r.id, r.household_id, me, new_body)
  returning * into c;
  return c;
end;
$$;

create or replace function edit_recipe_comment(comment_id_input uuid, body_input text)
returns recipe_comments
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := current_person_id();
  new_body text := trim(coalesce(body_input, ''));
  c recipe_comments%rowtype;
begin
  select * into c from recipe_comments where id = comment_id_input;
  if c.id is null or not is_active_member(c.household_id) then
    raise exception 'That comment was not found.';
  end if;
  if c.person_id is distinct from me then
    raise exception 'You can only edit your own comments.';
  end if;
  if char_length(new_body) = 0 then
    raise exception 'A comment can''t be empty. Delete it instead.';
  end if;
  if char_length(new_body) > 2000 then
    raise exception 'Comments can be up to 2,000 characters.';
  end if;
  if new_body = c.body then
    return c;
  end if;

  update recipe_comments set body = new_body, edited_at = now()
  where id = c.id
  returning * into c;
  return c;
end;
$$;

-- Your own comments, or any comment with Everyone's items
create or replace function delete_recipe_comment(comment_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  c recipe_comments%rowtype;
begin
  select * into c from recipe_comments where id = comment_id_input;
  if c.id is null or not is_active_member(c.household_id) then
    raise exception 'That comment was not found.';
  end if;
  if c.person_id is distinct from current_person_id()
     and not has_permission(c.household_id, 'manage_content') then
    raise exception 'You can only delete your own comments.';
  end if;
  delete from recipe_comments where id = c.id;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Comment notifications: the recipe's author and everyone who has
--    commented, except the new commenter. One unread notification per
--    person per recipe, updated by later comments.
-- ---------------------------------------------------------------------
alter table notifications
  add column if not exists recipe_id uuid references recipes(id) on delete cascade;

create unique index if not exists notifications_open_recipe_idx
  on notifications (person_id, recipe_id)
  where read_at is null and recipe_id is not null;

create or replace function notify_recipe_comment()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  r recipes%rowtype;
  commenter text;
  preview text;
  recipient uuid;
begin
  select * into r from recipes where id = new.recipe_id;
  if r.id is null then
    return new;
  end if;

  select display_name into commenter from people where id = new.person_id;
  commenter := coalesce(commenter, 'Someone');
  preview := case when char_length(new.body) > 140 then left(new.body, 139) || '…' else new.body end;

  for recipient in
    select distinct p from (
      select r.created_by as p
      union
      select c.person_id from recipe_comments c where c.recipe_id = r.id
    ) people_involved
    where p is not null
      and p <> new.person_id
      and exists (
        select 1 from memberships m
        where m.person_id = p
          and m.household_id = r.household_id
          and m.starts_on <= current_date
          and (m.ends_on is null or m.ends_on >= current_date)
      )
  loop
    insert into notifications (person_id, household_id, kind, title, body, recipe_id, message_count)
    values (recipient, r.household_id, 'recipe_comment',
            commenter || ' commented on ' || r.title,
            commenter || ': ' || preview,
            r.id, 1)
    on conflict (person_id, recipe_id) where read_at is null and recipe_id is not null
    do update set
      message_count = notifications.message_count + 1,
      title = (notifications.message_count + 1) || ' new comments on ' || r.title,
      body = excluded.body,
      created_at = now();
  end loop;

  return new;
end;
$$;

drop trigger if exists recipe_comments_notify on recipe_comments;
create trigger recipe_comments_notify
  after insert on recipe_comments
  for each row execute function notify_recipe_comment();

-- Opening a recipe clears its comment notification
create or replace function mark_recipe_read(recipe_id_input uuid)
returns void
language sql security definer set search_path = public
as $$
  update notifications
  set read_at = now()
  where person_id = current_person_id()
    and recipe_id = recipe_id_input
    and read_at is null
$$;

-- ---------------------------------------------------------------------
-- 8. The discussion updates live
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'recipe_comments'
  ) then
    alter publication supabase_realtime add table public.recipe_comments;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Check queries: run these after the migration
-- ---------------------------------------------------------------------

-- 1. New recipe columns (expect 7 rows)
-- select column_name from information_schema.columns where table_name = 'recipes'
--   and column_name in ('description','cuisine','diets','prep_minutes','cook_minutes','photo_path','based_on_id');

-- 2. One save_recipe and one update_recipe, each with 14 arguments
-- select oid::regprocedure from pg_proc where proname in ('save_recipe', 'update_recipe');

-- 3. Photo bucket and its three policies
-- select public, file_size_limit from storage.buckets where id = 'recipe-photos';
-- select policyname from pg_policies where tablename = 'objects' and policyname like 'recipe_photos_%';

-- 4. Comments table, trigger, and Realtime
-- select relrowsecurity from pg_class where relname = 'recipe_comments';
-- select tgname from pg_trigger where tgname = 'recipe_comments_notify';
-- select tablename from pg_publication_tables where tablename = 'recipe_comments';
