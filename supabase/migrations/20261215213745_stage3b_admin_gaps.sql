-- =====================================================================
-- Veldrune stage3b_admin_gaps (Dec 15, 2026)
--
-- The admin dashboard's gaps from the launch audit. Aggregates only:
-- nothing here reads a message, an event, a note, health data or a
-- nutrition log, and every group of households below the platform
-- minimum (analytics_min_households(), 10) is hidden.
--
--   1. household_activity_weeks: a household was active in a week.
--      Written by touch_last_active(); no person is stored. It drives
--      weekly active households and retention, which people.last_active
--      (one day per person, overwritten) could not.
--   2. screen_views: a counter per screen name and day, with no person,
--      household or account. record_screen_view() is the only writer.
--   3. Usage reads: feature use by week, screens, weekly activity,
--      retention by sign-up week.
--   4. Users: a paged list with the last active day and household count.
--   5. Households, search first: an aggregate summary, and named
--      households only for a search of at least 2 characters. The old
--      admin_households(), which listed every household with its own
--      record counts, is dropped.
--   6. Data: estimated rows and size per table, from Postgres statistics
--      (no count(*) over every table).
--   7. Errors: triage (status, priority, internal note) per group of
--      similar errors, and the scrubber also strips phone numbers.
--
-- Not applied by the assistant: run the dry run, then
-- `npx supabase db push --remote --yes` yourself.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Weekly household activity
-- ---------------------------------------------------------------------
create table if not exists household_activity_weeks (
    household_id uuid not null references households (id) on delete cascade,
    week_start date not null,
    primary key (household_id, week_start)
);
create index if not exists household_activity_weeks_week_idx on household_activity_weeks (week_start);
alter table household_activity_weeks enable row level security;
-- No policies: only the definer functions below read or write it.
revoke all on household_activity_weeks from anon, authenticated;

create or replace function touch_last_active()
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_person uuid := current_person_id();
begin
    if v_person is null then
        return;
    end if;

    update people
       set last_active = now()
     where id = v_person
       and (last_active is null or last_active < date_trunc('day', now()));

    -- The household, not the person: enough for weekly actives and retention.
    insert into household_activity_weeks (household_id, week_start)
    select distinct m.household_id, date_trunc('week', now())::date
      from memberships m
      join households h on h.id = m.household_id
     where m.person_id = v_person
       and m.starts_on <= current_date
       and (m.ends_on is null or m.ends_on >= current_date)
       and h.archived_at is null
    on conflict do nothing;
end;
$$;

revoke all on function touch_last_active() from public, anon;
grant execute on function touch_last_active() to authenticated;

-- This week, from what people.last_active already knows
insert into household_activity_weeks (household_id, week_start)
select distinct m.household_id, date_trunc('week', p.last_active)::date
  from people p
  join memberships m on m.person_id = p.id
 where p.last_active >= date_trunc('week', now())
   and m.starts_on <= current_date
   and (m.ends_on is null or m.ends_on >= current_date)
on conflict do nothing;

-- Two years is enough for any retention chart
select cron.schedule('household-activity-tidy', '40 4 * * *',
    $$delete from public.household_activity_weeks where week_start < current_date - interval '2 years'$$);

-- ---------------------------------------------------------------------
-- 2. Screen views: a name and a day, nothing about who
-- ---------------------------------------------------------------------
create table if not exists screen_views (
    screen text not null check (screen ~ '^/[a-z0-9/:_-]{0,79}$'),
    day date not null,
    views integer not null default 0 check (views >= 0),
    primary key (screen, day)
);
alter table screen_views enable row level security;
revoke all on screen_views from anon, authenticated;

create or replace function record_screen_view(p_screen text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v text := lower(left(btrim(coalesce(p_screen, '')), 120));
begin
    if auth.uid() is null then
        return;
    end if;
    -- The app sends a route pattern already; ids and numbers are stripped again
    v := regexp_replace(v, '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}', ':id', 'g');
    v := regexp_replace(v, '[0-9]+', ':n', 'g');
    v := left(v, 80);
    if v !~ '^/[a-z0-9/:_-]{0,79}$' then
        return;
    end if;
    -- At most 300 distinct screens a day, so nobody can fill the table
    if not exists (select 1 from screen_views where screen = v and day = current_date)
       and (select count(*) from screen_views where day = current_date) >= 300 then
        return;
    end if;

    insert into screen_views (screen, day, views)
    values (v, current_date, 1)
    on conflict (screen, day) do update set views = screen_views.views + 1;
end;
$$;

revoke all on function record_screen_view(text) from public, anon;
grant execute on function record_screen_view(text) to authenticated;

select cron.schedule('screen-views-tidy', '45 4 * * *',
    $$delete from public.screen_views where day < current_date - 400$$);

-- ---------------------------------------------------------------------
-- 3. Usage reads
-- ---------------------------------------------------------------------

-- The records each feature holds, as (feature, household, created_at). Internal:
-- only the admin functions below call it, as their owner.
create or replace function feature_activity_rows(p_since timestamptz)
returns table (feature text, label text, household_id uuid, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
    select 'shopping'::text, 'Shopping list items'::text, s.household_id, s.created_at from shopping_items s where s.created_at >= p_since
    union all select 'pantry', 'Pantry items', p.household_id, p.created_at from pantry_items p where p.created_at >= p_since
    union all select 'recipes', 'Recipes', r.household_id, r.created_at from recipes r where r.created_at >= p_since
    union all select 'meals', 'Planned meals', m.household_id, m.created_at from meal_plan m where m.created_at >= p_since
    union all select 'calendar', 'Calendar events', e.household_id, e.created_at from events e where e.created_at >= p_since
    union all select 'chores', 'Chores', c.household_id, c.created_at from chore_definitions c where c.created_at >= p_since
    union all select 'pets', 'Pets', p.household_id, p.created_at from pets p where p.created_at >= p_since
    union all select 'messages', 'Messages', c.household_id, m.created_at
                from messages m join conversations c on c.id = m.conversation_id where m.created_at >= p_since
    union all select 'lists', 'Shared lists', l.household_id, l.created_at from lists l where l.created_at >= p_since
    union all select 'houseplants', 'Houseplants', h.household_id, h.created_at from houseplants h where h.created_at >= p_since
    union all select 'garden', 'Garden plantings', g.household_id, g.created_at from garden_plantings g where g.created_at >= p_since
    union all select 'budget', 'Budget bills', b.household_id, b.created_at from budget_bills b where b.created_at >= p_since
$$;

revoke all on function feature_activity_rows(timestamptz) from public, anon, authenticated;

-- Records and households per feature per week; a feature-week under the minimum is left out.
create or replace function admin_feature_use_weekly(p_weeks integer default 12)
returns table (week_start date, feature text, label text, records bigint, households bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_weeks integer := greatest(1, least(coalesce(p_weeks, 12), 104));
    v_since timestamptz := date_trunc('week', now()) - make_interval(weeks => greatest(1, least(coalesce(p_weeks, 12), 104)) - 1);
    v_min integer := analytics_min_households();
begin
    if not is_platform_admin() then
        return;
    end if;

    return query
    select date_trunc('week', x.created_at)::date, x.feature, x.label,
           count(*)::bigint, count(distinct x.household_id)::bigint
      from feature_activity_rows(v_since) x
     group by 1, 2, 3
    having count(distinct x.household_id) >= v_min
     order by 1, 2;
end;
$$;

revoke all on function admin_feature_use_weekly(integer) from public, anon;
grant execute on function admin_feature_use_weekly(integer) to authenticated;

-- Views per screen. No person or household is stored, so there is no group to hide.
create or replace function admin_screen_views(p_days integer default 30)
returns table (screen text, views bigint, days_seen bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_since date := current_date - greatest(1, least(coalesce(p_days, 30), 400));
begin
    if not is_platform_admin() then
        return;
    end if;

    return query
    select s.screen, sum(s.views)::bigint, count(*)::bigint
      from screen_views s
     where s.day > v_since
     group by s.screen
     order by 2 desc, 1
     limit 100;
end;
$$;

revoke all on function admin_screen_views(integer) from public, anon;
grant execute on function admin_screen_views(integer) to authenticated;

-- Each week: households active, new households, and the running totals.
create or replace function admin_activity_weekly(p_weeks integer default 12)
returns table (
    week_start date,
    active_households bigint,
    new_households bigint,
    total_households bigint,
    total_users bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_weeks integer := greatest(1, least(coalesce(p_weeks, 12), 104));
begin
    if not is_platform_admin() then
        return;
    end if;

    return query
    with weeks as (
        select gs::date as w
          from generate_series(date_trunc('week', now()) - make_interval(weeks => v_weeks - 1),
                               date_trunc('week', now()), interval '1 week') gs
    )
    select wk.w,
           (select count(*) from household_activity_weeks a where a.week_start = wk.w),
           (select count(*) from households h
             where h.created_at >= wk.w and h.created_at < wk.w + 7),
           (select count(*) from households h where h.created_at < wk.w + 7),
           (select count(*) from auth.users u where u.created_at < wk.w + 7)
      from weeks wk
     order by wk.w;
end;
$$;

revoke all on function admin_activity_weekly(integer) from public, anon;
grant execute on function admin_activity_weekly(integer) to authenticated;

-- Of the households that started in a week, how many were active N weeks later.
-- A starting week with fewer households than the minimum is left out.
create or replace function admin_retention(p_weeks integer default 12)
returns table (cohort_week date, households bigint, week_offset integer, active bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_weeks integer := greatest(1, least(coalesce(p_weeks, 12), 52));
    v_min integer := analytics_min_households();
    v_now date := date_trunc('week', now())::date;
begin
    if not is_platform_admin() then
        return;
    end if;

    return query
    with cohorts as (
        select h.id, date_trunc('week', h.created_at)::date as cohort
          from households h
         where h.created_at >= v_now - (v_weeks - 1) * 7
    ), sizes as (
        select c.cohort, count(*)::bigint as n
          from cohorts c
         group by c.cohort
        having count(*) >= v_min
    )
    select s.cohort, s.n, k,
           (select count(distinct a.household_id)::bigint
              from household_activity_weeks a
              join cohorts c on c.id = a.household_id
             where c.cohort = s.cohort
               and a.week_start = s.cohort + k * 7)
      from sizes s
      cross join generate_series(0, v_weeks - 1) k
     where s.cohort + k * 7 <= v_now
     order by 1, 3;
end;
$$;

revoke all on function admin_retention(integer) from public, anon;
grant execute on function admin_retention(integer) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Users, paged, with the last active day
-- ---------------------------------------------------------------------
create or replace function admin_users_page(
    p_search text default null,
    p_status text default null,
    p_limit integer default 50,
    p_before timestamptz default null
)
returns table (
    user_id uuid,
    email text,
    display_name text,
    created_at timestamptz,
    last_sign_in_at timestamptz,
    last_active timestamptz,
    confirmed boolean,
    disabled boolean,
    household_count bigint,
    households jsonb
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
    if not is_platform_admin() then
        return;
    end if;

    return query
    select
        u.id,
        u.email::text,
        p.display_name,
        u.created_at,
        u.last_sign_in_at,
        p.last_active,
        u.email_confirmed_at is not null,
        (u.banned_until is not null and u.banned_until > now()),
        count(h.id)::bigint,
        coalesce(
            jsonb_agg(jsonb_build_object('id', h.id, 'name', h.name, 'role', r.name, 'person_id', p.id))
                filter (where h.id is not null),
            '[]'::jsonb
        )
    from auth.users u
    left join people p on p.user_id = u.id
    left join memberships m
           on m.person_id = p.id
          and m.starts_on <= current_date
          and (m.ends_on is null or m.ends_on >= current_date)
    left join households h on h.id = m.household_id and h.archived_at is null
    left join household_roles r on r.id = m.role_id
    where (v_q is null or u.email ilike '%' || v_q || '%' or p.display_name ilike '%' || v_q || '%')
      and (p_before is null or u.created_at < p_before)
      and (
            p_status is null
         or (p_status = 'disabled' and u.banned_until is not null and u.banned_until > now())
         or (p_status = 'active' and (u.banned_until is null or u.banned_until <= now()))
         or (p_status = 'unconfirmed' and u.email_confirmed_at is null)
         or (p_status = 'no_household'
             and not exists (
                 select 1 from people p2
                 join memberships m2 on m2.person_id = p2.id
                  and m2.starts_on <= current_date
                  and (m2.ends_on is null or m2.ends_on >= current_date)
                  where p2.user_id = u.id
             ))
      )
    group by u.id, p.id
    order by u.created_at desc
    limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

revoke all on function admin_users_page(text, text, integer, timestamptz) from public, anon;
grant execute on function admin_users_page(text, text, integer, timestamptz) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Households: the aggregate first, a named household only by search
-- ---------------------------------------------------------------------
drop function if exists admin_households(text, boolean);

-- Groups of households. A group under the minimum answers null ("fewer than 10").
create or replace function admin_household_summary()
returns table (grp text, label text, households bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_min integer := analytics_min_households();
begin
    if not is_platform_admin() then
        return;
    end if;

    return query
    with live as (
        select h.id, h.created_at,
               (select count(*) from memberships m
                 where m.household_id = h.id
                   and m.starts_on <= current_date
                   and (m.ends_on is null or m.ends_on >= current_date)) as people
          from households h
         where h.archived_at is null
    ), groups as (
        select 'size' as grp, 1 as ord, '1 person' as label, count(*) filter (where people <= 1) as n from live
        union all select 'size', 2, '2 people', count(*) filter (where people = 2) from live
        union all select 'size', 3, '3 or 4 people', count(*) filter (where people between 3 and 4) from live
        union all select 'size', 4, '5 or more people', count(*) filter (where people >= 5) from live
        union all select 'age', 5, 'Started in the last 30 days', count(*) filter (where created_at >= now() - interval '30 days') from live
        union all select 'age', 6, 'Started 30 to 180 days ago',
                         count(*) filter (where created_at < now() - interval '30 days' and created_at >= now() - interval '180 days') from live
        union all select 'age', 7, 'Started more than 180 days ago', count(*) filter (where created_at < now() - interval '180 days') from live
        union all select 'activity', 8, 'Active this week',
                         (select count(*) from household_activity_weeks a where a.week_start = date_trunc('week', now())::date)
        union all select 'activity', 9, 'Google Calendar connected',
                         (select count(distinct c.household_id) from calendar_connections c where c.household_id is not null)
        union all select 'status', 10, 'Archived', (select count(*) from households h where h.archived_at is not null)
    )
    select g.grp, g.label, case when g.n >= v_min then g.n else null end
      from groups g
     order by g.ord;
end;
$$;

revoke all on function admin_household_summary() from public, anon;
grant execute on function admin_household_summary() to authenticated;

-- A named household is listed only for a search of 2 characters or more, so
-- support can act on one household without the page listing everyone's.
create or replace function admin_household_search(
    p_search text,
    p_archived boolean default false,
    p_limit integer default 25,
    p_offset integer default 0
)
returns table (
    id uuid,
    name text,
    created_at timestamptz,
    archived_at timestamptz,
    host_name text,
    host_email text,
    members bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_q text := btrim(coalesce(p_search, ''));
begin
    if not is_platform_admin() or length(v_q) < 2 then
        return;
    end if;

    return query
    select
        h.id,
        h.name,
        h.created_at,
        h.archived_at,
        (select p.display_name
           from memberships m
           join household_roles r on r.id = m.role_id and r.system_key = 'host'
           join people p on p.id = m.person_id
          where m.household_id = h.id
            and m.starts_on <= current_date
            and (m.ends_on is null or m.ends_on >= current_date)
          limit 1),
        (select u.email::text
           from memberships m
           join household_roles r on r.id = m.role_id and r.system_key = 'host'
           join people p on p.id = m.person_id
           join auth.users u on u.id = p.user_id
          where m.household_id = h.id
            and m.starts_on <= current_date
            and (m.ends_on is null or m.ends_on >= current_date)
          limit 1),
        (select count(*)
           from memberships m
          where m.household_id = h.id
            and m.starts_on <= current_date
            and (m.ends_on is null or m.ends_on >= current_date))
    from households h
    where (h.name ilike '%' || v_q || '%'
           or h.id::text = v_q
           or exists (select 1 from memberships m
                        join people p on p.id = m.person_id
                        join household_roles r on r.id = m.role_id and r.system_key = 'host'
                        join auth.users u on u.id = p.user_id
                       where m.household_id = h.id and u.email ilike '%' || v_q || '%'))
      and (p_archived or h.archived_at is null)
    order by h.name, h.id
    limit least(greatest(coalesce(p_limit, 25), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

revoke all on function admin_household_search(text, boolean, integer, integer) from public, anon;
grant execute on function admin_household_search(text, boolean, integer, integer) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Data: estimated rows and size per table
-- ---------------------------------------------------------------------
create or replace function admin_table_sizes()
returns table (table_name text, estimated_rows bigint, total_bytes bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not is_platform_admin() then
        return;
    end if;

    return query
    select c.relname::text,
           greatest(c.reltuples, 0)::bigint,
           pg_total_relation_size(c.oid)::bigint
      from pg_class c
     where c.relnamespace = 'public'::regnamespace
       and c.relkind in ('r', 'p')
     order by pg_total_relation_size(c.oid) desc, c.relname;
end;
$$;

revoke all on function admin_table_sizes() from public, anon;
grant execute on function admin_table_sizes() to authenticated;

-- ---------------------------------------------------------------------
-- 7. Errors: phone numbers scrubbed, and triage per group of similar errors
-- ---------------------------------------------------------------------
create or replace function scrub_error_text(input text, max_length integer)
returns text
language sql
immutable
set search_path = public
as $$
  select left(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(
              regexp_replace(coalesce(input, ''),
                '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '<email>', 'g'),
              '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', '<id>', 'g'),
            '\?[^\s)''"]*', '', 'g'),
          '[A-Za-z0-9_-]{32,}', '<token>', 'g'),
        -- 615-555-1234, (615) 555 1234, +1 615.555.1234
        '(\+?[0-9]{1,3}[ .-])?\(?[0-9]{3}\)?[ .-]?[0-9]{3}[ .-][0-9]{4}', '<phone>', 'g'),
      '\d{5,}', '<number>', 'g'),
    max_length)
$$;

revoke all on function scrub_error_text(text, integer) from public, anon, authenticated;

-- Errors that differ only in numbers or quoted values share a group.
create or replace function error_group_key(p_source text, p_kind text, p_message text)
returns text
language sql
immutable
set search_path = public
as $$
    select md5(coalesce(p_source, '') || '|' || coalesce(p_kind, '') || '|' ||
               regexp_replace(
                 regexp_replace(
                   regexp_replace(lower(coalesce(p_message, '')), '"[^"]*"', '<q>', 'g'),
                   '''[^'']*''', '<q>', 'g'),
                 '[0-9]+', '#', 'g'))
$$;

revoke all on function error_group_key(text, text, text) from public, anon, authenticated;

-- Triage is audited against the error group, a new kind of audit target
alter table admin_audit_log drop constraint if exists admin_audit_log_target_kind_check;
alter table admin_audit_log
    add constraint admin_audit_log_target_kind_check
    check (target_kind in ('user', 'household', 'issue', 'integration', 'support', 'prices', 'error'));

create table if not exists app_error_triage (
    group_key text primary key,
    status text not null default 'new' check (status in ('new', 'investigating', 'fixed', 'wont_fix')),
    priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
    note text check (note is null or length(note) <= 2000),
    updated_at timestamptz not null default now(),
    updated_by uuid references auth.users (id) on delete set null
);
alter table app_error_triage enable row level security;
revoke all on app_error_triage from anon, authenticated;

create or replace function admin_errors(
    p_status text default null,
    p_search text default null,
    p_limit integer default 50
)
returns table (
    group_key text,
    source text,
    kind text,
    function_name text,
    page text,
    message text,
    occurrences bigint,
    variants bigint,
    first_seen timestamptz,
    last_seen timestamptz,
    status text,
    priority text,
    note text,
    triaged_at timestamptz,
    seen_again boolean
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
    if not is_platform_admin() then
        return;
    end if;

    return query
    with grouped as (
        select error_group_key(e.source, e.kind, e.message) as gk,
               e.source, e.kind,
               (array_agg(e.function_name order by e.last_seen desc))[1] as fn,
               (array_agg(e.page order by e.last_seen desc))[1] as pg,
               (array_agg(e.message order by e.last_seen desc))[1] as msg,
               sum(e.count)::bigint as n,
               count(*)::bigint as v,
               min(e.first_seen) as fs,
               max(e.last_seen) as ls
          from app_errors e
         group by 1, 2, 3
    )
    select g.gk, g.source, g.kind, g.fn, g.pg, g.msg, g.n, g.v, g.fs, g.ls,
           coalesce(t.status, 'new'), coalesce(t.priority, 'normal'), t.note, t.updated_at,
           coalesce(t.status in ('fixed', 'wont_fix') and g.ls > t.updated_at, false)
      from grouped g
      left join app_error_triage t on t.group_key = g.gk
     where (p_status is null or coalesce(t.status, 'new') = p_status)
       and (v_q is null or g.msg ilike '%' || v_q || '%' or g.pg ilike '%' || v_q || '%' or g.fn ilike '%' || v_q || '%')
     order by case coalesce(t.priority, 'normal') when 'urgent' then 0 when 'high' then 1 when 'normal' then 2 else 3 end,
              g.ls desc
     limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

revoke all on function admin_errors(text, text, integer) from public, anon;
grant execute on function admin_errors(text, text, integer) to authenticated;

create or replace function admin_error_triage(
    p_group text,
    p_status text,
    p_priority text,
    p_note text,
    p_reason text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_note text := nullif(left(btrim(coalesce(p_note, '')), 2000), '');
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if p_status not in ('new', 'investigating', 'fixed', 'wont_fix') then
        raise exception 'Choose new, investigating, fixed or won''t fix.' using errcode = '22023';
    end if;
    if p_priority not in ('low', 'normal', 'high', 'urgent') then
        raise exception 'Choose low, normal, high or urgent.' using errcode = '22023';
    end if;
    if not exists (select 1 from app_errors e where error_group_key(e.source, e.kind, e.message) = p_group) then
        raise exception 'That error is no longer in the log.' using errcode = 'P0002';
    end if;

    perform admin_log('error.triage', 'error', p_group, p_reason,
                      jsonb_build_object('status', p_status, 'priority', p_priority));

    insert into app_error_triage (group_key, status, priority, note, updated_at, updated_by)
    values (p_group, p_status, p_priority, v_note, now(), auth.uid())
    on conflict (group_key) do update
        set status = excluded.status,
            priority = excluded.priority,
            note = excluded.note,
            updated_at = now(),
            updated_by = auth.uid();
end;
$$;

revoke all on function admin_error_triage(text, text, text, text, text) from public, anon;
grant execute on function admin_error_triage(text, text, text, text, text) to authenticated;

-- Triage for a group whose errors all aged out of the log is dropped with them
select cron.schedule('app-error-triage-tidy', '35 4 * * *',
    $$delete from public.app_error_triage t
       where not exists (select 1 from public.app_errors e
                          where public.error_group_key(e.source, e.kind, e.message) = t.group_key)
         and t.updated_at < now() - interval '90 days'$$);

-- ---------- Check queries (run after applying) ----------
-- select relrowsecurity from pg_class where relname in ('household_activity_weeks', 'screen_views', 'app_error_triage');  -- all true
-- select column_name from information_schema.columns where table_name = 'screen_views';           -- screen, day, views only
-- select has_function_privilege('anon', 'record_screen_view(text)', 'execute');                     -- false
-- select has_function_privilege('authenticated', 'feature_activity_rows(timestamptz)', 'execute');  -- false
-- select scrub_error_text('call 615-555-1234 or a@b.com', 200);                                   -- 'call <phone> or <email>'
-- select to_regprocedure('admin_households(text, boolean)');                                     -- null (dropped)
-- select jobname from cron.job where jobname in ('household-activity-tidy', 'screen-views-tidy', 'app-error-triage-tidy');
