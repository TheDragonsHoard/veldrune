-- =====================================================================
-- Veldrune: medication_day() also says what and whose
-- The overview's Today card needs today's doses with the medicine's name,
-- dose and person. Loading the whole Meds cache for that cost four requests
-- on every return to the overview, so the day's own call now carries them.
-- The privacy rule is unchanged: can_see_meds() still decides whose doses
-- come back. Run before the app that reads name, dose, person_id and
-- person_name from medication_day().
-- =====================================================================

drop function if exists medication_day(uuid, date);

create or replace function medication_day(hid uuid, day date)
returns table (
  medication_id uuid,
  due_at timestamptz,
  scheduled boolean,
  status text,
  logged_at timestamptz,
  logged_by uuid,
  name text,
  dose text,
  person_id uuid,
  person_name text
)
language sql stable security definer set search_path = public
as $$
  with tz as (select household_time_zone(hid) as zone),
  mine as (
    select m.*, p.display_name as person_name
      from medications m
      join people p on p.id = m.person_id
     where m.household_id = hid and is_active_member(hid) and can_see_meds(m.person_id)
  ),
  slots as (
    select m.id as medication_id, ((day + t) at time zone (select zone from tz)) as due_at
      from mine m cross join lateral unnest(m.times) t
     where m.active and m.starts_on <= day and (m.ends_on is null or m.ends_on >= day)
       and (m.days is null or extract(dow from day)::smallint = any(m.days))
  )
  select s.medication_id, s.due_at, true, d.status, d.logged_at, d.logged_by,
         m.name, m.dose, m.person_id, m.person_name
    from slots s
    join mine m on m.id = s.medication_id
    left join medication_doses d on d.medication_id = s.medication_id and d.due_at = s.due_at
  union all
  -- Doses logged that day that aren't on the schedule (as needed, or a schedule that changed)
  select d.medication_id, d.due_at, false, d.status, d.logged_at, d.logged_by,
         m.name, m.dose, m.person_id, m.person_name
    from medication_doses d join mine m on m.id = d.medication_id
   where (d.due_at at time zone (select zone from tz))::date = day
     and not exists (select 1 from slots s where s.medication_id = d.medication_id and s.due_at = d.due_at)
  order by 2
$$;
grant execute on function medication_day(uuid, date) to authenticated;

-- ---------- Check queries (run after applying) ----------
-- select medication_id, due_at, name, dose, person_name from medication_day(
--   (select household_id from memberships limit 1), current_date) limit 5;
