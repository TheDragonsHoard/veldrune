-- =====================================================================
-- Veldrune admin_analytics_phase11: the dashboard's aggregates.
--
-- Four read functions, each security definer, each answering only to a
-- platform admin and returning counts, never content:
--   admin_growth(days)       accounts and households over time, and the
--                            accounts active in each bucket
--   admin_feature_use(days)  records and households per feature
--   admin_issue_trends(days) support reports per bucket, category and status
--   admin_data_used()        a row count per table
--   admin_database_size()    the project's database size in bytes
--
-- Activity: people.last_active, written at most once a day by
-- touch_last_active(), which the app calls when a signed-in person opens it.
-- It is a timestamp on their own row and nothing else; it is what "weekly
-- active" counts.
--
-- Issues gain a category so support can be read by kind as well as status;
-- every existing report is 'other', and the report form picks one later.
-- =====================================================================

-- ---------------------------------------------------------------------------
-- 1. Activity
-- ---------------------------------------------------------------------------
alter table people add column if not exists last_active timestamptz;

create index if not exists people_last_active_idx on people (last_active);

create or replace function touch_last_active()
returns void
language sql
security definer
set search_path = public
as $$
    update people
       set last_active = now()
     where id = current_person_id()
       and (last_active is null or last_active < date_trunc('day', now()));
$$;

revoke all on function touch_last_active() from public, anon;
grant execute on function touch_last_active() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. A category on a support report
-- ---------------------------------------------------------------------------
alter table issues add column if not exists category text not null default 'other';

do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'issues_category_check') then
        alter table issues add constraint issues_category_check
            check (category in ('bug', 'account', 'calendar', 'billing', 'data', 'other'));
    end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Growth: cumulative accounts and households, new households, active people
--    Daily for a window of 31 days or less, weekly otherwise (and for all time).
--    Buckets are UTC days and weeks, since this is about the service, not a
--    household's time zone.
-- ---------------------------------------------------------------------------
create or replace function admin_growth(p_days integer default null)
returns table (
    bucket_start date,
    new_users bigint,
    total_users bigint,
    new_households bigint,
    total_households bigint,
    active_users bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_days integer := case when p_days is null or p_days < 1 then null else least(p_days, 3650) end;
    v_step text := case when v_days is not null and v_days <= 31 then 'day' else 'week' end;
    v_since timestamptz;
    v_first date;
begin
    if not is_platform_admin() then
        return;
    end if;

    if v_days is not null then
        v_since := now() - make_interval(days => v_days);
    else
        select least(
                 coalesce((select min(created_at)::date from auth.users), current_date),
                 coalesce((select min(created_at)::date from households), current_date),
                 coalesce((select min(last_active)::date from people), current_date)
               )
          into v_first;
        v_since := v_first::timestamptz;
    end if;

    return query
    with buckets as (
        select gs::date as start_at
        from generate_series(
                 date_trunc(v_step, v_since),
                 date_trunc(v_step, now()),
                 ('1 ' || v_step)::interval
             ) as gs
    ), measured as (
        select b.start_at,
               (b.start_at + ('1 ' || v_step)::interval) as end_at
        from buckets b
    )
    select m.start_at,
           (select count(*) from auth.users u
             where u.created_at >= m.start_at and u.created_at < m.end_at),
           (select count(*) from auth.users u where u.created_at < m.end_at),
           (select count(*) from households h
             where h.created_at >= m.start_at and h.created_at < m.end_at),
           (select count(*) from households h where h.created_at < m.end_at),
           (select count(*) from people p
             where p.last_active >= m.start_at and p.last_active < m.end_at)
      from measured m
     order by m.start_at;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Feature use: how much each part of the app holds, and how many
--    households use it. Counts only; a message's text is never read.
-- ---------------------------------------------------------------------------
create or replace function admin_feature_use(p_days integer default null)
returns table (
    feature text,
    label text,
    records bigint,
    households bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_days integer := case when p_days is null or p_days < 1 then null else least(p_days, 3650) end;
    v_since timestamptz := case when p_days is null or p_days < 1 then null
                                else now() - make_interval(days => least(p_days, 3650)) end;
begin
    if not is_platform_admin() then
        return;
    end if;

    return query
    select x.feature, x.label, count(*)::bigint, count(distinct x.household_id)::bigint
      from (
            select 'shopping'::text as feature, 'Shopping list items'::text as label,
                   s.household_id, s.created_at
              from shopping_items s
             where v_since is null or s.created_at >= v_since
            union all
            select 'pantry', 'Pantry items', p.household_id, p.created_at
              from pantry_items p
             where v_since is null or p.created_at >= v_since
            union all
            select 'recipes', 'Recipes', r.household_id, r.created_at
              from recipes r
             where v_since is null or r.created_at >= v_since
            union all
            select 'meals', 'Planned meals', m.household_id, m.created_at
              from meal_plan m
             where v_since is null or m.created_at >= v_since
            union all
            select 'calendar', 'Calendar events', e.household_id, e.created_at
              from events e
             where v_since is null or e.created_at >= v_since
            union all
            select 'chores', 'Chores', c.household_id, c.created_at
              from chore_definitions c
             where v_since is null or c.created_at >= v_since
            union all
            select 'pets', 'Pets', p.household_id, p.created_at
              from pets p
             where v_since is null or p.created_at >= v_since
            union all
            select 'messages', 'Messages', c.household_id, m.created_at
              from messages m
              join conversations c on c.id = m.conversation_id
             where v_since is null or m.created_at >= v_since
            union all
            select 'lists', 'Shared lists', l.household_id, l.created_at
              from lists l
             where v_since is null or l.created_at >= v_since
            union all
            select 'houseplants', 'Houseplants', h.household_id, h.created_at
              from houseplants h
             where v_since is null or h.created_at >= v_since
            union all
            select 'garden', 'Garden plantings', g.household_id, g.created_at
              from garden_plantings g
             where v_since is null or g.created_at >= v_since
            union all
            select 'budget', 'Budget bills', b.household_id, b.created_at
              from budget_bills b
             where v_since is null or b.created_at >= v_since
           ) x
     group by x.feature, x.label
     order by count(*) desc;
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Support over time, split by category and status
-- ---------------------------------------------------------------------------
create or replace function admin_issue_trends(p_days integer default null)
returns table (
    bucket_start date,
    category text,
    status text,
    issues bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_days integer := case when p_days is null or p_days < 1 then null else least(p_days, 3650) end;
    v_step text := case when v_days is not null and v_days <= 31 then 'day' else 'week' end;
    v_since timestamptz;
    v_first date;
begin
    if not is_platform_admin() then
        return;
    end if;

    if v_days is not null then
        v_since := now() - make_interval(days => v_days);
    else
        select coalesce(min(created_at)::date, current_date) into v_first from issues;
        v_since := v_first::timestamptz;
    end if;

    return query
    select i.created_at::date as bucket_start,
           i.category,
           i.status,
           count(*)::bigint
      from issues i
     where i.created_at >= date_trunc(v_step, v_since)
     group by date_trunc(v_step, i.created_at)::date, i.category, i.status
     order by 1, 2, 3;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. What the database holds
-- ---------------------------------------------------------------------------
create or replace function admin_data_used()
returns table (
    table_name text,
    row_count bigint
)
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
    t record;
    n bigint;
begin
    if not is_platform_admin() then
        return;
    end if;

    for t in
        select c.relname
          from pg_class c
         where c.relnamespace = 'public'::regnamespace
           and c.relkind = 'r'
         order by c.relname
    loop
        execute format('select count(*) from public.%I', t.relname) into n;
        table_name := t.relname;
        row_count := n;
        return next;
    end loop;
end;
$$;

create or replace function admin_database_size()
returns bigint
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not is_platform_admin() then
        return null;
    end if;
    return pg_database_size(current_database());
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Grants: signed-in only, and every function checks for itself
-- ---------------------------------------------------------------------------
do $$
declare
    fn record;
begin
    for fn in
        select p.oid::regprocedure::text as sig
          from pg_proc p
         where p.pronamespace = 'public'::regnamespace
           and p.proname in ('admin_growth', 'admin_feature_use', 'admin_issue_trends',
                             'admin_data_used', 'admin_database_size')
    loop
        execute format('revoke all on function %s from public, anon', fn.sig);
        execute format('grant execute on function %s to authenticated', fn.sig);
    end loop;
end;
$$;

-- ---------- Check queries (run after applying) ----------
-- select count(*) from admin_growth(30);                   -- as an admin: 31 rows
-- select count(*) from admin_feature_use(30);              -- one row per feature with records
-- select category, count(*) from issues group by category; -- every existing report 'other'
-- select * from admin_database_size();                     -- a number, in bytes
-- select count(*) from admin_data_used();                  -- one row per public table
-- select has_function_privilege('anon', 'admin_growth(integer)', 'execute');   -- false
-- select has_function_privilege('anon', 'touch_last_active()', 'execute');     -- false
