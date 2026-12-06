-- =====================================================================
-- Per-person rate limits for the functions that reach outside Veldrune
--
-- import-recipe fetches web pages and pictures, and the Google functions
-- call Google's API. One signed-in person shouldn't be able to use them
-- without end, so each action counts against a fixed window. The
-- functions ask consume_rate_limit_for() before doing any work; the count
-- is per person, action and window, and windows that have passed are
-- cleared by the function, so the table stays small.
--
-- The app never reads or writes rate_limits: its sign-in calls go through
-- consume_rate_limit(), which only counts for the caller themselves.
-- =====================================================================

create table if not exists rate_limits (
  person_id    uuid not null references people(id) on delete cascade,
  action       text not null,
  window_start timestamptz not null,
  used         integer not null default 1 check (used > 0),
  primary key (person_id, action, window_start)
);

alter table rate_limits enable row level security;
-- Nothing to read or write here; only the functions below touch it.
revoke all on table rate_limits from public, anon, authenticated;

-- Count one use for a person and say whether it is still allowed.
create or replace function consume_rate_limit_for(
  p_person uuid,
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  started timestamptz;
  spent integer;
begin
  if p_limit < 1 or p_window_seconds < 1 then
    raise exception 'A rate limit needs a positive limit and window.';
  end if;

  started := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);

  delete from rate_limits
   where person_id = p_person
     and action = p_action
     and window_start < started - make_interval(secs => p_window_seconds * 2);

  insert into rate_limits (person_id, action, window_start, used)
  values (p_person, p_action, started, 1)
  on conflict (person_id, action, window_start)
  do update set used = rate_limits.used + 1
  returning used into spent;

  return spent <= p_limit;
end;
$$;
revoke all on function consume_rate_limit_for(uuid, text, integer, integer)
  from public, anon, authenticated;
grant execute on function consume_rate_limit_for(uuid, text, integer, integer) to service_role;

-- A person's own limit, for calls the app makes with their sign-in.
create or replace function consume_rate_limit(
  p_action text,
  p_limit integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := current_person_id();
begin
  if me is null then
    raise exception 'Please sign in first.';
  end if;
  return consume_rate_limit_for(me, p_action, p_limit, p_window_seconds);
end;
$$;
revoke all on function consume_rate_limit(text, integer, integer) from public, anon;
grant execute on function consume_rate_limit(text, integer, integer) to authenticated;

-- ---------- Check queries (run after applying) ----------
-- select relrowsecurity from pg_class where relname = 'rate_limits';                                        -- true
-- select count(*) from pg_policies where tablename = 'rate_limits';                                         -- 0
-- select has_function_privilege('anon', 'consume_rate_limit(text, integer, integer)', 'execute');              -- false
-- select has_function_privilege('authenticated', 'consume_rate_limit(text, integer, integer)', 'execute');      -- true
-- select has_function_privilege('authenticated', 'consume_rate_limit_for(uuid, text, integer, integer)', 'execute'); -- false
-- select has_function_privilege('service_role', 'consume_rate_limit_for(uuid, text, integer, integer)', 'execute');  -- true
