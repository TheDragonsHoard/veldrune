-- =====================================================================
-- A pet's owner adds another pet (owner, Dec 4, 2026)
--
-- Someone who already looks after a pet can add another, without the
-- Everyone's items permission. The new pet belongs to them unless the
-- Host says otherwise. A person with no pet still asks a manager (or the
-- Host) to add the first one, and removing a pet stays with managers.
-- =====================================================================

create or replace function save_pet(
  hid uuid,
  pet_id_input uuid,
  name_input text,
  species_input text,
  notes_input text,
  owner_input uuid default null
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  new_id uuid;
  host boolean := has_permission(hid, 'manage_household');
  can_manage boolean := has_permission(hid, 'manage_content');
  owns_one boolean := false;
  is_owner boolean := false;
begin
  if not is_active_member(hid) then
    raise exception 'You are not a member of this household.';
  end if;

  if pet_id_input is null then
    select exists (
      select 1 from pets p
      where p.household_id = hid and p.owner_id = current_person_id()
    ) into owns_one;
    if not can_manage and not owns_one then
      raise exception 'Already looking after a pet is needed to add one. Ask a manager to add it.';
    end if;
  else
    select exists (
      select 1 from pets p
      where p.id = pet_id_input
        and p.household_id = hid
        and p.owner_id = current_person_id()
    ) into is_owner;
    if not can_manage and not is_owner then
      raise exception 'You need the Everyone''s items permission to manage pets.';
    end if;
  end if;

  if char_length(trim(coalesce(name_input, ''))) = 0 then
    raise exception 'Give the pet a name.';
  end if;
  if species_input not in ('dog', 'cat', 'other') then
    raise exception 'Choose a species.';
  end if;
  if owner_input is not null then
    if not host then
      raise exception 'Only the Host can choose who a pet belongs to.';
    end if;
    if not exists (
      select 1 from memberships m
      where m.household_id = hid
        and m.person_id = owner_input
        and m.starts_on <= current_date
        and (m.ends_on is null or m.ends_on >= current_date)
    ) then
      raise exception 'Choose someone in this household.';
    end if;
  end if;

  if pet_id_input is null then
    insert into pets (household_id, name, species, notes, owner_id)
    values (
      hid,
      trim(name_input),
      species_input,
      nullif(trim(coalesce(notes_input, '')), ''),
      case when host then owner_input else current_person_id() end
    )
    returning id into new_id;
  else
    update pets
    set name = trim(name_input),
        species = species_input,
        notes = nullif(trim(coalesce(notes_input, '')), ''),
        -- Someone who isn't the Host keeps the owner as it was
        owner_id = case when host then owner_input else owner_id end
    where id = pet_id_input and household_id = hid
    returning id into new_id;

    if new_id is null then
      raise exception 'That pet was not found.';
    end if;
  end if;

  return new_id;
end;
$$;

-- ---------- Check queries (run after applying) ----------
-- select proname, pronargs from pg_proc where proname = 'save_pet';   -- one row, 6 args
