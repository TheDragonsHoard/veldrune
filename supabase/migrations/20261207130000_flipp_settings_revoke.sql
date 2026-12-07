-- =====================================================================
-- flipp_flyers_phase68b: only signed-in people may ask to turn flyers on.
--
-- create function grants EXECUTE to PUBLIC by default, so the first version
-- of set_flipp_settings (flipp_flyers_phase68) was reachable by anyone,
-- signed out, with the anon key. The function still checks for the Host, so
-- nothing was done; this takes the grant away as well, which is the rule the
-- other functions follow (see security_rules.sql: "Nobody signed out can run
-- a function").
-- =====================================================================

revoke all on function set_flipp_settings(uuid, boolean, text) from public, anon;
grant execute on function set_flipp_settings(uuid, boolean, text) to authenticated;

-- Check queries
-- select proname, proacl from pg_proc
--   where proname in ('set_flipp_settings', 'replace_household_flipp');
--   -- set_flipp_settings: {postgres=X/postgres, authenticated=X/postgres}
--   -- replace_household_flipp: {service_role=X/postgres}
-- select has_function_privilege('anon', 'set_flipp_settings(uuid, boolean, text)', 'execute');   -- false
