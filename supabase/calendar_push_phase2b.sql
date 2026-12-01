-- =====================================================================
-- Veldrune: calendar push support
-- Adds the roster function the share picker uses.
-- Run after calendar_sync_phase2.sql.
-- =====================================================================

create or replace function household_members_calendar_status(hid uuid)
returns table (person_id uuid, display_name text, has_calendar boolean)
language sql stable security definer set search_path = public
as $$
  select p.id, p.display_name, (c.person_id is not null)
  from memberships m
  join people p on p.id = m.person_id
  left join calendar_connections c on c.person_id = p.id
  where m.household_id = hid
    and is_active_member(hid)
    and m.starts_on <= current_date
    and (m.ends_on is null or m.ends_on >= current_date)
  order by p.display_name
$$;
