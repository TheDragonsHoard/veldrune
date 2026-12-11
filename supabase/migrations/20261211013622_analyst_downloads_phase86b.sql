-- =====================================================================
-- analyst_downloads_phase86b: the analyst views as dashboard downloads
-- (owner's choice, Dec 11, 2026)
--
-- Supabase's pg_net grants every privilege on net.http_request_queue and
-- net._http_response to PUBLIC, and postgres can't take that back, so any SQL
-- login could read the database's outgoing requests (with their secret
-- headers) and queue its own. The owner chose not to give veldrune_analyst a
-- login: it becomes NOLOGIN, and its views reach the owner as CSV downloads on
-- /admin/prices, behind the platform-admin sign-in.
--
-- What it adds:
--   * veldrune_analyst is NOLOGIN. The role, its settings and the views stay,
--     so a login can be turned on later if Supabase closes the gap.
--   * admin_analyst_export(dataset, days): one analyst view as a jsonb array,
--     newest first, at most 50,000 rows, for a platform admin only (anyone
--     else gets an empty answer). The rows come from the analyst views
--     themselves, so the same rules hold: no household or person column, no
--     typed deal, and totals only in groups of the minimum. A jsonb answer is
--     one value, so the API's row cap doesn't cut a download short. Every
--     download is written to the audit log first ('prices.export').
-- =====================================================================

alter role veldrune_analyst nologin;

create or replace function admin_analyst_export(dataset_input text, days_input integer default 90)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_days integer := greatest(1, least(3650, coalesce(days_input, 90)));
  v_from date := current_date - greatest(1, least(3650, coalesce(days_input, 90)));
  v_cap constant integer := 50000;
  v_rows jsonb;
  v_count integer;
begin
  if not is_platform_admin() then
    return jsonb_build_object('rows', '[]'::jsonb, 'capped', false);
  end if;
  if dataset_input not in ('offer_facts', 'price_observations', 'store_usage_weekly', 'price_trends_weekly') then
    raise exception 'There is no download by that name.' using errcode = '22023';
  end if;

  perform admin_log('prices.export', 'prices', dataset_input,
                    'Downloaded ' || dataset_input || ' for the last ' || v_days || ' days',
                    jsonb_build_object('days', v_days));

  if dataset_input = 'offer_facts' then
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb), count(*) into v_rows, v_count
      from (select * from analyst.offer_facts
             where seen_on >= v_from
             order by seen_on desc, store_name, product_name
             limit v_cap + 1) r;
  elsif dataset_input = 'price_observations' then
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb), count(*) into v_rows, v_count
      from (select * from analyst.price_observations
             where observed_on >= v_from
             order by observed_on desc, store_name, product_name
             limit v_cap + 1) r;
  elsif dataset_input = 'store_usage_weekly' then
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb), count(*) into v_rows, v_count
      from (select * from analyst.store_usage_weekly
             where week_start >= v_from
             order by week_start desc, store_name, department
             limit v_cap + 1) r;
  else
    select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb), count(*) into v_rows, v_count
      from (select * from analyst.price_trends_weekly
             where week_start >= v_from
             order by week_start desc, store_name, item_key, unit
             limit v_cap + 1) r;
  end if;

  if v_count > v_cap then
    v_rows := v_rows - v_cap;  -- drop the extra row that showed there were more
  end if;
  return jsonb_build_object('rows', v_rows, 'capped', v_count > v_cap);
end;
$$;
revoke all on function admin_analyst_export(text, integer) from public, anon;
grant execute on function admin_analyst_export(text, integer) to authenticated;

-- ---------------------------------------------------------------------
-- Checks to run after applying
-- ---------------------------------------------------------------------
--   select rolcanlogin from pg_roles where rolname = 'veldrune_analyst';            -- false
--   select has_function_privilege('anon', 'admin_analyst_export(text, integer)', 'execute'),
--          has_function_privilege('authenticated', 'admin_analyst_export(text, integer)', 'execute');
--     -- false, true (the function itself answers non-admins with nothing)
