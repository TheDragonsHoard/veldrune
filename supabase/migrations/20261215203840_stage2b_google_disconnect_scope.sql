-- =====================================================================
-- Veldrune stage2b_google_disconnect_scope (Dec 15, 2026)
--
-- admin_google_disconnect(household) removed a member's Google connection
-- and sync links in every household that person belongs to, because it
-- joined through memberships instead of reading the connection's own
-- household. Now it touches only the chosen household:
--   - calendar_connections whose household_id is that household (and a
--     legacy row with no household, for an active member of it);
--   - sync_links for that household's events only.
-- The count, the audit entry and the Hosts' notice are unchanged.
--
-- Replaces the version in stage3_admin_dashboard (applied before this one).
-- Not applied by the assistant: run the dry run, then
-- `npx supabase db push --remote --yes` yourself.
-- =====================================================================

create or replace function admin_google_disconnect(p_household uuid, p_reason text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_connected integer;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_reason, ''))) < 10 then
        raise exception 'Give a reason of at least 10 characters.' using errcode = '22023';
    end if;

    select count(*) into v_connected
      from calendar_connections c
     where c.household_id = p_household
        or (c.household_id is null
            and exists (select 1 from memberships m
                         where m.person_id = c.person_id
                           and m.household_id = p_household
                           and m.starts_on <= current_date
                           and (m.ends_on is null or m.ends_on >= current_date)));

    perform admin_log('household.google.disconnect', 'household', p_household::text, p_reason,
                      jsonb_build_object('connections', v_connected));

    delete from calendar_connections c
     where c.household_id = p_household
        or (c.household_id is null
            and exists (select 1 from memberships m
                         where m.person_id = c.person_id
                           and m.household_id = p_household
                           and m.starts_on <= current_date
                           and (m.ends_on is null or m.ends_on >= current_date)));

    delete from sync_links s
     using events e
     where e.id = s.event_id
       and e.household_id = p_household;

    insert into notifications (person_id, household_id, kind, title, body)
    select m.person_id, p_household, 'calendar_disconnect',
           'Google Calendar needs reconnecting',
           'Veldrune Support disconnected it to clear an error. Open Calendar, choose Reconnect, and sign in with the Google account that holds the calendar.'
      from memberships m
      join household_roles r on r.id = m.role_id
      join people p on p.id = m.person_id
     where m.household_id = p_household
       and r.system_key = 'host'
       and m.starts_on <= current_date
       and (m.ends_on is null or m.ends_on >= current_date)
       and p.user_id is not null;

    return v_connected;
end;
$$;

revoke all on function admin_google_disconnect(uuid, text) from public, anon;
grant execute on function admin_google_disconnect(uuid, text) to authenticated;

-- ---------- Check queries (run after applying) ----------
-- select prosrc like '%c.household_id = p_household%' from pg_proc where proname = 'admin_google_disconnect';  -- true
-- select has_function_privilege('anon', 'admin_google_disconnect(uuid, text)', 'execute');                    -- false
