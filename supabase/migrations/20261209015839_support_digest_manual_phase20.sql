-- =====================================================================
-- Veldrune support_digest_manual_phase20 (Dec 9, 2026)
--
--  - admin_send_support_digest(reason): a platform admin runs today's summary
--    on demand; the reason goes in the audit log first, like every other admin
--    action. It does not wait for tomorrow's bell either.
--  - send_support_digest() now records each automatic send in the audit log
--    (action support.digest, target support), so the log says when it ran.
--    With no report waiting nothing is sent and nothing is logged.
--  - admin_audit_log.admin_user_id may be null, for a send the system made;
--    admin_log_service allows that, and only the service role can call it.
--
-- The switch and the shared code stay as support_digest_phase18 and 19 made
-- them. Both wrappers call the same internal function.
-- =====================================================================

-- ---------------------------------------------------------------------------
-- 1. A log entry the system made has no admin behind it
-- ---------------------------------------------------------------------------
alter table admin_audit_log alter column admin_user_id drop not null;

create or replace function admin_log_service(
    p_admin_user uuid,
    p_action text,
    p_target_kind text,
    p_target_id text,
    p_reason text,
    p_detail jsonb default null
)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
    v_id bigint;
begin
    -- Null means the system (a scheduled job); any id must be a platform admin.
    if p_admin_user is not null
       and not exists (select 1 from platform_admins a where a.user_id = p_admin_user) then
        raise exception 'Not a platform admin.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_reason, ''))) < 10 then
        raise exception 'Give a reason of at least 10 characters.' using errcode = '22023';
    end if;

    insert into admin_audit_log (admin_user_id, admin_email, action, target_kind, target_id, reason, detail)
    values (
        p_admin_user,
        (select u.email::text from auth.users u where u.id = p_admin_user),
        p_action,
        p_target_kind,
        p_target_id,
        btrim(p_reason),
        p_detail
    )
    returning id into v_id;
    return v_id;
end;
$$;

revoke all on function admin_log_service(uuid, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function admin_log_service(uuid, text, text, text, text, jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 2. The one summary routine, with an option to ignore today's bell
-- ---------------------------------------------------------------------------
create or replace function send_support_digest_internal(p_force boolean)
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

    -- Admins with no household have no bell to put the summary in. Ask the
    -- function for the email copy, once, and only when someone wants it.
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

revoke all on function send_support_digest_internal(boolean) from public, anon, authenticated;
grant execute on function send_support_digest_internal(boolean) to service_role;

-- ---------------------------------------------------------------------------
-- 3. The morning job: sends, and says so in the log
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
    v_sent := send_support_digest_internal(false);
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
-- 4. The same summary, on demand, with the admin's reason
-- ---------------------------------------------------------------------------
create or replace function admin_send_support_digest(p_reason text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;

    perform admin_log(
        'support.digest',
        'support',
        to_char(now(), 'YYYY-MM-DD HH24:MI'),
        p_reason,
        jsonb_build_object('manual', true)
    );

    return send_support_digest_internal(true);
end;
$$;

revoke all on function admin_send_support_digest(text) from public, anon;
grant execute on function admin_send_support_digest(text) to authenticated;

-- ---------- Check queries (run after applying) ----------
-- select admin_user_id, action, target_kind, target_id, reason, detail
--   from admin_audit_log where action = 'support.digest' order by id desc limit 5;
-- select has_function_privilege('authenticated', 'admin_send_support_digest(text)', 'execute'); -- true
-- select has_function_privilege('authenticated', 'send_support_digest_internal(boolean)', 'execute'); -- false
