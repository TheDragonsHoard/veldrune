-- =====================================================================
-- Veldrune: who a pet belongs to
-- The Host sets each pet's owner. A chore pushed for one of that pet's
-- tasks goes to the owner unless someone else is chosen, so pet chores
-- always land with the person who looks after the pet.
-- Run before the app that reads pets.owner_id is deployed.
-- =====================================================================

alter table pets
  add column if not exists owner_id uuid references people(id) on delete set null;
create index if not exists pets_owner_idx
  on pets (owner_id) where owner_id is not null;

-- ---------------------------------------------------------------------
-- 1. Saving a pet, now with its owner
-- The owner is the Host's choice; everyone who manages pets keeps every
-- other field. The five-argument version is dropped so there is only one.
-- ---------------------------------------------------------------------
drop function if exists save_pet(uuid, uuid, text, text, text);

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
begin
  if not has_permission(hid, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to manage pets.';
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
      case when host then owner_input else null end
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

-- ---------------------------------------------------------------------
-- 2. Pushing a chore for a pet task: the owner is the default person
-- Arguments keep their names, so existing callers work unchanged.
-- ---------------------------------------------------------------------
drop function if exists push_one_off_chore(uuid, uuid, text, text, date, uuid);

create or replace function push_one_off_chore(
  hid uuid,
  title_input text,
  notes_input text,
  due_input date,
  routine_input uuid default null,
  person_input uuid default null
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  caller_name text;
  person_value uuid := person_input;
  due_value date := coalesce(due_input, current_date);
  note_value text := nullif(trim(coalesce(notes_input, '')), '');
  when_text text;
  new_id uuid;
begin
  if caller is null or not has_permission(hid, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to push chores.';
  end if;
  if char_length(trim(coalesce(title_input, ''))) = 0 then
    raise exception 'Name the chore.';
  end if;
  if routine_input is not null and not exists (
    select 1 from pet_routines r where r.id = routine_input and r.household_id = hid
  ) then
    raise exception 'That pet task was not found in this household.';
  end if;

  -- A pet chore nobody was chosen for goes to the pet's owner
  if person_value is null and routine_input is not null then
    select p.owner_id into person_value
    from pet_routines r
    join pets p on p.id = r.pet_id
    where r.id = routine_input and r.household_id = hid;
  end if;

  if person_value is null then
    raise exception 'Choose who it''s for, or set an owner for the pet.';
  end if;
  if not exists (
    select 1 from memberships m
    where m.household_id = hid
      and m.person_id = person_value
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
  ) then
    raise exception 'Choose someone in this household.';
  end if;
  if due_value < current_date then
    raise exception 'Choose today or a later day.';
  end if;

  insert into one_off_chores (household_id, title, notes, assigned_to, due_on, created_by, pet_routine_id)
  values (hid, trim(title_input), note_value, person_value, due_value, caller, routine_input)
  returning id into new_id;

  if person_value <> caller then
    select display_name into caller_name from people where id = caller;
    when_text := case
      when due_value = current_date then 'today'
      else to_char(due_value, 'Dy Mon DD')
    end;

    insert into notifications (person_id, household_id, kind, title, body)
    values (
      person_value,
      hid,
      'chore_pushed',
      'New chore: ' || trim(title_input),
      coalesce(caller_name, 'A household manager') || ' asked for this. Due ' || when_text || '.'
        || coalesce(' ' || note_value, '')
    );
  end if;

  return new_id;
end;
$$;
