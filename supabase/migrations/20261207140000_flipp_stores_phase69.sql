-- =====================================================================
-- flipp_stores_phase69: the household picks which flyers it sees.
--
-- Flipp answers with every flyer near a ZIP (about 50 here, a dozen grocery).
-- The household should see the stores it actually shops, not twelve chains it
-- has never been to, so flipp_settings.merchants keeps its choice; an empty
-- list means every grocery flyer, which is how it behaves until someone picks.
--
-- A store that isn't in Flipp's answer can't be fetched by asking harder, so a
-- request is recorded instead: flipp_store_requests, one row per household per
-- store (any member may ask, the request names who), so the Host can see what
-- people are missing and the app can say "requested" rather than failing
-- silently.
-- =====================================================================

alter table flipp_settings
    add column if not exists merchants text[] not null default '{}';

comment on column flipp_settings.merchants is
    'The flyer stores this household chose; empty means every grocery flyer Flipp returns.';

-- ---------------------------------------------------------------------
-- Requests for a store Flipp doesn't list
-- ---------------------------------------------------------------------
create table if not exists flipp_store_requests (
    id uuid primary key default gen_random_uuid(),
    household_id uuid not null references households(id) on delete cascade,
    merchant text not null check (length(btrim(merchant)) between 2 and 80),
    note text check (note is null or length(note) <= 300),
    requested_by uuid references people(id) on delete set null,
    created_at timestamptz not null default now()
);

-- Asking twice for the same store changes nothing
create unique index if not exists flipp_store_requests_once
    on flipp_store_requests (household_id, lower(btrim(merchant)));

alter table flipp_store_requests enable row level security;

drop policy if exists flipp_store_requests_select on flipp_store_requests;
create policy flipp_store_requests_select on flipp_store_requests
    for select using (is_active_member(household_id));

-- No insert, update or delete policy: a request goes through
-- request_flipp_store() below, which records who asked.

-- ---------------------------------------------------------------------
-- The Host chooses the stores
-- ---------------------------------------------------------------------
create or replace function set_flipp_stores(household_id_input uuid, merchants_input text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    clean text[];
begin
    if not has_permission(household_id_input, 'manage_household') then
        raise exception 'Only the Host can choose the stores';
    end if;

    -- Trim, drop blanks and duplicates, and keep it to a length the tab can show
    select coalesce(array_agg(distinct btrim(one) order by btrim(one)), '{}')
      into clean
      from unnest(coalesce(merchants_input, '{}')) as one
     where btrim(one) <> ''
       and length(btrim(one)) <= 80;

    if coalesce(array_length(clean, 1), 0) > 30 then
        raise exception 'Choose up to 30 stores';
    end if;

    insert into flipp_settings (household_id, merchants)
    values (household_id_input, clean)
    on conflict (household_id) do update set merchants = excluded.merchants;
end
$$;

revoke all on function set_flipp_stores(uuid, text[]) from public, anon;
grant execute on function set_flipp_stores(uuid, text[]) to authenticated;

-- ---------------------------------------------------------------------
-- Any member asks for a store that isn't there
-- ---------------------------------------------------------------------
create or replace function request_flipp_store(household_id_input uuid, merchant_input text, note_input text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    who uuid := current_person_id();
    asked text := btrim(coalesce(merchant_input, ''));
begin
    if who is null or not is_active_member(household_id_input) then
        raise exception 'Not your household';
    end if;
    if length(asked) < 2 then
        raise exception 'Name the store';
    end if;

    insert into flipp_store_requests (household_id, merchant, note, requested_by)
    values (
        household_id_input,
        left(asked, 80),
        nullif(left(btrim(coalesce(note_input, '')), 300), ''),
        who
    )
    on conflict do nothing;
end
$$;

revoke all on function request_flipp_store(uuid, text, text) from public, anon;
grant execute on function request_flipp_store(uuid, text, text) to authenticated;

-- Check queries
-- select column_name, data_type from information_schema.columns
--   where table_name = 'flipp_settings' and column_name = 'merchants';            -- merchants | ARRAY
-- select tablename, policyname, cmd from pg_policies
--   where tablename = 'flipp_store_requests';                                     -- one SELECT policy
-- select has_function_privilege('anon', 'set_flipp_stores(uuid, text[])', 'execute');        -- false
-- select has_function_privilege('anon', 'request_flipp_store(uuid, text, text)', 'execute'); -- false
