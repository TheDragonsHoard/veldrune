-- =====================================================================
-- Veldrune admin_access_phase10: a report goes through report_issue().
--
-- admin_dashboard_phase9 gave issues an insert policy for "a person files
-- their own report", but report_issue() already does that and also limits
-- each person to five open reports. The policy let a member insert rows
-- straight into the table and skip that limit, so it is dropped and the
-- table's write grants go with it. The function is security definer and
-- still writes; nothing in the app inserts directly.
--
-- Access itself is unchanged and server-side: platform_admins, checked by
-- is_platform_admin() inside every admin_* function, and /admin is the only
-- page that uses them. The Admin link lives in the top bar (desktop) and the
-- phone menu; nothing on a household page links here.
-- =====================================================================

drop policy if exists issues_insert on issues;

revoke insert, update, delete on issues from anon, authenticated;

-- issue_events never had a write policy; state the grants plainly so a later
-- default privilege can't quietly add one.
revoke insert, update, delete on issue_events from anon, authenticated;

-- ---------- Check queries (run after applying) ----------
-- select count(*) from pg_policies where tablename = 'issues' and cmd = 'INSERT';       -- 0
-- select has_table_privilege('authenticated', 'issues', 'insert');                      -- false
-- select has_table_privilege('anon', 'issues', 'insert');                               -- false
-- select has_function_privilege('authenticated', 'report_issue(uuid,text,text)', 'execute'); -- true
