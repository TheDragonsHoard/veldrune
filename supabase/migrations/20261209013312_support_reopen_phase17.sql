-- =====================================================================
-- Veldrune support_reopen_phase17 (Dec 9, 2026)
--
--  - A reporter's message on a resolved report puts it back in the queue:
--    status 'open' again, with a status entry on the report's history, so a
--    report closed too early doesn't stay closed.
--  - The admins' bell notification says when a report was reopened.
--  - issues.admins_notified_at records when the team was last emailed about a
--    reporter's message. admin-actions sets it, at most once per report per
--    five minutes, so a run of messages cannot exhaust the mail quota.
--
-- Nothing else changes: the reporter still cannot read the internal thread,
-- internal notes are still never returned, and the notification is the same
-- kind that already reaches every platform admin with a household.
-- =====================================================================

-- ---------------------------------------------------------------------------
-- 1. When the team was last emailed about this report
-- ---------------------------------------------------------------------------
alter table issues add column if not exists admins_notified_at timestamptz;

-- ---------------------------------------------------------------------------
-- 2. Writing back on your own report, and reopening it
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
    v_reopened boolean := false;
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

    -- A resolved report the reporter is still writing about is not resolved.
    if v_issue.status = 'resolved' then
        v_reopened := true;
        update issues set status = 'open', updated_at = now() where id = p_issue;
        insert into issue_events (issue_id, kind, admin_user_id, body, status)
        values (p_issue, 'status', null, 'Reopened by the reporter''s message', 'open');
    else
        update issues set updated_at = now() where id = p_issue;
    end if;

    -- Best effort: tell the platform admins who also have a household. Those
    -- without one hear about it by email (admin-actions, notify_reporter_reply).
    insert into notifications (person_id, household_id, kind, title, body)
    select distinct on (p.id) p.id, m.household_id,
           'support_reporter_reply',
           case when v_reopened
                then 'A reporter reopened a resolved report'
                else 'New message on a support report'
           end,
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

-- ---------- Check queries (run after applying) ----------
-- select status, admins_notified_at from issues order by created_at desc limit 5;
-- select kind, status, body from issue_events order by created_at desc limit 5;
-- select has_function_privilege('anon', 'reply_to_my_issue(uuid, text)', 'execute'); -- false
