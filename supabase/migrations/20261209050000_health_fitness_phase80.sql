-- =====================================================================
-- health_fitness_phase80: goals, routines and workouts
-- Dec 8, 2026, part 3 of the Health fitness and nutrition build.
--
-- Three kinds of thing live here, with three different audiences:
--
--   * health_goals are a person's own. They stay theirs unless that person
--     turns on "share my goals" in health_settings (share_goals), and then only
--     the Host of their household reads them. Nobody else, ever.
--   * household_goals are the one goal a household does together. The Host
--     writes it (manage_household); every member reads it and opts in for
--     themselves (household_goal_members). Joining is public to the household,
--     which is what a group goal is; the goals themselves still aren't.
--   * workout_routines, their items, workout_sessions and workout_sets belong
--     to one person and are readable by no one else. Not a caregiver, not a
--     manager, not the Host: training is as private as food.
--
-- A Host's view of the household is **counts only**, through
-- health_household_summary(): how many people have goals, how many sessions
-- this week, how many joined. No weights, no goal titles, no exercises.
--
-- Run before the app that reads these tables. Then regenerate the types.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. One person's goals
-- ---------------------------------------------------------------------
create table if not exists health_goals (
  id            uuid primary key default gen_random_uuid(),
  person_id     uuid not null references people (id) on delete cascade,
  kind          text not null default 'other'
                check (kind in ('weight', 'waist', 'strength', 'cardio', 'nutrition', 'habit', 'other')),
  title         text not null check (char_length(title) between 1 and 120),
  start_value   numeric,
  current_value numeric,
  target_value  numeric,
  target_unit   text check (target_unit is null or char_length(target_unit) <= 20),
  target_date   date,
  notes         text check (notes is null or char_length(notes) <= 1000),
  status        text not null default 'active' check (status in ('active', 'done', 'paused')),
  completed_at  timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create index if not exists health_goals_person_idx on health_goals (person_id, status);

/** Whether the viewer may read this person's goals: them, or the Host once shared. */
create or replace function can_see_health_goals(pid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select pid = current_person_id()
      or exists (
        select 1
          from health_settings s
          join memberships mine
            on mine.person_id = current_person_id()
           and mine.starts_on <= current_date
           and (mine.ends_on is null or mine.ends_on >= current_date)
          join memberships theirs
            on theirs.person_id = pid
           and theirs.household_id = mine.household_id
           and theirs.starts_on <= current_date
           and (theirs.ends_on is null or theirs.ends_on >= current_date)
         where s.person_id = pid
           and s.share_goals
           and has_permission(mine.household_id, 'manage_household')
      )
$$;

revoke all on function can_see_health_goals(uuid) from public, anon;
grant execute on function can_see_health_goals(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2. The one goal a household does together
-- ---------------------------------------------------------------------
create table if not exists household_goals (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households (id) on delete cascade,
  title        text not null check (char_length(title) between 1 and 120),
  description  text check (description is null or char_length(description) <= 1000),
  target_date  date,
  created_by   uuid references people (id) on delete set null,
  archived_at  timestamptz,
  created_at   timestamptz not null default now()
);

create index if not exists household_goals_household_idx
  on household_goals (household_id, archived_at);

create table if not exists household_goal_members (
  goal_id   uuid not null references household_goals (id) on delete cascade,
  person_id uuid not null references people (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (goal_id, person_id)
);

-- ---------------------------------------------------------------------
-- 3. Routines and the workouts actually done
-- ---------------------------------------------------------------------
create table if not exists workout_routines (
  id            uuid primary key default gen_random_uuid(),
  person_id     uuid not null references people (id) on delete cascade,
  name          text not null check (char_length(name) between 1 and 120),
  goal_kind     text not null default 'custom'
                check (goal_kind in ('build_strength', 'lose_weight', 'improve_endurance', 'stay_active', 'custom')),
  days_per_week integer not null default 3 check (days_per_week between 1 and 7),
  minutes       integer not null default 45 check (minutes between 10 and 180),
  experience    text check (experience is null or experience in ('beginner', 'intermediate', 'advanced')),
  equipment     text[] not null default '{}',
  -- GymFit's terms allow exercise ids and names to be saved; the plan came from
  -- Veldrune's own _shared/workoutPlan.ts, so the routine is ours to keep
  source        text not null default 'manual' check (source in ('gymfit', 'manual')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists workout_routine_items (
  id             uuid primary key default gen_random_uuid(),
  routine_id     uuid not null references workout_routines (id) on delete cascade,
  day_index      integer not null default 0 check (day_index between 0 and 6),
  position       integer not null default 0 check (position between 0 and 30),
  exercise_id    text check (exercise_id is null or char_length(exercise_id) <= 120),
  exercise_name  text not null check (char_length(exercise_name) between 1 and 160),
  sets           integer check (sets is null or (sets between 1 and 20)),
  reps           integer check (reps is null or (reps between 1 and 100)),
  rest_seconds   integer check (rest_seconds is null or (rest_seconds between 0 and 900)),
  minutes        integer check (minutes is null or (minutes between 1 and 180)),
  notes          text check (notes is null or char_length(notes) <= 500)
);

create index if not exists workout_routine_items_routine_idx
  on workout_routine_items (routine_id, day_index, position);

create table if not exists workout_sessions (
  id          uuid primary key default gen_random_uuid(),
  person_id   uuid not null references people (id) on delete cascade,
  day         date not null,
  name        text not null check (char_length(name) between 1 and 120),
  minutes     integer check (minutes is null or (minutes between 1 and 600)),
  felt        text check (felt is null or felt in ('easy', 'good', 'hard', 'too_hard')),
  notes       text check (notes is null or char_length(notes) <= 2000),
  routine_id  uuid references workout_routines (id) on delete set null,
  created_at  timestamptz not null default now()
);

create index if not exists workout_sessions_person_day_idx
  on workout_sessions (person_id, day desc);

create table if not exists workout_sets (
  id              uuid primary key default gen_random_uuid(),
  session_id      uuid not null references workout_sessions (id) on delete cascade,
  position        integer not null default 0 check (position between 0 and 30),
  exercise_id     text check (exercise_id is null or char_length(exercise_id) <= 120),
  exercise_name   text not null check (char_length(exercise_name) between 1 and 160),
  sets            integer check (sets is null or (sets between 1 and 30)),
  reps            integer check (reps is null or (reps between 1 and 200)),
  weight_kg       numeric check (weight_kg is null or (weight_kg >= 0 and weight_kg <= 1000)),
  duration_seconds integer check (duration_seconds is null or (duration_seconds between 1 and 36000)),
  distance_m      numeric check (distance_m is null or (distance_m >= 0 and distance_m <= 1000000))
);

create index if not exists workout_sets_session_idx on workout_sets (session_id, position);

/** Whether the viewer owns this routine (its items' policy). */
create or replace function owns_workout_routine(rid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from workout_routines r
     where r.id = rid and r.person_id = current_person_id()
  )
$$;

/** Whether the viewer owns this session (its sets' policy). */
create or replace function owns_workout_session(sid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from workout_sessions s
     where s.id = sid and s.person_id = current_person_id()
  )
$$;

revoke all on function owns_workout_routine(uuid) from public, anon;
revoke all on function owns_workout_session(uuid) from public, anon;
grant execute on function owns_workout_routine(uuid) to authenticated;
grant execute on function owns_workout_session(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Row-level security
-- ---------------------------------------------------------------------
alter table health_goals enable row level security;
alter table household_goals enable row level security;
alter table household_goal_members enable row level security;
alter table workout_routines enable row level security;
alter table workout_routine_items enable row level security;
alter table workout_sessions enable row level security;
alter table workout_sets enable row level security;

create policy health_goals_read on health_goals
  for select using (can_see_health_goals(person_id));
create policy health_goals_write on health_goals
  for insert with check (person_id = current_person_id());
create policy health_goals_update on health_goals
  for update using (person_id = current_person_id())
  with check (person_id = current_person_id());
create policy health_goals_delete on health_goals
  for delete using (person_id = current_person_id());

create policy household_goals_read on household_goals
  for select using (is_active_member(household_id));
create policy household_goals_insert on household_goals
  for insert with check (has_permission(household_id, 'manage_household'));
create policy household_goals_update on household_goals
  for update using (has_permission(household_id, 'manage_household'))
  with check (has_permission(household_id, 'manage_household'));
create policy household_goals_delete on household_goals
  for delete using (has_permission(household_id, 'manage_household'));

create policy household_goal_members_read on household_goal_members
  for select using (exists (
    select 1 from household_goals g
     where g.id = household_goal_members.goal_id and is_active_member(g.household_id)
  ));
-- Joining is the person's own act, and only in a household they belong to
create policy household_goal_members_join on household_goal_members
  for insert with check (
    person_id = current_person_id()
    and exists (
      select 1 from household_goals g
       where g.id = household_goal_members.goal_id and is_active_member(g.household_id)
    )
  );
create policy household_goal_members_leave on household_goal_members
  for delete using (person_id = current_person_id());

create policy workout_routines_own on workout_routines
  for all using (person_id = current_person_id())
  with check (person_id = current_person_id());

create policy workout_routine_items_own on workout_routine_items
  for all using (owns_workout_routine(routine_id))
  with check (owns_workout_routine(routine_id));

create policy workout_sessions_own on workout_sessions
  for all using (person_id = current_person_id())
  with check (person_id = current_person_id());

create policy workout_sets_own on workout_sets
  for all using (owns_workout_session(session_id))
  with check (owns_workout_session(session_id));

-- ---------------------------------------------------------------------
-- 5. What a Host may know about the household: counts, and only counts
-- ---------------------------------------------------------------------
create or replace function health_household_summary(hid uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  out jsonb;
begin
  if not has_permission(hid, 'manage_household') then
    raise exception 'Only the Host can see the household''s fitness summary.';
  end if;

  select jsonb_build_object(
    'people', (
      select count(*) from memberships m
       where m.household_id = hid
         and m.starts_on <= current_date
         and (m.ends_on is null or m.ends_on >= current_date)
    ),
    'with_goals', (
      select count(*) from health_goals g
        join memberships m on m.person_id = g.person_id and m.household_id = hid
       where g.status = 'active'
    ),
    'sessions_this_week', (
      select count(*) from workout_sessions s
        join memberships m on m.person_id = s.person_id and m.household_id = hid
       where s.day >= current_date - (extract(dow from current_date))::int
    ),
    'household_goals', (
      select count(*) from household_goals hg
       where hg.household_id = hid and hg.archived_at is null
    )
  ) into out;

  return out;
end
$$;

revoke all on function health_household_summary(uuid) from public, anon;
grant execute on function health_household_summary(uuid) to authenticated;

comment on function health_household_summary(uuid) is
  'Counts only, for the Host: people, people with goals, sessions this week, household goals. No titles, weights or exercises (health_fitness_phase80).';

-- ---------------------------------------------------------------------
-- 6. Grants: signed-in people only
-- ---------------------------------------------------------------------
revoke all on table health_goals from public, anon;
revoke all on table household_goals from public, anon;
revoke all on table household_goal_members from public, anon;
revoke all on table workout_routines from public, anon;
revoke all on table workout_routine_items from public, anon;
revoke all on table workout_sessions from public, anon;
revoke all on table workout_sets from public, anon;

grant select, insert, update, delete on table health_goals to authenticated;
grant select, insert, update, delete on table household_goals to authenticated;
grant select, insert, delete on table household_goal_members to authenticated;
grant select, insert, update, delete on table workout_routines to authenticated;
grant select, insert, update, delete on table workout_routine_items to authenticated;
grant select, insert, update, delete on table workout_sessions to authenticated;
grant select, insert, update, delete on table workout_sets to authenticated;

-- ---------------------------------------------------------------------
-- Checks to run after applying
-- ---------------------------------------------------------------------
--   select relname, relrowsecurity from pg_class
--    where relname in ('health_goals', 'household_goals', 'household_goal_members',
--                      'workout_routines', 'workout_routine_items',
--                      'workout_sessions', 'workout_sets');
--     -- all seven true
--   select tablename, policyname from pg_policies
--    where tablename like 'workout_%' or tablename like 'health_goals'
--       or tablename like 'household_goal%';
--   select has_table_privilege('anon', 'workout_sessions', 'select') as signed_out_reads;
--     -- false
--   select has_function_privilege('anon', 'health_household_summary(uuid)', 'execute');
--     -- false
