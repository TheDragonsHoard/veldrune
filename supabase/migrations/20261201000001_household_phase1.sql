-- =====================================================================
-- Veldrune: Phase 1 schema
-- Tables: households, people, units, memberships, events, lists,
--         list_items, chores
-- Targets Supabase (uses auth.users and auth.uid()).
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------
create type membership_role as enum ('admin', 'adult', 'teen', 'child', 'guest');
create type scope_type as enum ('household', 'unit', 'person');

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
create table households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  created_at  timestamptz not null default now()
);

-- A person may or may not have a login (kids, grandparents, caretakers).
create table people (
  id            uuid primary key default gen_random_uuid(),
  display_name  text not null,
  user_id       uuid unique references auth.users(id) on delete set null,
  created_at    timestamptz not null default now()
);

create table units (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  name          text not null
);

create table memberships (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  person_id     uuid not null references people(id) on delete cascade,
  role          membership_role not null,
  unit_id       uuid references units(id) on delete set null,
  starts_on     date not null default current_date,
  ends_on       date,
  check (ends_on is null or ends_on >= starts_on)
);
create index memberships_person_idx on memberships(person_id);
create index memberships_household_idx on memberships(household_id);

-- scope_ref holds a unit_id (scope = 'unit') or person_id (scope = 'person');
-- it is null for household-wide items.
create table events (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  scope         scope_type not null default 'household',
  scope_ref     uuid,
  title         text not null,
  starts_at     timestamptz not null,
  ends_at       timestamptz,
  created_by    uuid not null references people(id),
  created_at    timestamptz not null default now(),
  check ((scope = 'household') = (scope_ref is null)),
  check (ends_at is null or ends_at >= starts_at)
);
create index events_household_idx on events(household_id, starts_at);

create table lists (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  scope         scope_type not null default 'household',
  scope_ref     uuid,
  name          text not null,
  created_by    uuid not null references people(id),
  created_at    timestamptz not null default now(),
  check ((scope = 'household') = (scope_ref is null))
);

create table list_items (
  id          uuid primary key default gen_random_uuid(),
  list_id     uuid not null references lists(id) on delete cascade,
  text        text not null,
  checked_at  timestamptz,
  checked_by  uuid references people(id),
  created_by  uuid not null references people(id),
  created_at  timestamptz not null default now()
);
create index list_items_list_idx on list_items(list_id);

create table chores (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  title         text not null,
  assigned_to   uuid references people(id) on delete set null,
  due_on        date,
  done_at       timestamptz,
  done_by       uuid references people(id),
  created_by    uuid not null references people(id),
  created_at    timestamptz not null default now()
);
create index chores_household_idx on chores(household_id, due_on);

-- ---------------------------------------------------------------------
-- Helper functions (security definer avoids RLS recursion on memberships)
-- ---------------------------------------------------------------------
create or replace function current_person_id()
returns uuid
language sql stable security definer set search_path = public
as $$
  select id from people where user_id = auth.uid()
$$;

create or replace function is_active_member(hid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from memberships m
    where m.household_id = hid
      and m.person_id = current_person_id()
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
  )
$$;

create or replace function is_active_admin(hid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from memberships m
    where m.household_id = hid
      and m.person_id = current_person_id()
      and m.role = 'admin'
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
  )
$$;

create or replace function is_in_unit(uid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from memberships m
    where m.unit_id = uid
      and m.person_id = current_person_id()
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
  )
$$;

-- Central visibility rule for any scoped item.
--   household: any active member
--   unit:      admins, or members assigned to that unit
--   person:    that person, or any admin of the household
create or replace function can_see_scoped(hid uuid, s scope_type, ref uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select is_active_member(hid) and case
    when s = 'household' then true
    when s = 'unit'      then is_active_admin(hid) or is_in_unit(ref)
    when s = 'person'    then is_active_admin(hid) or ref = current_person_id()
  end
$$;

-- Lets people see each other's names when they share an active household.
create or replace function shares_household_with(pid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from memberships mine
    join memberships theirs on theirs.household_id = mine.household_id
    where mine.person_id = current_person_id()
      and theirs.person_id = pid
      and mine.starts_on <= current_date
      and (mine.ends_on is null or mine.ends_on >= current_date)
      and theirs.starts_on <= current_date
      and (theirs.ends_on is null or theirs.ends_on >= current_date)
  )
$$;

-- ---------------------------------------------------------------------
-- Bootstrap: create a household and make the caller its first admin.
-- Called via supabase.rpc('create_household', { household_name: '...' })
-- ---------------------------------------------------------------------
create or replace function create_household(household_name text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  new_hid uuid;
  pid uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated';
  end if;

  pid := current_person_id();
  if pid is null then
    insert into people (display_name, user_id)
    values (coalesce(auth.jwt() ->> 'email', 'Me'), auth.uid())
    returning id into pid;
  end if;

  insert into households (name) values (household_name)
  returning id into new_hid;

  insert into memberships (household_id, person_id, role)
  values (new_hid, pid, 'admin');

  return new_hid;
end;
$$;

-- ---------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------
alter table households   enable row level security;
alter table people       enable row level security;
alter table units        enable row level security;
alter table memberships  enable row level security;
alter table events       enable row level security;
alter table lists        enable row level security;
alter table list_items   enable row level security;
alter table chores       enable row level security;

-- households: members can read; creation goes through create_household()
create policy households_select on households for select
  using (is_active_member(id));
create policy households_update on households for update
  using (is_active_admin(id)) with check (is_active_admin(id));
create policy households_delete on households for delete
  using (is_active_admin(id));

-- people: read yourself and people you share a household with;
-- insert yourself, or a managed member (no login) created by an admin
create policy people_select on people for select
  using (id = current_person_id() or shares_household_with(id));
create policy people_insert on people for insert
  with check (user_id is null or user_id = auth.uid());
create policy people_update on people for update
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- units: members read; admins manage
create policy units_select on units for select
  using (is_active_member(household_id));
create policy units_write on units for all
  using (is_active_admin(household_id))
  with check (is_active_admin(household_id));

-- memberships: members read the roster; admins manage it
create policy memberships_select on memberships for select
  using (is_active_member(household_id));
create policy memberships_write on memberships for all
  using (is_active_admin(household_id))
  with check (is_active_admin(household_id));

-- events
create policy events_select on events for select
  using (can_see_scoped(household_id, scope, scope_ref));
create policy events_insert on events for insert
  with check (created_by = current_person_id()
              and can_see_scoped(household_id, scope, scope_ref));
create policy events_update on events for update
  using (created_by = current_person_id() or is_active_admin(household_id))
  with check (can_see_scoped(household_id, scope, scope_ref));
create policy events_delete on events for delete
  using (created_by = current_person_id() or is_active_admin(household_id));

-- lists
create policy lists_select on lists for select
  using (can_see_scoped(household_id, scope, scope_ref));
create policy lists_insert on lists for insert
  with check (created_by = current_person_id()
              and can_see_scoped(household_id, scope, scope_ref));
create policy lists_update on lists for update
  using (created_by = current_person_id() or is_active_admin(household_id))
  with check (can_see_scoped(household_id, scope, scope_ref));
create policy lists_delete on lists for delete
  using (created_by = current_person_id() or is_active_admin(household_id));

-- list_items: visibility inherited from the parent list
create policy list_items_select on list_items for select
  using (exists (
    select 1 from lists l
    where l.id = list_items.list_id
      and can_see_scoped(l.household_id, l.scope, l.scope_ref)
  ));
create policy list_items_insert on list_items for insert
  with check (created_by = current_person_id() and exists (
    select 1 from lists l
    where l.id = list_items.list_id
      and can_see_scoped(l.household_id, l.scope, l.scope_ref)
  ));
create policy list_items_update on list_items for update
  using (exists (
    select 1 from lists l
    where l.id = list_items.list_id
      and can_see_scoped(l.household_id, l.scope, l.scope_ref)
  ));
create policy list_items_delete on list_items for delete
  using (created_by = current_person_id() or exists (
    select 1 from lists l
    where l.id = list_items.list_id and is_active_admin(l.household_id)
  ));

-- chores: any active member can see and complete household chores;
-- admins create, reassign, and delete
create policy chores_select on chores for select
  using (is_active_member(household_id));
create policy chores_insert on chores for insert
  with check (is_active_admin(household_id) and created_by = current_person_id());
create policy chores_update on chores for update
  using (is_active_member(household_id))
  with check (is_active_member(household_id));
create policy chores_delete on chores for delete
  using (is_active_admin(household_id));
