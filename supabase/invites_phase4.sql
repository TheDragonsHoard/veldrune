-- =====================================================================
-- Veldrune: invites
-- Run after the earlier migrations. Does not depend on messaging.
-- =====================================================================

create table household_invites (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  token         text not null unique,
  role          membership_role not null default 'adult',
  created_by    uuid references people(id) on delete set null,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  used_at       timestamptz,
  used_by       uuid references people(id) on delete set null,
  revoked_at    timestamptz
);
create index household_invites_household_idx on household_invites(household_id);

alter table household_invites enable row level security;

-- Admins can list their household's invites. Changes go through the functions below.
create policy household_invites_select on household_invites for select
  using (is_active_admin(household_id));

-- ---------------------------------------------------------------------
-- Create an invite (admins only)
-- ---------------------------------------------------------------------
create or replace function create_invite(hid uuid, invite_role membership_role default 'adult')
returns table (invite_id uuid, invite_token text, invite_expires_at timestamptz)
language plpgsql security definer set search_path = public
as $$
declare
  new_id uuid;
  new_token text;
  new_expires timestamptz;
begin
  if not is_active_admin(hid) then
    raise exception 'Only household admins can invite people.';
  end if;

  -- 64 random hex characters, built from two UUIDs
  new_token := replace(gen_random_uuid()::text, '-', '')
            || replace(gen_random_uuid()::text, '-', '');

  insert into household_invites (household_id, token, role, created_by, expires_at)
  values (hid, new_token, invite_role, current_person_id(), now() + interval '7 days')
  returning id, expires_at into new_id, new_expires;

  return query select new_id, new_token, new_expires;
end;
$$;

-- ---------------------------------------------------------------------
-- Revoke an unused invite (admins only)
-- ---------------------------------------------------------------------
create or replace function revoke_invite(invite_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  update household_invites
  set revoked_at = now()
  where id = invite_id
    and revoked_at is null
    and used_at is null
    and is_active_admin(household_id);

  if not found then
    raise exception 'That invite is no longer available.';
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Check a link before joining. Returns the household name only when the
-- token is valid, so the join page can say what the invite is for.
-- ---------------------------------------------------------------------
create or replace function preview_invite(invite_token text)
returns table (household_id uuid, household_name text, invite_role membership_role, status text)
language plpgsql stable security definer set search_path = public
as $$
declare
  inv household_invites%rowtype;
  h_name text;
  state_text text;
begin
  select * into inv from household_invites where token = invite_token;

  if inv.id is null then
    return query select null::uuid, null::text, null::membership_role, 'invalid'::text;
    return;
  end if;

  select name into h_name from households where id = inv.household_id;

  if inv.revoked_at is not null then
    state_text := 'revoked';
  elsif inv.used_at is not null then
    state_text := 'used';
  elsif inv.expires_at <= now() then
    state_text := 'expired';
  elsif exists (
    select 1
    from memberships m
    join people p on p.id = m.person_id
    where p.user_id = auth.uid()
      and m.household_id = inv.household_id
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
  ) then
    state_text := 'already_member';
  else
    state_text := 'valid';
  end if;

  return query select inv.household_id, h_name, inv.role, state_text;
end;
$$;

-- ---------------------------------------------------------------------
-- Join a household with an invite. Creates the caller's profile if needed.
-- Returns the household id. Already-members don't use up the invite.
-- ---------------------------------------------------------------------
create or replace function accept_invite(invite_token text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  inv household_invites%rowtype;
  pid uuid := current_person_id();
begin
  if auth.uid() is null then
    raise exception 'Please sign in first.';
  end if;

  select * into inv from household_invites where token = invite_token for update;

  if inv.id is null then
    raise exception 'This invite link is not valid.';
  end if;
  if inv.revoked_at is not null then
    raise exception 'This invite has been cancelled.';
  end if;

  -- Already a member: nothing to do, and the invite stays unused
  if pid is not null and exists (
    select 1 from memberships m
    where m.household_id = inv.household_id
      and m.person_id = pid
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
  ) then
    return inv.household_id;
  end if;

  if inv.used_at is not null then
    raise exception 'This invite has already been used.';
  end if;
  if inv.expires_at <= now() then
    raise exception 'This invite has expired. Ask the household host for a new one.';
  end if;

  if pid is null then
    insert into people (display_name, user_id)
    values (
      coalesce(auth.jwt() -> 'user_metadata' ->> 'full_name', auth.jwt() ->> 'email', 'Member'),
      auth.uid()
    )
    returning id into pid;
  end if;

  insert into memberships (household_id, person_id, role)
  values (inv.household_id, pid, inv.role);

  update household_invites
  set used_at = now(), used_by = pid
  where id = inv.id;

  return inv.household_id;
end;
$$;
