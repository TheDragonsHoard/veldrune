-- =====================================================================
-- Veldrune: "we made it" photos
-- Anyone in the household can add their own photo of a recipe they made,
-- even if they can't edit the recipe. Photos live in the recipe-photos
-- bucket under <household_id>/<recipe_id>/made/<file>. People who can edit
-- a recipe can make one of these its cover. No notifications.
-- Run after recipes_book_phase19.sql, and BEFORE the app that reads
-- recipe_made_photos is deployed.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. The photos
-- ---------------------------------------------------------------------
create table if not exists recipe_made_photos (
  id            uuid primary key default gen_random_uuid(),
  recipe_id     uuid not null references recipes(id) on delete cascade,
  household_id  uuid not null references households(id) on delete cascade,
  person_id     uuid not null references people(id) on delete cascade,
  storage_path  text not null unique,
  caption       text check (caption is null or char_length(caption) <= 200),
  created_at    timestamptz not null default now()
);
create index if not exists recipe_made_photos_recipe_idx on recipe_made_photos (recipe_id, created_at);

-- Everyone in the household sees them. Changes go through the functions below.
alter table recipe_made_photos enable row level security;
drop policy if exists recipe_made_photos_select on recipe_made_photos;
create policy recipe_made_photos_select on recipe_made_photos for select
  using (is_active_member(household_id));

-- ---------------------------------------------------------------------
-- 2. Storage: any household member may upload into a recipe's made/ folder
--    (the existing insert policy still covers cover photos, for editors)
-- ---------------------------------------------------------------------
drop policy if exists recipe_photos_insert_made on storage.objects;
create policy recipe_photos_insert_made on storage.objects for insert to authenticated
  with check (
    bucket_id = 'recipe-photos'
    and split_part(name, '/', 3) = 'made'
    and is_active_member(recipe_photo_folder(name, 1))
    and exists (
      select 1 from recipes r
      where r.id = recipe_photo_folder(name, 2)
        and r.household_id = recipe_photo_folder(name, 1)
    )
  );

-- ---------------------------------------------------------------------
-- 3. Add and remove
-- ---------------------------------------------------------------------
create or replace function add_made_photo(recipe_id_input uuid, path_input text, caption_input text)
returns recipe_made_photos
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := current_person_id();
  r recipes%rowtype;
  caption_value text := nullif(trim(coalesce(caption_input, '')), '');
  row_out recipe_made_photos%rowtype;
begin
  select * into r from recipes where id = recipe_id_input;
  if me is null or r.id is null or not is_active_member(r.household_id) then
    raise exception 'That recipe was not found.';
  end if;
  if caption_value is not null and char_length(caption_value) > 200 then
    raise exception 'Keep the caption to 200 characters.';
  end if;

  -- The file must be one you uploaded, in this recipe's made/ folder
  if not exists (
    select 1 from storage.objects o
    where o.bucket_id = 'recipe-photos'
      and o.name = path_input
      and o.owner_id = auth.uid()::text
      and recipe_photo_folder(o.name, 1) = r.household_id
      and recipe_photo_folder(o.name, 2) = r.id
      and split_part(o.name, '/', 3) = 'made'
  ) then
    raise exception 'The photo didn''t finish uploading. Try again.';
  end if;

  insert into recipe_made_photos (recipe_id, household_id, person_id, storage_path, caption)
  values (r.id, r.household_id, me, path_input, caption_value)
  returning * into row_out;
  return row_out;
end;
$$;

-- Your own photos, or any with Everyone's items. Returns the file path to
-- delete, or null when the photo is still the recipe's cover (the file stays).
create or replace function delete_made_photo(photo_id_input uuid)
returns text
language plpgsql security definer set search_path = public
as $$
declare
  p recipe_made_photos%rowtype;
begin
  select * into p from recipe_made_photos where id = photo_id_input;
  if p.id is null or not is_active_member(p.household_id) then
    raise exception 'That photo was not found.';
  end if;
  if p.person_id is distinct from current_person_id()
     and not has_permission(p.household_id, 'manage_content') then
    raise exception 'You can only remove your own photos.';
  end if;

  delete from recipe_made_photos where id = p.id;

  if exists (select 1 from recipes r where r.id = p.recipe_id and r.photo_path = p.storage_path) then
    return null;
  end if;
  return p.storage_path;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. set_recipe_photo: a cover can now be a household photo, so the old
--    cover's file is only handed back for deletion when no household
--    photo still uses it. Otherwise the same as recipes_book_phase19.
-- ---------------------------------------------------------------------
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

  if previous is not distinct from photo_path_input
     or exists (select 1 from recipe_made_photos m where m.storage_path = previous) then
    return null;
  end if;
  return previous;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. New household photos show up live on an open recipe
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'recipe_made_photos'
  ) then
    alter publication supabase_realtime add table public.recipe_made_photos;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Check queries: run these after the migration
-- ---------------------------------------------------------------------

-- 1. The table has RLS and one select policy (expect: t, 1)
-- select relrowsecurity, (select count(*) from pg_policies where tablename = 'recipe_made_photos')
-- from pg_class where relname = 'recipe_made_photos';

-- 2. The made/ upload policy exists (expect 1 row)
-- select policyname from pg_policies where policyname = 'recipe_photos_insert_made';

-- 3. Functions are in place (expect 3 rows)
-- select proname from pg_proc where proname in ('add_made_photo', 'delete_made_photo', 'set_recipe_photo');
