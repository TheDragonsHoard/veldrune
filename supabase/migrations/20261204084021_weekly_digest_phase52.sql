-- Weekly digest (Dec 4, 2026): on Sunday morning, in the household's own time zone, each
-- person with a login gets one notification summing up the week ahead, Sunday to Saturday:
-- their chores, the calendar, dinners planned, bills they still owe, home jobs and
-- houseplant care. Nothing is sent when the week is empty. It has its own phone switch
-- ('digest'); the bell always shows it, and it opens the household's overview.

-- Once per person, household and week
create table if not exists weekly_digests (
  person_id    uuid not null references people(id) on delete cascade,
  household_id uuid not null references households(id) on delete cascade,
  week_start   date not null,
  sent_at      timestamptz not null default now(),
  primary key (person_id, household_id, week_start)
);
alter table weekly_digests enable row level security;
-- No policies: only the functions below read or write it.

-- The summary text for one person in one household, for the 7 days from from_day.
-- Internal: the job calls it; it is not callable by the app.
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

  -- The calendar: household events and this person's own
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
      and (case when ev.all_day then (ev.starts_at at time zone 'UTC')::date
                else (ev.starts_at at time zone tz)::date end) between from_day and to_day
  ) e;
  if n > 0 then
    parts := parts || ((case when n = 1 then '1 event: ' else n || ' events: ' end)
                       || named || (case when n > 3 then ', and more' else '' end));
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

-- Runs hourly on Sundays and Mondays (UTC); sends once it's Sunday 8 a.m. or later where the
-- household is, so every time zone gets it on its own Sunday morning.
create or replace function send_weekly_digests()
returns void
language plpgsql security definer set search_path = public
as $$
declare
  r record;
  body text;
begin
  for r in
    select m.household_id, m.person_id, h.name as household_name,
           (now() at time zone household_time_zone(m.household_id)) as local_now
    from memberships m
    join people pe on pe.id = m.person_id and pe.user_id is not null
    join households h on h.id = m.household_id
    where m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
  loop
    continue when extract(dow from r.local_now) <> 0 or extract(hour from r.local_now) < 8;
    continue when exists (
      select 1 from weekly_digests w
      where w.person_id = r.person_id and w.household_id = r.household_id and w.week_start = r.local_now::date);
    insert into weekly_digests (person_id, household_id, week_start)
    values (r.person_id, r.household_id, r.local_now::date)
    on conflict do nothing;
    body := weekly_digest_text(r.household_id, r.person_id, r.local_now::date);
    if body is not null then
      insert into notifications (person_id, household_id, kind, title, body)
      values (r.person_id, r.household_id, 'weekly_digest', 'Your week ahead in ' || r.household_name, body);
    end if;
  end loop;
  delete from weekly_digests where week_start < current_date - 56;
end;
$$;
revoke execute on function send_weekly_digests() from public, anon, authenticated;

select cron.schedule('weekly-digest', '0 * * * 0,1', 'select send_weekly_digests()');

-- ---------- Phones: the digest has its own switch ----------
alter table push_preferences drop constraint if exists push_preferences_muted_check;
alter table push_preferences add constraint push_preferences_muted_check
  check (muted <@ array['message_direct', 'message_household', 'recipe_comment', 'chores', 'budget_due', 'chores_done', 'deals', 'garden', 'meds', 'digest', 'other']::text[]);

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
    else 'other'
  end
$$;
revoke execute on function push_category(notifications) from public, anon, authenticated;

-- ---------- Check queries (run after applying) ----------
-- select relname, relrowsecurity from pg_class where relname = 'weekly_digests';
-- select jobname, schedule from cron.job where jobname = 'weekly-digest';
-- select h.name, pe.display_name, weekly_digest_text(m.household_id, m.person_id, current_date)
--   from memberships m join people pe on pe.id = m.person_id join households h on h.id = m.household_id
--   where pe.user_id is not null and m.ends_on is null;
