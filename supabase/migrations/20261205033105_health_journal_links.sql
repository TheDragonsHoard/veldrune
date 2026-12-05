-- =====================================================================
-- Veldrune: medicines in the journal and a morning nudge on request
-- 1. A journal entry may name one of the person's medicines, as it may
--    already name an appointment.
-- 2. The day-before appointment reminder stays automatic. A second nudge
--    on the morning of the visit is sent only when the person asks for it
--    (health_nudge_settings, through set_health_morning_nudge()).
-- 3. health_journal_people() says whether the viewer may change that choice.
-- Run before the app that reads health_journal.medication_id.
-- =====================================================================

alter table health_journal
  add column if not exists medication_id uuid references medications(id) on delete set null;
create index if not exists health_journal_medication_idx
  on health_journal (medication_id)
  where medication_id is not null;

-- ---------------------------------------------------------------------
-- The morning nudge: off unless the person asks for it
-- ---------------------------------------------------------------------
create table if not exists health_nudge_settings (
  person_id uuid primary key references people(id) on delete cascade,
  morning_nudge boolean not null default false,
  updated_at timestamptz not null default now()
);
alter table health_nudge_settings enable row level security;
-- Written only through the function below.

create policy health_nudge_select on health_nudge_settings for select to authenticated
  using (person_id = current_person_id() or can_manage_person(person_id));

create or replace function set_health_morning_nudge(person_input uuid, on_input boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if current_person_id() is null then
    raise exception 'Sign in first.';
  end if;
  if not (person_input = current_person_id() or can_manage_person(person_input)) then
    raise exception 'Only the person, or whoever looks after them, can choose this.';
  end if;
  insert into health_nudge_settings (person_id, morning_nudge, updated_at)
  values (person_input, coalesce(on_input, false), now())
  on conflict (person_id) do update
    set morning_nudge = excluded.morning_nudge, updated_at = now();
end;
$$;
grant execute on function set_health_morning_nudge(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- save_health_journal_entry() gains the medicine. A null medicine keeps
-- what an entry already has, so older apps and link changes don't erase it.
-- ---------------------------------------------------------------------
drop function if exists save_health_journal_entry(uuid, uuid, uuid, text, date, text, text, uuid);

create or replace function save_health_journal_entry(
  hid uuid,
  person_input uuid,
  entry_id_input uuid,
  kind_input text,
  day_input date,
  title_input text,
  details_input text,
  event_input uuid default null,
  medication_input uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := current_person_id();
  new_id uuid;
begin
  if caller is null then
    raise exception 'Sign in first.';
  end if;
  if not can_see_health_journal(person_input) then
    raise exception 'That journal belongs to someone else.';
  end if;
  if not is_active_member(hid) then
    raise exception 'You are not in this household.';
  end if;
  if kind_input not in ('episode', 'note', 'question') then
    raise exception 'Choose what kind of entry this is.';
  end if;
  if char_length(trim(coalesce(title_input, ''))) = 0 then
    raise exception 'Say what happened, or what to remember.';
  end if;
  if event_input is not null and not exists (
    select 1 from events e where e.id = event_input and e.household_id = hid
  ) then
    raise exception 'That appointment was not found in this household.';
  end if;
  if medication_input is not null and not exists (
    select 1 from medications m
    where m.id = medication_input
      and m.person_id = person_input
      and m.household_id = hid
  ) then
    raise exception 'That medicine is not on this person''s list.';
  end if;

  if entry_id_input is null then
    insert into health_journal (household_id, person_id, kind, occurred_on, title, details, event_id, medication_id, created_by)
    values (
      hid,
      person_input,
      kind_input,
      coalesce(day_input, current_date),
      trim(title_input),
      nullif(trim(coalesce(details_input, '')), ''),
      event_input,
      medication_input,
      caller
    )
    returning id into new_id;
  else
    update health_journal
    set kind = kind_input,
        occurred_on = coalesce(day_input, occurred_on),
        title = trim(title_input),
        details = nullif(trim(coalesce(details_input, '')), ''),
        event_id = event_input,
        medication_id = coalesce(medication_input, medication_id)
    where id = entry_id_input and person_id = person_input and household_id = hid
    returning id into new_id;

    if new_id is null then
      raise exception 'That journal entry was not found.';
    end if;
  end if;

  return new_id;
end;
$$;
grant execute on function save_health_journal_entry(uuid, uuid, uuid, text, date, text, text, uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- health_journal_people() also says who may change the nudge, and whether
-- it is on now. The return type changes, so the old function is dropped.
-- ---------------------------------------------------------------------
drop function if exists health_journal_people(uuid);

create or replace function health_journal_people(hid uuid)
returns table (person_id uuid, display_name text, is_me boolean, can_edit boolean, morning_nudge boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.id,
         p.display_name,
         p.id = current_person_id(),
         p.id = current_person_id() or can_manage_person(p.id),
         coalesce(s.morning_nudge, false)
  from people p
  join memberships m on m.person_id = p.id and m.household_id = hid
  left join health_nudge_settings s on s.person_id = p.id
  where is_active_member(hid)
    and m.starts_on <= current_date
    and (m.ends_on is null or m.ends_on >= current_date)
    and can_see_health_journal(p.id)
  order by (p.id = current_person_id()) desc, p.display_name;
$$;
grant execute on function health_journal_people(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- The reminder log remembers which nudge it sent
-- ---------------------------------------------------------------------
alter table health_appointment_reminders
  add column if not exists reminder_kind text not null default 'day_before';
alter table health_appointment_reminders drop constraint if exists health_appointment_reminders_pkey;
alter table health_appointment_reminders
  add constraint health_appointment_reminders_pkey primary key (event_id, person_id, reminder_kind);
alter table health_appointment_reminders drop constraint if exists health_appointment_reminders_kind_check;
alter table health_appointment_reminders
  add constraint health_appointment_reminders_kind_check check (reminder_kind in ('day_before', 'morning'));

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
  local_now timestamp;
  when_text text;
  asked_morning boolean;
begin
  for appt in
    select e.id, e.household_id, e.title, e.starts_at, e.health_person_id
    from events e
    where e.health_person_id is not null
      and e.starts_at > now()
      and e.starts_at <= now() + interval '24 hours'
  loop
    tz := household_time_zone(appt.household_id);
    local_now := now() at time zone tz;
    when_text := to_char(appt.starts_at at time zone tz, 'Mon FMDD, FMHH12:MI AM');
    select coalesce(s.morning_nudge, false) into asked_morning
      from (select appt.health_person_id as pid) p
      left join health_nudge_settings s on s.person_id = p.pid;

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
      -- The day before: always.
      if not exists (
        select 1 from health_appointment_reminders r
        where r.event_id = appt.id and r.person_id = recipient and r.reminder_kind = 'day_before'
      ) then
        insert into notifications (person_id, household_id, kind, title, body)
        values (
          recipient,
          appt.household_id,
          'health_appointment',
          'Health appointment',
          left(appt.title || ' · ' || when_text, 300)
        );
        insert into health_appointment_reminders (event_id, person_id, reminder_kind)
        values (appt.id, recipient, 'day_before');
        sent := sent + 1;
      end if;

      -- The morning of: only when the person asked for it.
      if asked_morning
         and local_now::date = (appt.starts_at at time zone tz)::date
         and extract(hour from local_now) between 6 and 11
         and not exists (
           select 1 from health_appointment_reminders r
           where r.event_id = appt.id and r.person_id = recipient and r.reminder_kind = 'morning'
         )
      then
        insert into notifications (person_id, household_id, kind, title, body)
        values (
          recipient,
          appt.household_id,
          'health_appointment',
          'Health appointment this morning',
          left(appt.title || ' · ' || when_text, 300)
        );
        insert into health_appointment_reminders (event_id, person_id, reminder_kind)
        values (appt.id, recipient, 'morning');
        sent := sent + 1;
      end if;
    end loop;
  end loop;
  return sent;
end;
$$;
revoke all on function send_health_reminders() from public, anon, authenticated;

-- ---------- Check queries (run after applying) ----------
-- select column_name from information_schema.columns where table_name = 'health_journal' and column_name = 'medication_id'; -- one row
-- select relrowsecurity from pg_class where relname = 'health_nudge_settings';                                        -- true
-- select person_id, morning_nudge from health_nudge_settings;                                                        -- no rows until someone asks
-- select column_name from information_schema.columns where table_name = 'health_appointment_reminders' and column_name = 'reminder_kind'; -- one row
-- select proname from pg_proc where proname in ('save_health_journal_entry', 'health_journal_people');                -- one each
