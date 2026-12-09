-- =====================================================================
-- Veldrune support_recap_manual_phase24 (Dec 9, 2026)
--
--  - admin_send_support_resolved_weekly(reason): a platform admin runs the
--    week's resolved recap on demand, channels and all, with the reason in the
--    audit log first. It ignores the chosen weekday and the once-a-week guard.
--  - send_support_resolved_weekly_internal(force) holds the recap; the job
--    wrapper keeps the weekday guard and logs as System, the manual wrapper
--    forces and logs the admin.
--  - admin_support_digest_status() also returns the next daily and weekly run
--    (13:45 and 13:50 UTC), so the Issues page can say when they are due.
-- =====================================================================

-- ---------------------------------------------------------------------------
-- 1. The recap itself, with a way to force it
-- ---------------------------------------------------------------------------
create or replace function send_support_resolved_weekly_internal(p_force boolean)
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
    if not coalesce(p_force, false)
       and extract(isodow from (now() at time zone 'utc'))::int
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
      and (
            coalesce(p_force, false)
         or not exists (
                select 1 from notifications n
                 where n.person_id = p.id
                   and n.kind = 'support_weekly'
                   and n.created_at >= date_trunc('week', now())
            )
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

    return v_sent;
end;
$$;

revoke all on function send_support_resolved_weekly_internal(boolean) from public, anon, authenticated;
grant execute on function send_support_resolved_weekly_internal(boolean) to service_role;

-- ---------------------------------------------------------------------------
-- 2. The job wrapper
-- ---------------------------------------------------------------------------
create or replace function send_support_resolved_weekly()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_sent int;
    v_resolved int;
begin
    v_sent := send_support_resolved_weekly_internal(false);
    if v_sent > 0 then
        select count(*) into v_resolved
        from issues
        where status = 'resolved'
          and updated_at >= now() - interval '7 days';
        perform admin_log_service(
            null,
            'support.weekly',
            'support',
            to_char(now() at time zone 'utc', 'YYYY-MM-DD'),
            'Weekly resolved-reports summary sent by the job',
            jsonb_build_object('bell', v_sent, 'resolved', v_resolved)
        );
    end if;
    return v_sent;
end;
$$;

revoke all on function send_support_resolved_weekly() from public, anon, authenticated;
grant execute on function send_support_resolved_weekly() to service_role;

-- ---------------------------------------------------------------------------
-- 3. The recap on demand
-- ---------------------------------------------------------------------------
create or replace function admin_send_support_resolved_weekly(p_reason text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_sent int;
    v_resolved int;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;

    select count(*) into v_resolved
    from issues
    where status = 'resolved'
      and updated_at >= now() - interval '7 days';

    perform admin_log(
        'support.weekly',
        'support',
        to_char(now(), 'YYYY-MM-DD HH24:MI'),
        p_reason,
        jsonb_build_object('manual', true, 'resolved', v_resolved)
    );

    v_sent := send_support_resolved_weekly_internal(true);
    return v_sent;
end;
$$;

revoke all on function admin_send_support_resolved_weekly(text) from public, anon;
grant execute on function admin_send_support_resolved_weekly(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. When the next runs are due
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
    weekly_bell int,
    next_daily_at timestamptz,
    next_weekly_at timestamptz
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
           end,
           (
               select min(x.at_utc)
               from (
                   select ((((now() at time zone 'utc')::date + offs) + time '13:45') at time zone 'utc') as at_utc
                   from generate_series(0, 1) offs
               ) x
               where x.at_utc > now()
           ),
           (
               select min(x.at_utc)
               from (
                   select ((((now() at time zone 'utc')::date + offs) + time '13:50') at time zone 'utc') as at_utc,
                          extract(isodow from ((now() at time zone 'utc')::date + offs))::int as dow
                   from generate_series(0, 7) offs
               ) x
               where x.at_utc > now() and x.dow = s.weekly_day
           )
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

-- ---------- Check queries (run after applying) ----------
-- select next_daily_at, next_weekly_at from admin_support_digest_status(); -- admin only
-- select has_function_privilege('authenticated', 'admin_send_support_resolved_weekly(text)', 'execute'); -- true
-- select has_function_privilege('authenticated', 'send_support_resolved_weekly_internal(boolean)', 'execute'); -- false
