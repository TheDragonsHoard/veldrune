-- =====================================================================
-- Veldrune: pets, care routines, and feeding and pad logs
-- Run after the roles migration (roles_members_phase4b.sql).
-- =====================================================================

create table pets (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  name          text not null check (char_length(trim(name)) between 1 and 60),
  species       text not null check (species in ('dog', 'cat', 'other')),
  notes         text check (notes is null or char_length(notes) <= 1000),
  created_at    timestamptz not null default now()
);
create index pets_household_idx on pets (household_id);

create table pet_routines (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  pet_id        uuid not null references pets(id) on delete cascade,
  kind          text not null check (kind in ('feed', 'medication', 'puppy_pads', 'litter', 'other')),
  title         text not null check (char_length(trim(title)) between 1 and 120),
  detail        text check (detail is null or char_length(detail) <= 500),
  time_of_day   text not null default 'anytime'
                check (time_of_day in ('morning', 'midday', 'evening', 'night', 'anytime')),
  frequency     text not null default 'daily' check (frequency in ('daily', 'weekly')),
  weekdays      int[] check (weekdays is null or weekdays <@ array[0,1,2,3,4,5,6]),
  sort_order    int not null default 100,
  active        boolean not null default true,
  created_at    timestamptz not null default now(),
  check (frequency = 'daily' or (weekdays is not null and array_length(weekdays, 1) > 0))
);
create index pet_routines_household_idx on pet_routines (household_id);

-- Logs keep their own copy of the kind and title, so history survives edits and deletes
create table pet_logs (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  pet_id        uuid not null references pets(id) on delete cascade,
  routine_id    uuid references pet_routines(id) on delete set null,
  kind          text not null check (kind in ('feed', 'medication', 'puppy_pads', 'litter', 'other')),
  title         text not null,
  done_at       timestamptz not null default now(),
  done_by       uuid references people(id) on delete set null,
  logged_on     date not null default current_date,
  note          text check (note is null or char_length(note) <= 300)
);
create index pet_logs_day_idx on pet_logs (household_id, logged_on);
create index pet_logs_routine_idx on pet_logs (routine_id, logged_on);

-- ---------------------------------------------------------------------
-- Row-level security: everyone reads; managers change pets and routines;
-- logs are written only through the functions below
-- ---------------------------------------------------------------------
alter table pets enable row level security;
create policy pets_select on pets for select
  using (is_active_member(household_id));

alter table pet_routines enable row level security;
create policy pet_routines_select on pet_routines for select
  using (is_active_member(household_id));

alter table pet_logs enable row level security;
create policy pet_logs_select on pet_logs for select
  using (is_active_member(household_id));

-- ---------------------------------------------------------------------
-- Setup and management
-- ---------------------------------------------------------------------
create or replace function add_default_pets(hid uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  dog_id uuid;
  cat_id uuid;
begin
  if not has_permission(hid, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to set up pets.';
  end if;
  if exists (select 1 from pets where household_id = hid) then
    return;
  end if;

  insert into pets (household_id, name, species, notes)
  values (hid, 'Dog', 'dog', 'Goes outside, and also uses puppy pads.')
  returning id into dog_id;

  insert into pets (household_id, name, species)
  values (hid, 'Cat', 'cat')
  returning id into cat_id;

  insert into pet_routines
    (household_id, pet_id, kind, title, detail, time_of_day, frequency, weekdays, sort_order)
  values
    (hid, dog_id, 'feed', 'Morning feeding (half can)',
      'Half a can of wet food, given with the morning pill.', 'morning', 'daily', null, 10),
    (hid, dog_id, 'medication', 'Morning pill',
      'Given with the morning meal. Dose per the vet''s label.', 'morning', 'daily', null, 11),
    (hid, dog_id, 'feed', 'Morning feeding (split can, 1 of 2)',
      'First of two portions from one can.', 'morning', 'daily', null, 20),
    (hid, dog_id, 'feed', 'Morning feeding (split can, 2 of 2)',
      'Second portion from the same can.', 'morning', 'daily', null, 21),
    (hid, dog_id, 'feed', 'Evening feeding (can)',
      'One can of wet food.', 'evening', 'daily', null, 30),
    (hid, dog_id, 'feed', 'Night feeding (half can)',
      'Half a can of wet food, given with the night pill.', 'night', 'daily', null, 40),
    (hid, dog_id, 'medication', 'Night pill',
      'Given with the night meal. Dose per the vet''s label.', 'night', 'daily', null, 41),
    (hid, dog_id, 'puppy_pads', 'Change puppy pads (morning)',
      'Swap soiled pads for clean ones.', 'morning', 'daily', null, 50),
    (hid, dog_id, 'puppy_pads', 'Change puppy pads (evening)',
      'Swap soiled pads for clean ones.', 'evening', 'daily', null, 51),
    (hid, dog_id, 'puppy_pads', 'Deep clean pad area and bin',
      'Wash the bin and the floor under the pads.', 'anytime', 'weekly', '{0}', 60),
    (hid, cat_id, 'feed', 'Morning feeding (canned)',
      'Canned food. Set the portion to match the usual amount.', 'morning', 'daily', null, 10),
    (hid, cat_id, 'feed', 'Evening feeding (canned)',
      'Canned food. Set the portion to match the usual amount.', 'evening', 'daily', null, 20),
    (hid, cat_id, 'litter', 'Scoop litter box',
      null, 'anytime', 'daily', null, 30),
    (hid, cat_id, 'litter', 'Full litter change',
      'Empty and refill the box.', 'anytime', 'weekly', '{6}', 40);
end;
$$;

create or replace function save_pet(
  hid uuid,
  pet_id_input uuid,
  name_input text,
  species_input text,
  notes_input text
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  new_id uuid;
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

  if pet_id_input is null then
    insert into pets (household_id, name, species, notes)
    values (hid, trim(name_input), species_input, nullif(trim(coalesce(notes_input, '')), ''))
    returning id into new_id;
  else
    update pets
    set name = trim(name_input),
        species = species_input,
        notes = nullif(trim(coalesce(notes_input, '')), '')
    where id = pet_id_input and household_id = hid
    returning id into new_id;

    if new_id is null then
      raise exception 'That pet was not found.';
    end if;
  end if;

  return new_id;
end;
$$;

create or replace function save_pet_routine(
  hid uuid,
  routine_id_input uuid,
  pet_id_input uuid,
  kind_input text,
  title_input text,
  detail_input text,
  time_input text,
  frequency_input text,
  weekdays_input int[],
  sort_input int,
  active_input boolean
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  new_id uuid;
  days int[] := case when frequency_input = 'weekly' then weekdays_input else null end;
begin
  if not has_permission(hid, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to manage pet routines.';
  end if;
  if not exists (select 1 from pets where id = pet_id_input and household_id = hid) then
    raise exception 'Choose a pet from this household.';
  end if;
  if kind_input not in ('feed', 'medication', 'puppy_pads', 'litter', 'other') then
    raise exception 'Choose a kind of task.';
  end if;
  if time_input not in ('morning', 'midday', 'evening', 'night', 'anytime') then
    raise exception 'Choose a time of day.';
  end if;
  if frequency_input not in ('daily', 'weekly') then
    raise exception 'Choose how often it happens.';
  end if;
  if frequency_input = 'weekly' and coalesce(array_length(weekdays_input, 1), 0) = 0 then
    raise exception 'Choose the day or days for a weekly task.';
  end if;
  if char_length(trim(coalesce(title_input, ''))) = 0 then
    raise exception 'Give the task a name.';
  end if;

  if routine_id_input is null then
    insert into pet_routines
      (household_id, pet_id, kind, title, detail, time_of_day, frequency, weekdays, sort_order, active)
    values
      (hid, pet_id_input, kind_input, trim(title_input),
       nullif(trim(coalesce(detail_input, '')), ''), time_input, frequency_input,
       days, sort_input, active_input)
    returning id into new_id;
  else
    update pet_routines
    set pet_id = pet_id_input,
        kind = kind_input,
        title = trim(title_input),
        detail = nullif(trim(coalesce(detail_input, '')), ''),
        time_of_day = time_input,
        frequency = frequency_input,
        weekdays = days,
        sort_order = sort_input,
        active = active_input
    where id = routine_id_input and household_id = hid
    returning id into new_id;

    if new_id is null then
      raise exception 'That task was not found.';
    end if;
  end if;

  return new_id;
end;
$$;

-- Removing a task keeps its past entries in the history
create or replace function delete_pet_routine(routine_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  r pet_routines%rowtype;
begin
  select * into r from pet_routines where id = routine_id_input;
  if r.id is null then
    raise exception 'That task was not found.';
  end if;
  if not has_permission(r.household_id, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to manage pet routines.';
  end if;

  delete from pet_routines where id = r.id;
end;
$$;

-- ---------------------------------------------------------------------
-- Logging
-- ---------------------------------------------------------------------

-- Logs a scheduled task for a day. A second log for the same task on the
-- same day is refused unless force_input is true.
create or replace function log_pet_care(
  routine_id_input uuid,
  day_input date,
  note_input text,
  force_input boolean
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  r pet_routines%rowtype;
  caller uuid := current_person_id();
  new_id uuid;
begin
  select * into r from pet_routines where id = routine_id_input and active;
  if r.id is null then
    raise exception 'That task was not found.';
  end if;
  if caller is null or not is_active_member(r.household_id) then
    raise exception 'You are not a member of this household.';
  end if;

  if not coalesce(force_input, false) and exists (
    select 1 from pet_logs l
    where l.routine_id = r.id and l.logged_on = day_input
  ) then
    raise exception 'ALREADY_LOGGED';
  end if;

  insert into pet_logs (household_id, pet_id, routine_id, kind, title, done_by, logged_on, note)
  values (r.household_id, r.pet_id, r.id, r.kind, r.title, caller, day_input,
          nullif(trim(coalesce(note_input, '')), ''))
  returning id into new_id;

  return new_id;
end;
$$;

-- An extra feeding, outside the planned schedule. Any number per day.
create or replace function log_extra_pet_feeding(
  pet_id_input uuid,
  day_input date,
  note_input text
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  p pets%rowtype;
  caller uuid := current_person_id();
  new_id uuid;
begin
  select * into p from pets where id = pet_id_input;
  if p.id is null then
    raise exception 'That pet was not found.';
  end if;
  if caller is null or not is_active_member(p.household_id) then
    raise exception 'You are not a member of this household.';
  end if;

  insert into pet_logs (household_id, pet_id, routine_id, kind, title, done_by, logged_on, note)
  values (p.household_id, p.id, null, 'feed', 'Extra feeding', caller, day_input,
          nullif(trim(coalesce(note_input, '')), ''))
  returning id into new_id;

  return new_id;
end;
$$;

-- You can undo your own entries. Managers can undo any entry.
create or replace function undo_pet_log(log_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  l pet_logs%rowtype;
begin
  select * into l from pet_logs where id = log_id_input;
  if l.id is null then
    raise exception 'That entry was not found.';
  end if;
  if l.done_by is distinct from current_person_id()
     and not has_permission(l.household_id, 'manage_content') then
    raise exception 'You can only undo your own entries, or ask a manager.';
  end if;

  delete from pet_logs where id = l.id;
end;
$$;
