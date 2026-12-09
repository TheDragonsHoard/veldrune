-- =====================================================================
-- Veldrune support_digest_status_fix_phase22 (Dec 9, 2026)
--
-- support_digest_status_phase21 wrote a manual send's channels as detail
-- {"manual": true, "bell": true, "email": false}, while the status function read
-- detail->>'bell' as a number. A manual send would therefore break "Last run".
-- The manual send now names its channels bell_choice and email_choice, and the
-- status function reads a count only when the value really is a number.
-- =====================================================================

create or replace function admin_send_support_digest(
    p_reason text,
    p_bell boolean default true,
    p_email boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_bell int;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if not coalesce(p_bell, true) and not coalesce(p_email, true) then
        raise exception 'Choose the bell, the email, or both.' using errcode = '22023';
    end if;

    perform admin_log(
        'support.digest',
        'support',
        to_char(now(), 'YYYY-MM-DD HH24:MI'),
        p_reason,
        jsonb_build_object(
            'manual', true,
            'bell_choice', coalesce(p_bell, true),
            'email_choice', coalesce(p_email, true)
        )
    );

    v_bell := send_support_digest_internal(true, coalesce(p_bell, true), coalesce(p_email, true));
    return jsonb_build_object('bell', v_bell, 'email', coalesce(p_email, true));
end;
$$;

revoke all on function admin_send_support_digest(text, boolean, boolean) from public, anon;
grant execute on function admin_send_support_digest(text, boolean, boolean) to authenticated;

create or replace function admin_support_digest_status()
returns table (
    last_run_at timestamptz,
    last_run_by text,
    last_bell int,
    last_manual boolean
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
    select a.created_at,
           coalesce(a.admin_email, 'System'),
           case
               when jsonb_typeof(a.detail -> 'bell') = 'number' then (a.detail ->> 'bell')::int
               else 0
           end,
           coalesce((a.detail ->> 'manual')::boolean, false)
    from admin_audit_log a
    where a.action = 'support.digest'
    order by a.id desc
    limit 1;
end;
$$;

revoke all on function admin_support_digest_status() from public, anon;
grant execute on function admin_support_digest_status() to authenticated;

-- ---------- Check queries (run after applying) ----------
-- select * from admin_support_digest_status(); -- no error, admin only
