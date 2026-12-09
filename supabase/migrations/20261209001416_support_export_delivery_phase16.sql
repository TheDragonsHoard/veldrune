-- =====================================================================
-- Veldrune support_export_delivery_phase16 (Dec 9, 2026)
--
--  - The person's own download now carries each support reply's delivery and
--    delivery time, and their own messages in the thread.
--  - A reporter can write back on their own report (kind 'reporter'); the
--    platform admins who have a household get a bell notification.
--  - my_issue_replies() returns both sides of the thread, so the person sees
--    their own message beside support's replies.
--  - admin_audit_page() gains a date range (p_from, p_to).
--
-- Internal notes (kind 'note') are never returned to the reporter.
-- =====================================================================

-- ---------------------------------------------------------------------------
-- 1. A reporter's message is a kind of event
-- ---------------------------------------------------------------------------
alter table issue_events drop constraint if exists issue_events_kind_check;
alter table issue_events
    add constraint issue_events_kind_check
    check (kind in ('note', 'reply', 'reporter', 'status'));

-- ---------------------------------------------------------------------------
-- 2. The thread both ways, for the reporter
-- ---------------------------------------------------------------------------
drop function if exists my_issue_replies();

create or replace function my_issue_replies()
returns table (
    issue_id uuid,
    kind text,
    body text,
    created_at timestamptz,
    delivery text
)
language sql
stable
security definer
set search_path = public
as $$
    select e.issue_id, e.kind, e.body, e.created_at, e.delivery
    from issue_events e
    join issues i on i.id = e.issue_id
    where i.reporter_user_id = auth.uid()
      and e.kind in ('reply', 'reporter')
    order by e.created_at;
$$;

revoke all on function my_issue_replies() from public, anon;
grant execute on function my_issue_replies() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Writing back on your own report
-- ---------------------------------------------------------------------------
create or replace function reply_to_my_issue(p_issue uuid, p_body text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_issue issues%rowtype;
    v_event uuid;
    v_body text := left(btrim(coalesce(p_body, '')), 4000);
begin
    if auth.uid() is null then
        raise exception 'Sign in first.' using errcode = '42501';
    end if;

    select * into v_issue from issues where id = p_issue and reporter_user_id = auth.uid();
    if not found then
        raise exception 'That report is not yours.' using errcode = '42501';
    end if;
    if length(v_body) < 1 then
        raise exception 'Write your message first.' using errcode = '22023';
    end if;

    insert into issue_events (issue_id, kind, admin_user_id, body)
    values (p_issue, 'reporter', null, v_body)
    returning id into v_event;

    update issues set updated_at = now() where id = p_issue;

    -- Best effort: tell the platform admins who also have a household.
    insert into notifications (person_id, household_id, kind, title, body)
    select distinct on (p.id) p.id, m.household_id,
           'support_reporter_reply',
           'New message on a support report',
           left(v_issue.title || ': ' || v_body, 500)
      from platform_admins pa
      join people p on p.user_id = pa.user_id
      join memberships m on m.person_id = p.id
       and m.starts_on <= current_date
       and (m.ends_on is null or m.ends_on >= current_date)
     order by p.id, m.starts_on;

    return v_event;
end;
$$;

revoke all on function reply_to_my_issue(uuid, text) from public, anon;
grant execute on function reply_to_my_issue(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. The download keeps the delivery state and both sides of the thread
-- ---------------------------------------------------------------------------
create or replace function export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    me uuid := current_person_id();
begin
    return export_my_data_base() || jsonb_build_object(
        'weather_location', (select jsonb_build_object('mode', w.mode, 'zip', w.zip, 'lat', w.lat, 'lon', w.lon, 'updated_at', w.updated_at)
                             from person_weather w where w.user_id = auth.uid()),
        'emergency_card', (select to_jsonb(c) - 'person_id' - 'updated_by' from emergency_cards c where c.person_id = me),
        'appearance', (select jsonb_build_object('palette', a.palette, 'mode', a.mode, 'contrast', a.contrast, 'updated_at', a.updated_at)
                       from person_appearance a where a.user_id = auth.uid()),
        'email_notices', coalesce((select p.email_notices from people p where p.id = me), false),
        'support', coalesce((
            select jsonb_agg(
                       jsonb_build_object(
                           'id', i.id,
                           'title', i.title,
                           'category', i.category,
                           'status', i.status,
                           'created_at', i.created_at,
                           'messages', coalesce((
                               select jsonb_agg(jsonb_build_object(
                                          'kind', e.kind,
                                          'body', e.body,
                                          'at', e.created_at,
                                          'delivery', e.delivery,
                                          'delivery_at', e.delivery_at
                                      ) order by e.created_at)
                                 from issue_events e
                                where e.issue_id = i.id and e.kind in ('reply', 'reporter')
                           ), '[]'::jsonb),
                           'replies', coalesce((
                               select jsonb_agg(jsonb_build_object(
                                          'body', e.body,
                                          'at', e.created_at,
                                          'delivery', e.delivery,
                                          'delivery_at', e.delivery_at
                                      ) order by e.created_at)
                                 from issue_events e
                                where e.issue_id = i.id and e.kind = 'reply'
                           ), '[]'::jsonb)
                       ) order by i.created_at desc
                   )
              from issues i
             where i.reporter_user_id = auth.uid()
        ), '[]'::jsonb)
    );
end;
$$;
revoke all on function export_my_data() from public, anon;
grant execute on function export_my_data() to authenticated;

-- ---------------------------------------------------------------------------
-- 5. The audit log gains a date range
-- ---------------------------------------------------------------------------
drop function if exists admin_audit_page(text, text, bigint, integer);

create or replace function admin_audit_page(
    p_group text default null,
    p_search text default null,
    p_before bigint default null,
    p_limit int default 50,
    p_from date default null,
    p_to date default null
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
begin
    if not is_platform_admin() then
        return;
    end if;

    return query
    select a.id, a.admin_email, a.action, a.target_kind, a.target_id, a.reason, a.detail, a.created_at
    from admin_audit_log a
    where (p_before is null or a.id < p_before)
      and (p_from is null or a.created_at >= p_from::timestamptz)
      and (p_to is null or a.created_at < (p_to + 1)::timestamptz)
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

revoke all on function admin_audit_page(text, text, bigint, integer, date, date) from public, anon;
grant execute on function admin_audit_page(text, text, bigint, integer, date, date) to authenticated;

-- ---------- Check queries (run after applying) ----------
-- select kind from my_issue_replies() order by created_at desc limit 3;
-- select count(*) from admin_audit_page(null, null, null, 50, current_date, current_date); -- today, admin only
-- select has_function_privilege('anon', 'reply_to_my_issue(uuid, text)', 'execute'); -- false
