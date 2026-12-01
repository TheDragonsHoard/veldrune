-- =====================================================================
-- Veldrune: Google pull support
-- Adds the event source and makes person-scoped events private to their owner.
-- =====================================================================

alter table events
  add column if not exists source text not null default 'veldrune'
  check (source in ('veldrune', 'google'));

-- Person-scoped events are visible only to that person, admins included.
create or replace function can_see_scoped(hid uuid, s scope_type, ref uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select is_active_member(hid) and case
    when s = 'household' then true
    when s = 'unit'      then is_active_admin(hid) or is_in_unit(ref)
    when s = 'person'    then ref = current_person_id()
  end
$$;
