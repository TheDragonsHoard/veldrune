-- =====================================================================
-- Veldrune: hosts can remove any member
-- Replaces remove_member(). Only the built-in Host role gets this override.
-- =====================================================================

-- Is the signed-in user the built-in Host of this household?
create or replace function is_host(hid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from memberships m
    join household_roles r on r.id = m.role_id
    where m.household_id = hid
      and m.person_id = current_person_id()
      and r.system_key = 'host'
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
  )
$$;

create or replace function remove_member(membership_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  m memberships%rowtype;
  caller uuid := current_person_id();
  target_perms text[];
  mine text[];
  host_role_id uuid;
  remaining_hosts int;
begin
  select * into m from memberships where id = membership_id_input;
  if m.id is null then
    raise exception 'That member was not found.';
  end if;
  if not has_permission(m.household_id, 'manage_members') then
    raise exception 'You need the Members permission to remove people.';
  end if;
  if m.person_id = caller then
    raise exception 'You cannot remove yourself from the household.';
  end if;
  if m.ends_on is not null and m.ends_on < current_date then
    raise exception 'That person has already left the household.';
  end if;

  -- Hosts can remove anyone. Everyone else is limited to people whose
  -- permissions they already hold.
  if not is_host(m.household_id) then
    mine := person_permissions(caller, m.household_id);
    select permissions into target_perms from household_roles where id = m.role_id;

    if not target_perms <@ mine then
      raise exception 'You cannot remove someone with more permissions than you.';
    end if;
  end if;

  -- The household always keeps at least one active Host
  select id into host_role_id
  from household_roles
  where household_id = m.household_id and system_key = 'host';

  if m.role_id = host_role_id then
    select count(*) into remaining_hosts
    from memberships
    where household_id = m.household_id
      and role_id = host_role_id
      and id <> m.id
      and starts_on <= current_date
      and (ends_on is null or ends_on >= current_date);

    if remaining_hosts = 0 then
      raise exception 'A household needs at least one Host. Make someone else a Host first.';
    end if;
  end if;

  update memberships
  set ends_on = current_date
  where id = m.id;
end;
$$;
