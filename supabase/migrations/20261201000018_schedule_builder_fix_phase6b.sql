-- =====================================================================
-- Veldrune: schedule builder fix
-- Rewrites generate_schedule_proposal without a temporary table.
-- Workload is tracked in a plain array, one entry per eligible member.
-- =====================================================================

create or replace function generate_schedule_proposal(hid uuid, days_ahead int default 14)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  start_day date := current_date;
  end_day date;
  eligible uuid[];
  loads int[];
  member_count int;
  sched_id uuid;
  d chore_definitions%rowtype;
  cursor_day date;
  occurs boolean;
  due_value date;
  pick int;
  i int;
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

  if eligible is null or array_length(eligible, 1) is null then
    raise exception 'There are no members to schedule.';
  end if;
  member_count := array_length(eligible, 1);

  if not exists (
    select 1 from chore_definitions where household_id = hid and active
  ) then
    raise exception 'Add at least one active chore before building a schedule.';
  end if;

  -- A new proposal replaces any unapproved one
  update chore_schedules
  set status = 'discarded'
  where household_id = hid and status = 'proposed';

  insert into chore_schedules (household_id, status, period_start, period_end, created_by)
  values (hid, 'proposed', start_day, end_day, caller)
  returning id into sched_id;

  -- Starting workload: chores each person already has in the last 30 days.
  -- loads[i] belongs to eligible[i].
  loads := array_fill(0, array[member_count]);
  for i in 1..member_count loop
    loads[i] := (
      select count(*)::int
      from chore_assignments a
      where a.household_id = hid
        and a.person_id = eligible[i]
        and a.status in ('scheduled', 'done')
        and coalesce(a.due_on, current_date) >= current_date - 30
    );
  end loop;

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

        -- Lightest workload first. Ties go to the earlier name in the list.
        pick := 1;
        for i in 2..member_count loop
          if loads[i] < loads[pick] then
            pick := i;
          end if;
        end loop;

        loads[pick] := loads[pick] + 1;

        insert into chore_assignments
          (schedule_id, household_id, definition_id, person_id, due_on, status)
        values (sched_id, hid, d.id, eligible[pick], due_value, 'proposed');
      end if;

      cursor_day := cursor_day + 1;
    end loop;
  end loop;

  return sched_id;
end;
$$;
