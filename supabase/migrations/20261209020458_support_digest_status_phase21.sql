-- =====================================================================
-- Veldrune support_digest_status_phase21 (Dec 9, 2026)
--
--  - admin_support_digest_status(): the last time the daily summary ran, who
--    ran it, how many admins it told and whether it was by hand. Shows on the
--    Issues page for platform admins.
--  - Send it now chooses its channels: bell notifications, the email, or both
--    (admin_send_support_digest(reason, bell, email)). The reason still goes in
--    the audit log first, with the channels it chose.
--  - send_support_resolved_weekly(): once a week, a summary of the reports
--    resolved in the last seven days, for the same admins: a bell notification
--    where there is a household, the email where there isn't. pg_cron
--    'support-weekly' at 13:50 UTC on Mondays.
--
-- Both summaries honour people.support_digest, and neither is sent (nor logged)
-- when there is nothing to say.
-- =====================================================================

-- ---------------------------------------------------------------------------
-- 1. The last daily run
-- ---------------------------------------------------------------------------
create or replace function admin_support_digest_status()
returns table (
    last_run_at timestamptz,
    last_run_by text,
    last_bell int,
    last_manual boolean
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
    select a.created_at,
           coalesce(a.admin_email, 'System'),
           coalesce((a.detail ->> 'bell')::int, 0),
           coalesce((a.detail ->> 'manual')::boolean, false)
    from admin_audit_log a
    where a.action = 'support.digest'
    order by a.id desc
    limit 1;
end;
$$;

revoke all on function admin_support_digest_status() from public, anon;
grant execute on function admin_support_digest_status() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. The summary routine learns which channels to use
-- ---------------------------------------------------------------------------
create or replace function send_support_digest_internal(p_force boolean, p_bell boolean, p_email boolean)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_waiting int;
    v_titles text;
    v_body text;
    v_sent int := 0;
    v_emailless int := 0;
    v_url text;
    v_secret text;
begin
    select count(*) into v_waiting
    from issues
    where status in ('open', 'in_progress');
    if v_waiting = 0 then
        return 0;
    end if;

    select string_agg(s.title, '; ' order by s.created_at desc)
      into v_titles
    from (select title, created_at
            from issues
           where status in ('open', 'in_progress')
           order by created_at desc
           limit 5) s;

    v_body := left(
        v_waiting || case when v_waiting = 1 then ' report is waiting: ' else ' reports are waiting: ' end
        || coalesce(v_titles, '')
        || case when v_waiting > 5 then ' (and ' || (v_waiting - 5) || ' more)' else '' end,
        500);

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

    -- Admins with no household have no bell to put the summary in.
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
-- 3. The morning job
-- ---------------------------------------------------------------------------
create or replace function send_support_digest()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_sent int;
begin
    v_sent := send_support_digest_internal(false, true, true);
    if v_sent > 0 then
        perform admin_log_service(
            null,
            'support.digest',
            'support',
            to_char(now() at time zone 'utc', 'YYYY-MM-DD'),
            'Daily support summary sent by the morning job',
            jsonb_build_object('bell', v_sent)
        );
    end if;
    return v_sent;
end;
$$;

revoke all on function send_support_digest() from public, anon, authenticated;
grant execute on function send_support_digest() to service_role;

-- ---------------------------------------------------------------------------
-- 4. The same summary on demand, choosing its channels
-- ---------------------------------------------------------------------------
drop function if exists admin_send_support_digest(text);

create or replace function admin_send_support_digest(
    p_reason text,
    p_bell boolean default true,
    p_email boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_bell int;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if not coalesce(p_bell, true) and not coalesce(p_email, true) then
        raise exception 'Choose the bell, the email, or both.' using errcode = '22023';
    end if;

    perform admin_log(
        'support.digest',
        'support',
        to_char(now(), 'YYYY-MM-DD HH24:MI'),
        p_reason,
        jsonb_build_object(
            'manual', true,
            'bell', coalesce(p_bell, true),
            'email', coalesce(p_email, true)
        )
    );

    v_bell := send_support_digest_internal(true, coalesce(p_bell, true), coalesce(p_email, true));
    return jsonb_build_object('bell', v_bell, 'email', coalesce(p_email, true));
end;
$$;

revoke all on function admin_send_support_digest(text, boolean, boolean) from public, anon;
grant execute on function admin_send_support_digest(text, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Once a week: what was resolved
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

select cron.unschedule('support-weekly') where exists (select 1 from cron.job where jobname = 'support-weekly');
select cron.schedule('support-weekly', '50 13 * * 1', 'select public.send_support_resolved_weekly()');

-- ---------- Check queries (run after applying) ----------
-- select * from admin_support_digest_status(); -- admin only; empty until a send
-- select jobname, schedule from cron.job where jobname in ('support-digest', 'support-weekly');
-- select has_function_privilege('authenticated', 'send_support_resolved_weekly()', 'execute'); -- false
-- select has_function_privilege('authenticated', 'admin_send_support_digest(text, boolean, boolean)', 'execute'); -- true
