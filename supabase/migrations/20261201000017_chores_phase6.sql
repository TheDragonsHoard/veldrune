-- =====================================================================
-- Veldrune: chores, schedule proposals, approvals, and notifications
-- Replaces the unused placeholder chores table from Phase 1.
-- =====================================================================

drop table if exists chores cascade;

-- ---------------------------------------------------------------------
-- Starter chore library (shared by every household)
-- ---------------------------------------------------------------------
create table chore_library (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  category    text not null,
  frequency   text not null check (frequency in ('daily', 'weekly', 'monthly')),
  weekdays    int[],
  month_day   int check (month_day between 1 and 28),
  minutes     int check (minutes > 0)
);

alter table chore_library enable row level security;
create policy chore_library_select on chore_library for select to authenticated using (true);

insert into chore_library (name, category, frequency, weekdays, month_day, minutes) values
  ('Wash dishes',                    'Kitchen',     'daily',   null,      null, 15),
  ('Load the dishwasher',            'Kitchen',     'daily',   null,      null, 5),
  ('Wipe kitchen counters',          'Kitchen',     'daily',   null,      null, 5),
  ('Clean the fridge',               'Kitchen',     'monthly', null,      1,    30),
  ('Clean the oven',                 'Kitchen',     'monthly', null,      15,   45),
  ('Take out trash',                 'Trash',       'weekly',  '{2,5}',   null, 5),
  ('Take out recycling',             'Trash',       'weekly',  '{3}',     null, 5),
  ('Vacuum living areas',            'Cleaning',    'weekly',  '{6}',     null, 30),
  ('Mop floors',                     'Cleaning',    'weekly',  '{6}',     null, 30),
  ('Dust surfaces',                  'Cleaning',    'weekly',  '{6}',     null, 30),
  ('Clean bathroom',                 'Cleaning',    'weekly',  '{0}',     null, 45),
  ('Clean the shower',               'Cleaning',    'monthly', null,      8,    30),
  ('Do laundry',                     'Laundry',     'weekly',  '{1,4}',   null, 60),
  ('Fold and put away laundry',      'Laundry',     'weekly',  '{1,4}',   null, 30),
  ('Change bed linens',              'Laundry',     'weekly',  '{0}',     null, 20),
  ('Feed the pets',                  'Pets',        'daily',   null,      null, 5),
  ('Walk the dog',                   'Pets',        'daily',   null,      null, 20),
  ('Scoop the litter box',           'Pets',        'daily',   null,      null, 5),
  ('Mow the lawn',                   'Outdoors',    'weekly',  '{6}',     null, 45),
  ('Rake leaves',                    'Outdoors',    'weekly',  '{6}',     null, 60),
  ('Wash the car',                   'Outdoors',    'monthly', null,      22,   60),
  ('Water plants',                   'Home',        'weekly',  '{3,6}',   null, 10),
  ('Restock toiletries',             'Home',        'weekly',  '{0}',     null, 10),
  ('Replace air filter',             'Maintenance', 'monthly', null,      1,    15),
  ('Check smoke detector batteries', 'Maintenance', 'monthly', null,      5,    10);

-- ---------------------------------------------------------------------
-- Chore definitions: the household's own list
-- ---------------------------------------------------------------------
create table chore_definitions (
  id                 uuid primary key default gen_random_uuid(),
  household_id       uuid not null references households(id) on delete cascade,
  title              text not null check (char_length(trim(title)) between 1 and 120),
  description        text check (description is null or char_length(description) <= 500),
  frequency          text not null check (frequency in ('daily', 'weekly', 'monthly')),
  weekdays           int[] check (weekdays is null or weekdays <@ array[0,1,2,3,4,5,6]),
  month_day          int check (month_day is null or month_day between 1 and 28),
  minutes            int check (minutes is null or minutes > 0),
  active             boolean not null default true,
  source_library_id  uuid references chore_library(id) on delete set null,
  created_by         uuid references people(id) on delete set null,
  created_at         timestamptz not null default now()
);
create index chore_definitions_household_idx on chore_definitions (household_id);

-- ---------------------------------------------------------------------
-- Schedules: a proposal becomes approved, or is replaced or discarded
-- ---------------------------------------------------------------------
create table chore_schedules (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  status        text not null default 'proposed'
                check (status in ('proposed', 'approved', 'superseded', 'discarded')),
  period_start  date not null,
  period_end    date not null,
  created_by    uuid references people(id) on delete set null,
  created_at    timestamptz not null default now(),
  approved_by   uuid references people(id) on delete set null,
  approved_at   timestamptz
);
create unique index chore_one_proposal_idx on chore_schedules (household_id) where status = 'proposed';

-- ---------------------------------------------------------------------
-- Assignments: one chore on one day for one person
-- due_on is null when a weekly chore has no set day
-- ---------------------------------------------------------------------
create table chore_assignments (
  id             uuid primary key default gen_random_uuid(),
  schedule_id    uuid not null references chore_schedules(id) on delete cascade,
  household_id   uuid not null references households(id) on delete cascade,
  definition_id  uuid not null references chore_definitions(id) on delete cascade,
  person_id      uuid not null references people(id) on delete cascade,
  due_on         date,
  status         text not null default 'proposed'
                 check (status in ('proposed', 'scheduled', 'done', 'replaced')),
  done_at        timestamptz,
  done_by        uuid references people(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index chore_assignments_household_idx on chore_assignments (household_id, due_on);

-- ---------------------------------------------------------------------
-- Notifications: sent only when a schedule is approved
-- ---------------------------------------------------------------------
create table notifications (
  id            uuid primary key default gen_random_uuid(),
  person_id     uuid not null references people(id) on delete cascade,
  household_id  uuid references households(id) on delete cascade,
  kind          text not null,
  title         text not null,
  body          text,
  created_at    timestamptz not null default now(),
  read_at       timestamptz
);
create index notifications_person_idx on notifications (person_id, created_at desc);

-- ---------------------------------------------------------------------
-- Row-level security. All changes go through the functions below.
-- ---------------------------------------------------------------------
alter table chore_definitions enable row level security;
create policy chore_definitions_select on chore_definitions for select
  using (is_active_member(household_id));

alter table chore_schedules enable row level security;
-- Members see approved schedules. Managers also see proposals.
create policy chore_schedules_select on chore_schedules for select
  using (
    is_active_member(household_id)
    and (status = 'approved' or has_permission(household_id, 'manage_content'))
  );

alter table chore_assignments enable row level security;
-- Members see scheduled and done chores. Managers also see proposals.
create policy chore_assignments_select on chore_assignments for select
  using (
    is_active_member(household_id)
    and (status <> 'proposed' or has_permission(household_id, 'manage_content'))
  );

alter table notifications enable row level security;
create policy notifications_select on notifications for select
  using (person_id = current_person_id());
create policy notifications_update on notifications for update
  using (person_id = current_person_id())
  with check (person_id = current_person_id());

-- ---------------------------------------------------------------------
-- Chore definitions
-- ---------------------------------------------------------------------
create or replace function save_chore_definition(
  hid uuid,
  def_id uuid,
  title_input text,
  description_input text,
  frequency_input text,
  weekdays_input int[],
  month_day_input int,
  minutes_input int,
  active_input boolean default true
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  days int[] := case
    when frequency_input = 'weekly' and coalesce(array_length(weekdays_input, 1), 0) > 0
      then weekdays_input
    else null end;
  new_id uuid;
begin
  if caller is null or not has_permission(hid, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to manage chores.';
  end if;
  if char_length(trim(coalesce(title_input, ''))) = 0 then
    raise exception 'Give the chore a name.';
  end if;
  if frequency_input = 'monthly' and month_day_input is null then
    raise exception 'Choose a day of the month.';
  end if;

  if def_id is null then
    insert into chore_definitions
      (household_id, title, description, frequency, weekdays, month_day, minutes, active, created_by)
    values (
      hid,
      trim(title_input),
      nullif(trim(coalesce(description_input, '')), ''),
      frequency_input,
      days,
      case when frequency_input = 'monthly' then month_day_input else null end,
      minutes_input,
      active_input,
      caller
    )
    returning id into new_id;
  else
    update chore_definitions
    set title = trim(title_input),
        description = nullif(trim(coalesce(description_input, '')), ''),
        frequency = frequency_input,
        weekdays = days,
        month_day = case when frequency_input = 'monthly' then month_day_input else null end,
        minutes = minutes_input,
        active = active_input
    where id = def_id and household_id = hid
    returning id into new_id;

    if new_id is null then
      raise exception 'That chore was not found.';
    end if;
  end if;

  return new_id;
end;
$$;

create or replace function add_chore_from_library(hid uuid, library_id uuid)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  lib chore_library%rowtype;
  caller uuid := current_person_id();
  new_id uuid;
begin
  if caller is null or not has_permission(hid, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to manage chores.';
  end if;

  select * into lib from chore_library where id = library_id;
  if lib.id is null then
    raise exception 'That chore was not found in the library.';
  end if;

  if exists (
    select 1 from chore_definitions
    where household_id = hid and source_library_id = library_id
  ) then
    raise exception 'That chore is already on your list.';
  end if;

  insert into chore_definitions
    (household_id, title, frequency, weekdays, month_day, minutes, active, source_library_id, created_by)
  values (hid, lib.name, lib.frequency, lib.weekdays, lib.month_day, lib.minutes, true, lib.id, caller)
  returning id into new_id;

  return new_id;
end;
$$;

create or replace function delete_chore_definition(def_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  d chore_definitions%rowtype;
begin
  select * into d from chore_definitions where id = def_id;
  if d.id is null then
    raise exception 'That chore was not found.';
  end if;
  if not has_permission(d.household_id, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to manage chores.';
  end if;
  if exists (
    select 1 from chore_assignments a
    where a.definition_id = def_id and a.status in ('scheduled', 'done')
  ) then
    raise exception 'This chore has scheduled or past assignments. Turn it off instead to keep the history.';
  end if;

  delete from chore_definitions where id = def_id;
end;
$$;

-- ---------------------------------------------------------------------
-- Schedule proposals
-- ---------------------------------------------------------------------
create or replace function generate_schedule_proposal(hid uuid, days_ahead int default 14)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  start_day date := current_date;
  end_day date;
  eligible uuid[];
  sched_id uuid;
  d record;
  cursor_day date;
  occurs boolean;
  due_value date;
  picked uuid;
begin
  if caller is null or not has_permission(hid, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to build a schedule.';
  end if;
  if days_ahead < 1 or days_ahead > 60 then
    raise exception 'Choose between 1 and 60 days.';
  end if;

  end_day := start_day + (days_ahead - 1);

  select array_agg(m.person_id order by p.display_name) into eligible
  from memberships m
  join people p on p.id = m.person_id
  where m.household_id = hid
    and m.starts_on <= current_date
    and (m.ends_on is null or m.ends_on >= current_date);

  if eligible is null then
    raise exception 'There are no members to schedule.';
  end if;

  if not exists (select 1 from chore_definitions where household_id = hid and active) then
    raise exception 'Add at least one active chore before building a schedule.';
  end if;

  -- A new proposal replaces any unapproved one
  update chore_schedules set status = 'discarded'
  where household_id = hid and status = 'proposed';

  insert into chore_schedules (household_id, status, period_start, period_end, created_by)
  values (hid, 'proposed', start_day, end_day, caller)
  returning id into sched_id;

  -- Starting load: chores each person already has in the last 30 days
  create temp table chore_load (person_id uuid primary key, n int) on commit drop;

  insert into chore_load (person_id, n)
  select p, (
    select count(*)::int from chore_assignments a
    where a.household_id = hid
      and a.person_id = p
      and a.status in ('scheduled', 'done')
      and coalesce(a.due_on, current_date) >= current_date - 30
  )
  from unnest(eligible) as p;

  for d in
    select * from chore_definitions
    where household_id = hid and active
    order by title
  loop
    cursor_day := start_day;
    while cursor_day <= end_day loop
      occurs := case
        when d.frequency = 'daily' then true
        when d.frequency = 'weekly' and d.weekdays is not null
          then extract(dow from cursor_day)::int = any(d.weekdays)
        when d.frequency = 'weekly' then (cursor_day - start_day) % 7 = 0
        when d.frequency = 'monthly'
          then extract(day from cursor_day)::int = coalesce(d.month_day, 1)
        else false
      end;

      if occurs then
        -- Weekly chores with no set day stay undated
        due_value := case
          when d.frequency = 'weekly' and d.weekdays is null then null
          else cursor_day
        end;

        -- Lightest load first, then the eligible-list order
        select cl.person_id into picked
        from chore_load cl
        order by cl.n, array_position(eligible, cl.person_id)
        limit 1;

        update chore_load set n = n + 1 where person_id = picked;

        insert into chore_assignments
          (schedule_id, household_id, definition_id, person_id, due_on, status)
        values (sched_id, hid, d.id, picked, due_value, 'proposed');
      end if;

      cursor_day := cursor_day + 1;
    end loop;
  end loop;

  return sched_id;
end;
$$;

create or replace function update_proposed_assignment(
  assign_id uuid,
  person_input uuid,
  due_input date
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  a chore_assignments%rowtype;
  s chore_schedules%rowtype;
begin
  select * into a from chore_assignments where id = assign_id;
  if a.id is null then
    raise exception 'That assignment was not found.';
  end if;
  if not has_permission(a.household_id, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to change a schedule.';
  end if;

  select * into s from chore_schedules where id = a.schedule_id;
  if s.status <> 'proposed' or a.status <> 'proposed' then
    raise exception 'Only a schedule that is waiting for approval can be changed.';
  end if;

  if not exists (
    select 1 from memberships m
    where m.household_id = a.household_id
      and m.person_id = person_input
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
  ) then
    raise exception 'That person is not a member of this household.';
  end if;

  update chore_assignments
  set person_id = person_input, due_on = due_input
  where id = assign_id;
end;
$$;

create or replace function discard_proposal(sched_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  s chore_schedules%rowtype;
begin
  select * into s from chore_schedules where id = sched_id;
  if s.id is null then
    raise exception 'That schedule was not found.';
  end if;
  if not has_permission(s.household_id, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to discard a schedule.';
  end if;

  update chore_schedules set status = 'discarded'
  where id = sched_id and status = 'proposed';

  if not found then
    raise exception 'That schedule has already been handled.';
  end if;
end;
$$;

-- Approves a schedule and notifies each person once, listing their chores.
create or replace function approve_schedule(sched_id uuid)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  s chore_schedules%rowtype;
  caller uuid := current_person_id();
  rec record;
  notified integer := 0;
begin
  select * into s from chore_schedules where id = sched_id;
  if s.id is null then
    raise exception 'That schedule was not found.';
  end if;
  if not has_permission(s.household_id, 'manage_content') then
    raise exception 'Only managers can approve a schedule.';
  end if;
  if s.status <> 'proposed' then
    raise exception 'This schedule has already been handled.';
  end if;
  if not exists (select 1 from chore_assignments where schedule_id = s.id) then
    raise exception 'There is nothing in this schedule to approve.';
  end if;

  -- The new schedule replaces the previously approved one
  update chore_assignments
  set status = 'replaced'
  where household_id = s.household_id
    and status = 'scheduled'
    and schedule_id in (
      select id from chore_schedules
      where household_id = s.household_id and status = 'approved'
    );

  update chore_schedules set status = 'superseded'
  where household_id = s.household_id and status = 'approved';

  update chore_schedules
  set status = 'approved', approved_by = caller, approved_at = now()
  where id = s.id;

  update chore_assignments set status = 'scheduled' where schedule_id = s.id;

  for rec in
    select
      a.person_id,
      count(*) as chore_count,
      string_agg(
        d.title || ' (' || coalesce(to_char(a.due_on, 'Dy Mon DD'), 'no set day') || ')',
        E'\n' order by a.due_on nulls last, d.title
      ) as lines
    from chore_assignments a
    join chore_definitions d on d.id = a.definition_id
    where a.schedule_id = s.id
    group by a.person_id
  loop
    insert into notifications (person_id, household_id, kind, title, body)
    values (
      rec.person_id,
      s.household_id,
      'chore_scheduled',
      case when rec.chore_count = 1
        then 'You have a chore scheduled'
        else 'You have ' || rec.chore_count || ' chores scheduled' end,
      rec.lines
    );
    notified := notified + 1;
  end loop;

  return notified;
end;
$$;

-- ---------------------------------------------------------------------
-- Completing chores and notifications
-- ---------------------------------------------------------------------
create or replace function set_chore_done(assign_id uuid, done_input boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  a chore_assignments%rowtype;
  caller uuid := current_person_id();
begin
  select * into a from chore_assignments where id = assign_id;
  if a.id is null then
    raise exception 'That chore was not found.';
  end if;
  if a.status not in ('scheduled', 'done') then
    raise exception 'Only approved chores can be marked done.';
  end if;
  if a.person_id is distinct from caller
     and not has_permission(a.household_id, 'manage_content') then
    raise exception 'Only the person it is assigned to, or a manager, can mark it done.';
  end if;

  update chore_assignments
  set status = case when done_input then 'done' else 'scheduled' end,
      done_at = case when done_input then now() else null end,
      done_by = case when done_input then caller else null end
  where id = assign_id;
end;
$$;

create or replace function mark_notifications_read()
returns void
language plpgsql security definer set search_path = public
as $$
begin
  update notifications
  set read_at = now()
  where person_id = current_person_id()
    and read_at is null;
end;
$$;
