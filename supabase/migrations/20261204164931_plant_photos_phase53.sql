-- Plant photos (Dec 4, 2026): the household's own photos of each houseplant, a dated
-- timeline (new leaves, blooms, repotting), any of which can be the plant's cover in
-- place of the library's stock photo. Files live in the private plant-photos bucket at
-- <household_id>/<plant_id>/<name>. Every member sees, adds and captions them; the
-- person who added one, or a manager (manage_content), can change or delete it.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('plant-photos', 'plant-photos', false, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create table if not exists houseplant_photos (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  plant_id     uuid not null references houseplants(id) on delete cascade,
  storage_path text not null unique,
  taken_on     date not null default current_date,
  caption      text check (caption is null or length(caption) <= 300),
  created_by   uuid references people(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists houseplant_photos_plant on houseplant_photos (plant_id, taken_on desc);
alter table houseplant_photos enable row level security;

drop policy if exists houseplant_photos_select on houseplant_photos;
create policy houseplant_photos_select on houseplant_photos for select
  using (is_active_member(household_id));

-- Added as yourself, to a plant in the same household, at a path in that plant's folder
drop policy if exists houseplant_photos_insert on houseplant_photos;
create policy houseplant_photos_insert on houseplant_photos for insert
  with check (
    is_active_member(household_id)
    and created_by = current_person_id()
    and exists (select 1 from houseplants p where p.id = plant_id and p.household_id = houseplant_photos.household_id)
    and storage_path like household_id::text || '/' || plant_id::text || '/%'
  );

-- Caption and date: whoever added it, or a manager; it can't move to another plant
drop policy if exists houseplant_photos_update on houseplant_photos;
create policy houseplant_photos_update on houseplant_photos for update
  using (created_by = current_person_id() or has_permission(household_id, 'manage_content'))
  with check (created_by = current_person_id() or has_permission(household_id, 'manage_content'));

create or replace function houseplant_photos_fixed()
returns trigger
language plpgsql
as $$
begin
  if new.plant_id <> old.plant_id or new.household_id <> old.household_id or new.storage_path <> old.storage_path
     or new.created_by is distinct from old.created_by then
    raise exception 'A photo can only have its caption and date changed.';
  end if;
  return new;
end;
$$;
drop trigger if exists houseplant_photos_fixed on houseplant_photos;
create trigger houseplant_photos_fixed before update on houseplant_photos
  for each row execute function houseplant_photos_fixed();

drop policy if exists houseplant_photos_delete on houseplant_photos;
create policy houseplant_photos_delete on houseplant_photos for delete
  using (created_by = current_person_id() or has_permission(household_id, 'manage_content'));

-- The plant's cover: one of its own photos
alter table houseplants add column if not exists cover_photo_id uuid references houseplant_photos(id) on delete set null;

create or replace function houseplants_cover_check()
returns trigger
language plpgsql
as $$
begin
  if new.cover_photo_id is not null and not exists (
    select 1 from houseplant_photos ph where ph.id = new.cover_photo_id and ph.plant_id = new.id
  ) then
    raise exception 'The cover must be one of this plant''s own photos.';
  end if;
  return new;
end;
$$;
drop trigger if exists houseplants_cover_check on houseplants;
create trigger houseplants_cover_check before insert or update of cover_photo_id on houseplants
  for each row execute function houseplants_cover_check();

-- ---------- Storage ----------
-- recipe_photo_folder() (recipes_book_phase19) reads an id from a folder name, null if it isn't one
drop policy if exists plant_photos_select on storage.objects;
create policy plant_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'plant-photos' and is_active_member(recipe_photo_folder(name, 1)));

drop policy if exists plant_photos_insert on storage.objects;
create policy plant_photos_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'plant-photos'
    and is_active_member(recipe_photo_folder(name, 1))
    and exists (
      select 1 from houseplants p
      where p.id = recipe_photo_folder(name, 2) and p.household_id = recipe_photo_folder(name, 1)
    )
  );

drop policy if exists plant_photos_delete on storage.objects;
create policy plant_photos_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'plant-photos'
    and (owner_id = auth.uid()::text or has_permission(recipe_photo_folder(name, 1), 'manage_content'))
  );

-- ---------- Check queries (run after applying) ----------
-- select public, file_size_limit from storage.buckets where id = 'plant-photos';
-- select policyname from pg_policies where tablename = 'objects' and policyname like 'plant_photos_%';
-- select policyname from pg_policies where tablename = 'houseplant_photos';
-- select column_name from information_schema.columns where table_name = 'houseplants' and column_name = 'cover_photo_id';
