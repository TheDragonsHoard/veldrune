-- =====================================================================
-- store_usage_totals_phase85b: one "All kinds" row per store and week
--
-- Households are counted distinct, so a store's households in a week can't be
-- added up from its rows per kind of item (one household buying produce and
-- dairy would count twice). store_usage_run() now also writes one row per
-- store and week with department 'All kinds', counted the same way and held
-- to the same minimum, so the admin's "households per store" chart is a real
-- count. Everything else in store_usage_phase85 is unchanged.
-- =====================================================================

create or replace function store_usage_run(weeks_back integer default 8)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run bigint;
  v_min integer := analytics_min_households();
  -- Weeks start on Monday (ISO); only finished weeks are counted.
  v_to date := date_trunc('week', current_date)::date;
  v_from date := (date_trunc('week', current_date) - make_interval(weeks => greatest(1, least(520, coalesce(weeks_back, 8)))))::date;
  v_read integer := 0;
  v_written integer := 0;
  v_hidden integer := 0;
begin
  insert into analytics_runs (job) values ('store-usage') returning id into v_run;
  begin
    drop table if exists pg_temp.store_usage_groups;
    create temporary table store_usage_groups on commit drop as
    with bought as (
      select date_trunc('week', o.observed_on)::date as week_start,
             coalesce(o.retail_store_id::text, 'name:' || lower(btrim(o.store_label))) as store_key,
             coalesce(rs.name, btrim(o.store_label)) as store_name,
             item_category(o.item_key) as department,
             o.household_id
        from price_observations o
        left join retail_stores rs on rs.id = o.retail_store_id
       where o.kind = 'purchase'
         and o.quality in ('ok', 'held')
         and o.household_id is not null
         and o.observed_on >= v_from and o.observed_on < v_to
         and (o.retail_store_id is not null or nullif(btrim(o.store_label), '') is not null)
         and not exists (select 1 from offer_settings s
                          where s.household_id = o.household_id and not s.count_in_totals)
    )
    select b.week_start, b.store_key, max(b.store_name) as store_name,
           coalesce(b.department, 'All kinds') as department,
           count(distinct b.household_id)::integer as households,
           count(*)::integer as purchases
      from bought b
     group by grouping sets ((b.week_start, b.store_key, b.department), (b.week_start, b.store_key));

    select coalesce(sum(purchases) filter (where department = 'All kinds'), 0),
           count(*) filter (where households < v_min)
      into v_read, v_hidden
      from store_usage_groups;

    delete from store_usage_weekly where week_start >= v_from and week_start < v_to;
    insert into store_usage_weekly (week_start, store_key, store_name, department, households, purchases)
    select g.week_start, g.store_key, left(g.store_name, 200), g.department, g.households, g.purchases
      from store_usage_groups g
     where g.households >= v_min;
    get diagnostics v_written = row_count;

    update analytics_runs
       set finished_at = now(), rows_read = v_read, rows_written = v_written,
           detail = jsonb_build_object('from', v_from, 'to', v_to, 'groups_hidden', v_hidden,
                                       'min_households', v_min)
     where id = v_run;
  exception when others then
    update analytics_runs set finished_at = now(), error = left(sqlerrm, 500) where id = v_run;
  end;
  return v_run;
end;
$$;
revoke all on function store_usage_run(integer) from public, anon, authenticated;

select store_usage_run(104);

-- ---------------------------------------------------------------------
-- Checks to run after applying
-- ---------------------------------------------------------------------
--   select job, error, detail from analytics_runs where job = 'store-usage' order by id desc limit 1;
--   select has_function_privilege('authenticated', 'store_usage_run(integer)', 'execute');  -- false
