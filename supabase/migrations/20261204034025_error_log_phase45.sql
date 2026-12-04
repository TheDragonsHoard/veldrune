-- =====================================================================
-- Veldrune error_log_phase45: Veldrune's own error log.
--
-- When the app breaks in someone's browser (a crash, an unhandled error),
-- it reports what went wrong here, with personal details stripped: no
-- person, no household, no email, ids or numbers in the text, and the page
-- reduced to its pattern (/h/:id/kitchen). Nobody using the app can read it
-- (no select policy); the owner reads it with `npm run errors`, which goes
-- through the Supabase CLI, or in the dashboard.
--
-- The same error from many people is one row with a count, so the log
-- stays small, and rows not seen for 90 days are deleted every night.
-- =====================================================================

create table if not exists app_errors (
  id          bigint generated always as identity primary key,
  fingerprint text not null unique,          -- md5 of kind, message and page
  kind        text not null check (kind in ('error', 'rejection', 'render')),
  message     text not null,
  stack       text,
  page        text,
  release     text,
  browser     text,
  count       integer not null default 1,
  first_seen  timestamptz not null default now(),
  last_seen   timestamptz not null default now()
);

alter table app_errors enable row level security;
-- No policies: the app can't read or write the table, only report_app_error() can.
revoke all on app_errors from anon, authenticated;

create index if not exists app_errors_last_seen_idx on app_errors (last_seen desc);

-- Removes what might identify someone: emails, ids, long numbers, tokens and query strings
create or replace function scrub_error_text(input text, max_length integer)
returns text
language sql
immutable
set search_path = public
as $$
  select left(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(coalesce(input, ''),
              '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '<email>', 'g'),
            '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}', '<id>', 'g'),
          '\?[^\s)''"]*', '', 'g'),
        '[A-Za-z0-9_-]{32,}', '<token>', 'g'),
      '\d{5,}', '<number>', 'g'),
    max_length)
$$;

-- Called by the app (signed in or not). Returns nothing. A repeat only raises a count;
-- a new error is quietly dropped once 50 new ones arrived in the past hour or the
-- log holds 2,000, so nobody can fill the database through it.
create or replace function report_app_error(
  kind_input text,
  message_input text,
  stack_input text default null,
  page_input text default null,
  release_input text default null,
  browser_input text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  clean_message text := scrub_error_text(message_input, 500);
  clean_page text := scrub_error_text(regexp_replace(coalesce(page_input, ''), '/[0-9a-fA-F-]{36}', '/:id', 'g'), 200);
  fp text;
begin
  if kind_input is null or kind_input not in ('error', 'rejection', 'render') or clean_message = '' then
    return;
  end if;
  fp := md5(kind_input || '|' || clean_message || '|' || clean_page);

  if not exists (select 1 from app_errors where fingerprint = fp) and (
       (select count(*) from app_errors) >= 2000
       or (select count(*) from app_errors where first_seen > now() - interval '1 hour') >= 50
     ) then
    return;
  end if;

  insert into app_errors (fingerprint, kind, message, stack, page, release, browser)
  values (
    fp,
    kind_input,
    clean_message,
    nullif(scrub_error_text(stack_input, 4000), ''),
    nullif(clean_page, ''),
    left(release_input, 40),
    left(browser_input, 40)
  )
  on conflict (fingerprint) do update
    set count = app_errors.count + 1,
        last_seen = now(),
        stack = coalesce(excluded.stack, app_errors.stack),
        release = coalesce(excluded.release, app_errors.release),
        browser = coalesce(excluded.browser, app_errors.browser);
end;
$$;

revoke all on function report_app_error(text, text, text, text, text, text) from public;
grant execute on function report_app_error(text, text, text, text, text, text) to anon, authenticated;
revoke all on function scrub_error_text(text, integer) from public, anon, authenticated;

-- Nightly tidy: errors not seen for 90 days
select cron.schedule('app-errors-tidy', '30 4 * * *', $$delete from public.app_errors where last_seen < now() - interval '90 days'$$);

-- ---------- Check queries (run after applying) ----------
-- select relrowsecurity from pg_class where relname = 'app_errors';                       -- true
-- select count(*) from pg_policies where tablename = 'app_errors';                        -- 0
-- select scrub_error_text('a@b.com 10000000-0000-4000-8000-00000000000a /x?q=1 123456', 200);
--   -- '<email> <id> /x <number>'
-- select jobname, schedule from cron.job where jobname = 'app-errors-tidy';               -- 30 4 * * *
