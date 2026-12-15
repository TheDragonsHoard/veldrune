-- =====================================================================
-- Veldrune stage3_admin_dashboard (Dec 15, 2026)
--
-- Admin dashboard fixes from the readiness review:
--   1. admin_feature_use hides any feature used by fewer households than
--      the platform minimum (10, from analytics_min_households()), so no
--      small group's usage is shown on the overview.
--   2. admin_analyst_export requires a written reason of at least 10
--      characters and writes that reason to admin_audit_log before any
--      rows leave the database. This replaces the two-argument function.
--   3. admin_google_disconnect counts and clears only active memberships
--      (starts_on <= today and not ended), so a future or ended membership
--      cannot make the count or the Host notification wrong.
--
-- Not applied here: run `npx supabase db push --remote --yes` yourself.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Overview feature use: groups of 10 or more households only
-- ---------------------------------------------------------------------
create or replace function admin_feature_use(p_days integer default null)
returns table (
    feature text,
    label text,
    records bigint,
    households bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_days integer := case when p_days is null or p_days < 1 then null else least(p_days, 3650) end;
    v_since timestamptz := case when p_days is null or p_days < 1 then null
                                else now() - make_interval(days => least(p_days, 3650)) end;
    v_min integer := analytics_min_households();
begin
    if not is_platform_admin() then
        return;
    end if;

    return query
    select x.feature, x.label, count(*)::bigint, count(distinct x.household_id)::bigint
      from (
            select 'shopping'::text as feature, 'Shopping list items'::text as label,
                   s.household_id, s.created_at
              from shopping_items s
             where v_since is null or s.created_at >= v_since
            union all
            select 'pantry', 'Pantry items', p.household_id, p.created_at
              from pantry_items p
             where v_since is null or p.created_at >= v_since
            union all
            select 'recipes', 'Recipes', r.household_id, r.created_at
              from recipes r
             where v_since is null or r.created_at >= v_since
            union all
            select 'meals', 'Planned meals', m.household_id, m.created_at
              from meal_plan m
             where v_since is null or m.created_at >= v_since
            union all
            select 'calendar', 'Calendar events', e.household_id, e.created_at
              from events e
             where v_since is null or e.created_at >= v_since
            union all
            select 'chores', 'Chores', c.household_id, c.created_at
              from chore_definitions c
             where v_since is null or c.created_at >= v_since
            union all
            select 'pets', 'Pets', p.household_id, p.created_at
              from pets p
             where v_since is null or p.created_at >= v_since
            union all
            select 'messages', 'Messages', c.household_id, m.created_at
              from messages m
              join conversations c on c.id = m.conversation_id
             where v_since is null or m.created_at >= v_since
            union all
            select 'lists', 'Shared lists', l.household_id, l.created_at
              from lists l
             where v_since is null or l.created_at >= v_since
            union all
            select 'houseplants', 'Houseplants', h.household_id, h.created_at
              from houseplants h
             where v_since is null or h.created_at >= v_since
            union all
            select 'garden', 'Garden plantings', g.household_id, g.created_at
              from garden_plantings g
             where v_since is null or g.created_at >= v_since
            union all
            select 'budget', 'Budget bills', b.household_id, b.created_at
              from budget_bills b
             where v_since is null or b.created_at >= v_since
           ) x
     group by x.feature, x.label
    having count(distinct x.household_id) >= v_min
     order by count(*) desc;
end;
$$;

revoke all on function admin_feature_use(integer) from public, anon;
grant execute on function admin_feature_use(integer) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Analyst downloads need a written reason and audit that reason
-- ---------------------------------------------------------------------
drop function if exists admin_analyst_export(text, integer);

create or replace function admin_analyst_export(
    dataset_input text,
    days_input integer default 90,
    reason_input text default null
)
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
  v_reason text := btrim(coalesce(reason_input, ''));
  v_rows jsonb;
  v_count integer;
begin
  if not is_platform_admin() then
    return jsonb_build_object('rows', '[]'::jsonb, 'capped', false);
  end if;
  if length(v_reason) < 10 then
    raise exception 'Give a reason of at least 10 characters.' using errcode = '22023';
  end if;
  if dataset_input not in ('offer_facts', 'price_observations', 'store_usage_weekly', 'price_trends_weekly') then
    raise exception 'There is no download by that name.' using errcode = '22023';
  end if;

  perform admin_log('prices.export', 'prices', dataset_input, v_reason,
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

revoke all on function admin_analyst_export(text, integer, text) from public, anon;
grant execute on function admin_analyst_export(text, integer, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Google disconnect: active memberships only
-- ---------------------------------------------------------------------
create or replace function admin_google_disconnect(p_household uuid, p_reason text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_connected integer;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_reason, ''))) < 10 then
        raise exception 'Give a reason of at least 10 characters.' using errcode = '22023';
    end if;

    select count(*) into v_connected
      from calendar_connections c
      join memberships m on m.person_id = c.person_id
     where m.household_id = p_household
       and m.starts_on <= current_date
       and (m.ends_on is null or m.ends_on >= current_date);

    perform admin_log('household.google.disconnect', 'household', p_household::text, p_reason,
                      jsonb_build_object('connections', v_connected));

    delete from calendar_connections c
     using memberships m
     where m.person_id = c.person_id
       and m.household_id = p_household
       and m.starts_on <= current_date
       and (m.ends_on is null or m.ends_on >= current_date);

    delete from sync_links s
     using memberships m
     where m.person_id = s.person_id
       and m.household_id = p_household
       and m.starts_on <= current_date
       and (m.ends_on is null or m.ends_on >= current_date);

    insert into notifications (person_id, household_id, kind, title, body)
    select m.person_id, p_household, 'calendar_disconnect',
           'Google Calendar needs reconnecting',
           'Veldrune Support disconnected it to clear an error. Open Calendar, choose Reconnect, and sign in with the Google account that holds the calendar.'
      from memberships m
      join household_roles r on r.id = m.role_id
      join people p on p.id = m.person_id
     where m.household_id = p_household
       and r.system_key = 'host'
       and m.starts_on <= current_date
       and (m.ends_on is null or m.ends_on >= current_date)
       and p.user_id is not null;

    return v_connected;
end;
$$;

revoke all on function admin_google_disconnect(uuid, text) from public, anon;
grant execute on function admin_google_disconnect(uuid, text) to authenticated;

-- ---------- Check queries (run after applying) ----------
-- select count(*) from admin_feature_use(null);  -- only features with 10+ households
-- select has_function_privilege('authenticated', 'admin_analyst_export(text, integer, text)', 'execute'); -- true
-- select has_function_privilege('anon', 'admin_analyst_export(text, integer, text)', 'execute'); -- false
