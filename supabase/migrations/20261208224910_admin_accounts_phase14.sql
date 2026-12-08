-- =====================================================================
-- Veldrune admin_accounts_phase14: the second half of the support desk.
--
--  - The person's data download now carries their email-notice choice and
--    their own support reports with the replies to them.
--  - A platform admin can export a user's account metadata, close an account
--    (with the user's own close rules, then the sign-in is deleted), see a
--    user's timeline, send a password reset, read and revoke pending household
--    invitations, preview and change a role's permissions, disconnect Google
--    with reconnect steps, and preview/reset a household's schedules.
--  - Replies record the mail service's id, so a signed webhook can mark them
--    delivered (or failed). Delivery now allows 'delivered'.
--
-- Every action checks is_platform_admin(), needs a reason of 10 characters, and
-- writes admin_audit_log before changing anything. No private content (message
-- bodies, event titles, recipes, health data) is returned.
-- =====================================================================

-- ---------------------------------------------------------------------------
-- 1. Delivery: the mail service's id, and the delivered state
-- ---------------------------------------------------------------------------
alter table issue_events add column if not exists delivery_id text;
create index if not exists issue_events_delivery_id_idx
    on issue_events (delivery_id) where delivery_id is not null;

alter table issue_events drop constraint if exists issue_events_delivery_check;
alter table issue_events
    add constraint issue_events_delivery_check
    check (delivery is null or delivery in ('sent', 'delivered', 'failed', 'skipped'));

-- ---------------------------------------------------------------------------
-- 2. The person's own download gains email notices and support replies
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
                           'replies', coalesce((
                               select jsonb_agg(jsonb_build_object('body', e.body, 'at', e.created_at) order by e.created_at)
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
-- 3. A user's account export (metadata only)
-- ---------------------------------------------------------------------------
create or replace function admin_export_user(p_user uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_people uuid;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if p_user is null or not exists (select 1 from auth.users u where u.id = p_user) then
        raise exception 'That account is gone.' using errcode = 'P0002';
    end if;

    perform admin_log('user.export', 'user', p_user::text, p_reason, null);

    select p.id into v_people from people p where p.user_id = p_user;

    return jsonb_build_object(
        'exported_at', now(),
        'account', (select jsonb_build_object(
                               'email', u.email,
                               'created_at', u.created_at,
                               'confirmed_at', u.confirmed_at,
                               'last_sign_in_at', u.last_sign_in_at,
                               'banned_until', u.banned_until)
                      from auth.users u where u.id = p_user),
        'profile', (select jsonb_build_object(
                               'display_name', p.display_name,
                               'handle', p.handle,
                               'email_notices', p.email_notices,
                               'created_at', p.created_at)
                      from people p where p.id = v_people),
        'households', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'household', h.name,
                       'role', r.name,
                       'starts_on', m.starts_on,
                       'ends_on', m.ends_on
                   ) order by m.starts_on)
              from memberships m
              join households h on h.id = m.household_id
              join household_roles r on r.id = m.role_id
             where m.person_id = v_people
        ), '[]'::jsonb),
        'counts', jsonb_build_object(
            'support_reports', (select count(*) from issues i where i.reporter_user_id = p_user),
            'notifications', (select count(*) from notifications n where n.person_id = v_people),
            'rewards_cards', (select count(*) from rewards_cards c where c.owner_id = v_people),
            'own_lists', (select count(*) from lists l where l.scope = 'person' and l.scope_ref = v_people)
        ),
        'support', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'title', i.title,
                       'category', i.category,
                       'status', i.status,
                       'created_at', i.created_at,
                       'replies', coalesce((
                           select jsonb_agg(jsonb_build_object('body', e.body, 'at', e.created_at) order by e.created_at)
                             from issue_events e
                            where e.issue_id = i.id and e.kind = 'reply'
                       ), '[]'::jsonb)
                   ) order by i.created_at desc)
              from issues i
             where i.reporter_user_id = p_user
        ), '[]'::jsonb)
    );
end;
$$;
revoke all on function admin_export_user(uuid, text) from public, anon;
grant execute on function admin_export_user(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Closing someone else's account: the same rules the person's own close
--    uses, run with their own claims, then the sign-in is removed by
--    admin-actions with the service role.
-- ---------------------------------------------------------------------------
create or replace function admin_close_account(p_user uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_previous text := current_setting('request.jwt.claims', true);
    v_result jsonb;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if p_user is null or not exists (select 1 from auth.users u where u.id = p_user) then
        raise exception 'That account is gone.' using errcode = 'P0002';
    end if;
    if not exists (select 1 from people p where p.user_id = p_user) then
        raise exception 'That account is no longer in the app.' using errcode = 'P0002';
    end if;

    perform admin_log('user.delete', 'user', p_user::text, p_reason, null);

    -- The close rules read auth.uid(): run them as the person being closed.
    perform set_config('request.jwt.claims', jsonb_build_object('sub', p_user, 'role', 'authenticated')::text, true);
    v_result := close_my_account_base();
    perform set_config('request.jwt.claims', coalesce(v_previous, ''), true);

    return v_result;
end;
$$;
revoke all on function admin_close_account(uuid, text) from public, anon;
grant execute on function admin_close_account(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Invitations
-- ---------------------------------------------------------------------------
create or replace function admin_invitations(p_household uuid default null)
returns table (
    id uuid,
    household_id uuid,
    household_name text,
    email text,
    role_name text,
    status text,
    invited_by_name text,
    created_at timestamptz,
    expires_at timestamptz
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
    select i.id, i.household_id, h.name, i.email, r.name, i.status, p.display_name,
           i.created_at, i.expires_at
    from household_invitations i
    join households h on h.id = i.household_id
    join household_roles r on r.id = i.role_id
    left join people p on p.id = i.invited_by
    where (p_household is null or i.household_id = p_household)
      and i.status = 'pending'
    order by i.created_at desc;
end;
$$;
revoke all on function admin_invitations(uuid) from public, anon;
grant execute on function admin_invitations(uuid) to authenticated;

create or replace function admin_cancel_invitation(p_invitation uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_inv household_invitations%rowtype;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_reason, ''))) < 10 then
        raise exception 'Give a reason of at least 10 characters.' using errcode = '22023';
    end if;

    select * into v_inv from household_invitations where id = p_invitation and status = 'pending';
    if not found then
        raise exception 'That invitation is no longer pending.' using errcode = 'P0002';
    end if;

    perform admin_log('household.invitation.cancel', 'household', v_inv.household_id::text, p_reason,
                      jsonb_build_object('email', v_inv.email));

    update household_invitations set status = 'revoked', responded_at = now() where id = p_invitation;
end;
$$;
revoke all on function admin_cancel_invitation(uuid, text) from public, anon;
grant execute on function admin_cancel_invitation(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 6. Roles and permissions
-- ---------------------------------------------------------------------------
create or replace function admin_role_permissions(p_role uuid)
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_perms text[];
begin
    if not is_platform_admin() then
        return '{}';
    end if;
    select r.permissions into v_perms from household_roles r where r.id = p_role;
    return coalesce(v_perms, '{}');
end;
$$;
revoke all on function admin_role_permissions(uuid) from public, anon;
grant execute on function admin_role_permissions(uuid) to authenticated;

create or replace function admin_set_role_permissions(p_role uuid, p_permissions text[], p_reason text)
returns text[]
language plpgsql
security definer
set search_path = public
as $$
declare
    v_before text[];
    v_household uuid;
    v_allowed text[] := array['manage_household', 'manage_members', 'manage_roles', 'manage_calendar', 'manage_content'];
    v_after text[] := coalesce(p_permissions, '{}');
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_reason, ''))) < 10 then
        raise exception 'Give a reason of at least 10 characters.' using errcode = '22023';
    end if;
    if not v_after <@ v_allowed then
        raise exception 'That permission does not exist.' using errcode = '22023';
    end if;

    select r.permissions, r.household_id into v_before, v_household
      from household_roles r where r.id = p_role;
    if not found then
        raise exception 'That role is gone.' using errcode = 'P0002';
    end if;

    perform admin_log('household.role.permissions', 'household', v_household::text, p_reason,
                      jsonb_build_object('role', p_role, 'before', to_jsonb(coalesce(v_before, '{}')), 'after', to_jsonb(v_after)));

    update household_roles set permissions = v_after where id = p_role;
    return v_after;
end;
$$;
revoke all on function admin_set_role_permissions(uuid, text[], text) from public, anon;
grant execute on function admin_set_role_permissions(uuid, text[], text) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Disconnecting Google, with the reconnect steps for the Hosts
-- ---------------------------------------------------------------------------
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
      join memberships m on m.person_id = c.person_id
     where m.household_id = p_household and m.ends_on is null;

    perform admin_log('household.google.disconnect', 'household', p_household::text, p_reason,
                      jsonb_build_object('connections', v_connected));

    delete from calendar_connections c
     using memberships m
     where m.person_id = c.person_id and m.household_id = p_household;

    delete from sync_links s
     using memberships m
     where m.person_id = s.person_id and m.household_id = p_household;

    insert into notifications (person_id, household_id, kind, title, body)
    select m.person_id, p_household, 'calendar_disconnect',
           'Google Calendar needs reconnecting',
           'Veldrune Support disconnected it to clear an error. Open Calendar, choose Reconnect, and sign in with the Google account that holds the calendar.'
      from memberships m
      join household_roles r on r.id = m.role_id
      join people p on p.id = m.person_id
     where m.household_id = p_household
       and r.system_key = 'host'
       and m.ends_on is null
       and p.user_id is not null;

    return v_connected;
end;
$$;
revoke all on function admin_google_disconnect(uuid, text) from public, anon;
grant execute on function admin_google_disconnect(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 8. Schedule preview and reset
-- ---------------------------------------------------------------------------
create or replace function admin_schedule_preview(p_household uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not is_platform_admin() then
        return null;
    end if;

    return jsonb_build_object(
        'shopping_checked', (
            select count(*) from list_items i
              join lists l on l.id = i.list_id
             where l.household_id = p_household and i.checked_at is not null
        ),
        'chores_scheduled', (
            select count(*) from chore_assignments a
             where a.household_id = p_household and a.status in ('proposed', 'scheduled')
        ),
        'chores_pushed', (
            select count(*) from one_off_chores o
             where o.household_id = p_household and o.status = 'open'
        ),
        'pet_care_today', (
            select count(*) from pet_logs l
             where l.household_id = p_household and l.logged_on = current_date
        )
    );
end;
$$;
revoke all on function admin_schedule_preview(uuid) from public, anon;
grant execute on function admin_schedule_preview(uuid) to authenticated;

create or replace function admin_reset_schedules(
    p_household uuid,
    p_shopping boolean,
    p_chores boolean,
    p_pets boolean,
    p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_before jsonb;
    v_shopping integer := 0;
    v_chores integer := 0;
    v_pushed integer := 0;
    v_pets integer := 0;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_reason, ''))) < 10 then
        raise exception 'Give a reason of at least 10 characters.' using errcode = '22023';
    end if;
    if not (coalesce(p_shopping, false) or coalesce(p_chores, false) or coalesce(p_pets, false)) then
        raise exception 'Choose at least one schedule to reset.' using errcode = '22023';
    end if;

    v_before := admin_schedule_preview(p_household);
    perform admin_log('household.schedules.reset', 'household', p_household::text, p_reason,
                      jsonb_build_object('preview', v_before, 'shopping', p_shopping, 'chores', p_chores, 'pets', p_pets));

    if p_shopping then
        with gone as (
            delete from list_items i
             using lists l
             where l.id = i.list_id and l.household_id = p_household and i.checked_at is not null
            returning 1
        )
        select count(*) into v_shopping from gone;
    end if;

    if p_chores then
        with gone as (
            delete from chore_assignments a
             where a.household_id = p_household and a.status in ('proposed', 'scheduled')
            returning 1
        )
        select count(*) into v_chores from gone;

        with gone as (
            delete from one_off_chores o
             where o.household_id = p_household and o.status = 'open'
            returning 1
        )
        select count(*) into v_pushed from gone;
    end if;

    if p_pets then
        with gone as (
            delete from pet_logs l
             where l.household_id = p_household and l.logged_on = current_date
            returning 1
        )
        select count(*) into v_pets from gone;
    end if;

    return jsonb_build_object(
        'shopping_checked', v_shopping,
        'chores_scheduled', v_chores,
        'chores_pushed', v_pushed,
        'pet_care_today', v_pets
    );
end;
$$;
revoke all on function admin_reset_schedules(uuid, boolean, boolean, boolean, text) from public, anon;
grant execute on function admin_reset_schedules(uuid, boolean, boolean, boolean, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 9. A user's timeline: account, households, reports, admin actions. No content.
-- ---------------------------------------------------------------------------
create or replace function admin_user_timeline(p_user uuid)
returns table (
    kind text,
    at timestamptz,
    title text,
    detail text
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_person uuid;
begin
    if not is_platform_admin() then
        return;
    end if;

    select p.id into v_person from people p where p.user_id = p_user;

    return query
    select 'account', u.created_at, 'Signed up', u.email::text
      from auth.users u where u.id = p_user
    union all
    select 'account', u.confirmed_at, 'Email confirmed', null
      from auth.users u where u.id = p_user and u.confirmed_at is not null
    union all
    select 'account', u.last_sign_in_at, 'Last sign-in', null
      from auth.users u where u.id = p_user and u.last_sign_in_at is not null
    union all
    select 'household', m.starts_on::timestamptz, 'Joined ' || h.name, r.name
      from memberships m
      join households h on h.id = m.household_id
      join household_roles r on r.id = m.role_id
     where m.person_id = v_person
    union all
    select 'household', m.ends_on::timestamptz, 'Left ' || h.name, r.name
      from memberships m
      join households h on h.id = m.household_id
      join household_roles r on r.id = m.role_id
     where m.person_id = v_person and m.ends_on is not null
    union all
    select 'support', i.created_at, 'Reported: ' || i.title, i.status || ' · ' || i.category
      from issues i where i.reporter_user_id = p_user
    union all
    select 'admin', a.created_at, a.action, a.reason
      from admin_audit_log a
     where a.target_kind = 'user' and a.target_id = p_user::text
    order by 2 desc nulls last;
end;
$$;
revoke all on function admin_user_timeline(uuid) from public, anon;
grant execute on function admin_user_timeline(uuid) to authenticated;

-- ---------- Check queries (run after applying) ----------
-- select count(*) from admin_support_templates(); -- still 5
-- select admin_schedule_preview(null);            -- null for a non-admin
-- select conname from pg_constraint where conname = 'issue_events_delivery_check';
-- select has_function_privilege('anon', 'admin_close_account(uuid, text)', 'execute'); -- false
