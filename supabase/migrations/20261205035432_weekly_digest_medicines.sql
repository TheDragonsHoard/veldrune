-- =====================================================================
-- Veldrune: medicines that need attention in the Sunday digest
-- The digest now names medicines this person can see (their own, those of
-- someone they are a chosen caregiver for, and those of someone they manage)
-- that are at or under their refill level, and courses that end this week.
-- Run before the app that expects them there; nothing else changes.
-- =====================================================================

create or replace function weekly_digest_text(hid uuid, pid uuid, from_day date)
returns text
language plpgsql stable security definer set search_path = public
as $$
declare
  to_day date := from_day + 6;
  tz text := household_time_zone(hid);
  parts text[] := '{}';
  n int;
  named text;
  plans_meals boolean;
begin
  -- Chores given to this person: the weekly schedule and pushed one-offs
  select
    (select count(*) from chore_assignments a
      where a.household_id = hid and a.person_id = pid and a.status = 'scheduled'
        and a.due_on between from_day and to_day)
  + (select count(*) from one_off_chores o
      where o.household_id = hid and o.assigned_to = pid and o.status = 'open'
        and o.due_on between from_day and to_day)
  into n;
  if n > 0 then
    parts := parts || (case when n = 1 then '1 chore for you' else n || ' chores for you' end);
  end if;

  -- The calendar: household events and this person's own. Health appointments
  -- are left to the line below, so nobody reads the same visit twice.
  select count(*),
         string_agg(e.title || ' (' || to_char(case when e.all_day then (e.starts_at at time zone 'UTC')::date
                                                    else (e.starts_at at time zone tz)::date end, 'Dy') || ')',
                    ', ' order by e.starts_at) filter (where e.rn <= 3)
  into n, named
  from (
    select ev.*, row_number() over (order by ev.starts_at) as rn
    from events ev
    where ev.household_id = hid
      and (ev.scope = 'household' or (ev.scope = 'person' and ev.scope_ref = pid))
      and ev.health_person_id is null
      and (case when ev.all_day then (ev.starts_at at time zone 'UTC')::date
                else (ev.starts_at at time zone tz)::date end) between from_day and to_day
  ) e;
  if n > 0 then
    parts := parts || ((case when n = 1 then '1 event: ' else n || ' events: ' end)
                       || named || (case when n > 3 then ', and more' else '' end));
  end if;

  -- Health appointments this person should know about: their own, and those of
  -- someone they are a chosen caregiver for or manage.
  select count(*),
         string_agg(
           (case when e.health_person_id <> pid then p.display_name || ': ' else '' end)
           || e.title || ' (' || to_char(case when e.all_day then (e.starts_at at time zone 'UTC')::date
                                               else (e.starts_at at time zone tz)::date end, 'Dy')
           || case when e.all_day then ''
                   else ' ' || to_char(e.starts_at at time zone tz, 'FMHH12:MI AM') end || ')',
           ', ' order by e.starts_at) filter (where e.rn <= 3)
  into n, named
  from (
    select ev.*, row_number() over (order by ev.starts_at) as rn
    from events ev
    where ev.household_id = hid
      and ev.health_person_id is not null
      and (
        ev.health_person_id = pid
        or exists (
          select 1 from medication_caregivers c
          where c.person_id = ev.health_person_id and c.caregiver_id = pid
        )
        or can_manage_person(ev.health_person_id)
      )
      and (case when ev.all_day then (ev.starts_at at time zone 'UTC')::date
                else (ev.starts_at at time zone tz)::date end) between from_day and to_day
  ) e
  join people p on p.id = e.health_person_id;
  if n > 0 then
    parts := parts || ((case when n = 1 then 'health visit: ' else n || ' health visits: ' end)
                       || named || (case when n > 3 then ', and more' else '' end));
  end if;

  -- Medicines that need something this week: a refill, or a course ending.
  -- Only the medicines this person may see, as in Meds.
  select count(*),
         string_agg(
           (case when m.person_id <> pid then p.display_name || ': ' else '' end)
           || m.name
           || case
                when m.supply is not null and m.refill_at is not null and m.supply <= m.refill_at
                  then ' (' || m.supply || ' left)'
                else ' ends ' || to_char(m.ends_on, 'Dy')
              end,
           ', ' order by m.name)
  into n, named
  from medications m
  join people p on p.id = m.person_id
  where m.household_id = hid
    and m.active
    and m.starts_on <= to_day
    and (m.ends_on is null or m.ends_on >= from_day)
    and (
      m.person_id = pid
      or exists (
        select 1 from medication_caregivers c
        where c.person_id = m.person_id and c.caregiver_id = pid
      )
      or can_manage_person(m.person_id)
    )
    and (
      (m.supply is not null and m.refill_at is not null and m.supply <= m.refill_at)
      or (m.ends_on is not null and m.ends_on between from_day and to_day)
    );
  if n > 0 then
    parts := parts || ((case when n = 1 then 'medicine: ' else n || ' medicines: ' end) || named);
  end if;

  -- Dinners, for households that plan meals (anything planned in the past 60 days)
  select exists (select 1 from meal_plan m where m.household_id = hid and m.day >= from_day - 60) into plans_meals;
  if plans_meals then
    select count(distinct m.day) into n from meal_plan m
    where m.household_id = hid and m.meal = 'dinner' and m.day between from_day and to_day;
    parts := parts || (case when n = 0 then 'no dinners planned yet'
                            when n = 7 then 'dinner planned every night'
                            else 'dinner planned ' || n || ' of 7 nights' end);
  end if;

  -- Bills due this week that this person hasn't fully paid their share of
  select count(*),
         string_agg(c.title || ' ' || to_char(c.due_on, 'Dy') || ' ($'
                    || to_char((s.share_cents - s.paid_cents) / 100.0, 'FM999999990.00') || ')',
                    ', ' order by c.due_on, c.title)
  into n, named
  from budget_charges c
  join budget_charge_shares s on s.charge_id = c.id and s.person_id = pid
  where c.household_id = hid and c.due_on between from_day and to_day
    and s.share_cents > s.paid_cents;
  if n > 0 then
    parts := parts || ((case when n = 1 then 'bill due: ' else n || ' bills due: ' end) || named);
  end if;

  -- Home jobs coming due, given to this person or to nobody
  select count(*), string_agg(t.title, ', ' order by t.next_due, t.title)
  into n, named
  from home_tasks t
  where t.household_id = hid and t.active and (t.assigned_to = pid or t.assigned_to is null)
    and t.next_due <= to_day;
  if n > 0 then
    parts := parts || ('home: ' || named);
  end if;

  -- Houseplant care given to this person (each routine's next date only)
  select count(*) into n
  from houseplant_care c
  join houseplants p on p.id = c.plant_id and p.status = 'growing'
  where c.household_id = hid and c.assigned_to = pid and c.active and c.next_due <= to_day;
  if n > 0 then
    parts := parts || (case when n = 1 then '1 houseplant job' else n || ' houseplant jobs' end);
  end if;

  if cardinality(parts) = 0 then return null; end if;
  named := array_to_string(parts, ' · ');
  return upper(left(named, 1)) || substr(left(named, 600), 2) || '.';
end;
$$;
revoke execute on function weekly_digest_text(uuid, uuid, date) from public, anon, authenticated;

-- ---------- Check queries (run after applying) ----------
-- select name, supply, refill_at, ends_on, active from medications where supply <= refill_at order by name;
-- select weekly_digest_text(hid, pid, current_date) from memberships where ends_on is null limit 5;
