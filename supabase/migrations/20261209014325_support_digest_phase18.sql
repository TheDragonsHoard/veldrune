-- =====================================================================
-- Veldrune support_digest_phase18 (Dec 9, 2026)
--
--  - admin_issues() says when a report was last reopened by its reporter, so
--    the queue can mark it (the reply itself is support_reopen_phase17).
--  - admin_audit_page() can be narrowed to one target account, by user id or
--    by the account's email.
--  - send_support_digest(): once a day, one bell notification per platform
--    admin who has a household, counting the reports still waiting and naming
--    the newest few. pg_cron 'support-digest' at 13:45 UTC. Admins without a
--    household have no bell to put it in (a report's email still reaches them).
--
-- The digest is a summary of report titles only: no description, no thread.
-- =====================================================================

-- ---------------------------------------------------------------------------
-- 1. When the reporter last reopened a report
-- ---------------------------------------------------------------------------
drop function if exists admin_issues(text, text, text);

create or replace function admin_issues(
    p_status text default null,
    p_search text default null,
    p_category text default null
)
returns table (
    id uuid,
    title text,
    description text,
    category text,
    status text,
    created_at timestamptz,
    updated_at timestamptz,
    reporter_name text,
    reporter_email text,
    household_name text,
    event_count bigint,
    reopened_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_q text := nullif(btrim(coalesce(p_search, '')), '');
    v_category text := nullif(btrim(coalesce(p_category, '')), '');
begin
    if not is_platform_admin() then
        return;
    end if;

    return query
    select i.id, i.title, i.description, i.category, i.status, i.created_at, i.updated_at,
           p.display_name, u.email::text, h.name,
           (select count(*) from issue_events e where e.issue_id = i.id),
           -- A status entry with no admin is the reporter's own reopening.
           (select max(e.created_at) from issue_events e
             where e.issue_id = i.id
               and e.kind = 'status'
               and e.status = 'open'
               and e.admin_user_id is null)
    from issues i
    join people p on p.id = i.reporter_person_id
    left join auth.users u on u.id = i.reporter_user_id
    join households h on h.id = i.household_id
    where (p_status is null or i.status = p_status)
      and (v_category is null or i.category = v_category)
      and (v_q is null or i.title ilike '%' || v_q || '%' or i.description ilike '%' || v_q || '%')
    order by case i.status when 'open' then 0 when 'in_progress' then 1 else 2 end, i.created_at desc
    limit 200;
end;
$$;

revoke all on function admin_issues(text, text, text) from public, anon;
grant execute on function admin_issues(text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. The audit log narrowed to one target account
-- ---------------------------------------------------------------------------
drop function if exists admin_audit_page(text, text, bigint, integer, date, date);

create or replace function admin_audit_page(
    p_group text default null,
    p_search text default null,
    p_before bigint default null,
    p_limit int default 50,
    p_from date default null,
    p_to date default null,
    p_target text default null
)
returns table (
    id bigint,
    admin_email text,
    action text,
    target_kind text,
    target_id text,
    reason text,
    detail jsonb,
    created_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_q text := nullif(btrim(coalesce(p_search, '')), '');
    v_group text := nullif(btrim(coalesce(p_group, '')), '');
    v_target text := nullif(btrim(coalesce(p_target, '')), '');
begin
    if not is_platform_admin() then
        return;
    end if;

    -- An account is named either by its sign-in address or by its id. An
    -- address with no account matches nothing rather than everything.
    if v_target is not null and position('@' in v_target) > 0 then
        select u.id::text into v_target
        from auth.users u
        where lower(u.email) = lower(v_target)
        limit 1;
        if v_target is null then
            return;
        end if;
    end if;

    return query
    select a.id, a.admin_email, a.action, a.target_kind, a.target_id, a.reason, a.detail, a.created_at
    from admin_audit_log a
    where (p_before is null or a.id < p_before)
      and (p_from is null or a.created_at >= p_from::timestamptz)
      and (p_to is null or a.created_at < (p_to + 1)::timestamptz)
      and (v_target is null or a.target_id = v_target)
      and (
            v_group is null
         or (v_group = 'accounts' and (a.action like 'auth.%' or a.action like 'user.%'))
         or (v_group = 'support' and (a.action like 'issue.%' or a.action like 'support.%'))
         or (v_group = 'households' and a.action like 'household.%')
         or (v_group = 'integrations' and a.action like 'calendar.%')
      )
      and (v_q is null
           or a.action ilike '%' || v_q || '%'
           or a.reason ilike '%' || v_q || '%'
           or a.target_id ilike '%' || v_q || '%'
           or a.admin_email ilike '%' || v_q || '%')
    order by a.id desc
    limit least(greatest(coalesce(p_limit, 50), 1), 100);
end;
$$;

revoke all on function admin_audit_page(text, text, bigint, integer, date, date, text) from public, anon;
grant execute on function admin_audit_page(text, text, bigint, integer, date, date, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. The daily summary of reports still waiting
-- ---------------------------------------------------------------------------
create or replace function send_support_digest()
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
    where not exists (
            select 1 from notifications n
             where n.person_id = p.id
               and n.kind = 'support_digest'
               and n.created_at >= date_trunc('day', now() at time zone 'utc')
          )
    order by p.id, m.starts_on;

    get diagnostics v_sent = row_count;
    return v_sent;
end;
$$;

revoke all on function send_support_digest() from public, anon, authenticated;
grant execute on function send_support_digest() to service_role;

select cron.unschedule('support-digest') where exists (select 1 from cron.job where jobname = 'support-digest');
select cron.schedule('support-digest', '45 13 * * *', 'select public.send_support_digest()');

-- ---------- Check queries (run after applying) ----------
-- select id, status, reopened_at from admin_issues(null, null, null) limit 5; -- admin only
-- select count(*) from admin_audit_page(null, null, null, 20, null, null, 'nobody@example.com'); -- 0
-- select jobname, schedule from cron.job where jobname = 'support-digest';
-- select has_function_privilege('authenticated', 'send_support_digest()', 'execute'); -- false
