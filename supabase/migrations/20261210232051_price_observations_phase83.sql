-- =====================================================================
-- price_observations_phase83: price history that never overwrites
-- Dec 10, 2026, owner's request (the price tracking and analytics layer,
-- part 2). Corrects offers_phase82, which is applied and is not edited:
--
--   * offer_price_history kept one row per item per day and overwrote it.
--     It held no rows, and is replaced by price_observations: every price
--     seen, from an offer or a purchase, added and never changed. Only its
--     review status moves (held -> ok or rejected, ok -> withdrawn), and a
--     trigger refuses any change to what was seen.
--   * admin_price_trends() and admin_offer_sources() showed groups of two
--     households. Both now hide any group drawn from fewer households than
--     analytics_settings.min_households, which cannot go below 10. Prices
--     from shared store feeds (no household) are not household data and
--     are shown on their own.
--
-- What it adds:
--   * price_observations, partitioned by month on observed_on, with a
--     default partition for anything outside the months made ahead. Read
--     only through functions; no grant to the app at all.
--   * A quality check on the way in: no price or a price of zero is
--     rejected; a change bigger than hold_change_percent against the
--     series' last accepted price within hold_window_days is held. Neither
--     reaches the history until reviewed: a household reviews its own
--     (review_household_price), the platform admin reviews shared feeds and
--     uploaded flyers, which carry no household in what the admin sees
--     (admin_review_price, logged with a reason).
--   * price_history (each accepted price with the one before it, the change
--     and whether it is a real drop: at least drop_percent under the
--     median of the series' previous drop_window_days, with two or more
--     prices to compare) and price_current (the latest accepted price per
--     series), both derived and rebuilt by the job, never by hand.
--   * analytics_runs, one row per job run; analytics_settings, one row.
--   * Jobs: 'price-history' every hour at :25 builds the history from a
--     queue (no watermark, so a slow transaction can't be skipped);
--     'price-retention' daily at 03:40 UTC makes partitions ahead and drops
--     observations older than observation_months (24 by default; null
--     keeps them).
--   * offer_settings.count_in_totals (default true): a Host's opt-out of
--     platform totals; the switch arrives with the admin page (part 4).
--
-- Purchases come from shopping_prices without receipts' tax line and
-- without list prices a receipt replaced; unchecking an item or changing
-- its price withdraws the old observation and adds the new one.
-- Nothing in the app reads the dropped table or the changed functions yet,
-- so this works with the app before or after. Nothing to redeploy.
-- =====================================================================

-- ---------------------------------------------------------------------
-- Settings and the job log
-- ---------------------------------------------------------------------
create table if not exists analytics_settings (
  id boolean primary key default true check (id),
  min_households integer not null default 10 check (min_households >= 10),
  hold_change_percent integer not null default 60 check (hold_change_percent between 10 and 500),
  hold_window_days integer not null default 30 check (hold_window_days between 1 and 365),
  drop_percent integer not null default 10 check (drop_percent between 1 and 90),
  drop_window_days integer not null default 30 check (drop_window_days between 7 and 365),
  observation_months integer default 24 check (observation_months is null or observation_months in (12, 24, 36)),
  updated_at timestamptz not null default now(),
  updated_by uuid
);
insert into analytics_settings default values on conflict (id) do nothing;

comment on table analytics_settings is
  'One row (price_observations_phase83): the 10-household minimum (never lower), the held-price and real-drop '
  'rules, and how many months of observations are kept. Changed only by admin_set_analytics_settings().';

create table if not exists analytics_runs (
  id bigint generated always as identity primary key,
  job text not null check (job ~ '^[a-z][a-z0-9_-]{1,39}$'),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  rows_read integer not null default 0,
  rows_written integer not null default 0,
  rows_held integer not null default 0,
  error text check (error is null or char_length(error) <= 500),
  detail jsonb
);
create index if not exists analytics_runs_job_idx on analytics_runs (job, started_at desc);

comment on table analytics_runs is
  'One row per analytics job run (price_observations_phase83): counts and any error, never household data.';

-- The smallest group any total may show.
create or replace function analytics_min_households()
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select greatest(10, coalesce((select min_households from analytics_settings where id), 10))
$$;
revoke all on function analytics_min_households() from public, anon, authenticated;

-- A Host's opt-out of platform totals (decision 2: counted unless they opt out).
alter table offer_settings add column if not exists count_in_totals boolean not null default true;

-- ---------------------------------------------------------------------
-- price_observations
-- ---------------------------------------------------------------------
-- One series is one household's (or a shared feed's) prices for one item, in
-- one unit, at one place, from one source.
create or replace function price_series_key(
  household uuid, kind text, source text, location uuid, store uuid, label text, item text, unit text
)
returns text
language sql
immutable
set search_path = public
as $$
  select md5(
    coalesce(household::text, '-') || '|' || kind || '|' || source || '|' ||
    coalesce(location::text, store::text, lower(btrim(label)), '-') || '|' || item || '|' || unit
  )
$$;
revoke all on function price_series_key(uuid, text, text, uuid, uuid, text, text, text) from public, anon, authenticated;

create table if not exists price_observations (
  id bigint generated always as identity,
  observed_on date not null,
  observed_at timestamptz not null,
  kind text not null check (kind in ('offer', 'purchase')),
  source text not null check (source ~ '^[a-z][a-z0-9_]{1,39}$'),
  household_id uuid references households (id) on delete cascade,
  -- No foreign keys to the catalogue: nothing may rewrite a past observation,
  -- not even an on-delete rule.
  retail_store_id uuid,
  retail_location_id uuid,
  store_label text check (store_label is null or char_length(store_label) <= 200),
  item_key text not null,
  product_name text not null check (char_length(product_name) between 1 and 200),
  unit text not null check (char_length(unit) between 1 and 40),
  price_cents integer,
  offer_id uuid,
  purchase_id uuid,
  series_key text generated always as (
    price_series_key(household_id, kind, source, retail_location_id, retail_store_id, store_label, item_key, unit)
  ) stored,
  quality text not null default 'ok' check (quality in ('ok', 'held', 'rejected', 'withdrawn')),
  quality_reason text check (quality_reason is null or char_length(quality_reason) <= 200),
  reviewed_at timestamptz,
  reviewed_by uuid,
  recorded_at timestamptz not null default now(),
  primary key (id, observed_on)
) partition by range (observed_on);

create index if not exists price_observations_series_idx on price_observations (series_key, observed_at desc);
create index if not exists price_observations_household_idx on price_observations (household_id, item_key, observed_on);
create index if not exists price_observations_held_idx on price_observations (observed_on) where quality = 'held';
create index if not exists price_observations_offer_idx on price_observations (offer_id) where offer_id is not null;
create index if not exists price_observations_purchase_idx on price_observations (purchase_id) where purchase_id is not null;
create index if not exists price_observations_day_brin on price_observations using brin (observed_on);

comment on table price_observations is
  'Every price seen, from an offer or a purchase (price_observations_phase83). Added, never changed: only the '
  'review status moves. Partitioned by month. Read only through functions.';

create table if not exists price_observations_default partition of price_observations default;

-- Makes one month's partition, closed to the app like its parent.
create or replace function price_observations_month(month_input date)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_from date := date_trunc('month', month_input)::date;
  v_to date := (date_trunc('month', month_input) + interval '1 month')::date;
  v_name text := 'price_observations_' || to_char(month_input, 'YYYY_MM');
begin
  if to_regclass('public.' || v_name) is not null then
    return false;
  end if;
  -- A month whose rows already sit in the default partition stays there;
  -- retention still reaches them by date.
  if exists (select 1 from price_observations_default where observed_on >= v_from and observed_on < v_to) then
    return false;
  end if;
  execute format('create table public.%I partition of public.price_observations for values from (%L) to (%L)',
                 v_name, v_from, v_to);
  execute format('alter table public.%I enable row level security', v_name);
  execute format('revoke all on public.%I from anon, authenticated', v_name);
  return true;
end;
$$;
revoke all on function price_observations_month(date) from public, anon, authenticated;

-- This month and the next three.
create or replace function price_observations_ensure_partitions()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_made integer := 0;
  v_i integer;
begin
  for v_i in 0..3 loop
    if price_observations_month((date_trunc('month', current_date) + make_interval(months => v_i))::date) then
      v_made := v_made + 1;
    end if;
  end loop;
  return v_made;
end;
$$;
revoke all on function price_observations_ensure_partitions() from public, anon, authenticated;

-- Partitions from the oldest purchase on record, so the backfill below lands in months.
do $$
declare
  v_month date := date_trunc('month', least(current_date,
                    coalesce((select min(recorded_at)::date from shopping_prices), current_date)))::date;
begin
  while v_month <= (date_trunc('month', current_date) + interval '3 months')::date loop
    perform price_observations_month(v_month);
    v_month := (v_month + interval '1 month')::date;
  end loop;
end;
$$;

alter table price_observations enable row level security;
alter table price_observations_default enable row level security;
revoke all on price_observations, price_observations_default from anon, authenticated;

-- The quality check: rejected for no price, held for a jump against the last accepted price.
create or replace function price_observations_check()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings analytics_settings%rowtype;
  v_key text := price_series_key(new.household_id, new.kind, new.source, new.retail_location_id,
                                 new.retail_store_id, new.store_label, new.item_key, new.unit);
  v_prev integer;
begin
  new.quality := 'ok';
  new.quality_reason := null;
  new.reviewed_at := null;
  new.reviewed_by := null;
  if new.price_cents is null then
    new.quality := 'rejected';
    new.quality_reason := 'No price';
    return new;
  end if;
  if new.price_cents <= 0 then
    new.quality := 'rejected';
    new.quality_reason := 'A price of zero or less';
    return new;
  end if;
  select * into v_settings from analytics_settings where id;
  select o.price_cents into v_prev
    from price_observations o
   where o.series_key = v_key
     and o.quality = 'ok'
     and o.observed_on between new.observed_on - v_settings.hold_window_days and new.observed_on
     and o.observed_at <= new.observed_at
   order by o.observed_at desc, o.id desc
   limit 1;
  if v_prev is not null and v_prev > 0
     and abs(new.price_cents - v_prev) * 100 > v_settings.hold_change_percent * v_prev then
    new.quality := 'held';
    new.quality_reason := format('%s%% from %s cents within %s days',
                                 round(100.0 * (new.price_cents - v_prev) / v_prev),
                                 v_prev, v_settings.hold_window_days);
  end if;
  return new;
end;
$$;
revoke all on function price_observations_check() from public, anon, authenticated;
drop trigger if exists price_observations_check on price_observations;
create trigger price_observations_check
  before insert on price_observations
  for each row execute function price_observations_check();

-- What was seen never changes; only the review status moves, and only forward.
create or replace function price_observations_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if (new.id, new.observed_on, new.observed_at, new.kind, new.source, new.household_id, new.retail_store_id,
      new.retail_location_id, new.store_label, new.item_key, new.product_name, new.unit, new.price_cents,
      new.offer_id, new.purchase_id, new.recorded_at)
     is distinct from
     (old.id, old.observed_on, old.observed_at, old.kind, old.source, old.household_id, old.retail_store_id,
      old.retail_location_id, old.store_label, old.item_key, old.product_name, old.unit, old.price_cents,
      old.offer_id, old.purchase_id, old.recorded_at) then
    raise exception 'A price observation is never changed. Add a new one instead.' using errcode = '42501';
  end if;
  if new.quality is distinct from old.quality and not (
       (old.quality = 'held' and new.quality in ('ok', 'rejected', 'withdrawn'))
    or (old.quality = 'ok' and new.quality = 'withdrawn')
  ) then
    raise exception 'A % price can''t become %.', old.quality, new.quality using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function price_observations_guard() from public, anon, authenticated;
drop trigger if exists price_observations_guard on price_observations;
create trigger price_observations_guard
  before update on price_observations
  for each row execute function price_observations_guard();

-- ---------------------------------------------------------------------
-- Derived: the history, the latest price, and the job's queues
-- ---------------------------------------------------------------------
create table if not exists price_history (
  observation_id bigint primary key,
  observed_on date not null,
  observed_at timestamptz not null,
  series_key text not null,
  kind text not null,
  source text not null,
  household_id uuid references households (id) on delete cascade,
  retail_store_id uuid,
  retail_location_id uuid,
  store_label text,
  item_key text not null,
  product_name text not null,
  unit text not null,
  price_cents integer not null,
  previous_cents integer,
  previous_on date,
  change_cents integer,
  change_percent numeric(8, 1),
  median_cents integer,
  real_drop boolean not null default false
);
create index if not exists price_history_series_idx on price_history (series_key, observed_at desc, observation_id desc);
create index if not exists price_history_household_idx on price_history (household_id, item_key, observed_on);
create index if not exists price_history_item_idx on price_history (item_key, observed_on);
create index if not exists price_history_day_brin on price_history using brin (observed_on);

comment on table price_history is
  'Derived from price_observations by the price-history job (price_observations_phase83): each accepted price '
  'with the one before it and whether it is a real drop. Rebuilt, never edited by hand.';

create table if not exists price_current (
  series_key text primary key,
  observation_id bigint not null,
  observed_on date not null,
  observed_at timestamptz not null,
  kind text not null,
  source text not null,
  household_id uuid references households (id) on delete cascade,
  retail_store_id uuid,
  retail_location_id uuid,
  store_label text,
  item_key text not null,
  product_name text not null,
  unit text not null,
  price_cents integer not null
);
create index if not exists price_current_item_idx on price_current (item_key, retail_location_id);
create index if not exists price_current_household_idx on price_current (household_id, item_key);

comment on table price_current is
  'The latest accepted price per series (price_observations_phase83), kept by the price-history job.';

create table if not exists price_history_queue (
  observation_id bigint primary key,
  observed_on date not null,
  queued_at timestamptz not null default now()
);
create table if not exists price_history_dirty (
  series_key text primary key,
  from_on date not null,
  queued_at timestamptz not null default now()
);

alter table analytics_settings enable row level security;
alter table analytics_runs enable row level security;
alter table price_history enable row level security;
alter table price_current enable row level security;
alter table price_history_queue enable row level security;
alter table price_history_dirty enable row level security;
revoke all on analytics_settings, analytics_runs, price_history, price_current, price_history_queue,
              price_history_dirty
  from anon, authenticated;

-- An accepted observation waits for the job; a changed review rebuilds its series from that day.
create or replace function price_observations_queue()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.quality = 'ok' then
      insert into price_history_queue (observation_id, observed_on) values (new.id, new.observed_on)
      on conflict (observation_id) do nothing;
    end if;
  elsif new.quality is distinct from old.quality then
    insert into price_history_dirty (series_key, from_on) values (new.series_key, new.observed_on)
    on conflict (series_key) do update set from_on = least(price_history_dirty.from_on, excluded.from_on);
  end if;
  return null;
end;
$$;
revoke all on function price_observations_queue() from public, anon, authenticated;
drop trigger if exists price_observations_queue on price_observations;
create trigger price_observations_queue
  after insert or update of quality on price_observations
  for each row execute function price_observations_queue();

-- Adds one accepted observation to the history and moves the latest price on.
create or replace function price_history_add(obs price_observations)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings analytics_settings%rowtype;
  v_prev integer;
  v_prev_on date;
  v_median numeric;
  v_n integer;
  v_inserted integer;
begin
  select * into v_settings from analytics_settings where id;
  select h.price_cents, h.observed_on into v_prev, v_prev_on
    from price_history h
   where h.series_key = obs.series_key
     and (h.observed_at, h.observation_id) < (obs.observed_at, obs.id)
   order by h.observed_at desc, h.observation_id desc
   limit 1;
  select percentile_cont(0.5) within group (order by h.price_cents), count(*)
    into v_median, v_n
    from price_history h
   where h.series_key = obs.series_key
     and h.observed_on >= obs.observed_on - v_settings.drop_window_days
     and (h.observed_at, h.observation_id) < (obs.observed_at, obs.id);

  insert into price_history (observation_id, observed_on, observed_at, series_key, kind, source, household_id,
                             retail_store_id, retail_location_id, store_label, item_key, product_name, unit,
                             price_cents, previous_cents, previous_on, change_cents, change_percent,
                             median_cents, real_drop)
  values (obs.id, obs.observed_on, obs.observed_at, obs.series_key, obs.kind, obs.source, obs.household_id,
          obs.retail_store_id, obs.retail_location_id, obs.store_label, obs.item_key, obs.product_name, obs.unit,
          obs.price_cents, v_prev, v_prev_on, obs.price_cents - v_prev,
          case when v_prev > 0 then round(100.0 * (obs.price_cents - v_prev) / v_prev, 1) end,
          round(v_median)::integer,
          coalesce(v_n, 0) >= 2 and obs.price_cents * 100 <= v_median * (100 - v_settings.drop_percent))
  on conflict (observation_id) do nothing;
  get diagnostics v_inserted = row_count;

  insert into price_current (series_key, observation_id, observed_on, observed_at, kind, source, household_id,
                             retail_store_id, retail_location_id, store_label, item_key, product_name, unit,
                             price_cents)
  values (obs.series_key, obs.id, obs.observed_on, obs.observed_at, obs.kind, obs.source, obs.household_id,
          obs.retail_store_id, obs.retail_location_id, obs.store_label, obs.item_key, obs.product_name, obs.unit,
          obs.price_cents)
  on conflict (series_key) do update
    set observation_id = excluded.observation_id,
        observed_on = excluded.observed_on,
        observed_at = excluded.observed_at,
        product_name = excluded.product_name,
        price_cents = excluded.price_cents
  where (excluded.observed_at, excluded.observation_id) > (price_current.observed_at, price_current.observation_id);
  return v_inserted > 0;
end;
$$;
revoke all on function price_history_add(price_observations) from public, anon, authenticated;

-- Rebuilds one series from a day on, after a review or a late arrival.
create or replace function price_history_rebuild(series_input text, from_input date)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_obs price_observations%rowtype;
  v_n integer := 0;
begin
  delete from price_history where series_key = series_input and observed_on >= from_input;
  delete from price_current where series_key = series_input;
  insert into price_current (series_key, observation_id, observed_on, observed_at, kind, source, household_id,
                             retail_store_id, retail_location_id, store_label, item_key, product_name, unit,
                             price_cents)
  select h.series_key, h.observation_id, h.observed_on, h.observed_at, h.kind, h.source, h.household_id,
         h.retail_store_id, h.retail_location_id, h.store_label, h.item_key, h.product_name, h.unit, h.price_cents
    from price_history h
   where h.series_key = series_input
   order by h.observed_at desc, h.observation_id desc
   limit 1;
  for v_obs in
    select * from price_observations
     where series_key = series_input and observed_on >= from_input and quality = 'ok'
     order by observed_at, id
  loop
    if price_history_add(v_obs) then
      v_n := v_n + 1;
    end if;
  end loop;
  return v_n;
end;
$$;
revoke all on function price_history_rebuild(text, date) from public, anon, authenticated;

-- The hourly job: rebuild what reviews changed, then add what's waiting. Logged in analytics_runs.
create or replace function analytics_price_history_run(batch_input integer default 20000)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run bigint;
  v_read integer := 0;
  v_written integer := 0;
  v_rebuilt integer := 0;
  v_made integer := 0;
  v_dirty record;
  v_obs price_observations%rowtype;
  v_ids bigint[] := '{}';
begin
  insert into analytics_runs (job) values ('price-history') returning id into v_run;
  if not pg_try_advisory_xact_lock(hashtext('veldrune.price-history')) then
    update analytics_runs set finished_at = now(), detail = jsonb_build_object('skipped', 'already running')
     where id = v_run;
    return v_run;
  end if;
  begin
    v_made := price_observations_ensure_partitions();

    for v_dirty in
      select series_key, from_on from price_history_dirty order by queued_at limit batch_input
    loop
      v_rebuilt := v_rebuilt + price_history_rebuild(v_dirty.series_key, v_dirty.from_on);
      delete from price_history_dirty d where d.series_key = v_dirty.series_key and d.from_on >= v_dirty.from_on;
    end loop;

    for v_obs in
      select o.*
        from price_history_queue q
        join price_observations o on o.id = q.observation_id and o.observed_on = q.observed_on
       order by o.observed_at, o.id
       limit batch_input
    loop
      v_read := v_read + 1;
      v_ids := v_ids || v_obs.id;
      if v_obs.quality <> 'ok'
         or exists (select 1 from price_history h where h.observation_id = v_obs.id) then
        continue;
      end if;
      if exists (select 1 from price_history h
                  where h.series_key = v_obs.series_key
                    and (h.observed_at, h.observation_id) > (v_obs.observed_at, v_obs.id)) then
        -- It arrived after later prices: rebuild the series from its day.
        v_rebuilt := v_rebuilt + price_history_rebuild(v_obs.series_key, v_obs.observed_on);
      elsif price_history_add(v_obs) then
        v_written := v_written + 1;
      end if;
    end loop;
    delete from price_history_queue where observation_id = any (v_ids);
    -- Queue rows whose observation is gone (a deleted household) are dropped too.
    delete from price_history_queue q
     where q.queued_at < now() - interval '1 day'
       and not exists (select 1 from price_observations o where o.id = q.observation_id and o.observed_on = q.observed_on);

    update analytics_runs
       set finished_at = now(), rows_read = v_read, rows_written = v_written + v_rebuilt,
           rows_held = (select count(*) from price_observations where quality = 'held'),
           detail = jsonb_build_object('added', v_written, 'rebuilt', v_rebuilt, 'partitions_made', v_made,
                                       'waiting', (select count(*) from price_history_queue))
     where id = v_run;
  exception when others then
    update analytics_runs set finished_at = now(), error = left(sqlerrm, 500) where id = v_run;
  end;
  return v_run;
end;
$$;
revoke all on function analytics_price_history_run(integer) from public, anon, authenticated;

-- The daily job: partitions ahead, and observations past observation_months dropped.
create or replace function analytics_retention_run()
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_run bigint;
  v_months integer;
  v_cutoff date;
  v_part record;
  v_dropped integer := 0;
  v_deleted integer := 0;
  v_n integer;
  v_made integer := 0;
begin
  insert into analytics_runs (job) values ('price-retention') returning id into v_run;
  begin
    v_made := price_observations_ensure_partitions();
    select observation_months into v_months from analytics_settings where id;
    if v_months is not null then
      v_cutoff := (date_trunc('month', current_date) - make_interval(months => v_months))::date;
      for v_part in
        select c.relname
          from pg_inherits i
          join pg_class c on c.oid = i.inhrelid
         where i.inhparent = 'public.price_observations'::regclass
           and c.relname ~ '^price_observations_\d{4}_\d{2}$'
           and (to_date(substring(c.relname from '\d{4}_\d{2}$'), 'YYYY_MM') + interval '1 month')::date <= v_cutoff
      loop
        execute format('drop table public.%I', v_part.relname);
        v_dropped := v_dropped + 1;
      end loop;
      delete from price_observations_default where observed_on < v_cutoff;
      get diagnostics v_deleted = row_count;
      delete from price_history where observed_on < v_cutoff;
      get diagnostics v_n = row_count;
      v_deleted := v_deleted + v_n;
      delete from price_current where observed_on < v_cutoff;
    end if;
    delete from analytics_runs where started_at < now() - interval '400 days';
    update analytics_runs
       set finished_at = now(), rows_written = v_deleted,
           detail = jsonb_build_object('months_kept', v_months, 'cutoff', v_cutoff,
                                       'partitions_dropped', v_dropped, 'partitions_made', v_made)
     where id = v_run;
  exception when others then
    update analytics_runs set finished_at = now(), error = left(sqlerrm, 500) where id = v_run;
  end;
  return v_run;
end;
$$;
revoke all on function analytics_retention_run() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Where observations come from: offers and purchases
-- ---------------------------------------------------------------------
-- The old per-day table and its trigger go; it never held a row.
drop trigger if exists offers_record_price on offers;
drop function if exists offers_record_price();
drop function if exists price_changes(uuid, integer);
drop function if exists admin_price_trends(integer);
drop function if exists admin_offer_sources();
drop table if exists offer_price_history;

create or replace function offers_observe_price()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into price_observations (observed_on, observed_at, kind, source, household_id, retail_store_id,
                                  retail_location_id, store_label, item_key, product_name, unit, price_cents,
                                  offer_id)
  values ((new.fetched_at at time zone household_time_zone(new.household_id))::date, new.fetched_at,
          'offer', new.source, new.household_id, new.retail_store_id, new.retail_location_id,
          new.store_label, new.item_key, left(btrim(new.product_name), 200), left(btrim(new.unit), 40),
          new.price_cents, new.id);
  return null;
end;
$$;
revoke all on function offers_observe_price() from public, anon, authenticated;
drop trigger if exists offers_observe_price on offers;
create trigger offers_observe_price
  after insert or update of price_cents, unit, fetched_at, product_name on offers
  for each row execute function offers_observe_price();

-- One purchase as an observation, if it is one (not tax, not a list price a receipt replaced).
create or replace function price_observe_purchase(p shopping_prices)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store stores%rowtype;
begin
  if p.item_key like '\_\_%' or p.replaced_by_receipt is not null then
    return;
  end if;
  select * into v_store from stores where id = p.store_id;
  insert into price_observations (observed_on, observed_at, kind, source, household_id, retail_store_id,
                                  store_label, item_key, product_name, unit, price_cents, purchase_id)
  values ((p.recorded_at at time zone household_time_zone(p.household_id))::date, p.recorded_at,
          'purchase', case when p.receipt_id is not null then 'receipt' else 'list' end,
          p.household_id, v_store.retail_store_id, left(v_store.name, 200), p.item_key,
          left(coalesce(nullif(btrim(p.item_name), ''), p.item_key), 200),
          left(lower(coalesce(nullif(btrim(p.quantity), ''), 'each')), 40),
          p.price_cents, p.id);
end;
$$;
revoke all on function price_observe_purchase(shopping_prices) from public, anon, authenticated;

create or replace function price_withdraw_purchase(purchase_input uuid, reason_input text)
returns void
language sql
security definer
set search_path = public
as $$
  update price_observations
     set quality = 'withdrawn', quality_reason = reason_input, reviewed_at = now()
   where purchase_id = purchase_input and quality in ('ok', 'held')
$$;
revoke all on function price_withdraw_purchase(uuid, text) from public, anon, authenticated;

create or replace function shopping_prices_observe()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    perform price_observe_purchase(new);
    return null;
  end if;
  if tg_op = 'DELETE' then
    -- A household being deleted takes its observations with it.
    if exists (select 1 from households where id = old.household_id) then
      perform price_withdraw_purchase(old.id, 'The item was unchecked or removed');
    end if;
    return null;
  end if;
  if new.replaced_by_receipt is not null and old.replaced_by_receipt is null then
    perform price_withdraw_purchase(old.id, 'A receipt replaced this list price');
  elsif new.replaced_by_receipt is null and old.replaced_by_receipt is not null then
    -- The receipt was deleted, so the list price counts again: a new observation.
    perform price_observe_purchase(new);
  elsif (new.price_cents, new.quantity, new.store_id, new.item_key)
        is distinct from (old.price_cents, old.quantity, old.store_id, old.item_key) then
    perform price_withdraw_purchase(old.id, 'The price was changed');
    perform price_observe_purchase(new);
  end if;
  return null;
end;
$$;
revoke all on function shopping_prices_observe() from public, anon, authenticated;
drop trigger if exists shopping_prices_observe on shopping_prices;
create trigger shopping_prices_observe
  after insert or update or delete on shopping_prices
  for each row execute function shopping_prices_observe();

-- Backfill what's already there, oldest first, so the hold check reads in order.
do $$
declare
  v_p shopping_prices%rowtype;
  v_o offers%rowtype;
begin
  for v_p in select * from shopping_prices order by recorded_at, id loop
    perform price_observe_purchase(v_p);
  end loop;
  for v_o in select * from offers order by fetched_at, id loop
    insert into price_observations (observed_on, observed_at, kind, source, household_id, retail_store_id,
                                    retail_location_id, store_label, item_key, product_name, unit, price_cents,
                                    offer_id)
    values ((v_o.fetched_at at time zone household_time_zone(v_o.household_id))::date, v_o.fetched_at,
            'offer', v_o.source, v_o.household_id, v_o.retail_store_id, v_o.retail_location_id,
            v_o.store_label, v_o.item_key, left(btrim(v_o.product_name), 200), left(btrim(v_o.unit), 40),
            v_o.price_cents, v_o.id);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- What a household reads and reviews
-- ---------------------------------------------------------------------
create or replace function price_changes(hid uuid, days_input integer default 90)
returns table (
  observation_id bigint,
  item_key text,
  product_name text,
  store_name text,
  unit text,
  kind text,
  source text,
  previous_cents integer,
  price_cents integer,
  change_cents integer,
  change_percent numeric,
  previous_on date,
  observed_on date,
  real_drop boolean
)
language sql
stable
security definer
set search_path = public
as $$
  select h.observation_id, h.item_key, h.product_name, coalesce(rs.name, h.store_label), h.unit, h.kind, h.source,
         h.previous_cents, h.price_cents, h.change_cents, h.change_percent, h.previous_on, h.observed_on,
         h.real_drop
    from price_history h
    left join retail_stores rs on rs.id = h.retail_store_id
   where is_active_member(hid)
     and (h.household_id = hid or h.household_id is null)
     and h.previous_cents is not null
     and h.previous_cents <> h.price_cents
     and h.observed_on >= household_today(hid) - greatest(1, least(365, coalesce(days_input, 90)))
   order by h.observed_on desc, h.product_name
$$;
revoke all on function price_changes(uuid, integer) from public, anon;
grant execute on function price_changes(uuid, integer) to authenticated;

-- One item's prices for the chart: the household's own and shared feeds, and
-- the household's own held prices so it can review them.
create or replace function item_price_history(hid uuid, item_input text, days_input integer default 90)
returns table (
  observation_id bigint,
  observed_on date,
  kind text,
  source text,
  store_name text,
  unit text,
  price_cents integer,
  previous_cents integer,
  change_cents integer,
  change_percent numeric,
  real_drop boolean,
  quality text,
  quality_reason text
)
language sql
stable
security definer
set search_path = public
as $$
  with params as (
    select ingredient_key(item_input) as item,
           household_today(hid) - greatest(1, least(365, coalesce(days_input, 90))) as since
  )
  select h.observation_id, h.observed_on, h.kind, h.source, coalesce(rs.name, h.store_label), h.unit,
         h.price_cents, h.previous_cents, h.change_cents, h.change_percent, h.real_drop, 'ok', null::text
    from price_history h
    cross join params p
    left join retail_stores rs on rs.id = h.retail_store_id
   where is_active_member(hid)
     and h.item_key = p.item
     and (h.household_id = hid or h.household_id is null)
     and h.observed_on >= p.since
  union all
  select o.id, o.observed_on, o.kind, o.source, coalesce(rs.name, o.store_label), o.unit,
         o.price_cents, null, null, null, false, o.quality, o.quality_reason
    from price_observations o
    cross join params p
    left join retail_stores rs on rs.id = o.retail_store_id
   where is_active_member(hid)
     and o.household_id = hid
     and o.item_key = p.item
     and o.quality = 'held'
     and o.observed_on >= p.since
   order by 2, 1
$$;
revoke all on function item_price_history(uuid, text, integer) from public, anon;
grant execute on function item_price_history(uuid, text, integer) to authenticated;

create or replace function review_household_price(
  household_id_input uuid,
  observation_input bigint,
  observed_on_input date,
  decision_input text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n integer;
begin
  if not is_active_member(household_id_input) then
    raise exception 'Only someone in this household can review its prices.' using errcode = '42501';
  end if;
  if decision_input not in ('ok', 'rejected') then
    raise exception 'Keep the price or drop it.' using errcode = '22023';
  end if;
  update price_observations
     set quality = decision_input,
         quality_reason = case when decision_input = 'ok' then 'Kept by the household' else 'Dropped by the household' end,
         reviewed_at = now(),
         reviewed_by = auth.uid()
   where id = observation_input
     and observed_on = observed_on_input
     and household_id = household_id_input
     and quality = 'held';
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'That price isn''t waiting for review any more.' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function review_household_price(uuid, bigint, date, text) from public, anon;
grant execute on function review_household_price(uuid, bigint, date, text) to authenticated;

-- ---------------------------------------------------------------------
-- The platform admin: totals only, groups under the minimum hidden
-- ---------------------------------------------------------------------
alter table admin_audit_log drop constraint if exists admin_audit_log_target_kind_check;
alter table admin_audit_log
    add constraint admin_audit_log_target_kind_check
    check (target_kind in ('user', 'household', 'issue', 'integration', 'support', 'prices'));

-- Who may be counted in a platform total: a household that hasn't opted out.
create or replace function household_in_totals(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select count_in_totals from offer_settings where household_id = hid), true)
$$;
revoke all on function household_in_totals(uuid) from public, anon, authenticated;

create or replace function admin_offer_sources()
returns table (
  source text,
  suppressed boolean,
  last_run_at timestamptz,
  last_finished_at timestamptz,
  last_offers_found integer,
  last_error text,
  runs_7d integer,
  failed_7d integer,
  households_7d integer,
  offers_current integer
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
  with reach as (
    -- A source's household runs count only when enough households use it.
    select r.source, count(distinct r.household_id) as households
      from offer_source_runs r
     where r.household_id is not null and r.started_at >= now() - interval '7 days'
       and household_in_totals(r.household_id)
     group by r.source
  ),
  runs as (
    select r.*
      from offer_source_runs r
      left join reach x on x.source = r.source
     where r.household_id is null
        or (coalesce(x.households, 0) >= v_min and household_in_totals(r.household_id))
  ),
  names as (
    select r.source from offer_source_runs r
    union
    select o.source from offers o
  ),
  latest as (
    select distinct on (r.source) r.source, r.started_at, r.finished_at, r.offers_found, r.error
      from runs r
     order by r.source, r.started_at desc
  ),
  week as (
    select r.source,
           count(*)::integer as runs,
           count(*) filter (where r.error is not null)::integer as failed
      from runs r
     where r.started_at >= now() - interval '7 days'
     group by r.source
  ),
  live_reach as (
    select o.source, count(distinct o.household_id) as households
      from offers o
     where o.household_id is not null and (o.ends_on is null or o.ends_on >= current_date)
       and household_in_totals(o.household_id)
     group by o.source
  ),
  live as (
    select o.source, count(*)::integer as offers
      from offers o
      left join live_reach x on x.source = o.source
     where (o.ends_on is null or o.ends_on >= current_date)
       and (o.household_id is null
            or (coalesce(x.households, 0) >= v_min and household_in_totals(o.household_id)))
     group by o.source
  )
  select n.source,
         l.started_at is null and coalesce(v.offers, 0) = 0,
         l.started_at, l.finished_at, l.offers_found, l.error,
         coalesce(w.runs, 0), coalesce(w.failed, 0),
         case when coalesce(x.households, 0) >= v_min then x.households::integer end,
         coalesce(v.offers, 0)
    from names n
    left join latest l on l.source = n.source
    left join week w on w.source = n.source
    left join reach x on x.source = n.source
    left join live v on v.source = n.source
   order by n.source;
end;
$$;
revoke all on function admin_offer_sources() from public, anon;
grant execute on function admin_offer_sources() to authenticated;

create or replace function admin_price_trends(days_input integer default 90)
returns table (
  store_name text,
  item_key text,
  unit text,
  observations integer,
  households integer,
  first_cents integer,
  last_cents integer,
  low_cents integer,
  high_cents integer,
  change_percent numeric,
  real_drops integer,
  first_seen date,
  last_seen date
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
  with recent as (
    select coalesce(h.retail_store_id::text, lower(coalesce(h.store_label, ''))) as store_key,
           coalesce(rs.name, h.store_label) as store_name,
           h.household_id, h.item_key, h.unit, h.price_cents, h.observed_on, h.observed_at, h.real_drop
      from price_history h
      left join retail_stores rs on rs.id = h.retail_store_id
     where h.observed_on >= current_date - greatest(1, least(365, coalesce(days_input, 90)))
       and (h.household_id is null or household_in_totals(h.household_id))
  ),
  reach as (
    select r.store_key, r.item_key, r.unit,
           count(distinct r.household_id)::integer as households
      from recent r
     group by r.store_key, r.item_key, r.unit
  ),
  counted as (
    -- Shared feeds always; households' own prices only in a group of the minimum or more.
    select r.*, case when x.households >= v_min then x.households else 0 end as households
      from recent r
      join reach x on x.store_key = r.store_key and x.item_key = r.item_key and x.unit = r.unit
     where r.household_id is null or x.households >= v_min
  ),
  totals as (
    select max(c.store_name) as store_name, c.item_key, c.unit,
           count(*)::integer as observations,
           max(c.households) as households,
           (array_agg(c.price_cents order by c.observed_at))[1] as first_cents,
           (array_agg(c.price_cents order by c.observed_at desc))[1] as last_cents,
           min(c.price_cents) as low_cents,
           max(c.price_cents) as high_cents,
           count(*) filter (where c.real_drop)::integer as real_drops,
           min(c.observed_on) as first_seen,
           max(c.observed_on) as last_seen
      from counted c
     group by c.store_key, c.item_key, c.unit
    having count(*) >= 2
  )
  select t.store_name, t.item_key, t.unit, t.observations, t.households,
         t.first_cents, t.last_cents, t.low_cents, t.high_cents,
         case when t.first_cents > 0
              then round(100.0 * (t.last_cents - t.first_cents) / t.first_cents, 1) end,
         t.real_drops, t.first_seen, t.last_seen
    from totals t
   order by abs(t.last_cents - t.first_cents)::numeric / greatest(t.first_cents, 1) desc, t.item_key;
end;
$$;
revoke all on function admin_price_trends(integer) from public, anon;
grant execute on function admin_price_trends(integer) to authenticated;

-- Held prices the admin may review: shared feeds and uploaded flyers, shown
-- with no household. A household's own purchases and typed deals are its own to review.
create or replace function admin_held_prices(limit_input integer default 100)
returns table (
  observation_id bigint,
  observed_on date,
  source text,
  store_name text,
  product_name text,
  unit text,
  price_cents integer,
  previous_cents integer,
  quality_reason text
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not is_platform_admin() then
    return;
  end if;
  return query
  select o.id, o.observed_on, o.source, coalesce(rs.name, o.store_label), o.product_name, o.unit, o.price_cents,
         (select p.price_cents from price_observations p
           where p.series_key = o.series_key and p.quality = 'ok'
             and (p.observed_at, p.id) < (o.observed_at, o.id)
           order by p.observed_at desc, p.id desc limit 1),
         o.quality_reason
    from price_observations o
    left join retail_stores rs on rs.id = o.retail_store_id
   where o.quality = 'held'
     and o.kind = 'offer'
     and (o.household_id is null or o.source = 'flyer_upload')
   order by o.observed_on desc, o.id desc
   limit greatest(1, least(500, coalesce(limit_input, 100)));
end;
$$;
revoke all on function admin_held_prices(integer) from public, anon;
grant execute on function admin_held_prices(integer) to authenticated;

create or replace function admin_review_price(
  observation_input bigint,
  observed_on_input date,
  decision_input text,
  reason_input text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_n integer;
begin
  if not is_platform_admin() then
    raise exception 'Only a platform admin can do that.' using errcode = '42501';
  end if;
  if decision_input not in ('ok', 'rejected') then
    raise exception 'Keep the price or reject it.' using errcode = '22023';
  end if;
  if not exists (select 1 from price_observations
                  where id = observation_input and observed_on = observed_on_input and quality = 'held'
                    and kind = 'offer' and (household_id is null or source = 'flyer_upload')) then
    raise exception 'That price isn''t waiting for review any more.' using errcode = 'P0002';
  end if;
  perform admin_log('prices.review.' || decision_input, 'prices', observation_input::text, reason_input,
                    jsonb_build_object('observed_on', observed_on_input));
  update price_observations
     set quality = decision_input, quality_reason = left(btrim(reason_input), 200),
         reviewed_at = now(), reviewed_by = auth.uid()
   where id = observation_input and observed_on = observed_on_input and quality = 'held';
  get diagnostics v_n = row_count;
  if v_n = 0 then
    raise exception 'That price isn''t waiting for review any more.' using errcode = 'P0002';
  end if;
end;
$$;
revoke all on function admin_review_price(bigint, date, text, text) from public, anon;
grant execute on function admin_review_price(bigint, date, text, text) to authenticated;

create or replace function admin_analytics_runs(limit_input integer default 50)
returns table (
  id bigint,
  job text,
  started_at timestamptz,
  finished_at timestamptz,
  rows_read integer,
  rows_written integer,
  rows_held integer,
  error text,
  detail jsonb
)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not is_platform_admin() then
    return;
  end if;
  return query
  select r.id, r.job, r.started_at, r.finished_at, r.rows_read, r.rows_written, r.rows_held, r.error, r.detail
    from analytics_runs r
   order by r.started_at desc
   limit greatest(1, least(500, coalesce(limit_input, 50)));
end;
$$;
revoke all on function admin_analytics_runs(integer) from public, anon;
grant execute on function admin_analytics_runs(integer) to authenticated;

-- The settings and the state of the queue: counts across the platform, no household.
create or replace function admin_analytics_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_settings analytics_settings%rowtype;
begin
  if not is_platform_admin() then
    return '{}'::jsonb;
  end if;
  select * into v_settings from analytics_settings where id;
  return jsonb_build_object(
    'min_households', greatest(10, v_settings.min_households),
    'hold_change_percent', v_settings.hold_change_percent,
    'hold_window_days', v_settings.hold_window_days,
    'drop_percent', v_settings.drop_percent,
    'drop_window_days', v_settings.drop_window_days,
    'observation_months', v_settings.observation_months,
    'updated_at', v_settings.updated_at,
    -- Estimates from the planner's statistics, so the page stays quick at millions of rows.
    'observations', (select coalesce(sum(greatest(c.reltuples, 0)), 0)::bigint
                       from pg_inherits i join pg_class c on c.oid = i.inhrelid
                      where i.inhparent = 'public.price_observations'::regclass),
    'history_rows', (select greatest(reltuples, 0)::bigint from pg_class where oid = 'public.price_history'::regclass),
    'waiting', (select count(*) from price_history_queue),
    'rebuilds_waiting', (select count(*) from price_history_dirty),
    'held_for_admin', (select count(*) from price_observations
                        where quality = 'held' and kind = 'offer'
                          and (household_id is null or source = 'flyer_upload')),
    'oldest_observation', (select min(observed_on) from price_observations)
  );
end;
$$;
revoke all on function admin_analytics_status() from public, anon;
grant execute on function admin_analytics_status() to authenticated;

create or replace function admin_set_analytics_settings(
  hold_change_percent_input integer,
  hold_window_days_input integer,
  drop_percent_input integer,
  drop_window_days_input integer,
  observation_months_input integer,
  min_households_input integer,
  reason_input text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if min_households_input is null or min_households_input < 10 then
    raise exception 'Groups must cover at least 10 households.' using errcode = '22023';
  end if;
  perform admin_log('prices.settings', 'prices', 'analytics_settings', reason_input,
                    jsonb_build_object('hold_change_percent', hold_change_percent_input,
                                       'hold_window_days', hold_window_days_input,
                                       'drop_percent', drop_percent_input,
                                       'drop_window_days', drop_window_days_input,
                                       'observation_months', observation_months_input,
                                       'min_households', min_households_input));
  update analytics_settings
     set hold_change_percent = hold_change_percent_input,
         hold_window_days = hold_window_days_input,
         drop_percent = drop_percent_input,
         drop_window_days = drop_window_days_input,
         observation_months = observation_months_input,
         min_households = min_households_input,
         updated_at = now(),
         updated_by = auth.uid()
   where id;
end;
$$;
revoke all on function admin_set_analytics_settings(integer, integer, integer, integer, integer, integer, text)
  from public, anon;
grant execute on function admin_set_analytics_settings(integer, integer, integer, integer, integer, integer, text)
  to authenticated;

-- ---------------------------------------------------------------------
-- Jobs
-- ---------------------------------------------------------------------
do $$
begin
  perform cron.unschedule('price-history');
exception when others then null;
end;
$$;
select cron.schedule('price-history', '25 * * * *', 'select public.analytics_price_history_run()');

do $$
begin
  perform cron.unschedule('price-retention');
exception when others then null;
end;
$$;
select cron.schedule('price-retention', '40 3 * * *', 'select public.analytics_retention_run()');

-- Build whatever the backfill queued.
select analytics_price_history_run();

-- ---------------------------------------------------------------------
-- Checks to run after applying
-- ---------------------------------------------------------------------
--   select to_regclass('public.offer_price_history');                      -- null
--   select c.relname, c.relrowsecurity,
--          has_table_privilege('authenticated', c.oid, 'select') as app_reads
--     from pg_class c
--    where c.relname like 'price\_%' or c.relname like 'analytics\_%';   -- every row: true, false
--   select count(*) from pg_inherits where inhparent = 'public.price_observations'::regclass;  -- 5 or more
--   select * from analytics_settings;                                      -- min 10, hold 60/30, drop 10/30, 24 months
--   select jobname, schedule from cron.job where jobname in ('price-history', 'price-retention');
--   select job, error, detail from analytics_runs order by id desc limit 1;  -- no error
--   select p.proname, has_function_privilege('anon', p.oid, 'execute') as anon_can,
--          has_function_privilege('authenticated', p.oid, 'execute') as app_can
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public'
--      and p.proname in ('price_changes', 'item_price_history', 'review_household_price', 'admin_held_prices',
--                        'admin_review_price', 'admin_analytics_runs', 'admin_analytics_status',
--                        'admin_set_analytics_settings', 'admin_price_trends', 'admin_offer_sources',
--                        'analytics_price_history_run', 'analytics_retention_run', 'price_history_add',
--                        'price_observations_month', 'household_in_totals', 'analytics_min_households');
--   -- anon_can false everywhere; app_can true only for the first eight and the two admin_* trend functions
