-- =====================================================================
-- Veldrune admin_issue_bucket_fix_phase12b: the issue chart's GROUP BY.
--
-- admin_issue_trends selected i.created_at::date but grouped by
-- date_trunc(step, i.created_at)::date. Those are the same value only when the
-- step is a day; at week granularity Postgres rightly refused the query, and
-- the overview lost every chart because one aggregate failed. The bucket is
-- now chosen once, in the select, and grouped by that same expression.
-- =====================================================================

create or replace function admin_issue_trends(p_days integer default null)
returns table (
    bucket_start date,
    category text,
    status text,
    issues bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_days integer := case when p_days is null or p_days < 1 then null else least(p_days, 3650) end;
    v_step text := case when v_days is not null and v_days <= 31 then 'day' else 'week' end;
    v_since timestamptz;
    v_first date;
begin
    if not is_platform_admin() then
        return;
    end if;

    if v_days is not null then
        v_since := now() - make_interval(days => v_days);
    else
        select coalesce(min(created_at)::date, current_date) into v_first from issues;
        v_since := v_first::timestamptz;
    end if;

    return query
    select date_trunc(v_step, i.created_at)::date as bucket,
           i.category,
           i.status,
           count(*)::bigint
      from issues i
     where i.created_at >= date_trunc(v_step, v_since)
     group by date_trunc(v_step, i.created_at)::date, i.category, i.status
     order by 1, 2, 3;
end;
$$;

revoke all on function admin_issue_trends(integer) from public, anon;
grant execute on function admin_issue_trends(integer) to authenticated;

-- ---------- Check queries ----------
-- select * from admin_issue_trends(30);    -- as an admin: no GROUP BY error
-- select * from admin_issue_trends(null);  -- all time, weekly buckets
