-- =====================================================================
-- Veldrune support_digest_email_phase19 (Dec 9, 2026)
--
--  - The daily summary also reaches platform admins who have no household,
--    by email: send_support_digest() asks the support-digest function through
--    pg_net when at least one such admin asked for the summary.
--  - The secret and the function's address live in Vault, generated here, so
--    there is nothing to copy by hand; support_digest_secret() is the service
--    role's alone.
--  - people.support_digest: each admin can turn the daily summary off. It
--    skips the bell and the email alike. On by default.
--
-- The email names report titles and statuses only: no description, no thread.
-- =====================================================================

-- ---------------------------------------------------------------------------
-- 1. A secret and an address for the daily email
-- ---------------------------------------------------------------------------
select vault.create_secret(
    replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', ''),
    'support_digest_hook_secret',
    'Shared by send_support_digest() and the support-digest function'
)
where not exists (select 1 from vault.secrets where name = 'support_digest_hook_secret');

-- The function sits beside find-deals, so its address is the deals address
-- with the last part changed. If that entry is missing, the job simply sends
-- no email (the bell copy is unaffected).
select vault.create_secret(
    regexp_replace(d.decrypted_secret, '/find-deals/?$', '/support-digest'),
    'support_digest_function_url',
    'The support-digest function'
)
from vault.decrypted_secrets d
where d.name = 'deals_function_url'
  and d.decrypted_secret ~ '/find-deals/?$'
  and not exists (select 1 from vault.secrets s where s.name = 'support_digest_function_url');

create or replace function support_digest_secret()
returns text
language sql
stable
security definer
set search_path = public
as $$
    select decrypted_secret from vault.decrypted_secrets where name = 'support_digest_hook_secret';
$$;

revoke all on function support_digest_secret() from public, anon, authenticated;
grant execute on function support_digest_secret() to service_role;

-- ---------------------------------------------------------------------------
-- 2. Each admin's own choice
-- ---------------------------------------------------------------------------
alter table people add column if not exists support_digest boolean not null default true;

create or replace function my_support_digest()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select coalesce((select p.support_digest from people p where p.id = current_person_id()), true);
$$;

create or replace function set_support_digest(p_on boolean)
returns boolean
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
    update people set support_digest = coalesce(p_on, true) where id = me;
    return coalesce(p_on, true);
end;
$$;

revoke all on function my_support_digest() from public, anon;
revoke all on function set_support_digest(boolean) from public, anon;
grant execute on function my_support_digest() to authenticated;
grant execute on function set_support_digest(boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. The daily summary: bell where there is a household, email where not
-- ---------------------------------------------------------------------------
create or replace function send_support_digest()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_waiting int;
    v_titles text;
    v_body text;
    v_sent int := 0;
    v_emailless int := 0;
    v_url text;
    v_secret text;
begin
    select count(*) into v_waiting
    from issues
    where status in ('open', 'in_progress');
    if v_waiting = 0 then
        return 0;
    end if;

    select string_agg(s.title, '; ' order by s.created_at desc)
      into v_titles
    from (select title, created_at
            from issues
           where status in ('open', 'in_progress')
           order by created_at desc
           limit 5) s;

    v_body := left(
        v_waiting || case when v_waiting = 1 then ' report is waiting: ' else ' reports are waiting: ' end
        || coalesce(v_titles, '')
        || case when v_waiting > 5 then ' (and ' || (v_waiting - 5) || ' more)' else '' end,
        500);

    insert into notifications (person_id, household_id, kind, title, body)
    select distinct on (p.id) p.id, m.household_id, 'support_digest',
           'Support: ' || v_waiting || case when v_waiting = 1 then ' report waiting' else ' reports waiting' end,
           v_body
    from platform_admins pa
    join people p on p.user_id = pa.user_id
    join memberships m on m.person_id = p.id
     and m.starts_on <= current_date
     and (m.ends_on is null or m.ends_on >= current_date)
    where p.support_digest
      and not exists (
            select 1 from notifications n
             where n.person_id = p.id
               and n.kind = 'support_digest'
               and n.created_at >= date_trunc('day', now() at time zone 'utc')
          )
    order by p.id, m.starts_on;

    get diagnostics v_sent = row_count;

    -- Admins with no household have no bell to put the summary in. Ask the
    -- function for the email copy, once, and only when someone wants it.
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
                body := jsonb_build_object('action', 'digest'),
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

revoke all on function send_support_digest() from public, anon, authenticated;
grant execute on function send_support_digest() to service_role;

-- ---------------------------------------------------------------------------
-- 4. The person's download carries the choice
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
        'support_digest', coalesce((select p.support_digest from people p where p.id = me), true),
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

-- ---------- Check queries (run after applying) ----------
-- select name from vault.secrets where name like 'support_digest%';
-- select my_support_digest(); -- true by default
-- select has_function_privilege('authenticated', 'support_digest_secret()', 'execute'); -- false
-- select has_function_privilege('service_role', 'support_digest_secret()', 'execute'); -- true
