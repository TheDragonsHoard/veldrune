-- =====================================================================
-- Veldrune: a pet's medical information
-- Conditions and medicines for a pet, kept like a person's Meds tab: the
-- pet's owner, the people the owner chooses as caregivers, and managers
-- (Everyone's items) can read and change them. Everyone else in the
-- household sees nothing here.
-- Run before the app that reads pet_conditions and pet_medications.
-- =====================================================================

-- Who looks after this pet's health
create table if not exists pet_caregivers (
  pet_id uuid not null references pets(id) on delete cascade,
  person_id uuid not null references people(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (pet_id, person_id)
);

create table if not exists pet_conditions (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  pet_id uuid not null references pets(id) on delete cascade,
  name text not null,
  notes text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint pet_conditions_name_len check (char_length(trim(name)) between 1 and 120),
  constraint pet_conditions_notes_len check (notes is null or char_length(notes) <= 500)
);
create index if not exists pet_conditions_pet_idx on pet_conditions (pet_id);

create table if not exists pet_medications (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  pet_id uuid not null references pets(id) on delete cascade,
  name text not null,
  dose text,
  instructions text,
  schedule text,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint pet_medications_name_len check (char_length(trim(name)) between 1 and 120),
  constraint pet_medications_dose_len check (dose is null or char_length(dose) <= 120),
  constraint pet_medications_instructions_len check (instructions is null or char_length(instructions) <= 500),
  constraint pet_medications_schedule_len check (schedule is null or char_length(schedule) <= 200)
);
create index if not exists pet_medications_pet_idx on pet_medications (pet_id);

alter table pet_caregivers enable row level security;
alter table pet_conditions enable row level security;
alter table pet_medications enable row level security;

-- ---------------------------------------------------------------------
-- 1. Who may see a pet's medical information
-- The owner, a chosen caregiver, and managers.
-- ---------------------------------------------------------------------
create or replace function can_see_pet_medical(pet_id_input uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from pets p
    where p.id = pet_id_input
      and is_active_member(p.household_id)
      and (
        p.owner_id = current_person_id()
        or has_permission(p.household_id, 'manage_content')
        or exists (
          select 1 from pet_caregivers c
          where c.pet_id = p.id and c.person_id = current_person_id()
        )
      )
  );
$$;

create or replace function can_edit_pet_medical(pet_id_input uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from pets p
    where p.id = pet_id_input
      and is_active_member(p.household_id)
      and (
        p.owner_id = current_person_id()
        or has_permission(p.household_id, 'manage_content')
      )
  );
$$;

grant execute on function can_see_pet_medical(uuid) to authenticated;
grant execute on function can_edit_pet_medical(uuid) to authenticated;

create policy pet_caregivers_select on pet_caregivers for select to authenticated
  using (can_see_pet_medical(pet_id));
create policy pet_conditions_select on pet_conditions for select to authenticated
  using (can_see_pet_medical(pet_id));
create policy pet_medications_select on pet_medications for select to authenticated
  using (can_see_pet_medical(pet_id));

-- Everything is written through the functions below, so there are no
-- insert, update or delete policies.

-- ---------------------------------------------------------------------
-- 2. Conditions
-- ---------------------------------------------------------------------
create or replace function save_pet_condition(
  hid uuid,
  pet_id_input uuid,
  condition_id_input uuid,
  name_input text,
  notes_input text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
begin
  if not exists (select 1 from pets p where p.id = pet_id_input and p.household_id = hid) then
    raise exception 'That pet was not found in this household.';
  end if;
  if not can_edit_pet_medical(pet_id_input) then
    raise exception 'Only the pet''s owner or a manager can change its health information.';
  end if;
  if char_length(trim(coalesce(name_input, ''))) = 0 then
    raise exception 'Name the condition.';
  end if;

  if condition_id_input is null then
    insert into pet_conditions (household_id, pet_id, name, notes)
    values (hid, pet_id_input, trim(name_input), nullif(trim(coalesce(notes_input, '')), ''))
    returning id into new_id;
  else
    update pet_conditions
    set name = trim(name_input),
        notes = nullif(trim(coalesce(notes_input, '')), '')
    where id = condition_id_input and pet_id = pet_id_input and household_id = hid
    returning id into new_id;

    if new_id is null then
      raise exception 'That condition was not found.';
    end if;
  end if;

  return new_id;
end;
$$;

create or replace function delete_pet_condition(condition_id_input uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  pet uuid;
begin
  select pet_id into pet from pet_conditions where id = condition_id_input;
  if pet is null then
    return;
  end if;
  if not can_edit_pet_medical(pet) then
    raise exception 'Only the pet''s owner or a manager can change its health information.';
  end if;
  delete from pet_conditions where id = condition_id_input;
end;
$$;

grant execute on function save_pet_condition(uuid, uuid, uuid, text, text) to authenticated;
grant execute on function delete_pet_condition(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Medicines
-- ---------------------------------------------------------------------
create or replace function save_pet_medication(
  hid uuid,
  pet_id_input uuid,
  medication_id_input uuid,
  name_input text,
  dose_input text,
  instructions_input text,
  schedule_input text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  new_id uuid;
begin
  if not exists (select 1 from pets p where p.id = pet_id_input and p.household_id = hid) then
    raise exception 'That pet was not found in this household.';
  end if;
  if not can_edit_pet_medical(pet_id_input) then
    raise exception 'Only the pet''s owner or a manager can change its health information.';
  end if;
  if char_length(trim(coalesce(name_input, ''))) = 0 then
    raise exception 'Name the medicine.';
  end if;

  if medication_id_input is null then
    insert into pet_medications (household_id, pet_id, name, dose, instructions, schedule)
    values (
      hid,
      pet_id_input,
      trim(name_input),
      nullif(trim(coalesce(dose_input, '')), ''),
      nullif(trim(coalesce(instructions_input, '')), ''),
      nullif(trim(coalesce(schedule_input, '')), '')
    )
    returning id into new_id;
  else
    update pet_medications
    set name = trim(name_input),
        dose = nullif(trim(coalesce(dose_input, '')), ''),
        instructions = nullif(trim(coalesce(instructions_input, '')), ''),
        schedule = nullif(trim(coalesce(schedule_input, '')), '')
    where id = medication_id_input and pet_id = pet_id_input and household_id = hid
    returning id into new_id;

    if new_id is null then
      raise exception 'That medicine was not found.';
    end if;
  end if;

  return new_id;
end;
$$;

create or replace function delete_pet_medication(medication_id_input uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  pet uuid;
begin
  select pet_id into pet from pet_medications where id = medication_id_input;
  if pet is null then
    return;
  end if;
  if not can_edit_pet_medical(pet) then
    raise exception 'Only the pet''s owner or a manager can change its health information.';
  end if;
  delete from pet_medications where id = medication_id_input;
end;
$$;

grant execute on function save_pet_medication(uuid, uuid, uuid, text, text, text, text) to authenticated;
grant execute on function delete_pet_medication(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Caregivers: who else may see this pet's medical information
-- ---------------------------------------------------------------------
create or replace function set_pet_caregivers(pet_id_input uuid, person_ids uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  hid uuid;
begin
  select household_id into hid from pets where id = pet_id_input;
  if hid is null then
    raise exception 'That pet was not found.';
  end if;
  if not can_edit_pet_medical(pet_id_input) then
    raise exception 'Only the pet''s owner or a manager can choose its caregivers.';
  end if;

  delete from pet_caregivers where pet_id = pet_id_input;

  insert into pet_caregivers (pet_id, person_id)
  select pet_id_input, m.person_id
  from memberships m
  where m.household_id = hid
    and m.person_id = any(coalesce(person_ids, '{}'::uuid[]))
    and m.starts_on <= current_date
    and (m.ends_on is null or m.ends_on >= current_date);
end;
$$;

grant execute on function set_pet_caregivers(uuid, uuid[]) to authenticated;
