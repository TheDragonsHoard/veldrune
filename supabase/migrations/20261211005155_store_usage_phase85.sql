-- =====================================================================
-- store_usage_phase85: where households shop, as weekly counts only
-- (part 4 of the price analytics plan, Dec 11, 2026)
--
-- What it adds:
--   * item_categories: a small lookup from a word in an item's name to a
--     kind of item, seeded from the weekly ad's departments
--     (_shared/weeklyAd.ts, AD_DEPARTMENTS and AD_SEARCHES) plus common head
--     words. Anything it doesn't know is counted as Other. Closed to the app.
--   * item_category(item_key): the kind of item for a name, longest word first,
--     so "corn tortilla" is Bakery, not Produce.
--   * store_usage_weekly: households and purchases per store, week and kind of
--     item. Only groups of analytics_min_households() (never under 10) or more
--     are written at all, so a small group never exists to be read. Closed to
--     the app; read through admin_store_usage().
--   * store_usage_run(weeks_back): rebuilds the last weeks_back finished weeks
--     from price_observations (purchases only, nothing rejected or withdrawn),
--     leaving out every household whose Host turned off
--     offer_settings.count_in_totals. Logged in analytics_runs as
--     'store-usage', with how many groups were too small to keep. pg_cron
--     'store-usage' runs it Mondays at 05:00 UTC for the last 8 weeks; older
--     weeks are kept as they were counted, since raw observations are only
--     kept 24 months and the weekly totals indefinitely (owner decision 5).
--   * admin_store_usage(weeks): the platform admin's read, applying the
--     minimum again in case it was raised after a week was counted.
--   * set_count_in_totals(hid, on): the Host's switch, "Count our household in
--     Veldrune's totals". Price trends read it live; store usage from the next
--     weekly count.
--
-- Nothing here stores anything about a person. No household id leaves the
-- job: the table holds counts per store, week and kind of item.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Kinds of item
-- ---------------------------------------------------------------------
create table if not exists item_categories (
  word text primary key check (word ~ '^[a-z0-9 &''-]{2,40}$'),
  department text not null check (department in (
    'Produce', 'Meat & Seafood', 'Deli', 'Dairy & Eggs', 'Bakery', 'Pantry', 'Snacks',
    'Drinks', 'Frozen', 'Household', 'Personal care', 'Baby', 'Pets'))
);
alter table item_categories enable row level security;
revoke all on item_categories from anon, authenticated;

-- The weekly ad's searches (AD_SEARCHES), then common head words. Each word is
-- stored the way ingredient_key() writes item names, so "tomatoes" is "tomato".
insert into item_categories (word, department)
select distinct on (ingredient_key(t.term)) ingredient_key(t.term), t.department
  from (values
    ('apples', 'Produce'), ('bananas', 'Produce'), ('berries', 'Produce'), ('grapes', 'Produce'),
    ('oranges', 'Produce'), ('avocados', 'Produce'), ('tomatoes', 'Produce'), ('potatoes', 'Produce'),
    ('onions', 'Produce'), ('lettuce', 'Produce'), ('salad kit', 'Produce'), ('peppers', 'Produce'),
    ('broccoli', 'Produce'), ('carrots', 'Produce'), ('mushrooms', 'Produce'),
    ('lemons', 'Produce'), ('limes', 'Produce'), ('strawberries', 'Produce'), ('blueberries', 'Produce'),
    ('cucumbers', 'Produce'), ('celery', 'Produce'), ('spinach', 'Produce'), ('garlic', 'Produce'),
    ('corn', 'Produce'), ('squash', 'Produce'), ('zucchini', 'Produce'), ('cabbage', 'Produce'),
    ('kale', 'Produce'), ('pears', 'Produce'), ('peaches', 'Produce'), ('melon', 'Produce'),
    ('watermelon', 'Produce'), ('cilantro', 'Produce'), ('fruit', 'Produce'), ('vegetables', 'Produce'),
    ('chicken breast', 'Meat & Seafood'), ('chicken thighs', 'Meat & Seafood'), ('ground beef', 'Meat & Seafood'),
    ('steak', 'Meat & Seafood'), ('roast', 'Meat & Seafood'), ('pork chops', 'Meat & Seafood'),
    ('bacon', 'Meat & Seafood'), ('sausage', 'Meat & Seafood'), ('ground turkey', 'Meat & Seafood'),
    ('shrimp', 'Meat & Seafood'), ('salmon', 'Meat & Seafood'), ('fish fillets', 'Meat & Seafood'),
    ('chicken', 'Meat & Seafood'), ('beef', 'Meat & Seafood'), ('pork', 'Meat & Seafood'),
    ('turkey', 'Meat & Seafood'), ('ham', 'Meat & Seafood'), ('fish', 'Meat & Seafood'), ('lamb', 'Meat & Seafood'),
    ('lunch meat', 'Deli'), ('hot dogs', 'Deli'), ('deli cheese', 'Deli'), ('rotisserie chicken', 'Deli'),
    ('milk', 'Dairy & Eggs'), ('eggs', 'Dairy & Eggs'), ('butter', 'Dairy & Eggs'),
    ('shredded cheese', 'Dairy & Eggs'), ('sliced cheese', 'Dairy & Eggs'), ('yogurt', 'Dairy & Eggs'),
    ('sour cream', 'Dairy & Eggs'), ('cream cheese', 'Dairy & Eggs'), ('coffee creamer', 'Dairy & Eggs'),
    ('cheese', 'Dairy & Eggs'), ('cream', 'Dairy & Eggs'), ('half and half', 'Dairy & Eggs'),
    ('bread', 'Bakery'), ('buns', 'Bakery'), ('tortillas', 'Bakery'), ('bagels', 'Bakery'),
    ('muffins', 'Bakery'), ('rolls', 'Bakery'), ('croissants', 'Bakery'), ('cake', 'Bakery'),
    ('cereal', 'Pantry'), ('oatmeal', 'Pantry'), ('pasta', 'Pantry'), ('pasta sauce', 'Pantry'),
    ('rice', 'Pantry'), ('canned beans', 'Pantry'), ('canned vegetables', 'Pantry'), ('soup', 'Pantry'),
    ('broth', 'Pantry'), ('peanut butter', 'Pantry'), ('flour', 'Pantry'), ('sugar', 'Pantry'),
    ('cooking oil', 'Pantry'), ('spices', 'Pantry'), ('ketchup', 'Pantry'), ('salad dressing', 'Pantry'),
    ('mac and cheese', 'Pantry'), ('beans', 'Pantry'), ('oil', 'Pantry'), ('vinegar', 'Pantry'),
    ('salt', 'Pantry'), ('honey', 'Pantry'), ('syrup', 'Pantry'), ('noodles', 'Pantry'), ('oats', 'Pantry'),
    ('chips', 'Snacks'), ('crackers', 'Snacks'), ('cookies', 'Snacks'), ('granola bars', 'Snacks'),
    ('nuts', 'Snacks'), ('popcorn', 'Snacks'), ('candy', 'Snacks'), ('pretzels', 'Snacks'), ('chocolate', 'Snacks'),
    ('coffee', 'Drinks'), ('tea', 'Drinks'), ('juice', 'Drinks'), ('soda', 'Drinks'),
    ('sparkling water', 'Drinks'), ('bottled water', 'Drinks'), ('sports drink', 'Drinks'), ('water', 'Drinks'),
    ('frozen pizza', 'Frozen'), ('frozen vegetables', 'Frozen'), ('frozen meals', 'Frozen'),
    ('ice cream', 'Frozen'), ('frozen breakfast', 'Frozen'), ('frozen chicken', 'Frozen'),
    ('frozen fruit', 'Frozen'), ('frozen', 'Frozen'),
    ('paper towels', 'Household'), ('toilet paper', 'Household'), ('trash bags', 'Household'),
    ('laundry detergent', 'Household'), ('dish soap', 'Household'), ('cleaning wipes', 'Household'),
    ('aluminum foil', 'Household'), ('napkins', 'Household'), ('sponges', 'Household'), ('bleach', 'Household'),
    ('detergent', 'Household'),
    ('shampoo', 'Personal care'), ('toothpaste', 'Personal care'), ('body wash', 'Personal care'),
    ('deodorant', 'Personal care'), ('pain reliever', 'Personal care'), ('soap', 'Personal care'),
    ('vitamins', 'Personal care'), ('razors', 'Personal care'), ('lotion', 'Personal care'),
    ('diapers', 'Baby'), ('baby wipes', 'Baby'), ('baby food', 'Baby'), ('formula', 'Baby'),
    ('dog food', 'Pets'), ('cat food', 'Pets'), ('cat litter', 'Pets'), ('dog treats', 'Pets'),
    ('litter', 'Pets'), ('pet food', 'Pets')
  ) as t (term, department)
 order by ingredient_key(t.term)
on conflict (word) do nothing;

-- The kind of item for a name: the longest known word in it, whole words only.
create or replace function item_category(item_input text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select c.department
       from item_categories c
      where position(' ' || c.word || ' ' in ' ' || ingredient_key(item_input) || ' ') > 0
         or position(' ' || c.word || ' ' in ' ' || lower(btrim(coalesce(item_input, ''))) || ' ') > 0
      order by length(c.word) desc, c.word
      limit 1),
    'Other')
$$;
revoke all on function item_category(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2. The weekly counts
-- ---------------------------------------------------------------------
create table if not exists store_usage_weekly (
  week_start date not null,
  -- The catalogue store's id, or the store's own name for one not in it
  store_key text not null,
  store_name text not null check (char_length(store_name) between 1 and 200),
  department text not null,
  households integer not null check (households >= 10),
  purchases integer not null check (purchases >= households),
  counted_at timestamptz not null default now(),
  primary key (week_start, store_key, department)
);
alter table store_usage_weekly enable row level security;
revoke all on store_usage_weekly from anon, authenticated;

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
    select date_trunc('week', o.observed_on)::date as week_start,
           coalesce(o.retail_store_id::text, 'name:' || lower(btrim(o.store_label))) as store_key,
           max(coalesce(rs.name, btrim(o.store_label))) as store_name,
           item_category(o.item_key) as department,
           count(distinct o.household_id)::integer as households,
           count(*)::integer as purchases
      from price_observations o
      left join retail_stores rs on rs.id = o.retail_store_id
     where o.kind = 'purchase'
       and o.quality in ('ok', 'held')
       and o.household_id is not null
       and o.observed_on >= v_from and o.observed_on < v_to
       and (o.retail_store_id is not null or nullif(btrim(o.store_label), '') is not null)
       and not exists (select 1 from offer_settings s
                        where s.household_id = o.household_id and not s.count_in_totals)
     group by 1, 2, 4;

    select coalesce(sum(purchases), 0), count(*) filter (where households < v_min)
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

-- ---------------------------------------------------------------------
-- 3. The platform admin's read
-- ---------------------------------------------------------------------
create or replace function admin_store_usage(weeks_input integer default 12)
returns table (
  week_start date,
  store_name text,
  department text,
  households integer,
  purchases integer
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_min integer := analytics_min_households();
begin
  if not is_platform_admin() then
    return;
  end if;
  return query
  select u.week_start, u.store_name, u.department, u.households, u.purchases
    from store_usage_weekly u
   where u.households >= v_min
     and u.week_start >= (date_trunc('week', current_date)
                          - make_interval(weeks => greatest(1, least(520, coalesce(weeks_input, 12)))))::date
   order by u.week_start, u.store_name, u.department;
end;
$$;
revoke all on function admin_store_usage(integer) from public, anon;
grant execute on function admin_store_usage(integer) to authenticated;

-- ---------------------------------------------------------------------
-- 4. The Host's switch
-- ---------------------------------------------------------------------
create or replace function set_count_in_totals(household_id_input uuid, count_input boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if count_input is null then
    raise exception 'Choose on or off.' using errcode = '22023';
  end if;
  if not has_permission(household_id_input, 'manage_household') then
    raise exception 'Only the Host can change this.' using errcode = '42501';
  end if;
  insert into offer_settings (household_id, count_in_totals, updated_at, updated_by)
  values (household_id_input, count_input, now(), current_person_id())
  on conflict (household_id) do update
    set count_in_totals = excluded.count_in_totals,
        updated_at = excluded.updated_at,
        updated_by = excluded.updated_by;
end;
$$;
revoke all on function set_count_in_totals(uuid, boolean) from public, anon;
grant execute on function set_count_in_totals(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 5. The job, and a first count of the weeks already observed
-- ---------------------------------------------------------------------
do $$
begin
  perform cron.unschedule('store-usage');
exception when others then null;
end;
$$;
select cron.schedule('store-usage', '0 5 * * 1', 'select public.store_usage_run(8)');

select store_usage_run(104);

-- ---------------------------------------------------------------------
-- Checks to run after applying
-- ---------------------------------------------------------------------
--   select relname, relrowsecurity, has_table_privilege('authenticated', oid, 'select') as app_reads
--     from pg_class where relname in ('item_categories', 'store_usage_weekly');   -- true, false
--   select item_category('Chicken Breasts'), item_category('corn tortillas'),
--          item_category('whole milk'), item_category('widget');
--     -- Meat & Seafood, Bakery, Dairy & Eggs, Other
--   select jobname, schedule from cron.job where jobname = 'store-usage';           -- 0 5 * * 1
--   select job, error, detail from analytics_runs where job = 'store-usage' order by id desc limit 1;
--   select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon_can,
--          has_function_privilege('authenticated', p.oid, 'execute') as app_can
--     from pg_proc p where p.proname in ('item_category', 'store_usage_run', 'admin_store_usage',
--                                        'set_count_in_totals');
--     -- anon never; app only admin_store_usage and set_count_in_totals
