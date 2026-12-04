-- Your profile and weather where you are; weather warnings for houseplants (Dec 4, 2026).
--
-- person_weather: where each signed-in person's weather comes from. 'household'
--   (the default, the household's garden ZIP), 'zip' (their own ZIP, kept with
--   its coordinates) or 'device' (the phone or computer's own location, asked
--   for in the browser each time and never stored). Keyed by the sign-in, so
--   closing an account removes it with the sign-in. Only its person reads or
--   writes it.
-- export_my_data(): now includes it (the earlier function is kept as
--   export_my_data_base, internal).
-- Houseplant weather warnings: garden-check also sends 'garden_plant' (a hard
--   freeze, the first cool night of autumn for plants summering outside, a
--   heat wave), once each, under the Garden switch for phones.

create table if not exists person_weather (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  mode       text not null default 'household' check (mode in ('household', 'zip', 'device')),
  zip        text check (zip is null or zip ~ '^\d{5}$'),
  lat        numeric(8, 5) check (lat is null or lat between -90 and 90),
  lon        numeric(8, 5) check (lon is null or lon between -180 and 180),
  updated_at timestamptz not null default now(),
  check (mode <> 'zip' or (zip is not null and lat is not null and lon is not null))
);
alter table person_weather enable row level security;

drop policy if exists person_weather_own on person_weather;
create policy person_weather_own on person_weather for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------- Download my data: add the weather setting ----------
do $$
begin
  if not exists (select 1 from pg_proc where proname = 'export_my_data_base') then
    alter function export_my_data() rename to export_my_data_base;
  end if;
end $$;
revoke all on function export_my_data_base() from public, anon, authenticated;

create or replace function export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return export_my_data_base() || jsonb_build_object(
    'weather_location', (select jsonb_build_object('mode', w.mode, 'zip', w.zip, 'lat', w.lat, 'lon', w.lon, 'updated_at', w.updated_at)
                         from person_weather w where w.user_id = auth.uid())
  );
end;
$$;
revoke all on function export_my_data() from public, anon;
grant execute on function export_my_data() to authenticated;

-- ---------- Houseplant weather warnings ----------
alter table garden_alerts drop constraint if exists garden_alerts_kind_check;
alter table garden_alerts add constraint garden_alerts_kind_check check (kind in ('frost', 'task', 'plant'));

create or replace function notify_garden(household_id_input uuid, kind_input text, alert_key_input text, title_input text, body_input text)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  person uuid;
  sent integer := 0;
begin
  if kind_input not in ('frost', 'task', 'plant') then
    raise exception 'Unknown garden alert.';
  end if;
  -- Each frost night, job and plant warning is announced once
  insert into garden_alerts (household_id, kind, alert_key) values (household_id_input, kind_input, alert_key_input)
  on conflict do nothing;
  if not found then
    return 0;
  end if;

  for person in
    select m.person_id from memberships m join people p on p.id = m.person_id
    where m.household_id = household_id_input and p.user_id is not null
      and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
  loop
    insert into notifications (person_id, household_id, kind, title, body)
    values (person, household_id_input, 'garden_' || kind_input, left(title_input, 120), left(body_input, 300));
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;
revoke execute on function notify_garden(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function notify_garden(uuid, text, text, text, text) to service_role;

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
    when n.kind in ('garden_frost', 'garden_task', 'garden_plant', 'plant_care') then 'garden'
    when n.kind in ('med_due', 'med_missed', 'med_refill') then 'meds'
    when n.kind = 'weekly_digest' then 'digest'
    else 'other'
  end
$$;
revoke execute on function push_category(notifications) from public, anon, authenticated;

-- ---------- Check queries (run after applying) ----------
-- select relrowsecurity from pg_class where relname = 'person_weather';
-- select policyname from pg_policies where tablename = 'person_weather';
-- select has_function_privilege('authenticated', 'export_my_data_base()', 'execute');  -- false
-- select has_function_privilege('authenticated', 'export_my_data()', 'execute');       -- true
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'garden_alerts_kind_check';
