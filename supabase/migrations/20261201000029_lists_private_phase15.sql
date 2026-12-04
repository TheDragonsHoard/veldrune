-- =====================================================================
-- Veldrune: private lists
-- A list can belong to one person (scope 'person', scope_ref = them).
-- Private lists are seen only by the person who made them. Unlike private
-- events, Household settings does NOT reveal them, so a gift list stays a
-- surprise. Household lists work exactly as before.
-- Run after pet_chore_link_phase14.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Who can see a list
-- ---------------------------------------------------------------------
create or replace function can_see_list(hid uuid, s scope_type, ref uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select is_active_member(hid) and case
    when s = 'person' then ref = current_person_id()
    else can_see_scoped(hid, s, ref)
  end
$$;

-- ---------------------------------------------------------------------
-- 2. Lists
-- ---------------------------------------------------------------------
drop policy if exists lists_select on lists;
create policy lists_select on lists for select
  using (can_see_list(household_id, scope, scope_ref));

-- A private list must belong to the person creating it
drop policy if exists lists_insert on lists;
create policy lists_insert on lists for insert
  with check (
    created_by = current_person_id()
    and can_see_list(household_id, scope, scope_ref)
    and (scope <> 'person' or scope_ref = created_by)
  );

-- Only someone who can see the list may change it, and a list can only be
-- made private to the person who made it
drop policy if exists lists_update on lists;
create policy lists_update on lists for update
  using (
    can_see_list(household_id, scope, scope_ref)
    and (created_by = current_person_id() or has_permission(household_id, 'manage_content'))
  )
  with check (
    can_see_list(household_id, scope, scope_ref)
    and (scope <> 'person' or scope_ref = created_by)
  );

drop policy if exists lists_delete on lists;
create policy lists_delete on lists for delete
  using (
    can_see_list(household_id, scope, scope_ref)
    and (created_by = current_person_id() or has_permission(household_id, 'manage_content'))
  );

-- ---------------------------------------------------------------------
-- 3. List items follow their list
-- ---------------------------------------------------------------------
drop policy if exists list_items_select on list_items;
create policy list_items_select on list_items for select
  using (exists (
    select 1 from lists l
    where l.id = list_items.list_id
      and can_see_list(l.household_id, l.scope, l.scope_ref)
  ));

drop policy if exists list_items_insert on list_items;
create policy list_items_insert on list_items for insert
  with check (created_by = current_person_id() and exists (
    select 1 from lists l
    where l.id = list_items.list_id
      and can_see_list(l.household_id, l.scope, l.scope_ref)
  ));

drop policy if exists list_items_update on list_items;
create policy list_items_update on list_items for update
  using (exists (
    select 1 from lists l
    where l.id = list_items.list_id
      and can_see_list(l.household_id, l.scope, l.scope_ref)
  ));

drop policy if exists list_items_delete on list_items;
create policy list_items_delete on list_items for delete
  using (exists (
    select 1 from lists l
    where l.id = list_items.list_id
      and can_see_list(l.household_id, l.scope, l.scope_ref)
      and (list_items.created_by = current_person_id()
           or has_permission(l.household_id, 'manage_content'))
  ));

-- ---------------------------------------------------------------------
-- 4. Clearing checked items uses the same visibility rule
-- ---------------------------------------------------------------------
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
    and can_see_list(l.household_id, l.scope, l.scope_ref);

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

-- 1. The visibility function exists (expect: t)
-- select prosecdef from pg_proc where proname = 'can_see_list';

-- 2. All eight list policies now use it (expect 8 rows, each mentioning can_see_list)
-- select tablename, policyname, coalesce(qual, with_check) like '%can_see_list%' as uses_rule
-- from pg_policies where tablename in ('lists', 'list_items') order by 1, 2;
