-- =====================================================================
-- Veldrune: roles, permissions, and email invitations
-- Replaces the link-based invites from invites_phase4.sql.
-- Safe to run whether or not invites_phase4.sql was run.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Roles: each household gets its own, and custom roles are scoped to it
-- ---------------------------------------------------------------------
create table household_roles (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  name          text not null check (char_length(trim(name)) between 1 and 40),
  permissions   text[] not null default '{}',
  system_key    text check (system_key in ('host', 'manager', 'member')),
  is_system     boolean not null default false,
  created_by    uuid references people(id) on delete set null,
  created_at    timestamptz not null default now(),
  constraint household_roles_permissions_valid check (
    permissions <@ array[
      'manage_household', 'manage_members', 'manage_roles',
      'manage_calendar', 'manage_content'
    ]::text[]
  ),
  constraint household_roles_system_key_unique unique (household_id, system_key)
);
create unique index household_roles_name_idx on household_roles (household_id, lower(name));

alter table household_roles enable row level security;
create policy household_roles_select on household_roles for select
  using (is_active_member(household_id));
-- No insert, update, or delete policies: changes go through the functions below

-- Creates the three built-in roles for a household. Returns the Host role id.
create or replace function seed_default_roles(hid uuid)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  host_id uuid;
begin
  insert into household_roles (household_id, name, permissions, system_key, is_system)
  values
    (hid, 'Host',
      array['manage_household', 'manage_members', 'manage_roles', 'manage_calendar', 'manage_content']::text[],
      'host', true),
    (hid, 'Manager',
      array['manage_members', 'manage_calendar', 'manage_content']::text[],
      'manager', true),
    (hid, 'Member', '{}'::text[], 'member', true)
  on conflict (household_id, system_key) do nothing;

  select r.id into host_id
  from household_roles r
  where r.household_id = hid and r.system_key = 'host';

  return host_id;
end;
$$;

-- Give every existing household its built-in roles
select seed_default_roles(h.id) from households h;

-- ---------------------------------------------------------------------
-- 2. Move memberships from the old fixed role to a role row
-- ---------------------------------------------------------------------
alter table memberships
  add column if not exists role_id uuid references household_roles(id) on delete restrict;

-- Existing admins become Hosts; everyone else becomes Member
update memberships m
set role_id = r.id
from household_roles r
where r.household_id = m.household_id
  and r.system_key = case when m.role = 'admin' then 'host' else 'member' end
  and m.role_id is null;

alter table memberships alter column role_id set not null;

-- ---------------------------------------------------------------------
-- 3. Permission checks
-- ---------------------------------------------------------------------
create or replace function person_permissions(pid uuid, hid uuid)
returns text[]
language sql stable security definer set search_path = public
as $$
  select coalesce((
    select r.permissions
    from memberships m
    join household_roles r on r.id = m.role_id
    where m.person_id = pid
      and m.household_id = hid
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
    limit 1
  ), '{}'::text[])
$$;

-- Does the signed-in user hold this permission in this household?
create or replace function has_permission(hid uuid, perm text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(perm = any(person_permissions(current_person_id(), hid)), false)
$$;

-- Same check for a given person. Used by Edge Functions, which run without a user session.
create or replace function person_has_permission(pid uuid, hid uuid, perm text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(perm = any(person_permissions(pid, hid)), false)
$$;

-- The signed-in user's permissions in one household, for the app to show or hide controls
create or replace function my_permissions(hid uuid)
returns text[]
language sql stable security definer set search_path = public
as $$
  select person_permissions(current_person_id(), hid)
$$;

-- The household where a person can connect a calendar (has the Calendar permission)
create or replace function person_calendar_household(pid uuid)
returns uuid
language sql stable security definer set search_path = public
as $$
  select m.household_id
  from memberships m
  join household_roles r on r.id = m.role_id
  where m.person_id = pid
    and 'manage_calendar' = any(r.permissions)
    and m.starts_on <= current_date
    and (m.ends_on is null or m.ends_on >= current_date)
  order by m.starts_on
  limit 1
$$;

-- Kept so older references still work. Means "can manage the household".
create or replace function is_active_admin(hid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select has_permission(hid, 'manage_household')
$$;

-- Event visibility: private events are seen by their owner and by anyone with
-- Household settings in that household.
create or replace function can_see_scoped(hid uuid, s scope_type, ref uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select is_active_member(hid) and case
    when s = 'household' then true
    when s = 'unit'      then has_permission(hid, 'manage_household') or is_in_unit(ref)
    when s = 'person'    then has_permission(hid, 'manage_household') or ref = current_person_id()
  end
$$;

-- ---------------------------------------------------------------------
-- 4. Row-level security: rewrite the policies that used the old admin check
-- ---------------------------------------------------------------------
drop policy if exists households_update on households;
drop policy if exists households_delete on households;
create policy households_update on households for update
  using (has_permission(id, 'manage_household'))
  with check (has_permission(id, 'manage_household'));
create policy households_delete on households for delete
  using (has_permission(id, 'manage_household'));

drop policy if exists units_write on units;
create policy units_write on units for all
  using (has_permission(household_id, 'manage_members'))
  with check (has_permission(household_id, 'manage_members'));

drop policy if exists memberships_write on memberships;
create policy memberships_write on memberships for all
  using (has_permission(household_id, 'manage_members'))
  with check (has_permission(household_id, 'manage_members'));

drop policy if exists events_update on events;
create policy events_update on events for update
  using (created_by = current_person_id() or has_permission(household_id, 'manage_content'))
  with check (can_see_scoped(household_id, scope, scope_ref));

drop policy if exists events_delete on events;
create policy events_delete on events for delete
  using (created_by = current_person_id() or has_permission(household_id, 'manage_content'));

drop policy if exists lists_update on lists;
create policy lists_update on lists for update
  using (created_by = current_person_id() or has_permission(household_id, 'manage_content'))
  with check (can_see_scoped(household_id, scope, scope_ref));

drop policy if exists lists_delete on lists;
create policy lists_delete on lists for delete
  using (created_by = current_person_id() or has_permission(household_id, 'manage_content'));

drop policy if exists list_items_delete on list_items;
create policy list_items_delete on list_items for delete
  using (
    created_by = current_person_id() or exists (
      select 1 from lists l
      where l.id = list_items.list_id
        and has_permission(l.household_id, 'manage_content')
    )
  );

drop policy if exists chores_insert on chores;
create policy chores_insert on chores for insert
  with check (
    has_permission(household_id, 'manage_content')
    and created_by = current_person_id()
  );

drop policy if exists chores_delete on chores;
create policy chores_delete on chores for delete
  using (has_permission(household_id, 'manage_content'));

drop policy if exists event_shares_insert on event_shares;
create policy event_shares_insert on event_shares for insert
  with check (exists (
    select 1 from events e
    where e.id = event_shares.event_id
      and has_permission(e.household_id, 'manage_calendar')
      and exists (
        select 1 from memberships m
        where m.person_id = event_shares.person_id
          and m.household_id = e.household_id
      )
  ));

drop policy if exists event_shares_delete on event_shares;
create policy event_shares_delete on event_shares for delete
  using (exists (
    select 1 from events e
    where e.id = event_shares.event_id
      and has_permission(e.household_id, 'manage_calendar')
  ));

-- ---------------------------------------------------------------------
-- 5. Remove the old link-based invites and the fixed role column
-- ---------------------------------------------------------------------
drop table if exists household_invites cascade;
drop function if exists create_invite(uuid, membership_role);
drop function if exists revoke_invite(uuid);
drop function if exists preview_invite(text);
drop function if exists accept_invite(text);

alter table memberships drop column role;
drop type if exists membership_role;

-- ---------------------------------------------------------------------
-- 6. Households are created with their built-in roles
-- ---------------------------------------------------------------------
create or replace function create_household(household_name text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  new_hid uuid;
  pid uuid;
  host_role uuid;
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

  host_role := seed_default_roles(new_hid);

  insert into memberships (household_id, person_id, role_id)
  values (new_hid, pid, host_role);

  return new_hid;
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Role management
-- ---------------------------------------------------------------------

-- Create a custom role in one household. Only permissions the caller holds can be granted.
create or replace function create_role(hid uuid, role_name text, perms text[])
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  wanted text[] := coalesce(perms, '{}'::text[]);
  new_id uuid;
begin
  if not has_permission(hid, 'manage_roles') then
    raise exception 'You need the Roles permission to create roles.';
  end if;
  if not wanted <@ person_permissions(caller, hid) then
    raise exception 'You can only give a role permissions you hold yourself.';
  end if;

  insert into household_roles (household_id, name, permissions, created_by)
  values (hid, trim(role_name), wanted, caller)
  returning id into new_id;

  return new_id;
exception when unique_violation then
  raise exception 'A role with that name already exists in this household.';
end;
$$;

-- Edit a custom role. Built-in roles can't be changed.
create or replace function update_role(role_id_input uuid, role_name text, perms text[])
returns void
language plpgsql security definer set search_path = public
as $$
declare
  r household_roles%rowtype;
  caller uuid := current_person_id();
  wanted text[] := coalesce(perms, '{}'::text[]);
begin
  select * into r from household_roles where id = role_id_input;
  if r.id is null then
    raise exception 'That role was not found.';
  end if;
  if not has_permission(r.household_id, 'manage_roles') then
    raise exception 'You need the Roles permission to edit roles.';
  end if;
  if r.is_system then
    raise exception 'Built-in roles cannot be changed.';
  end if;
  if not wanted <@ person_permissions(caller, r.household_id) then
    raise exception 'You can only give a role permissions you hold yourself.';
  end if;

  update household_roles
  set name = trim(role_name), permissions = wanted
  where id = r.id;
exception when unique_violation then
  raise exception 'A role with that name already exists in this household.';
end;
$$;

-- Delete a custom role. Anyone who held it moves to Member.
create or replace function delete_role(role_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  r household_roles%rowtype;
  member_id uuid;
begin
  select * into r from household_roles where id = role_id_input;
  if r.id is null then
    raise exception 'That role was not found.';
  end if;
  if not has_permission(r.household_id, 'manage_roles') then
    raise exception 'You need the Roles permission to delete roles.';
  end if;
  if r.is_system then
    raise exception 'Built-in roles cannot be deleted.';
  end if;

  select id into member_id
  from household_roles
  where household_id = r.household_id and system_key = 'member';

  update memberships set role_id = member_id where role_id = r.id;
  update household_invitations set role_id = member_id where role_id = r.id;
  delete from household_roles where id = r.id;
end;
$$;

-- Change a member's role. You can't change your own role, and you can only
-- manage people and give roles that are within your own permissions.
create or replace function set_member_role(membership_id_input uuid, new_role_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  m memberships%rowtype;
  caller uuid := current_person_id();
  mine text[];
  current_perms text[];
  target_perms text[];
begin
  select * into m from memberships where id = membership_id_input;
  if m.id is null then
    raise exception 'That member was not found.';
  end if;
  if not has_permission(m.household_id, 'manage_members') then
    raise exception 'You need the Members permission to change roles.';
  end if;
  if m.person_id = caller then
    raise exception 'You cannot change your own role.';
  end if;

  mine := person_permissions(caller, m.household_id);

  select permissions into current_perms from household_roles where id = m.role_id;

  select permissions into target_perms
  from household_roles
  where id = new_role_id and household_id = m.household_id;
  if target_perms is null then
    raise exception 'That role does not belong to this household.';
  end if;

  if not current_perms <@ mine then
    raise exception 'You cannot change the role of someone with more permissions than you.';
  end if;
  if not target_perms <@ mine then
    raise exception 'You cannot give a role with permissions you do not hold.';
  end if;

  update memberships set role_id = new_role_id where id = m.id;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Email invitations
-- ---------------------------------------------------------------------
create table household_invitations (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  email         text not null check (email = lower(email)),
  role_id       uuid not null references household_roles(id) on delete restrict,
  invited_by    uuid references people(id) on delete set null,
  status        text not null default 'pending'
                check (status in ('pending', 'accepted', 'declined', 'revoked')),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  responded_at  timestamptz
);
create unique index household_invitations_pending_idx
  on household_invitations (household_id, email) where status = 'pending';

alter table household_invitations enable row level security;
create policy household_invitations_select on household_invitations for select
  using (has_permission(household_id, 'manage_members'));

-- Invite someone by email into a role. The role must be within the inviter's permissions.
create or replace function invite_member(hid uuid, invitee_email text, role_id_input uuid)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  clean_email text := lower(trim(invitee_email));
  role_hid uuid;
  role_perms text[];
  new_id uuid;
begin
  if not has_permission(hid, 'manage_members') then
    raise exception 'You need the Members permission to invite people.';
  end if;
  if clean_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Enter a valid email address.';
  end if;

  select r.household_id, r.permissions into role_hid, role_perms
  from household_roles r
  where r.id = role_id_input;

  if role_hid is distinct from hid then
    raise exception 'That role does not belong to this household.';
  end if;
  if not role_perms <@ person_permissions(caller, hid) then
    raise exception 'You can only invite people into roles with permissions you hold.';
  end if;

  if exists (
    select 1
    from memberships m
    join people p on p.id = m.person_id
    join auth.users u on u.id = p.user_id
    where m.household_id = hid
      and lower(u.email) = clean_email
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
  ) then
    raise exception 'That person is already a member of this household.';
  end if;

  insert into household_invitations (household_id, email, role_id, invited_by, expires_at)
  values (hid, clean_email, role_id_input, caller, now() + interval '7 days')
  returning id into new_id;

  return new_id;
exception when unique_violation then
  raise exception 'That person already has a pending invitation.';
end;
$$;

-- Cancel a pending invitation. Allowed for the inviter or anyone who can manage members.
create or replace function revoke_invitation(inv_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  inv household_invitations%rowtype;
begin
  select * into inv from household_invitations
  where id = inv_id and status = 'pending';

  if inv.id is null then
    raise exception 'That invitation is no longer available.';
  end if;
  if not (
    has_permission(inv.household_id, 'manage_members')
    or inv.invited_by = current_person_id()
  ) then
    raise exception 'You cannot cancel this invitation.';
  end if;

  update household_invitations
  set status = 'revoked', responded_at = now()
  where id = inv.id;
end;
$$;

-- Invitations addressed to the signed-in user's verified email
create or replace function my_pending_invitations()
returns table (
  invitation_id uuid,
  household_id uuid,
  household_name text,
  role_name text,
  invited_by_name text,
  expires_at timestamptz
)
language sql stable security definer set search_path = public
as $$
  select
    i.id,
    i.household_id,
    h.name,
    r.name,
    coalesce(p.display_name, 'A household member'),
    i.expires_at
  from household_invitations i
  join households h on h.id = i.household_id
  join household_roles r on r.id = i.role_id
  left join people p on p.id = i.invited_by
  where i.status = 'pending'
    and i.expires_at > now()
    and i.email = lower(coalesce(auth.jwt() ->> 'email', ''))
    and exists (
      select 1 from auth.users u
      where u.id = auth.uid() and u.email_confirmed_at is not null
    )
  order by i.created_at
$$;

-- Accept or decline an invitation. Accepting creates the profile if needed.
create or replace function respond_invitation(inv_id uuid, should_accept boolean)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  inv household_invitations%rowtype;
  pid uuid := current_person_id();
begin
  if auth.uid() is null then
    raise exception 'Please sign in first.';
  end if;

  select * into inv from household_invitations
  where id = inv_id
    and status = 'pending'
    and expires_at > now()
    and email = lower(coalesce(auth.jwt() ->> 'email', ''))
  for update;

  if inv.id is null then
    raise exception 'This invitation is no longer available.';
  end if;

  if not exists (
    select 1 from auth.users u
    where u.id = auth.uid() and u.email_confirmed_at is not null
  ) then
    raise exception 'Confirm your email address before accepting invitations.';
  end if;

  if not should_accept then
    update household_invitations
    set status = 'declined', responded_at = now()
    where id = inv.id;
    return null;
  end if;

  if pid is null then
    insert into people (display_name, user_id)
    values (
      coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', auth.jwt() ->> 'email', 'Member'),
      auth.uid()
    )
    returning id into pid;
  end if;

  if not exists (
    select 1 from memberships m
    where m.household_id = inv.household_id
      and m.person_id = pid
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
  ) then
    insert into memberships (household_id, person_id, role_id)
    values (inv.household_id, pid, inv.role_id);
  end if;

  update household_invitations
  set status = 'accepted', responded_at = now()
  where id = inv.id;

  return inv.household_id;
end;
$$;

-- Members of a household, with their roles. Visible to any active member.
create or replace function list_household_members(hid uuid)
returns table (
  membership_id uuid,
  person_id uuid,
  display_name text,
  role_id uuid,
  role_name text,
  is_self boolean
)
language sql stable security definer set search_path = public
as $$
  select
    m.id,
    m.person_id,
    p.display_name,
    r.id,
    r.name,
    (m.person_id = current_person_id())
  from memberships m
  join people p on p.id = m.person_id
  join household_roles r on r.id = m.role_id
  where m.household_id = hid
    and is_active_member(hid)
    and m.starts_on <= current_date
    and (m.ends_on is null or m.ends_on >= current_date)
  order by p.display_name
$$;
