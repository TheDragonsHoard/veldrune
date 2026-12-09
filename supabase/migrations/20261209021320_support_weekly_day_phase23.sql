-- =====================================================================
-- Veldrune support_weekly_day_phase23 (Dec 9, 2026)
--
--  - admin_support_digest_status() also reports the last weekly recap (when,
--    who, how many were resolved, how many told in the bell) and the chosen
--    weekday, so the Issues page can show both lines and offer the choice.
--  - support_settings.weekly_day (1 = Monday ... 7 = Sunday, default Monday):
--    the weekday the resolved recap goes out. admin_set_support_weekly_day()
--    is the platform admin's, with the reason in the audit log. The cron job
--    now runs daily and the function itself sends only on the chosen day.
--  - admin_support_digest_preview(): the exact title and body a send would use,
--    so an admin can read it before pressing Send it now. Read-only, admins only.
--  - The waiting summary's wording lives in support_digest_waiting(), used by
--    the sender and the preview alike, so they cannot drift apart.
-- =====================================================================

-- ---------------------------------------------------------------------------
-- 1. The setting
-- ---------------------------------------------------------------------------
create table if not exists support_settings (
    id boolean primary key default true check (id),
    weekly_day int not null default 1 check (weekly_day between 1 and 7),
    updated_at timestamptz not null default now(),
    updated_by uuid references auth.users (id)
);

insert into support_settings (id) values (true) on conflict (id) do nothing;

alter table support_settings enable row level security;
revoke all on support_settings from anon, authenticated;

create or replace function admin_set_support_weekly_day(p_day int, p_reason text)
returns int
language plpgsql
security definer
set search_path = public
as $$
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if p_day is null or p_day < 1 or p_day > 7 then
        raise exception 'Choose a weekday.' using errcode = '22023';
    end if;

    perform admin_log(
        'support.weekly_day',
        'support',
        'weekly',
        p_reason,
        jsonb_build_object('day', p_day)
    );

    update support_settings
       set weekly_day = p_day,
           updated_at = now(),
           updated_by = auth.uid()
     where id;
    return p_day;
end;
$$;

revoke all on function admin_set_support_weekly_day(int, text) from public, anon;
grant execute on function admin_set_support_weekly_day(int, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. One wording for the waiting summary
-- ---------------------------------------------------------------------------
create or replace function support_digest_waiting()
returns table (waiting int, body text)
language sql
stable
security definer
set search_path = public
as $$
    with w as (
        select count(*)::int as n
        from issues
        where status in ('open', 'in_progress')
    ),
    t as (
        select string_agg(s.title, '; ' order by s.created_at desc) as titles
        from (select title, created_at
                from issues
               where status in ('open', 'in_progress')
               order by created_at desc
               limit 5) s
    )
    select w.n,
           left(
               w.n || case when w.n = 1 then ' report is waiting: ' else ' reports are waiting: ' end
               || coalesce(t.titles, '')
               || case when w.n > 5 then ' (and ' || (w.n - 5) || ' more)' else '' end,
               500)
    from w, t;
$$;

revoke all on function support_digest_waiting() from public, anon, authenticated;
grant execute on function support_digest_waiting() to service_role;

create or replace function admin_support_digest_preview()
returns table (waiting int, title text, body text)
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
    select w.waiting,
           'Support: ' || w.waiting || case when w.waiting = 1 then ' report waiting' else ' reports waiting' end,
           w.body
    from support_digest_waiting() w;
end;
$$;

revoke all on function admin_support_digest_preview() from public, anon;
grant execute on function admin_support_digest_preview() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. The last daily and weekly runs, and the chosen day
-- ---------------------------------------------------------------------------
drop function if exists admin_support_digest_status();

create or replace function admin_support_digest_status()
returns table (
    last_run_at timestamptz,
    last_run_by text,
    last_bell int,
    last_manual boolean,
    weekly_day int,
    weekly_run_at timestamptz,
    weekly_run_by text,
    weekly_resolved int,
    weekly_bell int
)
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
    select d.created_at,
           coalesce(d.admin_email, 'System'),
           case
               when jsonb_typeof(d.detail -> 'bell') = 'number' then (d.detail ->> 'bell')::int
               else 0
           end,
           coalesce((d.detail ->> 'manual')::boolean, false),
           s.weekly_day,
           w.created_at,
           coalesce(w.admin_email, 'System'),
           case
               when jsonb_typeof(w.detail -> 'resolved') = 'number' then (w.detail ->> 'resolved')::int
               else 0
           end,
           case
               when jsonb_typeof(w.detail -> 'bell') = 'number' then (w.detail ->> 'bell')::int
               else 0
           end
    from support_settings s
    left join lateral (
        select * from admin_audit_log a
        where a.action = 'support.digest'
        order by a.id desc
        limit 1
    ) d on true
    left join lateral (
        select * from admin_audit_log a
        where a.action = 'support.weekly'
        order by a.id desc
        limit 1
    ) w on true;
end;
$$;

revoke all on function admin_support_digest_status() from public, anon;
grant execute on function admin_support_digest_status() to authenticated;

-- ---------------------------------------------------------------------------
-- 4. The sender uses the shared wording
-- ---------------------------------------------------------------------------
create or replace function send_support_digest_internal(p_force boolean, p_bell boolean, p_email boolean)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_waiting int;
    v_body text;
    v_sent int := 0;
    v_emailless int := 0;
    v_url text;
    v_secret text;
begin
    select w.waiting, w.body into v_waiting, v_body from support_digest_waiting() w;
    if v_waiting = 0 then
        return 0;
    end if;

    if coalesce(p_bell, true) then
        insert into notifications (person_id, household_id, kind, title, body)
        select distinct on (p.id) p.id, m.household_id, 'support_digest',
               'Support: ' || v_waiting || case when v_waiting = 1 then ' report waiting' else ' reports waiting' end,
               v_body
        from platform_admins pa
        join people p on p.user_id = pa.user_id
        join memberships m on m.person_id = p.id
         and m.starts_on <= current_date
         and (m.ends_on is null or m.ends_on >= current_date)
        where p.support_digest
          and (
                coalesce(p_force, false)
             or not exists (
                    select 1 from notifications n
                     where n.person_id = p.id
                       and n.kind = 'support_digest'
                       and n.created_at >= date_trunc('day', now() at time zone 'utc')
                )
              )
        order by p.id, m.starts_on;

        get diagnostics v_sent = row_count;
    end if;

    select count(*) into v_emailless
    from platform_admins pa
    join people p on p.user_id = pa.user_id
    where p.support_digest
      and not exists (
            select 1 from memberships m
             where m.person_id = p.id
               and m.starts_on <= current_date
               and (m.ends_on is null or m.ends_on >= current_date)
          );

    if coalesce(p_email, true) and v_emailless > 0 then
        select decrypted_secret into v_url
          from vault.decrypted_secrets where name = 'support_digest_function_url';
        select decrypted_secret into v_secret
          from vault.decrypted_secrets where name = 'support_digest_hook_secret';
        if v_url is not null and v_secret is not null then
            perform net.http_post(
                url := v_url,
                body := jsonb_build_object('action', 'digest'),
                headers := jsonb_build_object(
                    'Content-Type', 'application/json',
                    'x-support-secret', v_secret
                ),
                timeout_milliseconds := 30000
            );
        end if;
    end if;

    return v_sent;
end;
$$;

revoke all on function send_support_digest_internal(boolean, boolean, boolean) from public, anon, authenticated;
grant execute on function send_support_digest_internal(boolean, boolean, boolean) to service_role;

-- ---------------------------------------------------------------------------
-- 5. The weekly recap waits for the chosen weekday
-- ---------------------------------------------------------------------------
create or replace function send_support_resolved_weekly()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_count int;
    v_titles text;
    v_body text;
    v_sent int := 0;
    v_emailless int := 0;
    v_url text;
    v_secret text;
begin
    if extract(isodow from (now() at time zone 'utc'))::int
       <> coalesce((select weekly_day from support_settings where id), 1) then
        return 0;
    end if;

    select count(*) into v_count
    from issues
    where status = 'resolved'
      and updated_at >= now() - interval '7 days';
    if v_count = 0 then
        return 0;
    end if;

    select string_agg(s.title, '; ' order by s.updated_at desc)
      into v_titles
    from (select title, updated_at
            from issues
           where status = 'resolved'
             and updated_at >= now() - interval '7 days'
           order by updated_at desc
           limit 5) s;

    v_body := left(
        v_count || case when v_count = 1 then ' report was resolved this week: ' else ' reports were resolved this week: ' end
        || coalesce(v_titles, '')
        || case when v_count > 5 then ' (and ' || (v_count - 5) || ' more)' else '' end,
        500);

    insert into notifications (person_id, household_id, kind, title, body)
    select distinct on (p.id) p.id, m.household_id, 'support_weekly',
           'Support: ' || v_count || case when v_count = 1 then ' report resolved this week' else ' reports resolved this week' end,
           v_body
    from platform_admins pa
    join people p on p.user_id = pa.user_id
    join memberships m on m.person_id = p.id
     and m.starts_on <= current_date
     and (m.ends_on is null or m.ends_on >= current_date)
    where p.support_digest
      and not exists (
            select 1 from notifications n
             where n.person_id = p.id
               and n.kind = 'support_weekly'
               and n.created_at >= date_trunc('week', now())
          )
    order by p.id, m.starts_on;

    get diagnostics v_sent = row_count;

    select count(*) into v_emailless
    from platform_admins pa
    join people p on p.user_id = pa.user_id
    where p.support_digest
      and not exists (
            select 1 from memberships m
             where m.person_id = p.id
               and m.starts_on <= current_date
               and (m.ends_on is null or m.ends_on >= current_date)
          );

    if v_emailless > 0 then
        select decrypted_secret into v_url
          from vault.decrypted_secrets where name = 'support_digest_function_url';
        select decrypted_secret into v_secret
          from vault.decrypted_secrets where name = 'support_digest_hook_secret';
        if v_url is not null and v_secret is not null then
            perform net.http_post(
                url := v_url,
                body := jsonb_build_object('action', 'weekly'),
                headers := jsonb_build_object(
                    'Content-Type', 'application/json',
                    'x-support-secret', v_secret
                ),
                timeout_milliseconds := 30000
            );
        end if;
    end if;

    if v_sent > 0 then
        perform admin_log_service(
            null,
            'support.weekly',
            'support',
            to_char(now() at time zone 'utc', 'YYYY-MM-DD'),
            'Weekly resolved-reports summary sent by the job',
            jsonb_build_object('bell', v_sent, 'resolved', v_count)
        );
    end if;

    return v_sent;
end;
$$;

revoke all on function send_support_resolved_weekly() from public, anon, authenticated;
grant execute on function send_support_resolved_weekly() to service_role;

-- Runs every day now; the function decides whether today is the chosen day.
select cron.unschedule('support-weekly') where exists (select 1 from cron.job where jobname = 'support-weekly');
select cron.schedule('support-weekly', '50 13 * * *', 'select public.send_support_resolved_weekly()');

-- ---------- Check queries (run after applying) ----------
-- select weekly_day from support_settings; -- 1 (Monday) until changed
-- select * from admin_support_digest_status(); -- two runs and the day, admin only
-- select * from admin_support_digest_preview(); -- the words a send would use, admin only
-- select jobname, schedule from cron.job where jobname = 'support-weekly'; -- 50 13 * * *
