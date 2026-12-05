-- =====================================================================
-- Veldrune: a reminder before a health appointment
-- Appointments added from Health > Journal mark who they are for
-- (events.health_person_id). A quarter-hourly job sends that person, and the
-- caregivers they chose in Meds, one notification in the day before it.
-- They have their own phone switch ('appointments').
-- Run before the app that sets events.health_person_id.
-- =====================================================================

alter table events add column if not exists health_person_id uuid references people(id) on delete set null;
create index if not exists events_health_person_idx
  on events (health_person_id, starts_at)
  where health_person_id is not null;

create table if not exists health_appointment_reminders (
  event_id uuid not null references events(id) on delete cascade,
  person_id uuid not null references people(id) on delete cascade,
  sent_at timestamptz not null default now(),
  primary key (event_id, person_id)
);
alter table health_appointment_reminders enable row level security;
-- Read and written only by the function below: no policies.

-- ---------------------------------------------------------------------
-- The reminder: once per person per appointment, in the 24 hours before
-- ---------------------------------------------------------------------
create or replace function send_health_reminders()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  sent integer := 0;
  appt record;
  recipient uuid;
  tz text;
  when_text text;
begin
  for appt in
    select e.id, e.household_id, e.title, e.starts_at, e.health_person_id
    from events e
    where e.health_person_id is not null
      and e.starts_at > now()
      and e.starts_at <= now() + interval '24 hours'
  loop
    tz := household_time_zone(appt.household_id);
    when_text := to_char(appt.starts_at at time zone tz, 'Mon FMDD, FMHH12:MI AM');

    for recipient in
      select p.id
      from people p
      where (
          p.id = appt.health_person_id
          or p.id in (
            select c.caregiver_id from medication_caregivers c
            where c.person_id = appt.health_person_id
          )
        )
        and p.user_id is not null
        and exists (
          select 1 from memberships m
          where m.household_id = appt.household_id
            and m.person_id = p.id
            and m.starts_on <= current_date
            and (m.ends_on is null or m.ends_on >= current_date)
        )
    loop
      if not exists (
        select 1 from health_appointment_reminders r
        where r.event_id = appt.id and r.person_id = recipient
      ) then
        insert into notifications (person_id, household_id, kind, title, body)
        values (
          recipient,
          appt.household_id,
          'health_appointment',
          'Health appointment',
          left(appt.title || ' · ' || when_text, 300)
        );
        insert into health_appointment_reminders (event_id, person_id)
        values (appt.id, recipient);
        sent := sent + 1;
      end if;
    end loop;
  end loop;
  return sent;
end;
$$;
revoke all on function send_health_reminders() from public, anon, authenticated;

select cron.schedule('health-reminders', '*/15 * * * *', 'select send_health_reminders()');

-- ---------------------------------------------------------------------
-- Phones: appointments get their own switch
-- ---------------------------------------------------------------------
alter table push_preferences drop constraint if exists push_preferences_muted_check;
alter table push_preferences add constraint push_preferences_muted_check
  check (muted <@ array['message_direct', 'message_household', 'recipe_comment', 'chores', 'budget_due', 'chores_done', 'deals', 'garden', 'meds', 'digest', 'appointments', 'other']::text[]);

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
    when n.kind in ('garden_frost', 'garden_task', 'plant_care') then 'garden'
    when n.kind in ('med_due', 'med_missed', 'med_refill') then 'meds'
    when n.kind = 'weekly_digest' then 'digest'
    when n.kind = 'health_appointment' then 'appointments'
    else 'other'
  end
$$;
revoke execute on function push_category(notifications) from public, anon, authenticated;

-- ---------- Check queries (run after applying) ----------
-- select relrowsecurity from pg_class where relname = 'health_appointment_reminders';  -- true
-- select jobname, schedule from cron.job where jobname = 'health-reminders';            -- */15 * * * * 43200? (the app formats it)
-- select push_category(row(null,null,null,null,null,'health_appointment',null,null,null,null,null)::notifications); -- appointments
