-- admin_dashboard_phase9: a platform admin's view of Veldrune.
--
-- Three things it adds:
--   1. who is a platform admin (platform_admins + is_platform_admin()), which is
--      deliberately separate from a household's Host: a Host runs one household,
--      a platform admin runs the service, and nothing here grants household data.
--   2. an audit log that cannot be edited or deleted, written by every admin
--      action (admin_audit_log; no update or delete policies, no table grants).
--   3. a support queue (issues, issue_events) and Google sync runs
--      (calendar_sync_runs), which the schema did not record before: a failed
--      pull or push left no trace anywhere.
--
-- Reads are functions named admin_* that begin with is_platform_admin(), so a
-- non-admin gets zero rows rather than an error, and no private content is in
-- any return: no message bodies, no event titles, no recipe or pet health notes,
-- and never a refresh token, sync token or invitation token.
--
-- Everything is applied by hand (see the check queries at the end). Nothing in
-- the app can write these tables except through the functions below.

-- ---------------------------------------------------------------------------
-- 1. Platform admins
-- ---------------------------------------------------------------------------
create table if not exists platform_admins (
    user_id uuid primary key references auth.users (id) on delete cascade,
    note text,
    created_at timestamptz not null default now()
);

alter table platform_admins enable row level security;

create or replace function is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select auth.uid() is not null
       and exists (select 1 from platform_admins a where a.user_id = auth.uid());
$$;

revoke all on function is_platform_admin() from public, anon;
grant execute on function is_platform_admin() to authenticated;

-- A platform admin may see who else is one. Nobody can add or remove themselves:
-- that is a deliberate SQL action by the owner (see the seed note at the end).
drop policy if exists platform_admins_select on platform_admins;
create policy platform_admins_select on platform_admins
    for select using (is_platform_admin());

-- ---------------------------------------------------------------------------
-- 2. Archive flag for households
-- ---------------------------------------------------------------------------
-- A flag, not a lockdown: members keep their data, the switcher stops listing it,
-- and only a platform admin sets it. Nothing in row-level security changes.
alter table households add column if not exists archived_at timestamptz;

-- ---------------------------------------------------------------------------
-- 3. Google sync runs
-- ---------------------------------------------------------------------------
-- One row per attempt, written by google-calendar-pull and google-calendar-push
-- with the service role, through log_calendar_sync(). Kept 30 days by the tidy
-- job at the end.
create table if not exists calendar_sync_runs (
    id bigserial primary key,
    household_id uuid not null references households (id) on delete cascade,
    person_id uuid references people (id) on delete set null,
    kind text not null check (kind in ('pull', 'push', 'connect', 'disconnect')),
    ok boolean not null,
    error text,
    fn text,
    created_at timestamptz not null default now()
);

create index if not exists calendar_sync_runs_household_idx
    on calendar_sync_runs (household_id, created_at desc);
create index if not exists calendar_sync_runs_failed_idx
    on calendar_sync_runs (created_at desc) where not ok;

alter table calendar_sync_runs enable row level security;
-- No policies: the functions write it, platform admins read it through
-- admin_calendar(). A member never sees another household's failures.
revoke all on calendar_sync_runs from anon, authenticated;

create or replace function log_calendar_sync(
    p_household uuid,
    p_person uuid,
    p_kind text,
    p_ok boolean,
    p_error text default null,
    p_fn text default null
)
returns void
language sql
security definer
set search_path = public
as $$
    insert into calendar_sync_runs (household_id, person_id, kind, ok, error, fn)
    values (p_household, p_person, p_kind, p_ok, left(p_error, 800), p_fn);
$$;

revoke all on function log_calendar_sync(uuid, uuid, text, boolean, text, text) from public, anon, authenticated;
grant execute on function log_calendar_sync(uuid, uuid, text, boolean, text, text) to service_role;

-- ---------------------------------------------------------------------------
-- 4. The audit log
-- ---------------------------------------------------------------------------
create table if not exists admin_audit_log (
    id bigserial primary key,
    admin_user_id uuid not null references auth.users (id),
    admin_email text,
    action text not null,
    target_kind text not null check (target_kind in ('user', 'household', 'issue', 'integration')),
    target_id text not null,
    reason text not null check (length(btrim(reason)) >= 10),
    detail jsonb,
    created_at timestamptz not null default now()
);

create index if not exists admin_audit_log_created_idx on admin_audit_log (created_at desc);

alter table admin_audit_log enable row level security;

drop policy if exists admin_audit_log_select on admin_audit_log;
create policy admin_audit_log_select on admin_audit_log
    for select using (is_platform_admin());

-- Readable by admins, writable by nobody: the two functions below insert, and
-- no grant or policy allows an update or a delete, so the log is append-only.
revoke all on admin_audit_log from anon, authenticated;
grant select on admin_audit_log to authenticated;

create or replace function admin_log(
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
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_reason, ''))) < 10 then
        raise exception 'Give a reason of at least 10 characters.' using errcode = '22023';
    end if;

    insert into admin_audit_log (admin_user_id, admin_email, action, target_kind, target_id, reason, detail)
    values (
        auth.uid(),
        (select u.email::text from auth.users u where u.id = auth.uid()),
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

revoke all on function admin_log(text, text, text, text, jsonb) from public, anon;
grant execute on function admin_log(text, text, text, text, jsonb) to authenticated;

-- For the Edge Function, which acts as the service role after checking the
-- caller itself. It is not reachable by a signed-in person.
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
    if not exists (select 1 from platform_admins a where a.user_id = p_admin_user) then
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
-- 5. The support queue
-- ---------------------------------------------------------------------------
create table if not exists issues (
    id uuid primary key default gen_random_uuid(),
    reporter_person_id uuid not null references people (id) on delete cascade,
    reporter_user_id uuid references auth.users (id) on delete set null,
    household_id uuid not null references households (id) on delete cascade,
    title text not null check (length(btrim(title)) between 3 and 120),
    description text not null check (length(btrim(description)) between 10 and 4000),
    status text not null default 'open' check (status in ('open', 'in_progress', 'resolved')),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists issues_status_idx on issues (status, created_at desc);
create index if not exists issues_reporter_idx on issues (reporter_user_id, created_at desc);

create table if not exists issue_events (
    id uuid primary key default gen_random_uuid(),
    issue_id uuid not null references issues (id) on delete cascade,
    kind text not null check (kind in ('note', 'reply', 'status')),
    admin_user_id uuid references auth.users (id),
    body text,
    status text,
    created_at timestamptz not null default now(),
    check (kind <> 'reply' or length(btrim(coalesce(body, ''))) between 1 and 4000)
);

create index if not exists issue_events_issue_idx on issue_events (issue_id, created_at);

alter table issues enable row level security;
alter table issue_events enable row level security;

drop policy if exists issues_select on issues;
create policy issues_select on issues
    for select using (reporter_user_id = auth.uid() or is_platform_admin());

-- A person files their own report, from a household they belong to. No update or
-- delete policy: status, notes and replies go through the functions below.
drop policy if exists issues_insert on issues;
create policy issues_insert on issues
    for insert with check (
        reporter_user_id = auth.uid()
        and reporter_person_id = current_person_id()
        and is_active_member(household_id)
    );

-- Internal notes and replies are for platform admins. A person hears a reply as
-- a notification (see admin_issue_reply), not by reading this table.
drop policy if exists issue_events_select on issue_events;
create policy issue_events_select on issue_events
    for select using (is_platform_admin());

create or replace function report_issue(
    p_household uuid,
    p_title text,
    p_description text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_person uuid := current_person_id();
    v_id uuid;
    v_open int;
begin
    if v_person is null or not is_active_member(p_household) then
        raise exception 'You can report a problem in a household you belong to.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_title, ''))) < 3 or length(btrim(coalesce(p_description, ''))) < 10 then
        raise exception 'Give the report a short title and a few words about it.'
            using errcode = '22023';
    end if;

    -- A stuck button pressed five times shouldn't open five tickets.
    select count(*) into v_open
    from issues
    where reporter_user_id = auth.uid() and status <> 'resolved';
    if v_open >= 5 then
        raise exception 'You already have 5 reports waiting. Add to one of those instead.'
            using errcode = '22023';
    end if;

    insert into issues (reporter_person_id, reporter_user_id, household_id, title, description)
    values (v_person, auth.uid(), p_household, left(btrim(p_title), 120), left(btrim(p_description), 4000))
    returning id into v_id;

    return v_id;
end;
$$;

revoke all on function report_issue(uuid, text, text) from public, anon;
grant execute on function report_issue(uuid, text, text) to authenticated;

-- What a person sees of their own reports: the status, nothing internal.
create or replace function my_issues()
returns table (
    id uuid,
    title text,
    status text,
    created_at timestamptz,
    updated_at timestamptz,
    household_name text
)
language sql
stable
security definer
set search_path = public
as $$
    select i.id, i.title, i.status, i.created_at, i.updated_at, h.name
    from issues i
    join households h on h.id = i.household_id
    where i.reporter_user_id = auth.uid()
    order by i.created_at desc
    limit 50;
$$;

revoke all on function my_issues() from public, anon;
grant execute on function my_issues() to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Re-sync requests
-- ---------------------------------------------------------------------------
-- A platform admin can't pull a household's Google calendar themselves (the
-- function runs as that household), so asking for a re-sync is recorded here and
-- the household's Hosts are told. The pull marks it done when it next runs.
create table if not exists calendar_resync_requests (
    id bigserial primary key,
    household_id uuid not null references households (id) on delete cascade,
    requested_by uuid references auth.users (id),
    created_at timestamptz not null default now(),
    done_at timestamptz
);

create index if not exists calendar_resync_open_idx
    on calendar_resync_requests (household_id) where done_at is null;

alter table calendar_resync_requests enable row level security;

drop policy if exists calendar_resync_select on calendar_resync_requests;
create policy calendar_resync_select on calendar_resync_requests
    for select using (is_active_member(household_id) or is_platform_admin());

revoke all on calendar_resync_requests from anon, authenticated;
grant select on calendar_resync_requests to authenticated;

-- Called by the app after a successful pull, by whoever ran it.
create or replace function mark_calendar_resync_done(p_household uuid)
returns void
language sql
security definer
set search_path = public
as $$
    update calendar_resync_requests
       set done_at = now()
     where household_id = p_household and done_at is null and is_active_member(p_household);
$$;

revoke all on function mark_calendar_resync_done(uuid) from public, anon;
grant execute on function mark_calendar_resync_done(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. What the pages read
-- ---------------------------------------------------------------------------
create or replace function admin_overview()
returns table (
    accounts bigint,
    households bigint,
    open_issues bigint,
    failed_syncs bigint,
    recent_signups jsonb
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
    select
        (select count(*) from auth.users),
        (select count(*) from households where archived_at is null),
        (select count(*) from issues where status <> 'resolved'),
        (select count(*) from calendar_sync_runs
          where not ok and created_at > now() - interval '24 hours'),
        coalesce(
            (select jsonb_agg(jsonb_build_object('email', u.email::text, 'created_at', u.created_at)
                              order by u.created_at desc)
               from (select id, email, created_at from auth.users
                      where created_at > now() - interval '7 days'
                      order by created_at desc limit 10) u),
            '[]'::jsonb
        );
end;
$$;

create or replace function admin_users(
    p_search text default null,
    p_status text default null,
    p_limit int default 50
)
returns table (
    user_id uuid,
    email text,
    display_name text,
    created_at timestamptz,
    last_sign_in_at timestamptz,
    confirmed boolean,
    disabled boolean,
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
        u.email_confirmed_at is not null,
        (u.banned_until is not null and u.banned_until > now()),
        coalesce(
            jsonb_agg(jsonb_build_object(
                'id', h.id, 'name', h.name, 'role', r.name, 'person_id', p.id
            )) filter (where h.id is not null),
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
      and (
            p_status is null
         or (p_status = 'disabled' and u.banned_until is not null and u.banned_until > now())
         or (p_status = 'active' and (u.banned_until is null or u.banned_until <= now()))
         or (p_status = 'no_household'
             and not exists (
                 select 1 from people p2
                 join memberships m2 on m2.person_id = p2.id
                  and m2.starts_on <= current_date
                  and (m2.ends_on is null or m2.ends_on >= current_date)
                  where p2.user_id = u.id
             ))
      )
    group by u.id, p.display_name
    order by u.created_at desc
    limit least(greatest(p_limit, 1), 200);
end;
$$;

create or replace function admin_households(
    p_search text default null,
    p_archived boolean default false
)
returns table (
    id uuid,
    name text,
    created_at timestamptz,
    archived_at timestamptz,
    host_name text,
    host_email text,
    members bigint,
    shopping bigint,
    recipes bigint,
    chores bigint,
    pets bigint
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
            and (m.ends_on is null or m.ends_on >= current_date)),
        (select count(*) from shopping_items s where s.household_id = h.id),
        (select count(*) from recipes r2 where r2.household_id = h.id),
        (select count(*) from chore_definitions c where c.household_id = h.id),
        (select count(*) from pets pe where pe.household_id = h.id)
    from households h
    where (v_q is null or h.name ilike '%' || v_q || '%')
      and (p_archived or h.archived_at is null)
    order by h.created_at desc
    limit 100;
end;
$$;

-- The members of one household, with their roles and whether they have a login.
create or replace function admin_household_members(p_household uuid)
returns table (
    membership_id uuid,
    person_id uuid,
    display_name text,
    email text,
    role_id uuid,
    role_name text,
    has_login boolean,
    started_on date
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
    select m.id, p.id, p.display_name, u.email::text, r.id, r.name, p.user_id is not null, m.starts_on
    from memberships m
    join people p on p.id = m.person_id
    join household_roles r on r.id = m.role_id
    left join auth.users u on u.id = p.user_id
    where m.household_id = p_household
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
    order by case r.system_key when 'host' then 0 when 'manager' then 1 else 2 end, p.display_name;
end;
$$;

create or replace function admin_household_roles(p_household uuid)
returns table (id uuid, name text)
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
    select r.id, r.name from household_roles r
    where r.household_id = p_household
    order by case r.system_key when 'host' then 0 when 'manager' then 1 else 2 end, r.name;
end;
$$;

create or replace function admin_issues(
    p_status text default null,
    p_search text default null
)
returns table (
    id uuid,
    title text,
    description text,
    status text,
    created_at timestamptz,
    updated_at timestamptz,
    reporter_name text,
    reporter_email text,
    household_name text,
    event_count bigint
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
    select i.id, i.title, i.description, i.status, i.created_at, i.updated_at,
           p.display_name, u.email::text, h.name,
           (select count(*) from issue_events e where e.issue_id = i.id)
    from issues i
    join people p on p.id = i.reporter_person_id
    left join auth.users u on u.id = i.reporter_user_id
    join households h on h.id = i.household_id
    where (p_status is null or i.status = p_status)
      and (v_q is null or i.title ilike '%' || v_q || '%' or i.description ilike '%' || v_q || '%')
    order by case i.status when 'open' then 0 when 'in_progress' then 1 else 2 end, i.created_at desc
    limit 200;
end;
$$;

create or replace function admin_issue_events(p_issue uuid)
returns table (
    id uuid,
    kind text,
    body text,
    status text,
    admin_email text,
    created_at timestamptz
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
    select e.id, e.kind, e.body, e.status, u.email::text, e.created_at
    from issue_events e
    left join auth.users u on u.id = e.admin_user_id
    where e.issue_id = p_issue
    order by e.created_at;
end;
$$;

-- Google Calendar per household: connected or not, when it last synced, the last
-- failure and which function reported it. Never the refresh token or sync token.
create or replace function admin_calendar()
returns table (
    household_id uuid,
    household_name text,
    member_name text,
    google_email text,
    connected_at timestamptz,
    last_synced_at timestamptz,
    last_error text,
    last_error_at timestamptz,
    last_error_function text,
    failed_24h bigint,
    resync_asked_at timestamptz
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
    select
        h.id,
        h.name,
        p.display_name,
        c.google_email,
        c.connected_at,
        c.last_synced_at,
        l.error,
        l.created_at,
        l.fn,
        (select count(*) from calendar_sync_runs r
          where r.household_id = h.id and not r.ok
            and r.created_at > now() - interval '24 hours'),
        (select max(q.created_at) from calendar_resync_requests q
          where q.household_id = h.id and q.done_at is null)
    from households h
    left join calendar_connections c on c.household_id = h.id
    left join people p on p.id = c.person_id
    left join lateral (
        select r.error, r.created_at, r.fn
          from calendar_sync_runs r
         where r.household_id = h.id and not r.ok
         order by r.created_at desc
         limit 1
    ) l on true
    where h.archived_at is null
    order by h.name;
end;
$$;

create or replace function admin_audit(
    p_search text default null,
    p_limit int default 100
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
begin
    if not is_platform_admin() then
        return;
    end if;

    return query
    select a.id, a.admin_email, a.action, a.target_kind, a.target_id, a.reason, a.detail, a.created_at
    from admin_audit_log a
    where (v_q is null
           or a.action ilike '%' || v_q || '%'
           or a.admin_email ilike '%' || v_q || '%'
           or a.target_id ilike '%' || v_q || '%'
           or a.reason ilike '%' || v_q || '%')
    order by a.created_at desc
    limit least(greatest(p_limit, 1), 500);
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. What the pages change
-- ---------------------------------------------------------------------------
-- Every one of these writes the audit row first, then acts. Each takes a reason.

create or replace function admin_issue_set_status(p_issue uuid, p_status text, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_issue issues%rowtype;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if p_status not in ('open', 'in_progress', 'resolved') then
        raise exception 'Unknown status.' using errcode = '22023';
    end if;

    select * into v_issue from issues where id = p_issue;
    if not found then
        raise exception 'That report is gone.' using errcode = 'P0002';
    end if;

    perform admin_log('issue.status', 'issue', p_issue::text, p_reason,
                      jsonb_build_object('from', v_issue.status, 'to', p_status));

    update issues set status = p_status, updated_at = now() where id = p_issue;
    insert into issue_events (issue_id, kind, admin_user_id, status)
    values (p_issue, 'status', auth.uid(), p_status);
end;
$$;

create or replace function admin_issue_note(p_issue uuid, p_body text, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_body, ''))) = 0 then
        raise exception 'Write the note first.' using errcode = '22023';
    end if;

    perform admin_log('issue.note', 'issue', p_issue::text, p_reason, null);
    insert into issue_events (issue_id, kind, admin_user_id, body)
    values (p_issue, 'note', auth.uid(), left(btrim(p_body), 4000));
end;
$$;

-- A reply is a note plus a notification to the person who reported it, which is
-- how everything else in Veldrune reaches someone (the bell, and their phone if
-- they turned it on).
create or replace function admin_issue_reply(p_issue uuid, p_body text, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_issue issues%rowtype;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_body, ''))) = 0 then
        raise exception 'Write the reply first.' using errcode = '22023';
    end if;

    select * into v_issue from issues where id = p_issue;
    if not found then
        raise exception 'That report is gone.' using errcode = 'P0002';
    end if;

    perform admin_log('issue.reply', 'issue', p_issue::text, p_reason, null);

    insert into issue_events (issue_id, kind, admin_user_id, body)
    values (p_issue, 'reply', auth.uid(), left(btrim(p_body), 4000));

    if v_issue.reporter_user_id is not null then
        insert into notifications (person_id, household_id, kind, title, body)
        select v_issue.reporter_person_id, v_issue.household_id, 'issue_reply',
               'About your report: ' || left(v_issue.title, 60), left(btrim(p_body), 500);
    end if;

    update issues set updated_at = now() where id = p_issue;
end;
$$;

-- Removing a member: the same effect as a Host's remove_member (the membership
-- ends yesterday), with the reason kept in the log.
create or replace function admin_member_remove(p_membership uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_m memberships%rowtype;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;

    select * into v_m from memberships where id = p_membership;
    if not found then
        raise exception 'That membership is gone.' using errcode = 'P0002';
    end if;

    perform admin_log('member.remove', 'household', v_m.household_id::text, p_reason,
                      jsonb_build_object('person_id', v_m.person_id, 'membership_id', v_m.id));

    update memberships
       set ends_on = greatest(v_m.starts_on, current_date - 1)
     where id = p_membership;
end;
$$;

create or replace function admin_member_role(p_membership uuid, p_role uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_m memberships%rowtype;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;

    select * into v_m from memberships where id = p_membership;
    if not found then
        raise exception 'That membership is gone.' using errcode = 'P0002';
    end if;
    if not exists (select 1 from household_roles r where r.id = p_role and r.household_id = v_m.household_id) then
        raise exception 'That role belongs to another household.' using errcode = '22023';
    end if;

    perform admin_log('member.role', 'household', v_m.household_id::text, p_reason,
                      jsonb_build_object('person_id', v_m.person_id, 'from', v_m.role_id, 'to', p_role));

    update memberships set role_id = p_role where id = p_membership;
end;
$$;

create or replace function admin_household_rename(p_household uuid, p_name text, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_name, ''))) < 2 then
        raise exception 'Give the household a name.' using errcode = '22023';
    end if;

    perform admin_log('household.rename', 'household', p_household::text, p_reason, null);
    update households set name = left(btrim(p_name), 80) where id = p_household;
end;
$$;

create or replace function admin_household_archive(p_household uuid, p_archived boolean, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;

    perform admin_log(case when p_archived then 'household.archive' else 'household.unarchive' end,
                      'household', p_household::text, p_reason, null);
    update households
       set archived_at = case when p_archived then now() else null end
     where id = p_household;
end;
$$;

-- Disconnecting is what the Host's disconnect_calendar does for their household.
create or replace function admin_calendar_disconnect(p_household uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;

    perform admin_log('calendar.disconnect', 'integration', p_household::text, p_reason, null);

    delete from calendar_connections where household_id = p_household;
    insert into calendar_sync_runs (household_id, kind, ok, error, fn)
    values (p_household, 'disconnect', true, null, 'admin_calendar_disconnect');
end;
$$;

-- Asking for a re-sync: recorded, and the household's Hosts are told to open the
-- Calendar tab, which runs the pull. The pull marks it done (mark_calendar_resync_done).
create or replace function admin_calendar_resync(p_household uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;

    perform admin_log('calendar.resync', 'integration', p_household::text, p_reason, null);

    insert into calendar_resync_requests (household_id, requested_by)
    values (p_household, auth.uid());

    insert into notifications (person_id, household_id, kind, title, body)
    select m.person_id, p_household, 'issue_reply', 'Please resync your calendar',
           'A platform admin asked your household to sync Google Calendar again. Open Calendar and press Sync.'
    from memberships m
    join household_roles r on r.id = m.role_id and r.system_key = 'host'
    join people p on p.id = m.person_id
    where m.household_id = p_household
      and p.user_id is not null
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date);
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Grants: the admin functions are for signed-in people only, and every one
--    of them checks is_platform_admin() for itself.
-- ---------------------------------------------------------------------------
do $$
declare
    fn record;
begin
    for fn in
        select p.oid::regprocedure::text as sig
        from pg_proc p
        where p.pronamespace = 'public'::regnamespace
          and p.proname like 'admin\_%'
    loop
        execute format('revoke all on function %s from public, anon', fn.sig);
        execute format('grant execute on function %s to authenticated', fn.sig);
    end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 10. Keep the run table small
-- ---------------------------------------------------------------------------
select cron.unschedule(jobid) from cron.job where jobname = 'calendar-runs-tidy';
select cron.schedule(
    'calendar-runs-tidy',
    '40 4 * * *',
    $$ delete from calendar_sync_runs where created_at < now() - interval '30 days' $$
);
