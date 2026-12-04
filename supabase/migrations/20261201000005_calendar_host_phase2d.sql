-- =====================================================================
-- Veldrune: host calendar
-- One synced Google calendar per household, shown to every member.
-- Replaces calendar_pull_phase2c.sql.
-- =====================================================================

-- Imported events are tagged so they can be told apart from Veldrune events
alter table events
  add column if not exists source text not null default 'veldrune'
  check (source in ('veldrune', 'google'));

-- Each connection belongs to the household its host administers
alter table calendar_connections
  add column if not exists household_id uuid references households(id) on delete cascade;

update calendar_connections c
set household_id = (
  select m.household_id
  from memberships m
  where m.person_id = c.person_id and m.role = 'admin'
  order by m.starts_on
  limit 1
)
where c.household_id is null;

create unique index if not exists calendar_connections_household_idx
  on calendar_connections (household_id) where household_id is not null;

-- Imported events belong to the household, so every member sees them
update events
set scope = 'household', scope_ref = null
where source = 'google';

-- Restore the original visibility rule for person-scoped items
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

-- Disconnect: removes the calendar's imported events and the connection
create or replace function disconnect_calendar()
returns void
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := current_person_id();
  hid uuid;
begin
  if me is null then raise exception 'Create a profile first.'; end if;

  select household_id into hid
  from calendar_connections
  where person_id = me;
  if hid is null then return; end if;

  delete from events e
  using sync_links s
  where s.event_id = e.id
    and s.person_id = me
    and e.source = 'google'
    and e.household_id = hid;

  delete from sync_links where person_id = me;
  delete from calendar_connections where person_id = me;
end;
$$;
