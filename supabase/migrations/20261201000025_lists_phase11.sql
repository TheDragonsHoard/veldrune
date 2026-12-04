-- =====================================================================
-- Veldrune: shared lists
-- The lists and list_items tables and their policies come from
-- household_phase1 (updated in roles_members_phase4b). This adds the one
-- action the policies can't cover: clearing checked items that other
-- people added.
-- Run after calendar_auto_push_phase10.sql.
-- =====================================================================

-- Removes every checked item on one list. Allowed for the person who made
-- the list, or anyone with the Everyone's items permission.
create or replace function clear_checked_list_items(list_id_input uuid)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  hid uuid;
  owner uuid;
  removed integer;
begin
  select l.household_id, l.created_by into hid, owner
  from lists l
  where l.id = list_id_input
    and can_see_scoped(l.household_id, l.scope, l.scope_ref);

  if hid is null then
    raise exception 'That list could not be found.';
  end if;

  if owner is distinct from current_person_id() and not has_permission(hid, 'manage_content') then
    raise exception 'Only the person who made this list, or someone with the Everyone''s items permission, can clear it.';
  end if;

  delete from list_items
  where list_id = list_id_input and checked_at is not null;
  get diagnostics removed = row_count;
  return removed;
end;
$$;

-- ---------------------------------------------------------------------
-- Check queries: run these after the migration
-- ---------------------------------------------------------------------

-- 1. The function exists and is security definer (expect: t)
-- select prosecdef from pg_proc where proname = 'clear_checked_list_items';

-- 2. The list policies from phases 1 and 4b are in place (expect 8 rows)
-- select tablename, policyname from pg_policies
-- where tablename in ('lists', 'list_items') order by 1, 2;
