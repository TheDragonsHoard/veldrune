-- Nobody signed out can run a function (Dec 5, 2026).
--
-- 170 of the security-definer functions still carried the default PUBLIC
-- execute grant (and an explicit anon grant), although the app only calls them
-- while signed in. Their bodies check current_person_id(), so this wasn't a
-- data leak, but one new function without that guard would be anonymously
-- callable. This revokes public and anon on every definer function, gives
-- authenticated back only where it could run before (so the internal functions
-- stay internal), and leaves report_app_error open to anonymous on purpose:
-- the app reports its own errors while signed out too.

do $$
declare
  fn record;
begin
  for fn in
    select p.oid::regprocedure as signature,
           has_function_privilege('authenticated', p.oid, 'execute') as app_can_run
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.prosecdef
  loop
    execute format('revoke all on function %s from public, anon', fn.signature);
    if fn.app_can_run then
      execute format('grant execute on function %s to authenticated', fn.signature);
    end if;
    execute format('grant execute on function %s to service_role', fn.signature);
  end loop;
end $$;

grant execute on function report_app_error(text, text, text, text, text, text) to anon, authenticated;
