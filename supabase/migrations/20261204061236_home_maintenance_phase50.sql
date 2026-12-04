-- =====================================================================
-- Veldrune: home maintenance (phase 50)
-- Jobs that come round every few months or once a year (the furnace filter,
-- the gutters, the water heater). Each job has its next due date; a few days
-- before it, the job becomes a pushed chore for the person who usually does
-- it, so it shows on the chores card, earns points and reaches their phone.
-- With nobody set, the household's managers are told instead. Doing the job,
-- from the Home tab or by finishing its chore, records it in the job's log
-- and moves the due date on; undoing either one puts everything back.
-- Every member sees and can do the jobs; adding and editing them needs
-- manage_content, like the chore list. All writes go through functions.
-- Must run before the app that reads home_tasks.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------
create table home_tasks (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  title         text not null check (char_length(trim(title)) between 1 and 120),
  notes         text check (notes is null or char_length(notes) <= 500),
  category      text not null default 'Other' check (char_length(category) between 1 and 40),
  -- How often, in months (1 = monthly, 12 = yearly)
  every_months  int not null check (every_months between 1 and 120),
  -- 'done': the next one counts from when it was done (filters, batteries).
  -- 'schedule': it stays on its dates (gutters every spring and fall).
  repeat_from   text not null default 'done' check (repeat_from in ('done', 'schedule')),
  next_due      date not null,
  -- How many days before it's due the chore or reminder goes out
  lead_days     int not null default 3 check (lead_days between 0 and 60),
  assigned_to   uuid references people(id) on delete set null,
  points        int not null default 0 check (points between 0 and 100000),
  minutes       int check (minutes is null or minutes between 1 and 1440),
  -- The suggestion it was added from (homeLibrary.ts), so it isn't offered twice
  library_key   text check (library_key is null or char_length(library_key) <= 60),
  active        boolean not null default true,
  last_done_on  date,
  -- The chore made for the current due date, while it's waiting
  open_chore_id uuid references one_off_chores(id) on delete set null,
  -- The due date a chore or reminder already went out for
  reminded_for  date,
  created_by    uuid references people(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index home_tasks_household_idx on home_tasks (household_id, next_due);
create unique index home_tasks_library_idx on home_tasks (household_id, library_key) where library_key is not null;

create table home_task_log (
  id               uuid primary key default gen_random_uuid(),
  household_id     uuid not null references households(id) on delete cascade,
  task_id          uuid not null references home_tasks(id) on delete cascade,
  done_on          date not null,
  done_by          uuid references people(id) on delete set null,
  note             text check (note is null or char_length(note) <= 500),
  cost_cents       int check (cost_cents is null or cost_cents between 0 and 100000000),
  one_off_chore_id uuid references one_off_chores(id) on delete set null,
  -- What the job looked like before, so undoing puts it back exactly
  prev_due         date not null,
  prev_reminded    date,
  created_at       timestamptz not null default now()
);
create index home_task_log_task_idx on home_task_log (task_id, created_at desc);
create unique index home_task_log_chore_idx on home_task_log (one_off_chore_id) where one_off_chore_id is not null;

-- The job a pushed chore stands for
alter table one_off_chores
  add column if not exists home_task_id uuid references home_tasks(id) on delete set null;

alter table home_tasks enable row level security;
create policy home_tasks_select on home_tasks for select using (is_active_member(household_id));

alter table home_task_log enable row level security;
create policy home_task_log_select on home_task_log for select using (is_active_member(household_id));

-- ---------------------------------------------------------------------
-- 2. Dates
-- ---------------------------------------------------------------------
create or replace function home_local_today(hid uuid)
returns date
language sql stable security definer set search_path = public
as $$
  select (now() at time zone household_time_zone(hid))::date
$$;
revoke execute on function home_local_today(uuid) from public, anon, authenticated;

-- The due date after a job done on done_day. 'schedule' jobs step from their own
-- date by whole periods (from the same anchor, so the 31st doesn't drift to the 28th).
create or replace function home_next_due(t home_tasks, done_day date)
returns date
language plpgsql immutable
as $$
declare
  k int := 1;
  d date;
begin
  if t.repeat_from = 'done' then
    return (done_day + make_interval(months => t.every_months))::date;
  end if;
  loop
    d := (t.next_due + make_interval(months => t.every_months * k))::date;
    exit when d > done_day or k > 1000;
    k := k + 1;
  end loop;
  return d;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Doing and undoing (internal)
-- ---------------------------------------------------------------------
create or replace function home_task_finish(
  tid uuid, done_day date, by_person uuid, note_input text, cost_input int, chore_id uuid
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  t home_tasks%rowtype;
  log_id uuid;
begin
  select * into t from home_tasks where id = tid for update;
  if t.id is null then
    return null;
  end if;
  insert into home_task_log
    (household_id, task_id, done_on, done_by, note, cost_cents, one_off_chore_id, prev_due, prev_reminded)
  values
    (t.household_id, t.id, done_day, by_person, nullif(trim(coalesce(note_input, '')), ''), cost_input,
     chore_id, t.next_due, t.reminded_for)
  returning id into log_id;

  update home_tasks
  set next_due = home_next_due(t, done_day),
      last_done_on = greatest(coalesce(last_done_on, done_day), done_day),
      open_chore_id = null,
      reminded_for = null
  where id = t.id;
  return log_id;
end;
$$;
revoke execute on function home_task_finish(uuid, date, uuid, text, int, uuid) from public, anon, authenticated;

create or replace function home_task_unfinish(log_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  l home_task_log%rowtype;
  chore_open boolean;
begin
  select * into l from home_task_log where id = log_id;
  if l.id is null then
    return;
  end if;
  -- Only the latest entry moved the due date, so only it moves it back
  if not exists (
    select 1 from home_task_log o where o.task_id = l.task_id and o.created_at > l.created_at
  ) then
    chore_open := exists (select 1 from one_off_chores c where c.id = l.one_off_chore_id and c.status = 'open');
    update home_tasks
    set next_due = l.prev_due,
        reminded_for = l.prev_reminded,
        open_chore_id = case when chore_open then l.one_off_chore_id else open_chore_id end
    where id = l.task_id;
  end if;
  delete from home_task_log where id = l.id;
  update home_tasks
  set last_done_on = (select max(done_on) from home_task_log where task_id = l.task_id)
  where id = l.task_id;
end;
$$;
revoke execute on function home_task_unfinish(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Sending a job out when it's coming due (internal)
-- With someone set to do it: a pushed chore for them, due on the due date
-- (or today if that's passed), carrying the job's points. With nobody: one
-- reminder to each manager with a login. Once per due date either way.
-- ---------------------------------------------------------------------
create or replace function home_task_issue(tid uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  t home_tasks%rowtype;
  today date;
  due_value date;
  chore_id uuid;
  when_text text;
  caller uuid := current_person_id();
begin
  select * into t from home_tasks where id = tid for update;
  if t.id is null or not t.active or t.open_chore_id is not null
     or t.reminded_for is not distinct from t.next_due then
    return;
  end if;
  today := home_local_today(t.household_id);
  if t.next_due - t.lead_days > today then
    return;
  end if;
  due_value := greatest(t.next_due, today);
  when_text := case
    when t.next_due < today then 'overdue since ' || to_char(t.next_due, 'FMMon FMDD')
    when due_value = today then 'due today'
    else 'due ' || to_char(due_value, 'Dy FMMon FMDD')
  end;

  if t.assigned_to is not null and exists (
    select 1 from memberships m
    where m.household_id = t.household_id and m.person_id = t.assigned_to
      and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
  ) then
    insert into one_off_chores (household_id, title, notes, assigned_to, due_on, created_by, points, home_task_id)
    values (t.household_id, t.title, t.notes, t.assigned_to, due_value, caller, t.points, t.id)
    returning id into chore_id;

    if t.assigned_to is distinct from caller then
      insert into notifications (person_id, household_id, kind, title, body)
      values (t.assigned_to, t.household_id, 'chore_pushed', 'Home job: ' || t.title,
              'It''s ' || when_text || '. It''s on your chores.' || coalesce(' ' || t.notes, ''));
    end if;
  else
    insert into notifications (person_id, household_id, kind, title, body)
    select p.id, t.household_id, 'home_due', 'Home job ' || when_text || ': ' || t.title,
           'Nobody is set to do it. See Chores > Home.'
    from memberships m
    join people p on p.id = m.person_id
    where m.household_id = t.household_id
      and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
      and p.user_id is not null
      and p.id is distinct from caller
      and person_has_permission(p.id, t.household_id, 'manage_content');
  end if;

  update home_tasks set open_chore_id = chore_id, reminded_for = t.next_due where id = t.id;
end;
$$;
revoke execute on function home_task_issue(uuid) from public, anon, authenticated;

-- Daily, for every household
create or replace function send_home_reminders()
returns void
language plpgsql security definer set search_path = public
as $$
declare
  tid uuid;
begin
  for tid in
    select t.id from home_tasks t
    where t.active and t.open_chore_id is null
      and t.reminded_for is distinct from t.next_due
      and t.next_due - t.lead_days <= home_local_today(t.household_id)
  loop
    begin
      perform home_task_issue(tid);
    exception when others then
      -- One bad job never stops the rest
      raise warning 'home_task_issue % failed: %', tid, sqlerrm;
    end;
  end loop;
end;
$$;
revoke execute on function send_home_reminders() from public, anon, authenticated;

select cron.schedule('home-reminders', '15 13 * * *', 'select send_home_reminders()');

-- ---------------------------------------------------------------------
-- 5. The chore and the job stay in step (finishing or reopening either)
-- ---------------------------------------------------------------------
create or replace function sync_home_task_from_chore()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  log_id uuid;
begin
  if new.home_task_id is null or new.status is not distinct from old.status then
    return new;
  end if;
  if new.status = 'done' then
    -- Done from the Home tab: the log entry is already there
    if not exists (select 1 from home_task_log where one_off_chore_id = new.id) then
      perform home_task_finish(
        new.home_task_id,
        (coalesce(new.done_at, now()) at time zone household_time_zone(new.household_id))::date,
        new.done_by, null, null, new.id);
    end if;
  else
    select id into log_id from home_task_log where one_off_chore_id = new.id;
    if log_id is not null then
      perform home_task_unfinish(log_id);
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists one_off_chores_sync_home on one_off_chores;
create trigger one_off_chores_sync_home
  after update of status on one_off_chores
  for each row execute function sync_home_task_from_chore();

-- ---------------------------------------------------------------------
-- 6. What the app calls
-- ---------------------------------------------------------------------
create or replace function save_home_task(
  hid uuid,
  task_id_input uuid,
  title_input text,
  notes_input text,
  category_input text,
  every_months_input int,
  repeat_from_input text,
  next_due_input date,
  lead_days_input int,
  assigned_to_input uuid,
  points_input int,
  minutes_input int,
  library_key_input text,
  active_input boolean
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  old home_tasks%rowtype;
  saved_id uuid;
begin
  if caller is null or not has_permission(hid, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to change home jobs.';
  end if;
  if char_length(trim(coalesce(title_input, ''))) = 0 then
    raise exception 'Name the job.';
  end if;
  if next_due_input is null then
    raise exception 'Choose when it''s next due.';
  end if;
  if assigned_to_input is not null and not exists (
    select 1 from memberships m
    where m.household_id = hid and m.person_id = assigned_to_input
      and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
  ) then
    raise exception 'Choose someone in this household.';
  end if;

  if task_id_input is null then
    insert into home_tasks
      (household_id, title, notes, category, every_months, repeat_from, next_due, lead_days,
       assigned_to, points, minutes, library_key, active, created_by)
    values
      (hid, trim(title_input), nullif(trim(coalesce(notes_input, '')), ''),
       coalesce(nullif(trim(coalesce(category_input, '')), ''), 'Other'),
       every_months_input, coalesce(repeat_from_input, 'done'), next_due_input,
       coalesce(lead_days_input, 3), assigned_to_input, coalesce(points_input, 0), minutes_input,
       nullif(trim(coalesce(library_key_input, '')), ''), coalesce(active_input, true), caller)
    returning id into saved_id;
  else
    select * into old from home_tasks where id = task_id_input and household_id = hid for update;
    if old.id is null then
      raise exception 'That job was not found.';
    end if;
    update home_tasks
    set title = trim(title_input),
        notes = nullif(trim(coalesce(notes_input, '')), ''),
        category = coalesce(nullif(trim(coalesce(category_input, '')), ''), 'Other'),
        every_months = every_months_input,
        repeat_from = coalesce(repeat_from_input, 'done'),
        next_due = next_due_input,
        lead_days = coalesce(lead_days_input, 3),
        assigned_to = assigned_to_input,
        points = coalesce(points_input, 0),
        minutes = minutes_input,
        active = coalesce(active_input, true),
        -- A new date, person or pause means the job goes out again as changed
        reminded_for = case
          when next_due_input is distinct from old.next_due
            or assigned_to_input is distinct from old.assigned_to
            or not coalesce(active_input, true)
          then null else reminded_for end
    where id = old.id
    returning id into saved_id;

    -- Its waiting chore is replaced when those change; otherwise it keeps up
    if old.open_chore_id is not null then
      if next_due_input is distinct from old.next_due
         or assigned_to_input is distinct from old.assigned_to
         or not coalesce(active_input, true) then
        delete from one_off_chores where id = old.open_chore_id and status = 'open';
        update home_tasks set open_chore_id = null where id = old.id;
      else
        update one_off_chores
        set title = trim(title_input), notes = nullif(trim(coalesce(notes_input, '')), ''),
            points = coalesce(points_input, 0)
        where id = old.open_chore_id and status = 'open';
      end if;
    end if;
  end if;

  -- Already within its lead time: send it out now rather than tomorrow morning
  perform home_task_issue(saved_id);
  return saved_id;
end;
$$;
grant execute on function save_home_task(uuid, uuid, text, text, text, int, text, date, int, uuid, int, int, text, boolean) to authenticated;

create or replace function delete_home_task(task_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  t home_tasks%rowtype;
begin
  select * into t from home_tasks where id = task_id_input;
  if t.id is null then
    raise exception 'That job was not found.';
  end if;
  if not has_permission(t.household_id, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to remove home jobs.';
  end if;
  -- Its chore goes too if nobody has done it yet; done ones stay as history
  delete from one_off_chores where home_task_id = t.id and status = 'open';
  delete from home_tasks where id = t.id;
end;
$$;
grant execute on function delete_home_task(uuid) to authenticated;

-- Anyone in the household can say a job is done, on any day up to today
create or replace function complete_home_task(
  task_id_input uuid, done_on_input date, note_input text, cost_cents_input int
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  t home_tasks%rowtype;
  done_day date;
  chore_id uuid;
  log_id uuid;
begin
  select * into t from home_tasks where id = task_id_input;
  if t.id is null or caller is null or not is_active_member(t.household_id) then
    raise exception 'That job was not found.';
  end if;
  done_day := coalesce(done_on_input, home_local_today(t.household_id));
  if done_day > home_local_today(t.household_id) then
    raise exception 'Choose today or an earlier day.';
  end if;
  if cost_cents_input is not null and cost_cents_input < 0 then
    raise exception 'The cost can''t be below zero.';
  end if;

  select id into chore_id from one_off_chores where id = t.open_chore_id and status = 'open';
  log_id := home_task_finish(t.id, done_day, caller, note_input, cost_cents_input, chore_id);
  if chore_id is not null then
    -- The trigger sees the log entry and leaves it be; points go to whoever it was given to
    update one_off_chores set status = 'done', done_at = now(), done_by = caller where id = chore_id;
  end if;
  return log_id;
end;
$$;
grant execute on function complete_home_task(uuid, date, text, int) to authenticated;

-- Whoever recorded it, or a manager, can take it back
create or replace function undo_home_task(log_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  l home_task_log%rowtype;
begin
  select * into l from home_task_log where id = log_id_input;
  if l.id is null or not is_active_member(l.household_id) then
    raise exception 'That entry was not found.';
  end if;
  if l.done_by is distinct from current_person_id() and not has_permission(l.household_id, 'manage_content') then
    raise exception 'Only the person who recorded it, or a manager, can undo it.';
  end if;
  if exists (select 1 from one_off_chores c where c.id = l.one_off_chore_id and c.status = 'done') then
    -- Reopening the chore undoes the job through the trigger
    update one_off_chores set status = 'open', done_at = null, done_by = null where id = l.one_off_chore_id;
  else
    perform home_task_unfinish(l.id);
  end if;
end;
$$;
grant execute on function undo_home_task(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Phones: home_due goes under Chores
-- ---------------------------------------------------------------------
create or replace function push_category(n notifications)
returns text
language sql stable security definer set search_path = public
as $$
  select case
    when n.kind = 'message' then
      case when (select c.kind from conversations c where c.id = n.conversation_id) = 'household'
           then 'message_household' else 'message_direct' end
    when n.kind = 'recipe_comment' then 'recipe_comment'
    when n.kind in ('chore_pushed', 'chore_scheduled', 'reward_request', 'reward_decided', 'home_due') then 'chores'
    when n.kind = 'budget_due' then 'budget_due'
    when n.kind = 'chores_done' then 'chores_done'
    when n.kind = 'deals' then 'deals'
    when n.kind in ('garden_frost', 'garden_task') then 'garden'
    when n.kind in ('med_due', 'med_missed', 'med_refill') then 'meds'
    else 'other'
  end
$$;
revoke execute on function push_category(notifications) from public, anon, authenticated;

-- ---------- Check queries (run after applying) ----------
-- select relname, relrowsecurity from pg_class where relname in ('home_tasks', 'home_task_log');
-- select column_name from information_schema.columns where table_name = 'one_off_chores' and column_name = 'home_task_id';
-- select jobname, schedule from cron.job where jobname = 'home-reminders';
