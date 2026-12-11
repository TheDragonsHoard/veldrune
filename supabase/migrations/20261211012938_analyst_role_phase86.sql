-- =====================================================================
-- analyst_role_phase86: a read-only database role for the owner
-- (part 5 of the price analytics plan, Dec 11, 2026)
--
-- The owner may query store and flyer prices directly, but never a
-- household's own records (owner's privacy rules; decision 3: store feeds and
-- uploaded flyers with no household; typed deals stay the household's alone).
--
-- What it adds:
--   * schema analyst, holding views only. Each view is owned by postgres and
--     reads public's tables as postgres, so veldrune_analyst needs, and has,
--     no privilege on public at all. No view has a household, person, offer or
--     upload id column.
--       analyst.offer_facts         shared feed offers and offers read from
--                                   uploaded flyers: store, branch city, state
--                                   and ZIP (never a street address or point),
--                                   product, price, dates
--       analyst.price_observations  the same sources' observed prices, with
--                                   their quality; withdrawn ones (a household
--                                   removed its flyer) are left out
--       analyst.store_usage_weekly  public.store_usage_weekly, groups of the
--                                   minimum (never under 10) or more
--       analyst.price_trends_weekly weekly price figures per store, item and
--                                   unit: shared feeds as they are, households'
--                                   own prices only in groups of the minimum
--     A flyer uploaded by a household whose Host turned off "Count our
--     household in Veldrune's totals" is left out of every view.
--   * role veldrune_analyst: may log in, but has no password until the owner
--     sets one (never in a migration or a file). Read-only by default, a
--     60-second statement limit, 5 connections at most, search_path analyst,
--     no superuser, createdb, createrole, replication or bypassrls.
--   * postgres may SET ROLE to it (not inherit from it), so the security tests
--     can act as the analyst.
--
-- Setting the password (the owner, by hand; it never passes through here):
--   psql, connected as postgres:   \password veldrune_analyst
--     (psql hashes it before sending, so it never reaches a log)
--   Connecting through the pooler: user veldrune_analyst.<project ref>,
--   database postgres, port 5432 (session mode).
-- =====================================================================

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'veldrune_analyst') then
    create role veldrune_analyst login nosuperuser nocreatedb nocreaterole noreplication nobypassrls
      noinherit connection limit 5;
  end if;
end;
$$;
alter role veldrune_analyst set default_transaction_read_only = on;
alter role veldrune_analyst set statement_timeout = '60s';
alter role veldrune_analyst set idle_in_transaction_session_timeout = '5min';
alter role veldrune_analyst set search_path = analyst;
grant veldrune_analyst to postgres with inherit false, set true;

create schema if not exists analyst;
revoke all on schema analyst from public;
grant usage on schema analyst to veldrune_analyst;

-- ---------------------------------------------------------------------
-- Offers from store feeds and uploaded flyers
-- ---------------------------------------------------------------------
create or replace view analyst.offer_facts as
select o.source,
       coalesce(rs.name, o.store_label) as store_name,
       l.city as branch_city,
       l.state as branch_state,
       l.postal_code as branch_postal_code,
       o.product_name,
       o.item_key,
       o.price_cents,
       o.unit,
       o.starts_on,
       o.ends_on,
       (o.fetched_at at time zone 'UTC')::date as seen_on
  from public.offers o
  left join public.retail_stores rs on rs.id = o.retail_store_id
  left join public.retail_locations l on l.id = o.retail_location_id
 where o.household_id is null
    or (o.source = 'flyer_upload'
        and not exists (select 1 from public.offer_settings s
                         where s.household_id = o.household_id and not s.count_in_totals));

create or replace view analyst.price_observations as
select p.observed_on,
       p.source,
       coalesce(rs.name, p.store_label) as store_name,
       l.city as branch_city,
       l.state as branch_state,
       l.postal_code as branch_postal_code,
       p.item_key,
       p.product_name,
       p.unit,
       p.price_cents,
       p.quality
  from public.price_observations p
  left join public.retail_stores rs on rs.id = p.retail_store_id
  left join public.retail_locations l on l.id = p.retail_location_id
 where p.kind = 'offer'
   and p.quality <> 'withdrawn'
   and (p.household_id is null
        or (p.source = 'flyer_upload'
            and not exists (select 1 from public.offer_settings s
                             where s.household_id = p.household_id and not s.count_in_totals)));

-- ---------------------------------------------------------------------
-- Totals, with the minimum applied inside each view
-- ---------------------------------------------------------------------
create or replace view analyst.store_usage_weekly as
select u.week_start, u.store_name, u.department, u.households, u.purchases
  from public.store_usage_weekly u
 where u.households >= greatest(10, coalesce((select a.min_households from public.analytics_settings a where a.id), 10));

create or replace view analyst.price_trends_weekly as
with prices as (
  select date_trunc('week', h.observed_on)::date as week_start,
         coalesce(h.retail_store_id::text, 'name:' || lower(btrim(coalesce(h.store_label, '')))) as store_key,
         coalesce(rs.name, h.store_label) as store_name,
         h.item_key, h.unit, h.household_id, h.price_cents, h.real_drop
    from public.price_history h
    left join public.retail_stores rs on rs.id = h.retail_store_id
   where h.household_id is null
      or not exists (select 1 from public.offer_settings s
                      where s.household_id = h.household_id and not s.count_in_totals)
),
grouped as (
  select p.week_start, max(p.store_name) as store_name, p.item_key, p.unit,
         p.household_id is not null as from_households,
         count(distinct p.household_id)::integer as households,
         count(*)::integer as prices,
         min(p.price_cents) as low_cents,
         round(percentile_cont(0.5) within group (order by p.price_cents))::integer as median_cents,
         max(p.price_cents) as high_cents,
         count(*) filter (where p.real_drop)::integer as real_drops
    from prices p
   group by p.week_start, p.store_key, p.item_key, p.unit, (p.household_id is not null)
)
select g.week_start, g.store_name, g.item_key, g.unit, g.from_households,
       case when g.from_households then g.households end as households,
       g.prices, g.low_cents, g.median_cents, g.high_cents, g.real_drops
  from grouped g
 where not g.from_households
    or g.households >= greatest(10, coalesce((select a.min_households from public.analytics_settings a where a.id), 10));

-- Only the analyst reads these; Supabase's own roles get nothing here.
revoke all on all tables in schema analyst from public, anon, authenticated, service_role;
grant select on all tables in schema analyst to veldrune_analyst;

comment on schema analyst is
  'Read-only views for the owner: store feeds, uploaded flyers and totals of 10 or more households. No household or person column.';

-- ---------------------------------------------------------------------
-- Checks to run after applying
-- ---------------------------------------------------------------------
--   select rolcanlogin, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolconnlimit,
--          rolpassword is null as no_password, rolconfig
--     from pg_authid where rolname = 'veldrune_analyst';   -- (pg_roles if pg_authid is closed)
--   select c.relname, has_table_privilege('veldrune_analyst', c.oid, 'select') as analyst,
--          has_table_privilege('authenticated', c.oid, 'select') as app
--     from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'analyst';
--   select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
--    where n.nspname in ('public', 'auth', 'storage') and c.relkind in ('r', 'v', 'm', 'p')
--      and has_table_privilege('veldrune_analyst', c.oid, 'select');          -- 0
