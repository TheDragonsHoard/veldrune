-- =====================================================================
-- Veldrune: a caregiver sees the health journal
-- The caregivers a person chooses in Meds > Caregivers may read that
-- person's journal, as they already see their medicines. health_journal_people()
-- tells the app whose journals the viewer may open.
-- =====================================================================

create or replace function can_see_health_journal(person_id_input uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select person_id_input = current_person_id()
    or can_manage_person(person_id_input)
    or exists (
      select 1 from medication_caregivers c
      where c.person_id = person_id_input and c.caregiver_id = current_person_id()
    );
$$;

create or replace function health_journal_people(hid uuid)
returns table (person_id uuid, display_name text, is_me boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.display_name, p.id = current_person_id()
  from people p
  join memberships m on m.person_id = p.id and m.household_id = hid
  where is_active_member(hid)
    and m.starts_on <= current_date
    and (m.ends_on is null or m.ends_on >= current_date)
    and can_see_health_journal(p.id)
  order by (p.id = current_person_id()) desc, p.display_name;
$$;

grant execute on function health_journal_people(uuid) to authenticated;
