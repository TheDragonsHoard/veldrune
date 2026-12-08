-- =====================================================================
-- Veldrune support_inbox_phase13: the support desk's remaining pieces.
--
--  - Reports carry a category, and the queue can be filtered by it.
--  - A reply returns the event it wrote, so the app can send the same words
--    by email and record how that went (sent, failed, or skipped because the
--    person didn't ask for email or the mail key isn't set).
--  - people.email_notices: each person chooses whether support replies reach
--    their inbox. Off by default.
--  - support_templates: the five replies kept in the database, editable by an
--    admin, each edit logged with its reason.
--  - Broadcasts: one notice to a household or to everyone with a sign-in,
--    always after a count, always with a reason, logged.
--
-- The audit log gains a 'support' target kind for templates and broadcasts.
-- =====================================================================

-- ---------------------------------------------------------------------------
-- 1. Email notices, the person's own choice
-- ---------------------------------------------------------------------------
alter table people add column if not exists email_notices boolean not null default false;

create or replace function my_email_notices()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce((select p.email_notices from people p where p.id = current_person_id()), false);
$$;

create or replace function set_email_notices(p_on boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    me uuid := current_person_id();
begin
    if me is null then
        raise exception 'Sign in first.' using errcode = '42501';
    end if;
    update people set email_notices = coalesce(p_on, false) where id = me;
end;
$$;

revoke all on function my_email_notices() from public, anon;
revoke all on function set_email_notices(boolean) from public, anon;
grant execute on function my_email_notices() to authenticated;
grant execute on function set_email_notices(boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Delivery, on a reply
-- ---------------------------------------------------------------------------
alter table issue_events add column if not exists delivery text;
do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'issue_events_delivery_check') then
        alter table issue_events add constraint issue_events_delivery_check
            check (delivery is null or delivery in ('sent', 'failed', 'skipped'));
    end if;
end;
$$;
alter table issue_events add column if not exists delivery_at timestamptz;
alter table issue_events add column if not exists delivery_error text;

-- ---------------------------------------------------------------------------
-- 3. A report has a category
-- ---------------------------------------------------------------------------
drop function if exists report_issue(uuid, text, text);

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
    if v_person is null or not is_active_member(p_household) then
        raise exception 'You can report a problem in a household you belong to.' using errcode = '42501';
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

-- The queue: the category joined the row and the filters.
drop function if exists admin_issues(text, text);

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
    event_count bigint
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
           (select count(*) from issue_events e where e.issue_id = i.id)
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

-- The event rows gain delivery columns, so the return type changes: drop, then create.
drop function if exists admin_issue_events(uuid);

create or replace function admin_issue_events(p_issue uuid)
returns table (
    id uuid,
    kind text,
    body text,
    status text,
    admin_email text,
    created_at timestamptz,
    delivery text,
    delivery_at timestamptz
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
    select e.id, e.kind, e.body, e.status, u.email::text, e.created_at, e.delivery, e.delivery_at
    from issue_events e
    left join auth.users u on u.id = e.admin_user_id
    where e.issue_id = p_issue
    order by e.created_at;
end;
$$;

revoke all on function admin_issue_events(uuid) from public, anon;
grant execute on function admin_issue_events(uuid) to authenticated;

-- A reply now answers with the event it wrote, so the app can email it and
-- record the outcome on that event.
drop function if exists admin_issue_reply(uuid, text, text);

create or replace function admin_issue_reply(p_issue uuid, p_body text, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_issue issues%rowtype;
    v_event uuid;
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
    values (p_issue, 'reply', auth.uid(), left(btrim(p_body), 4000))
    returning id into v_event;

    if v_issue.reporter_user_id is not null then
        insert into notifications (person_id, household_id, kind, title, body)
        select v_issue.reporter_person_id, v_issue.household_id, 'issue_reply',
               'About your report: ' || left(v_issue.title, 60), left(btrim(p_body), 500);
    end if;

    update issues set updated_at = now() where id = p_issue;
    return v_event;
end;
$$;

revoke all on function admin_issue_reply(uuid, text, text) from public, anon;
grant execute on function admin_issue_reply(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Reply templates, kept in the database
-- ---------------------------------------------------------------------------
create table if not exists support_templates (
    id uuid primary key default gen_random_uuid(),
    name text not null unique check (length(btrim(name)) between 1 and 60),
    body text not null check (length(btrim(body)) between 1 and 4000),
    updated_at timestamptz not null default now(),
    updated_by uuid references auth.users (id) on delete set null
);

alter table support_templates enable row level security;
revoke all on support_templates from anon, authenticated;

insert into support_templates (name, body) values
    ('Bug acknowledged', E'Thank you for telling us — we can see what you described and we''re looking into it.\n\nWe''ll write again here as soon as we have something to share. You do not need to do anything in the meantime.'),
    ('Fix shipped', E'This is fixed and live now. Reload Veldrune (or close and reopen it on your phone) and the problem should be gone.\n\nThank you for the clear report — it made this quick to find. If anything still looks wrong, reply here and we''ll take another look.'),
    ('Need more details', E'Thanks for the report. Could you tell us a little more so we can find it?\n\n- What you tapped just before it happened\n- What you expected, and what happened instead\n- Whether it happens every time\n\nA photo or screenshot helps if you can add one.'),
    ('Calendar reconnect steps', E'Your Google Calendar connection needs renewing. This takes about a minute:\n\n1. Open Veldrune and go to Calendar.\n2. Choose Reconnect (or Connect Google Calendar) and sign in with the Google account that holds the calendar.\n3. Allow Veldrune to see and edit calendar events.\n\nIf the button reports an error, try a private window with extensions off, then tell us what it said.'),
    ('Account locked', E'We''ve re-enabled sign-in for your account. Open Veldrune and sign in with your usual email and password; if you don''t remember it, use Forgot password on the sign-in screen.\n\nIf you still can''t get in, reply here and we''ll look again.')
on conflict (name) do nothing;

create or replace function admin_support_templates()
returns table (
    id uuid,
    name text,
    body text,
    updated_at timestamptz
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
    return query select t.id, t.name, t.body, t.updated_at from support_templates t order by t.name;
end;
$$;

create or replace function admin_save_support_template(
    p_id uuid,
    p_name text,
    p_body text,
    p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_id uuid := p_id;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_name, ''))) < 1 or length(btrim(coalesce(p_body, ''))) < 1 then
        raise exception 'Give the template a name and some words.' using errcode = '22023';
    end if;

    if v_id is null then
        perform admin_log('support.template.create', 'support', 'new', p_reason, jsonb_build_object('name', btrim(p_name)));
        insert into support_templates (name, body, updated_by)
        values (left(btrim(p_name), 60), left(btrim(p_body), 4000), auth.uid())
        returning id into v_id;
    else
        perform admin_log('support.template.edit', 'support', v_id::text, p_reason, jsonb_build_object('name', btrim(p_name)));
        update support_templates
           set name = left(btrim(p_name), 60),
               body = left(btrim(p_body), 4000),
               updated_at = now(),
               updated_by = auth.uid()
         where id = v_id;
        if not found then
            raise exception 'That template is gone.' using errcode = 'P0002';
        end if;
    end if;

    return v_id;
end;
$$;

revoke all on function admin_support_templates() from public, anon;
revoke all on function admin_save_support_template(uuid, text, text, text) from public, anon;
grant execute on function admin_support_templates() to authenticated;
grant execute on function admin_save_support_template(uuid, text, text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Broadcasts
-- ---------------------------------------------------------------------------
create table if not exists support_broadcasts (
    id uuid primary key default gen_random_uuid(),
    admin_user_id uuid references auth.users (id) on delete set null,
    audience_household uuid references households (id) on delete set null,
    title text not null,
    body text not null,
    recipients integer not null default 0,
    created_at timestamptz not null default now()
);

alter table support_broadcasts enable row level security;
revoke all on support_broadcasts from anon, authenticated;

-- The number the confirmation step shows, before anything is sent.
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
       and (m.ends_on is null or m.ends_on >= current_date)
       and (p_household is null or (m.household_id = p_household and m.ends_on is null));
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
       and (m.ends_on is null or m.ends_on >= current_date)
       and (p_household is null or (m.household_id = p_household and m.ends_on is null));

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

-- ---------------------------------------------------------------------------
-- 6. The log accepts a support target
-- ---------------------------------------------------------------------------
alter table admin_audit_log drop constraint if exists admin_audit_log_target_kind_check;
alter table admin_audit_log
    add constraint admin_audit_log_target_kind_check
    check (target_kind in ('user', 'household', 'issue', 'integration', 'support'));

-- ---------- Check queries (run after applying) ----------
-- select count(*) from support_templates;                  -- 5
-- select has_table_privilege('authenticated', 'support_templates', 'select');  -- false
-- select admin_broadcast_audience(null);                   -- a count, admin only
-- select conname from pg_constraint where conname = 'admin_audit_log_target_kind_check';
