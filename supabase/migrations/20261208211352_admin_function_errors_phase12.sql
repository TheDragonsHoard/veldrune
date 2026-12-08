-- =====================================================================
-- Veldrune admin_function_errors_phase12: an Edge Function's errors reach
-- the same log as the browser's.
--
-- Until now app_errors only knew about crashes in the app. The functions now
-- serve through _shared/serve.ts, which catches anything a handler didn't and
-- calls report_function_error() with the function's name, the error's name,
-- message and stack — never the request, its body or a person.
--
-- The log still scrubs everything again (emails, ids, tokens, query strings,
-- long numbers), still keeps one row per distinct error with a count, and
-- still refuses new rows past 2,000 or 50 new ones an hour. Only the service
-- role may write a function error; only a platform admin may read the log
-- here (admin_recent_errors).
-- =====================================================================

-- A function error is its own kind, and says where it came from
alter table app_errors drop constraint if exists app_errors_kind_check;
alter table app_errors
    add constraint app_errors_kind_check
    check (kind in ('error', 'rejection', 'render', 'function'));

alter table app_errors add column if not exists source text not null default 'app';
do $$
begin
    if not exists (select 1 from pg_constraint where conname = 'app_errors_source_check') then
        alter table app_errors add constraint app_errors_source_check
            check (source in ('app', 'function'));
    end if;
end;
$$;

alter table app_errors add column if not exists function_name text;

-- The writer, for the functions only.
create or replace function report_function_error(
    p_function text,
    p_message text,
    p_stack text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    clean_message text := scrub_error_text(p_message, 500);
    clean_function text := scrub_error_text(p_function, 64);
    clean_stack text := scrub_error_text(p_stack, 4000);
    fp text;
begin
    if clean_message = '' or clean_function = '' then
        return;
    end if;
    fp := md5('function|' || clean_message || '|' || clean_function);

    if not exists (select 1 from app_errors where fingerprint = fp) and (
         (select count(*) from app_errors) >= 2000
         or (select count(*) from app_errors where first_seen > now() - interval '1 hour') >= 50
       ) then
        return;
    end if;

    insert into app_errors (fingerprint, kind, source, function_name, message, stack, first_seen, last_seen)
    values (fp, 'function', 'function', clean_function, clean_message, nullif(clean_stack, ''), now(), now())
    on conflict (fingerprint) do update
        set count = app_errors.count + 1,
            last_seen = now(),
            stack = coalesce(excluded.stack, app_errors.stack);
end;
$$;

revoke all on function report_function_error(text, text, text) from public, anon, authenticated;
grant execute on function report_function_error(text, text, text) to service_role;

-- What the dashboard shows: the newest errors, scrubbed, one line each.
create or replace function admin_recent_errors(p_limit integer default 20)
returns table (
    kind text,
    source text,
    function_name text,
    page text,
    message text,
    occurrences integer,
    last_seen timestamptz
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
    select e.kind, e.source, e.function_name, e.page, e.message, e.count, e.last_seen
      from app_errors e
     order by e.last_seen desc
     limit greatest(1, least(coalesce(p_limit, 20), 100));
end;
$$;

revoke all on function admin_recent_errors(integer) from public, anon;
grant execute on function admin_recent_errors(integer) to authenticated;

-- ---------- Check queries (run after applying) ----------
-- select has_function_privilege('authenticated', 'report_function_error(text,text,text)', 'execute');  -- false
-- select has_function_privilege('service_role', 'report_function_error(text,text,text)', 'execute');  -- true
-- select admin_recent_errors(10);                    -- rows only for a platform admin
-- select conname, pg_get_constraintdef(oid) from pg_constraint where conname = 'app_errors_kind_check'; -- includes 'function'
