-- =====================================================================
-- offer_sources_phase84: deals typed in and flyers read on the phone
-- Dec 10, 2026, owner's request (the weekly offers build, part 3).
--
--   * flyer_uploads: one row per flyer a member read on their phone and
--     saved (the store, the dates, how many lines were read and saved).
--     The photo is read on the phone and never uploaded or kept, as with
--     receipts; only the prices the person checked are saved, as offers.
--     Members read their household's; only the offer-sources function
--     writes it.
--   * offers.upload_id now points at its upload, and an upload's offers go
--     with it.
--   * delete_household_offer() and delete_flyer_upload(): whoever added a
--     typed deal or a flyer, or a manager (manage_content), removes it
--     (owner decision 7). A removed deal was a mistake, so its prices are
--     withdrawn from the history (price_observations keeps the record).
--   * Retention (owner decision 5, offer_settings.flyer_retention_days):
--     a typed deal or a flyer's deals are kept that many days after they
--     end, then removed by pg_cron 'offers-retention' at 03:50 UTC; 0
--     removes them the day after they end. Their prices stay in the
--     history, which has its own limit (analytics_settings).
--
-- The adapters themselves run in the offer-sources Edge Function, which
-- writes as the service role after checking the caller belongs to the
-- household. Deploy offer-sources after this migration.
-- =====================================================================

create table if not exists flyer_uploads (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  uploaded_by uuid references people (id) on delete set null,
  store_id uuid references stores (id) on delete set null,
  retail_store_id uuid references retail_stores (id) on delete set null,
  store_label text check (store_label is null or char_length(store_label) between 1 and 200),
  valid_from date,
  valid_to date,
  reader text not null default 'device' check (reader in ('device', 'vision', 'typed')),
  lines_read integer not null default 0 check (lines_read between 0 and 1000),
  offers_saved integer not null default 0 check (offers_saved between 0 and 1000),
  created_at timestamptz not null default now(),
  constraint flyer_uploads_dates_check check (valid_to is null or valid_from is null or valid_to >= valid_from)
);
create index if not exists flyer_uploads_household_idx on flyer_uploads (household_id, created_at desc);
create index if not exists flyer_uploads_store_idx on flyer_uploads (store_id);

comment on table flyer_uploads is
  'A flyer a member read on their phone (offer_sources_phase84). The photo is never kept; its checked prices '
  'are offers with this upload_id. Members read; only the offer-sources function writes.';

-- offers.upload_id held no rows before this
alter table offers drop constraint if exists offers_upload_id_fkey;
alter table offers
  add constraint offers_upload_id_fkey foreign key (upload_id) references flyer_uploads (id) on delete cascade;
create index if not exists offers_upload_idx on offers (upload_id) where upload_id is not null;
create index if not exists offers_created_by_idx on offers (created_by);

alter table flyer_uploads enable row level security;
drop policy if exists flyer_uploads_select on flyer_uploads;
create policy flyer_uploads_select on flyer_uploads for select to authenticated
  using (is_active_member(household_id));
revoke all on flyer_uploads from anon, authenticated;
grant select on flyer_uploads to authenticated;

-- A removed deal's prices leave the history; the observations keep the record.
create or replace function price_withdraw_offer(offer_input uuid, reason_input text)
returns void
language sql
security definer
set search_path = public
as $$
  update price_observations
     set quality = 'withdrawn', quality_reason = reason_input, reviewed_at = now()
   where offer_id = offer_input and quality in ('ok', 'held')
$$;
revoke all on function price_withdraw_offer(uuid, text) from public, anon, authenticated;

-- Who may remove a typed deal or a flyer: whoever added it, or a manager.
create or replace function can_remove_offer(hid uuid, added_by uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select is_active_member(hid)
     and (added_by = current_person_id() or has_permission(hid, 'manage_content'))
$$;
revoke all on function can_remove_offer(uuid, uuid) from public, anon, authenticated;

create or replace function delete_household_offer(household_id_input uuid, offer_id_input uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_offer offers%rowtype;
begin
  select * into v_offer from offers where id = offer_id_input and household_id = household_id_input;
  if not found then
    raise exception 'That deal isn''t there any more.' using errcode = 'P0002';
  end if;
  if not can_remove_offer(household_id_input, v_offer.created_by) then
    raise exception 'Only whoever added this deal, or a manager, can remove it.' using errcode = '42501';
  end if;
  perform price_withdraw_offer(v_offer.id, 'The deal was removed');
  delete from offers where id = v_offer.id;
end;
$$;
revoke all on function delete_household_offer(uuid, uuid) from public, anon;
grant execute on function delete_household_offer(uuid, uuid) to authenticated;

create or replace function delete_flyer_upload(household_id_input uuid, upload_id_input uuid)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_upload flyer_uploads%rowtype;
  v_offer uuid;
  v_n integer := 0;
begin
  select * into v_upload from flyer_uploads where id = upload_id_input and household_id = household_id_input;
  if not found then
    raise exception 'That flyer isn''t there any more.' using errcode = 'P0002';
  end if;
  if not can_remove_offer(household_id_input, v_upload.uploaded_by) then
    raise exception 'Only whoever read this flyer, or a manager, can remove it.' using errcode = '42501';
  end if;
  for v_offer in select id from offers where upload_id = v_upload.id loop
    perform price_withdraw_offer(v_offer, 'The flyer was removed');
    v_n := v_n + 1;
  end loop;
  delete from flyer_uploads where id = v_upload.id;   -- its offers go with it
  return v_n;
end;
$$;
revoke all on function delete_flyer_upload(uuid, uuid) from public, anon;
grant execute on function delete_flyer_upload(uuid, uuid) to authenticated;

-- The daily tidy: typed deals and flyers past their household's retention.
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
    with gone as (
      delete from flyer_uploads u
       where coalesce(u.valid_to, (u.created_at at time zone household_time_zone(u.household_id))::date + 7)
             < household_today(u.household_id)
               - coalesce((select s.flyer_retention_days from offer_settings s where s.household_id = u.household_id), 30)
      returning 1
    )
    select count(*) into v_uploads from gone;
    update analytics_runs
       set finished_at = now(), rows_written = v_offers + v_uploads,
           detail = jsonb_build_object('offers_removed', v_offers, 'flyers_removed', v_uploads)
     where id = v_run;
  exception when others then
    update analytics_runs set finished_at = now(), error = left(sqlerrm, 500) where id = v_run;
  end;
  return v_run;
end;
$$;
revoke all on function offers_retention_run() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule('offers-retention');
exception when others then null;
end;
$$;
select cron.schedule('offers-retention', '50 3 * * *', 'select public.offers_retention_run()');

-- ---------------------------------------------------------------------
-- Checks to run after applying
-- ---------------------------------------------------------------------
--   select relrowsecurity, has_table_privilege('authenticated', 'flyer_uploads', 'insert') as app_writes
--     from pg_class where relname = 'flyer_uploads';                       -- true, false
--   select confdeltype from pg_constraint where conname = 'offers_upload_id_fkey';  -- c
--   select jobname, schedule from cron.job where jobname = 'offers-retention';
--   select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon_can,
--          has_function_privilege('authenticated', p.oid, 'execute') as app_can
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public'
--      and p.proname in ('delete_household_offer', 'delete_flyer_upload', 'offers_retention_run',
--                        'price_withdraw_offer', 'can_remove_offer');
--   -- anon_can false everywhere; app_can true only for the two delete functions
