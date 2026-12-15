-- =====================================================================
-- Veldrune stage2_core_fixes (Dec 15, 2026)
--
-- Core fixes from the Stage 1 review. Nothing here is applied by the
-- assistant; run `npx supabase db push --remote --yes` yourself.
--
--  1. A signed-in person with no household can report a problem.
--  2. Platform admin member removal/role changes refuse to leave a
--     household with no active Host.
--  3. Broadcast audience counts and sends use the same active-membership
--     rule (starts_on <= today, ends_on is null or >= today).
--  4. The legacy admin_calendar_disconnect delegates to the complete
--     admin_google_disconnect path, so sync links are cleared and Hosts
--     are notified.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Reports without a household
-- ---------------------------------------------------------------------
alter table issues alter column household_id drop not null;

drop policy if exists issues_insert on issues;
create policy issues_insert on issues
    for insert with check (
        reporter_user_id = auth.uid()
        and reporter_person_id = current_person_id()
        and (household_id is null or is_active_member(household_id))
    );

create or replace function report_issue(
    p_household uuid,
    p_title text,
    p_description text,
    p_category text default 'other'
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
    v_category text := coalesce(nullif(btrim(lower(p_category)), ''), 'other');
begin
    if v_person is null then
        raise exception 'Sign in first.' using errcode = '42501';
    end if;
    if p_household is not null and not is_active_member(p_household) then
        raise exception 'You can only attach a report to a household you belong to.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_title, ''))) < 3 or length(btrim(coalesce(p_description, ''))) < 10 then
        raise exception 'Give the report a short title and a few words about it.'
            using errcode = '22023';
    end if;
    if v_category not in ('bug', 'account', 'calendar', 'billing', 'data', 'other') then
        v_category := 'other';
    end if;

    -- A stuck button pressed five times shouldn't open five tickets.
    select count(*) into v_open
    from issues
    where reporter_user_id = auth.uid() and status <> 'resolved';
    if v_open >= 5 then
        raise exception 'You already have 5 reports waiting. Add to one of those instead.'
            using errcode = '22023';
    end if;

    insert into issues (reporter_person_id, reporter_user_id, household_id, title, description, category)
    values (v_person, auth.uid(), p_household, left(btrim(p_title), 120), left(btrim(p_description), 4000), v_category)
    returning id into v_id;

    return v_id;
end;
$$;

revoke all on function report_issue(uuid, text, text, text) from public, anon;
grant execute on function report_issue(uuid, text, text, text) to authenticated;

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
    select i.id, i.title, i.status, i.created_at, i.updated_at,
           coalesce(h.name, 'No household')
    from issues i
    left join households h on h.id = i.household_id
    where i.reporter_user_id = auth.uid()
    order by i.created_at desc
    limit 50;
$$;

revoke all on function my_issues() from public, anon;
grant execute on function my_issues() to authenticated;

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
           p.display_name, u.email::text, coalesce(h.name, 'No household'),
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
    left join households h on h.id = i.household_id
    where (p_status is null or i.status = p_status)
      and (v_category is null or i.category = v_category)
      and (v_q is null or i.title ilike '%' || v_q || '%' or i.description ilike '%' || v_q || '%')
    order by case i.status when 'open' then 0 when 'in_progress' then 1 else 2 end, i.created_at desc
    limit 200;
end;
$$;

revoke all on function admin_issues(text, text, text) from public, anon;
grant execute on function admin_issues(text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Never leave a household without an active Host
-- ---------------------------------------------------------------------
create or replace function admin_member_remove(p_membership uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_m memberships%rowtype;
    v_is_host boolean;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;

    select * into v_m from memberships where id = p_membership;
    if not found then
        raise exception 'That membership is gone.' using errcode = 'P0002';
    end if;

    select exists (
        select 1 from household_roles r
         where r.id = v_m.role_id and r.system_key = 'host'
    ) into v_is_host;

    if v_is_host
       and v_m.starts_on <= current_date
       and (v_m.ends_on is null or v_m.ends_on >= current_date)
       and not exists (
           select 1
             from memberships m
             join household_roles r on r.id = m.role_id
            where m.household_id = v_m.household_id
              and m.id <> v_m.id
              and m.starts_on <= current_date
              and (m.ends_on is null or m.ends_on >= current_date)
              and r.system_key = 'host'
       ) then
        raise exception 'A household needs a Host. Make someone else Host first.' using errcode = '22023';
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
    v_old_host boolean;
    v_new_host boolean;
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

    select exists (
        select 1 from household_roles r
         where r.id = v_m.role_id and r.system_key = 'host'
    ) into v_old_host;
    select exists (
        select 1 from household_roles r
         where r.id = p_role and r.system_key = 'host'
    ) into v_new_host;

    if v_old_host
       and not v_new_host
       and v_m.starts_on <= current_date
       and (v_m.ends_on is null or v_m.ends_on >= current_date)
       and not exists (
           select 1
             from memberships m
             join household_roles r on r.id = m.role_id
            where m.household_id = v_m.household_id
              and m.id <> v_m.id
              and m.starts_on <= current_date
              and (m.ends_on is null or m.ends_on >= current_date)
              and r.system_key = 'host'
       ) then
        raise exception 'A household needs a Host. Make someone else Host first.' using errcode = '22023';
    end if;

    perform admin_log('member.role', 'household', v_m.household_id::text, p_reason,
                      jsonb_build_object('person_id', v_m.person_id, 'from', v_m.role_id, 'to', p_role));

    update memberships set role_id = p_role where id = p_membership;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Broadcast audience and send use one active-membership rule
-- ---------------------------------------------------------------------
create or replace function admin_broadcast_audience(p_household uuid default null)
returns bigint
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    n bigint;
begin
    if not is_platform_admin() then
        return 0;
    end if;

    select count(distinct p.id) into n
      from people p
      join memberships m on m.person_id = p.id
     where p.user_id is not null
       and m.starts_on <= current_date
       and (m.ends_on is null or m.ends_on >= current_date)
       and (p_household is null or m.household_id = p_household);
    return coalesce(n, 0);
end;
$$;

create or replace function admin_broadcast(
    p_household uuid,
    p_title text,
    p_body text,
    p_reason text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_title text := left(btrim(coalesce(p_title, '')), 120);
    v_body text := left(btrim(coalesce(p_body, '')), 2000);
    v_count integer;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if length(v_title) < 3 or length(v_body) < 10 then
        raise exception 'Give the notice a title and a few sentences.' using errcode = '22023';
    end if;
    if p_household is not null and not exists (select 1 from households h where h.id = p_household) then
        raise exception 'That household is gone.' using errcode = 'P0002';
    end if;

    perform admin_log(
        'support.broadcast',
        'support',
        coalesce(p_household::text, 'all'),
        p_reason,
        jsonb_build_object('title', v_title)
    );

    insert into notifications (person_id, household_id, kind, title, body)
    select distinct p.id, p_household, 'support_broadcast', 'Veldrune: ' || v_title, v_body
      from people p
      join memberships m on m.person_id = p.id
     where p.user_id is not null
       and m.starts_on <= current_date
       and (m.ends_on is null or m.ends_on >= current_date)
       and (p_household is null or m.household_id = p_household);

    get diagnostics v_count = row_count;

    insert into support_broadcasts (admin_user_id, audience_household, title, body, recipients)
    values (auth.uid(), p_household, v_title, v_body, v_count);

    return v_count;
end;
$$;

revoke all on function admin_broadcast_audience(uuid) from public, anon;
revoke all on function admin_broadcast(uuid, text, text, text) from public, anon;
grant execute on function admin_broadcast_audience(uuid) to authenticated;
grant execute on function admin_broadcast(uuid, text, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. The legacy disconnect goes through the complete path
-- ---------------------------------------------------------------------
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

    -- Clears calendar_connections and sync_links and notifies the Hosts.
    perform admin_google_disconnect(p_household, p_reason);
end;
$$;

revoke all on function admin_calendar_disconnect(uuid, text) from public, anon;
grant execute on function admin_calendar_disconnect(uuid, text) to authenticated;

-- ---------- Check queries (run after applying) ----------
-- select count(*) from issues where household_id is null;
-- select admin_broadcast_audience(null);
-- select prosrc like '%admin_google_disconnect%' from pg_proc where proname = 'admin_calendar_disconnect';
