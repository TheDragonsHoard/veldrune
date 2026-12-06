-- =====================================================================
-- The rate limits belong to the functions alone
--
-- consume_rate_limit() was granted to every signed-in person, but nothing
-- in the app calls it: the functions count through consume_rate_limit_for()
-- with the service role. Keeping it to the service role removes a write
-- path that accepted any action name, so nobody can grow rate_limits with
-- actions the app never uses. A daily job also clears windows from a day
-- ago, so an action someone stops using leaves nothing behind.
-- =====================================================================

revoke execute on function consume_rate_limit(text, integer, integer)
  from public, anon, authenticated;
grant execute on function consume_rate_limit(text, integer, integer) to service_role;

-- Windows last at most an hour, so anything older than a day is done
select cron.schedule(
  'rate-limits-tidy',
  '45 5 * * *',
  $$delete from rate_limits where window_start < now() - interval '1 day'$$
);

-- ---------- Check queries (run after applying) ----------
-- select has_function_privilege('authenticated', 'consume_rate_limit(text, integer, integer)', 'execute'); -- false
-- select has_function_privilege('service_role', 'consume_rate_limit(text, integer, integer)', 'execute');    -- true
-- select jobname from cron.job where jobname = 'rate-limits-tidy';                                          -- 1 row
