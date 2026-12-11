-- =====================================================================
-- flyer_storage_phase84b: the flyer photo, kept in the household's own folder
-- Dec 11, 2026, Part 3 of the offers/sources brief.
--
-- Offer_sources_phase84 read a flyer on the phone and kept nothing but the
-- prices: "the photo is never uploaded or kept". The owner chose to keep the
-- photo after all, in Veldrune's own Storage, so the household can look at
-- what it read (and prove a price) without any paid reader and without the
-- image going to an outside service. Nothing reads the picture on the server;
-- the phone still does the reading, for free.
--
--   * flyer-uploads: a private bucket, 10 MB, JPEG/PNG/WebP, at
--     <household_id>/<random>. The folder is the permission: any active member
--     of that household reads and adds; whoever uploaded a file, or a manager
--     (manage_content), removes it.
--   * flyer_uploads.storage_path: null for a flyer typed in, the object's path
--     for one read from a photo, and always inside its own household's folder.
--   * Removing a flyer removes its file: the app removes the object first (the
--     storage policy is the permission check), then calls delete_flyer_upload()
--     for the row and its prices, which is unchanged.
--   * Retention (owner decision 5) still deletes the row the day the household's
--     flyer_retention_days runs out, but a row with a file waits for the purge
--     below: SQL can delete a storage row and not the object behind it, so
--     deleting it here would leave the photo behind with nothing pointing at it.
--     offers_retention_run() deletes the typeless rows as before and asks
--     offer-sources to purge the rest (pg_net, the same call the push trigger
--     makes). The function removes each object, and only then its row, so a
--     failed removal is tried again the next day instead of losing the pointer.
--   * The purge is service-to-service: the database generates the secret into
--     Vault, offer_purge_secret() hands it to the service role alone, and the
--     function compares it to the x-offer-secret header. Nothing for anyone to
--     set by hand, and no signed-in person can call it.
-- =====================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('flyer-uploads', 'flyer-uploads', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

alter table flyer_uploads add column if not exists storage_path text;
create unique index if not exists flyer_uploads_storage_path_idx
  on flyer_uploads (storage_path) where storage_path is not null;

-- A path always sits in its own household's folder, or a member could file a
-- photo into someone else's
alter table flyer_uploads drop constraint if exists flyer_uploads_path_check;
alter table flyer_uploads add constraint flyer_uploads_path_check
  check (storage_path is null or storage_path like household_id::text || '/%');

comment on column flyer_uploads.storage_path is
  'Where the flyer photo sits in the private flyer-uploads bucket, <household_id>/... ; null when the prices were typed in.';

-- ---------- Storage: one folder per household ----------
-- recipe_photo_folder() (recipes_book_phase19) reads a uuid out of a folder name
drop policy if exists flyer_uploads_read on storage.objects;
create policy flyer_uploads_read on storage.objects for select to authenticated
  using (bucket_id = 'flyer-uploads' and is_active_member(recipe_photo_folder(name, 1)));

drop policy if exists flyer_uploads_add on storage.objects;
create policy flyer_uploads_add on storage.objects for insert to authenticated
  with check (bucket_id = 'flyer-uploads' and is_active_member(recipe_photo_folder(name, 1)));

drop policy if exists flyer_uploads_remove on storage.objects;
create policy flyer_uploads_remove on storage.objects for delete to authenticated
  using (
    bucket_id = 'flyer-uploads'
    and (owner_id = auth.uid()::text or has_permission(recipe_photo_folder(name, 1), 'manage_content'))
  );

-- ---------- The purge secret, generated here ----------
-- vault.create_secret() is the supported way in (it encrypts with pgsodium, which a
-- plain insert cannot reach). Two UUIDs joined: 64 hex characters of randomness.
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'offer_purge_secret') then
    perform vault.create_secret(
      replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
      'offer_purge_secret',
      'offer-sources purge: lets the daily offers tidy remove a flyer photo it owns');
  end if;
end
$$;

create or replace function offer_purge_secret()
returns text
language sql
stable
security definer
set search_path = public, vault
as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'offer_purge_secret'
$$;
revoke all on function offer_purge_secret() from public, anon, authenticated;
grant execute on function offer_purge_secret() to service_role;

-- The flyers whose file has outlived the household's retention. Date maths
-- stays here, where household_today() lives; the function only moves bytes.
create or replace function flyer_uploads_to_purge(limit_input integer default 200)
returns table (id uuid, storage_path text)
language sql
stable
security definer
set search_path = public
as $$
  select u.id, u.storage_path
    from flyer_uploads u
   where u.storage_path is not null
     and coalesce(u.valid_to, (u.created_at at time zone household_time_zone(u.household_id))::date + 7)
         < household_today(u.household_id)
           - coalesce((select s.flyer_retention_days from offer_settings s where s.household_id = u.household_id), 30)
   order by u.created_at
   limit greatest(1, least(coalesce(limit_input, 200), 500))
$$;
revoke all on function flyer_uploads_to_purge(integer) from public, anon, authenticated;
grant execute on function flyer_uploads_to_purge(integer) to service_role;

-- ---------- The daily tidy, now asking the function to remove the files ----------
create or replace function offers_retention_run()
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run bigint;
  v_offers integer := 0;
  v_uploads integer := 0;
  v_secret text;
  v_url text;
  v_requested bigint;
begin
  insert into analytics_runs (job) values ('offers-retention') returning id into v_run;
  begin
    with gone as (
      delete from offers o
       where o.household_id is not null
         and o.upload_id is null
         and o.source in ('manual', 'flyer_upload')
         and coalesce(o.ends_on, (o.fetched_at at time zone household_time_zone(o.household_id))::date + 7)
             < household_today(o.household_id)
               - coalesce((select s.flyer_retention_days from offer_settings s where s.household_id = o.household_id), 30)
      returning 1
    )
    select count(*) into v_offers from gone;

    -- A flyer typed in has nothing to remove but the row. One with a photo waits
    -- for the function below, which takes the object before the row.
    with gone as (
      delete from flyer_uploads u
       where u.storage_path is null
         and coalesce(u.valid_to, (u.created_at at time zone household_time_zone(u.household_id))::date + 7)
             < household_today(u.household_id)
               - coalesce((select s.flyer_retention_days from offer_settings s where s.household_id = u.household_id), 30)
      returning 1
    )
    select count(*) into v_uploads from gone;

    -- Ask offer-sources to remove the photos (pg_net, as the push trigger does).
    -- A missing Vault entry or a failed request must not fail the tidy.
    begin
      select decrypted_secret into v_secret from vault.decrypted_secrets where name = 'offer_purge_secret';
      select replace(decrypted_secret, '/find-deals', '/offer-sources')
        into v_url
        from vault.decrypted_secrets
       where name = 'deals_function_url';
      if v_secret is not null and v_url is not null then
        select net.http_post(
          url := v_url,
          headers := jsonb_build_object('Content-Type', 'application/json', 'x-offer-secret', v_secret),
          body := jsonb_build_object('action', 'purge'),
          timeout_milliseconds := 30000
        ) into v_requested;
      end if;
    exception when others then
      v_requested := null;
    end;

    update analytics_runs
       set finished_at = now(),
           rows_written = v_offers + v_uploads,
           detail = jsonb_build_object(
             'offers_removed', v_offers,
             'flyers_removed', v_uploads,
             'files_requested', v_requested is not null)
     where id = v_run;
  exception when others then
    update analytics_runs set finished_at = now(), error = left(sqlerrm, 500) where id = v_run;
  end;
  return v_run;
end;
$$;
revoke all on function offers_retention_run() from public, anon, authenticated;

-- ---------- The register says where a flyer's photo now goes ----------
update data_sources
   set leaves_veldrune = 'The photo, into Veldrune''s own private Storage folder: never to an outside service, and nobody outside the household can read it.',
       display_rules = 'Shown to the household that read the flyer, and to nobody else. The photo is private to that household, and is removed with the flyer or when the household''s retention runs out.',
       updated_at = now()
 where key = 'flyer_upload';

-- ---------------------------------------------------------------------
-- Checks to run after applying
-- ---------------------------------------------------------------------
--   select public, file_size_limit from storage.buckets where id = 'flyer-uploads';   -- false, 10485760
--   select policyname from pg_policies where tablename = 'objects' and policyname like 'flyer_uploads_%';  -- add, read, remove
--   select column_name from information_schema.columns where table_name = 'flyer_uploads' and column_name = 'storage_path';
--   select name from vault.secrets where name = 'offer_purge_secret';
--   select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon_can,
--          has_function_privilege('authenticated', p.oid, 'execute') as app_can,
--          has_function_privilege('service_role', p.oid, 'execute') as service_can
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public'
--      and p.proname in ('offer_purge_secret', 'flyer_uploads_to_purge', 'offers_retention_run');
--   -- anon_can and app_can false everywhere; service_can true for the first two
--   select leaves_veldrune from data_sources where key = 'flyer_upload';
