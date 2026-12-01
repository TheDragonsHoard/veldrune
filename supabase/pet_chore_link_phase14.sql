-- =====================================================================
-- Veldrune: link pushed pet chores to their pet task
-- A chore pushed from the Pets board remembers its pet task. Finishing
-- either one finishes the other, and undoing either one reopens the other.
-- Triggers do the syncing, so it holds whichever page or function is used.
-- Run after messaging_edit_phase13.sql, and BEFORE the app that reads
-- one_off_chores.pet_routine_id is deployed.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Links
-- ---------------------------------------------------------------------

-- The pet task a pushed chore stands in for
alter table one_off_chores
  add column if not exists pet_routine_id uuid references pet_routines(id) on delete set null;
create index if not exists one_off_chores_routine_idx
  on one_off_chores (pet_routine_id, due_on) where pet_routine_id is not null;

-- Set on a pet log that was created by finishing a chore, so undoing the
-- chore removes exactly that log
alter table pet_logs
  add column if not exists one_off_chore_id uuid references one_off_chores(id) on delete set null;

-- ---------------------------------------------------------------------
-- 2. Push a chore, optionally for a pet task
-- Same as before, plus routine_input (default null). The old five-argument
-- version is dropped so there is only one.
-- ---------------------------------------------------------------------
drop function if exists push_one_off_chore(uuid, uuid, text, text, date);

create or replace function push_one_off_chore(
  hid uuid,
  person_input uuid,
  title_input text,
  notes_input text,
  due_input date,
  routine_input uuid default null
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  caller_name text;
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
  if not exists (
    select 1 from memberships m
    where m.household_id = hid
      and m.person_id = person_input
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
  ) then
    raise exception 'Choose someone in this household.';
  end if;
  if due_value < current_date then
    raise exception 'Choose today or a later day.';
  end if;
  if routine_input is not null and not exists (
    select 1 from pet_routines r where r.id = routine_input and r.household_id = hid
  ) then
    raise exception 'That pet task was not found in this household.';
  end if;

  insert into one_off_chores (household_id, title, notes, assigned_to, due_on, created_by, pet_routine_id)
  values (hid, trim(title_input), note_value, person_input, due_value, caller, routine_input)
  returning id into new_id;

  if person_input <> caller then
    select display_name into caller_name from people where id = caller;
    when_text := case
      when due_value = current_date then 'today'
      else to_char(due_value, 'Dy Mon DD')
    end;

    insert into notifications (person_id, household_id, kind, title, body)
    values (
      person_input,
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

-- ---------------------------------------------------------------------
-- 3. Chore finished or reopened: log or unlog the pet task
-- ---------------------------------------------------------------------
create or replace function sync_pet_task_from_chore()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  r pet_routines%rowtype;
begin
  if new.pet_routine_id is null or new.status is not distinct from old.status then
    return new;
  end if;

  if new.status = 'done' then
    -- Log the task unless someone already did it that day
    if not exists (
      select 1 from pet_logs l
      where l.routine_id = new.pet_routine_id and l.logged_on = new.due_on
    ) then
      select * into r from pet_routines where id = new.pet_routine_id;
      if r.id is not null then
        insert into pet_logs
          (household_id, pet_id, routine_id, kind, title, done_at, done_by, logged_on, note, one_off_chore_id)
        values
          (r.household_id, r.pet_id, r.id, r.kind, r.title, coalesce(new.done_at, now()),
           new.done_by, new.due_on, 'Done as a chore', new.id);
      end if;
    end if;
  else
    -- Reopened: remove the log this chore created, if any
    delete from pet_logs where one_off_chore_id = new.id;
  end if;

  return new;
end;
$$;

drop trigger if exists one_off_chores_sync_pet on one_off_chores;
create trigger one_off_chores_sync_pet
  after update of status on one_off_chores
  for each row execute function sync_pet_task_from_chore();

-- ---------------------------------------------------------------------
-- 4. Pet task logged: finish the linked chore
-- Logs created by a chore are skipped, since that chore is already done.
-- ---------------------------------------------------------------------
create or replace function sync_chore_from_pet_log()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.routine_id is null or new.one_off_chore_id is not null then
    return new;
  end if;

  update one_off_chores
  set status = 'done', done_at = new.done_at, done_by = new.done_by
  where pet_routine_id = new.routine_id
    and due_on = new.logged_on
    and status = 'open';

  return new;
end;
$$;

drop trigger if exists pet_logs_sync_chore on pet_logs;
create trigger pet_logs_sync_chore
  after insert on pet_logs
  for each row execute function sync_chore_from_pet_log();

-- ---------------------------------------------------------------------
-- 5. Pet task undone: reopen the linked chore once no log is left that day
-- ---------------------------------------------------------------------
create or replace function reopen_chore_from_pet_log()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if old.routine_id is null then
    return old;
  end if;

  if not exists (
    select 1 from pet_logs l
    where l.routine_id = old.routine_id and l.logged_on = old.logged_on
  ) then
    update one_off_chores
    set status = 'open', done_at = null, done_by = null
    where pet_routine_id = old.routine_id
      and due_on = old.logged_on
      and status = 'done';
  end if;

  return old;
end;
$$;

drop trigger if exists pet_logs_reopen_chore on pet_logs;
create trigger pet_logs_reopen_chore
  after delete on pet_logs
  for each row execute function reopen_chore_from_pet_log();

-- ---------------------------------------------------------------------
-- Check queries: run these after the migration
-- ---------------------------------------------------------------------

-- 1. Both link columns exist (expect 2 rows)
-- select table_name, column_name from information_schema.columns
-- where table_schema = 'public'
--   and ((table_name = 'one_off_chores' and column_name = 'pet_routine_id')
--     or (table_name = 'pet_logs' and column_name = 'one_off_chore_id'));

-- 2. One push function, with six arguments
-- select oid::regprocedure from pg_proc where proname = 'push_one_off_chore';

-- 3. The three triggers are in place (expect 3 rows)
-- select tgname, tgrelid::regclass from pg_trigger
-- where tgname in ('one_off_chores_sync_pet', 'pet_logs_sync_chore', 'pet_logs_reopen_chore');
