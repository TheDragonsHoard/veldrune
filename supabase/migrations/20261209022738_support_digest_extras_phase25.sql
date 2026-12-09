-- =====================================================================
-- Veldrune support_digest_extras_phase25 (Dec 9, 2026)
--
--  - The weekly recap now writes one bell notification per resolved report,
--    carrying notifications.issue_id, so tapping it opens that report
--    (/admin/issues?issue=...). The email stays one summary.
--  - support_settings remembers the last support email (kind, who, the mail
--    service's answer, its id), written by the functions through
--    support_note_email(), which only the service role may run.
--  - admin_support_digest_status() also returns that, beside the run times.
-- =====================================================================

-- ---------------------------------------------------------------------------
-- 1. A notification can point at a support report
-- ---------------------------------------------------------------------------
alter table notifications
    add column if not exists issue_id uuid references issues (id) on delete set null;

comment on column notifications.issue_id is
    'A support report this notification is about (the weekly recap names one per resolved report).';

-- ---------------------------------------------------------------------------
-- 2. The last support email
-- ---------------------------------------------------------------------------
alter table support_settings
    add column if not exists last_email_at timestamptz,
    add column if not exists last_email_kind text,
    add column if not exists last_email_to text,
    add column if not exists last_email_status text,
    add column if not exists last_email_detail text,
    add column if not exists last_email_id text;

create or replace function support_note_email(
    p_kind text,
    p_to text,
    p_status text,
    p_detail text default null,
    p_id text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if p_status not in ('sent', 'failed', 'skipped', 'delivered') then
        raise exception 'Unknown email status.' using errcode = '22023';
    end if;

    update support_settings
       set last_email_at = now(),
           last_email_kind = p_kind,
           last_email_to = p_to,
           last_email_status = p_status,
           last_email_detail = left(p_detail, 500),
           last_email_id = p_id
     where id;
end;
$$;

revoke all on function support_note_email(text, text, text, text, text) from public, anon, authenticated;
grant execute on function support_note_email(text, text, text, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 3. One recap notification per resolved report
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

    insert into notifications (person_id, household_id, kind, title, body, issue_id)
    select a.person_id,
           a.household_id,
           'support_weekly',
           left('Resolved: ' || i.title, 120),
           'Resolved this week. Open it for the history.',
           i.id
    from (
        select distinct on (p.id) p.id as person_id, m.household_id
        from platform_admins pa
        join people p on p.user_id = pa.user_id
        join memberships m on m.person_id = p.id
         and m.starts_on <= current_date
         and (m.ends_on is null or m.ends_on >= current_date)
        where p.support_digest
        order by p.id, m.starts_on
    ) a
    cross join (
        select id, title
        from issues
        where status = 'resolved'
          and updated_at >= now() - interval '7 days'
        order by updated_at desc
    ) i
    where coalesce(p_force, false)
       or not exists (
            select 1 from notifications n
             where n.person_id = a.person_id
               and n.kind = 'support_weekly'
               and n.created_at >= date_trunc('week', now())
          );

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
-- 4. The status also says what the last email did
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
    next_weekly_at timestamptz,
    last_email_at timestamptz,
    last_email_kind text,
    last_email_to text,
    last_email_status text,
    last_email_detail text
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
           ),
           s.last_email_at,
           s.last_email_kind,
           s.last_email_to,
           s.last_email_status,
           s.last_email_detail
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
-- select last_email_at, last_email_kind, last_email_status from admin_support_digest_status(); -- admin only
-- select has_function_privilege('authenticated', 'support_note_email(text,text,text,text,text)', 'execute'); -- false
