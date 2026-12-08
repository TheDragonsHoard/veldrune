-- =====================================================================
-- Veldrune support_visibility_phase15 (Dec 8, 2026)
--
--  - my_issue_replies(): the replies support wrote on the person's own reports,
--    with the delivery state of each (in the app only, sent, delivered, email
--    failed). Only their reports; never an internal note.
--  - admin_audit_page(): the audit log filtered by action group and search,
--    paged by id, for the dashboard's "Load older".
-- =====================================================================

create or replace function my_issue_replies()
returns table (
    issue_id uuid,
    body text,
    created_at timestamptz,
    delivery text
)
language sql
stable
security definer
set search_path = public
as $$
    select e.issue_id, e.body, e.created_at, e.delivery
    from issue_events e
    join issues i on i.id = e.issue_id
    where i.reporter_user_id = auth.uid()
      and e.kind = 'reply'
    order by e.created_at;
$$;

revoke all on function my_issue_replies() from public, anon;
grant execute on function my_issue_replies() to authenticated;

create or replace function admin_audit_page(
    p_group text default null,
    p_search text default null,
    p_before bigint default null,
    p_limit int default 50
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

revoke all on function admin_audit_page(text, text, bigint, integer) from public, anon;
grant execute on function admin_audit_page(text, text, bigint, integer) to authenticated;

-- ---------- Check queries (run after applying) ----------
-- select count(*) from my_issue_replies();          -- your own replies only
-- select count(*) from admin_audit_page(null, null, null, 50); -- 0 unless an admin
-- select has_function_privilege('anon', 'admin_audit_page(text, text, bigint, integer)', 'execute'); -- false
