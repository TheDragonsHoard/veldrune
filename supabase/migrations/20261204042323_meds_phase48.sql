-- =====================================================================
-- Veldrune meds_phase48: medication reminders.
--
-- Owner decision (Dec 3, 2026): a person's medicines are seen by that
-- person and the caregivers they choose. Someone without a login (a child)
-- is looked after by the people with Members permission (can_manage_person),
-- who also choose their caregivers.
--
--   medications             what, how much, when (times of day, weekdays),
--                           instructions, supply and when to refill
--   medication_caregivers   who looks after whose medicines
--   medication_doses        each dose marked taken or skipped
--   medication_reminders    which reminders were sent, so each goes once
--
-- Every 5 minutes, send_medication_reminders() tells the person (if they
-- have a login) and their caregivers when a dose is due, tells them again
-- if it isn't marked an hour later, and warns when the supply is low.
-- Times are in the household's time zone (budget_settings.time_zone,
-- saved from the Host's browser; Central time until then).
-- All tables are select-only; writes go through the functions below.
-- =====================================================================

create table if not exists medications (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references households(id) on delete cascade,
  person_id      uuid not null references people(id) on delete cascade,
  name           text not null check (length(btrim(name)) between 1 and 120),
  dose           text check (dose is null or length(dose) <= 120),
  instructions   text check (instructions is null or length(instructions) <= 500),
  times          time[] not null default '{}' check (cardinality(times) <= 8),  -- empty: as needed
  days           smallint[] check (days is null or days <@ array[0, 1, 2, 3, 4, 5, 6]::smallint[]),  -- null: every day; 0 is Sunday
  starts_on      date not null default current_date,
  ends_on        date check (ends_on is null or ends_on >= starts_on),
  supply         integer check (supply is null or supply >= 0),
  refill_at      integer check (refill_at is null or refill_at >= 0),
  refill_warned  boolean not null default false,
  active         boolean not null default true,
  created_by     uuid references people(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists medications_household_idx on medications (household_id);
create index if not exists medications_person_idx on medications (person_id);

create table if not exists medication_caregivers (
  person_id    uuid not null references people(id) on delete cascade,
  caregiver_id uuid not null references people(id) on delete cascade,
  added_at     timestamptz not null default now(),
  primary key (person_id, caregiver_id),
  check (person_id <> caregiver_id)
);
create index if not exists medication_caregivers_caregiver_idx on medication_caregivers (caregiver_id);

create table if not exists medication_doses (
  id            uuid primary key default gen_random_uuid(),
  medication_id uuid not null references medications(id) on delete cascade,
  due_at        timestamptz not null,       -- the scheduled time; for as-needed, when it was taken
  status        text not null check (status in ('taken', 'skipped')),
  logged_at     timestamptz not null default now(),
  logged_by     uuid references people(id) on delete set null,
  unique (medication_id, due_at)
);

create table if not exists medication_reminders (
  medication_id uuid not null references medications(id) on delete cascade,
  due_at        timestamptz not null,
  kind          text not null check (kind in ('due', 'missed')),
  sent_at       timestamptz not null default now(),
  primary key (medication_id, due_at, kind)
);

-- ---------------------------------------------------------------------
-- Who may see and look after a person's medicines
-- ---------------------------------------------------------------------
create or replace function can_see_meds(pid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select pid = current_person_id()
      or can_manage_person(pid)
      or exists (select 1 from medication_caregivers c where c.person_id = pid and c.caregiver_id = current_person_id())
$$;
grant execute on function can_see_meds(uuid) to authenticated;

alter table medications enable row level security;
alter table medication_caregivers enable row level security;
alter table medication_doses enable row level security;
alter table medication_reminders enable row level security;

drop policy if exists medications_select on medications;
create policy medications_select on medications for select to authenticated
  using (is_active_member(household_id) and can_see_meds(person_id));

drop policy if exists medication_caregivers_select on medication_caregivers;
create policy medication_caregivers_select on medication_caregivers for select to authenticated
  using (caregiver_id = current_person_id() or can_see_meds(person_id));

drop policy if exists medication_doses_select on medication_doses;
create policy medication_doses_select on medication_doses for select to authenticated
  using (exists (select 1 from medications m where m.id = medication_id
                  and is_active_member(m.household_id) and can_see_meds(m.person_id)));
-- medication_reminders: no policies; only the reminder job reads and writes it

revoke insert, update, delete on medications, medication_caregivers, medication_doses from authenticated, anon;
revoke all on medication_reminders from authenticated, anon;

-- ---------------------------------------------------------------------
-- The people in a household and what the viewer may do about their medicines
-- ---------------------------------------------------------------------
create or replace function medication_people(hid uuid)
returns table (person_id uuid, display_name text, has_login boolean, can_see boolean, can_choose_caregivers boolean)
language sql stable security definer set search_path = public
as $$
  select p.id, p.display_name, p.user_id is not null, can_see_meds(p.id), can_manage_person(p.id)
    from memberships m join people p on p.id = m.person_id
   where m.household_id = hid
     and is_active_member(hid)
     and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
   order by p.id <> current_person_id(), p.display_name
$$;
grant execute on function medication_people(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Adding, changing and removing a medicine
-- ---------------------------------------------------------------------
create or replace function save_medication(
  medication_id_input uuid,
  household_id_input uuid,
  person_id_input uuid,
  name_input text,
  dose_input text,
  instructions_input text,
  times_input text[],
  days_input smallint[],
  starts_on_input date,
  ends_on_input date,
  supply_input integer,
  refill_at_input integer,
  active_input boolean
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  existing medications%rowtype;
  new_id uuid;
  clean_times time[];
begin
  if not is_active_member(household_id_input) then
    raise exception 'You''re not in that household.';
  end if;
  if not can_see_meds(person_id_input) then
    raise exception 'You can''t look after that person''s medicines.';
  end if;
  if not exists (select 1 from memberships where household_id = household_id_input and person_id = person_id_input
                  and starts_on <= current_date and (ends_on is null or ends_on >= current_date)) then
    raise exception 'That person isn''t in this household.';
  end if;
  select coalesce(array_agg(distinct t::time order by t::time), '{}') into clean_times
    from unnest(coalesce(times_input, '{}')) t where btrim(t) <> '';

  if medication_id_input is null then
    insert into medications (household_id, person_id, name, dose, instructions, times, days, starts_on, ends_on,
                             supply, refill_at, active, created_by)
    values (household_id_input, person_id_input, btrim(name_input), nullif(btrim(dose_input), ''),
            nullif(btrim(instructions_input), ''), clean_times, nullif(days_input, '{}'),
            coalesce(starts_on_input, current_date), ends_on_input, supply_input, refill_at_input,
            coalesce(active_input, true), current_person_id())
    returning id into new_id;
    return new_id;
  end if;

  select * into existing from medications where id = medication_id_input;
  if existing.id is null or existing.household_id <> household_id_input or not can_see_meds(existing.person_id) then
    raise exception 'That medicine wasn''t found.';
  end if;
  update medications set
    person_id = person_id_input,
    name = btrim(name_input),
    dose = nullif(btrim(dose_input), ''),
    instructions = nullif(btrim(instructions_input), ''),
    times = clean_times,
    days = nullif(days_input, '{}'),
    starts_on = coalesce(starts_on_input, existing.starts_on),
    ends_on = ends_on_input,
    supply = supply_input,
    refill_at = refill_at_input,
    -- A refill brings the supply back above the warning level, so the next low gets a warning again
    refill_warned = case when supply_input is null or refill_at_input is null or supply_input > refill_at_input
                         then false else existing.refill_warned end,
    active = coalesce(active_input, true),
    updated_at = now()
  where id = medication_id_input;
  return medication_id_input;
end;
$$;
grant execute on function save_medication(uuid, uuid, uuid, text, text, text, text[], smallint[], date, date, integer, integer, boolean) to authenticated;

create or replace function delete_medication(medication_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  m medications%rowtype;
begin
  select * into m from medications where id = medication_id_input;
  if m.id is null or not is_active_member(m.household_id) or not can_see_meds(m.person_id) then
    raise exception 'That medicine wasn''t found.';
  end if;
  delete from medications where id = m.id;
end;
$$;
grant execute on function delete_medication(uuid) to authenticated;

-- The person (or whoever manages someone without a login) chooses their caregivers,
-- from people with a login who share a household with them
create or replace function set_medication_caregivers(person_id_input uuid, caregiver_ids uuid[])
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not can_manage_person(person_id_input) then
    raise exception 'Only that person, or someone who manages them, can choose their caregivers.';
  end if;
  if exists (
    select 1 from unnest(coalesce(caregiver_ids, '{}')) c
     where c = person_id_input
        or not exists (select 1 from people p where p.id = c and p.user_id is not null)
        or not exists (
          select 1 from memberships a join memberships b on b.household_id = a.household_id
           where a.person_id = person_id_input and b.person_id = c
             and a.starts_on <= current_date and (a.ends_on is null or a.ends_on >= current_date)
             and b.starts_on <= current_date and (b.ends_on is null or b.ends_on >= current_date))
  ) then
    raise exception 'Caregivers must have a login and be in a household with them.';
  end if;
  delete from medication_caregivers
   where person_id = person_id_input and caregiver_id <> all(coalesce(caregiver_ids, '{}'));
  insert into medication_caregivers (person_id, caregiver_id)
  select person_id_input, c from unnest(coalesce(caregiver_ids, '{}')) c
  on conflict do nothing;
end;
$$;
grant execute on function set_medication_caregivers(uuid, uuid[]) to authenticated;

-- ---------------------------------------------------------------------
-- Notifying the person and their caregivers
-- ---------------------------------------------------------------------
create or replace function notify_medication(m medications, kind_input text, title_input text, body_input text)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  recipient uuid;
  sent integer := 0;
begin
  for recipient in
    select p.id from people p
     where p.user_id is not null
       and (p.id = m.person_id
            or p.id in (select caregiver_id from medication_caregivers where person_id = m.person_id))
       and exists (select 1 from memberships x where x.household_id = m.household_id and x.person_id = p.id
                    and x.starts_on <= current_date and (x.ends_on is null or x.ends_on >= current_date))
  loop
    insert into notifications (person_id, household_id, kind, title, body)
    values (recipient, m.household_id, kind_input, left(title_input, 120), left(body_input, 300));
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;
revoke all on function notify_medication(medications, text, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Marking a dose
-- ---------------------------------------------------------------------
create or replace function log_medication_dose(medication_id_input uuid, due_at_input timestamptz, status_input text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  m medications%rowtype;
  previous text;
  whose text;
begin
  select * into m from medications where id = medication_id_input;
  if m.id is null or not is_active_member(m.household_id) or not can_see_meds(m.person_id) then
    raise exception 'That medicine wasn''t found.';
  end if;
  if status_input not in ('taken', 'skipped') then
    raise exception 'Mark it taken or skipped.';
  end if;

  select status into previous from medication_doses where medication_id = m.id and due_at = coalesce(due_at_input, now());
  insert into medication_doses (medication_id, due_at, status, logged_by)
  values (m.id, coalesce(due_at_input, now()), status_input, current_person_id())
  on conflict (medication_id, due_at) do update
    set status = excluded.status, logged_at = now(), logged_by = excluded.logged_by;

  -- Supply: one less for each dose taken, back again if it's changed to skipped
  if m.supply is not null then
    if status_input = 'taken' and previous is distinct from 'taken' then
      update medications set supply = greatest(supply - 1, 0) where id = m.id returning * into m;
    elsif status_input = 'skipped' and previous = 'taken' then
      update medications set supply = supply + 1 where id = m.id returning * into m;
    end if;
  end if;

  if m.supply is not null and m.refill_at is not null and m.supply <= m.refill_at and not m.refill_warned then
    select display_name into whose from people where id = m.person_id;
    perform notify_medication(m, 'med_refill', 'Time to refill ' || m.name,
      m.supply || ' left for ' || whose || '.');
    update medications set refill_warned = true where id = m.id;
  end if;
end;
$$;
grant execute on function log_medication_dose(uuid, timestamptz, text) to authenticated;

create or replace function undo_medication_dose(medication_id_input uuid, due_at_input timestamptz)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  m medications%rowtype;
  previous text;
begin
  select * into m from medications where id = medication_id_input;
  if m.id is null or not is_active_member(m.household_id) or not can_see_meds(m.person_id) then
    raise exception 'That medicine wasn''t found.';
  end if;
  delete from medication_doses where medication_id = m.id and due_at = due_at_input returning status into previous;
  if previous = 'taken' and m.supply is not null then
    update medications set supply = supply + 1 where id = m.id;
  end if;
end;
$$;
grant execute on function undo_medication_dose(uuid, timestamptz) to authenticated;

-- ---------------------------------------------------------------------
-- The schedule for one day, in the household's time zone
-- ---------------------------------------------------------------------
create or replace function household_time_zone(hid uuid)
returns text
language sql stable security definer set search_path = public
as $$
  select coalesce((select time_zone from budget_settings where household_id = hid), 'America/Chicago')
$$;
grant execute on function household_time_zone(uuid) to authenticated;

-- Each scheduled dose of the household's medicines on a day, plus as-needed doses logged
-- that day, with how each was marked. Only medicines the viewer may see.
create or replace function medication_day(hid uuid, day date)
returns table (medication_id uuid, due_at timestamptz, scheduled boolean, status text, logged_at timestamptz, logged_by uuid)
language sql stable security definer set search_path = public
as $$
  with tz as (select household_time_zone(hid) as zone),
  mine as (
    select m.* from medications m
     where m.household_id = hid and is_active_member(hid) and can_see_meds(m.person_id)
  ),
  slots as (
    select m.id as medication_id, ((day + t) at time zone (select zone from tz)) as due_at
      from mine m cross join lateral unnest(m.times) t
     where m.active and m.starts_on <= day and (m.ends_on is null or m.ends_on >= day)
       and (m.days is null or extract(dow from day)::smallint = any(m.days))
  )
  select s.medication_id, s.due_at, true, d.status, d.logged_at, d.logged_by
    from slots s left join medication_doses d on d.medication_id = s.medication_id and d.due_at = s.due_at
  union all
  -- Doses logged that day that aren't on the schedule (as needed, or a schedule that changed)
  select d.medication_id, d.due_at, false, d.status, d.logged_at, d.logged_by
    from medication_doses d join mine m on m.id = d.medication_id
   where (d.due_at at time zone (select zone from tz))::date = day
     and not exists (select 1 from slots s where s.medication_id = d.medication_id and s.due_at = d.due_at)
  order by 2
$$;
grant execute on function medication_day(uuid, date) to authenticated;

-- ---------------------------------------------------------------------
-- Reminders, every 5 minutes
-- ---------------------------------------------------------------------
create or replace function send_medication_reminders()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  r record;
  whose text;
  sent integer := 0;
begin
  for r in
    with due as (
      select m.id, m.household_id,
             (((now() at time zone household_time_zone(m.household_id))::date - g.back) + t)
               at time zone household_time_zone(m.household_id) as due_at,
             (((now() at time zone household_time_zone(m.household_id))::date - g.back)) as local_day
        from medications m
        cross join lateral unnest(m.times) t
        cross join (values (0), (1)) g(back)
       where m.active
    )
    select d.id, d.due_at, m as med, m.person_id, m.name, m.dose, m.instructions
      from due d join medications m on m.id = d.id
     where d.due_at <= now() and d.due_at > now() - interval '3 hours'
       and m.starts_on <= d.local_day and (m.ends_on is null or m.ends_on >= d.local_day)
       and (m.days is null or extract(dow from d.local_day)::smallint = any(m.days))
       and not exists (select 1 from medication_doses x where x.medication_id = d.id and x.due_at = d.due_at)
  loop
    select display_name into whose from people where id = r.person_id;
    -- When it's due (within half an hour, so a late run still sends it)
    if r.due_at > now() - interval '30 minutes'
       and not exists (select 1 from medication_reminders x where x.medication_id = r.id and x.due_at = r.due_at and x.kind = 'due') then
      insert into medication_reminders (medication_id, due_at, kind) values (r.id, r.due_at, 'due');
      sent := sent + notify_medication(r.med, 'med_due',
        'Time for ' || r.name || coalesce(' ' || r.dose, ''),
        'For ' || whose || ' at ' || to_char(r.due_at at time zone household_time_zone((r.med).household_id), 'FMHH12:MI AM')
          || coalesce('. ' || r.instructions, '') || '.');
    -- Still not marked an hour later
    elsif r.due_at <= now() - interval '1 hour'
       and not exists (select 1 from medication_reminders x where x.medication_id = r.id and x.due_at = r.due_at and x.kind = 'missed') then
      insert into medication_reminders (medication_id, due_at, kind) values (r.id, r.due_at, 'missed');
      sent := sent + notify_medication(r.med, 'med_missed',
        'Not marked taken: ' || r.name,
        whose || '''s ' || to_char(r.due_at at time zone household_time_zone((r.med).household_id), 'FMHH12:MI AM')
          || ' dose hasn''t been marked taken or skipped.');
    end if;
  end loop;

  delete from medication_reminders where due_at < now() - interval '3 days';
  return sent;
end;
$$;
revoke all on function send_medication_reminders() from public, anon, authenticated;

select cron.schedule('medication-reminders', '*/5 * * * *', 'select send_medication_reminders()');

-- ---------------------------------------------------------------------
-- Phones: medication notifications get their own switch
-- ---------------------------------------------------------------------
alter table push_preferences drop constraint if exists push_preferences_muted_check;
alter table push_preferences add constraint push_preferences_muted_check
  check (muted <@ array['message_direct', 'message_household', 'recipe_comment', 'chores', 'budget_due', 'chores_done', 'deals', 'garden', 'meds', 'other']::text[]);

create or replace function push_category(n notifications)
returns text
language sql stable security definer set search_path = public
as $$
  select case
    when n.kind = 'message' then
      case when (select c.kind from conversations c where c.id = n.conversation_id) = 'household'
           then 'message_household' else 'message_direct' end
    when n.kind = 'recipe_comment' then 'recipe_comment'
    when n.kind in ('chore_pushed', 'chore_scheduled') then 'chores'
    when n.kind = 'budget_due' then 'budget_due'
    when n.kind = 'chores_done' then 'chores_done'
    when n.kind = 'deals' then 'deals'
    when n.kind in ('garden_frost', 'garden_task') then 'garden'
    when n.kind in ('med_due', 'med_missed', 'med_refill') then 'meds'
    else 'other'
  end
$$;
revoke execute on function push_category(notifications) from public, anon, authenticated;

-- Live updates on the Meds page when someone marks a dose
alter publication supabase_realtime add table medication_doses;

-- ---------- Check queries (run after applying) ----------
-- select relname, relrowsecurity from pg_class where relname like 'medication%';  -- all true
-- select jobname, schedule from cron.job where jobname = 'medication-reminders';   -- */5 * * * *
-- select push_category(row(null,null,null,null,null,'med_due',null,null,null,null,null)::notifications); -- meds
