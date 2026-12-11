-- =====================================================================
-- data_sources_phase87: the register of every outside source (part 1 of
-- the store-locator and deals brief, Dec 11, 2026)
--
-- The rule this table exists for: every source Veldrune reads must have its
-- license, its attribution requirement, any cap on how long its answers may
-- be kept, and the rules for showing it recorded in one place, and shown to
-- the platform admin. Until now nothing held those; offer_source_runs knows
-- when a source ran, not what it is allowed to do.
--
--   * data_sources: one row per source, keyed by the exact string the code
--     already writes (offers.source, offer_source_runs.source,
--     store_directory.source), so a row can be checked against its runs.
--     Closed to the app, like the other analytics tables: no policies, no
--     grants. admin_data_sources() is the only way to read it.
--   * store_directory gains `source` and is re-keyed to (source, area_key),
--     so a kept answer says which provider produced it and a second
--     provider can never read or overwrite the first one's rows (part 2
--     adds that provider; this only makes room for it).
--   * admin_data_sources(): the terms, the connected/running facts and
--     counts only. Household counts follow the platform's 10-household
--     minimum (analytics_min_households()), so no group of 1-9 households
--     can be described by this page either.
--
-- `approved` is not decoration. It means: the owner has seen this source's
-- terms and agreed to them. A source with approved = false is either a stub
-- that cannot run, or one whose terms still need reviewing. Nothing here
-- makes a paid source run; the adapters stay off until a secret and an
-- approval exist.
--
-- Nothing to redeploy: no Edge Function reads this table yet. Part 2 reads
-- data_sources from store-directory; Part 3 updates the flyer row when the
-- photo moves into Storage.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. The register
-- ---------------------------------------------------------------------
create table if not exists data_sources (
  -- The string the code writes: offers.source, offer_source_runs.source or
  -- store_directory.source. Never renamed once a row is written.
  key text primary key check (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  kind text not null check (kind in ('store_locator', 'geocode', 'offers', 'deals')),
  label text not null check (char_length(btrim(label)) between 1 and 80),
  provider text not null check (char_length(btrim(provider)) between 1 and 120),
  -- Where in the app this source's answers appear
  used_for text not null check (char_length(btrim(used_for)) between 1 and 400),
  -- The license as its own text says it, never guessed: "Not documented" is a
  -- truthful value and the one to use until someone reads the provider's terms
  license text not null check (char_length(btrim(license)) between 1 and 200),
  license_url text check (license_url is null or license_url ~ '^https://'),
  -- What must be printed where the data shows, and a link for it
  attribution_text text check (attribution_text is null or char_length(attribution_text) between 1 and 200),
  attribution_url text check (attribution_url is null or attribution_url ~ '^https://'),
  -- How long a kept answer may live, when the terms state a cap. Null means
  -- the terms state none (or none has been read yet: see notes).
  caching_max_days integer check (caching_max_days is null or caching_max_days between 0 and 3650),
  display_rules text not null check (char_length(btrim(display_rules)) between 1 and 600),
  -- What leaves Veldrune for this source, in plain words (the Privacy page
  -- has to stay true, so this is the list to check against it)
  leaves_veldrune text not null check (char_length(btrim(leaves_veldrune)) between 1 and 400),
  requires_key boolean not null default false,
  -- The Supabase secret names, so an admin can see which one is missing.
  -- Never a value: no secret is stored here.
  secret_names text[] not null default '{}',
  paid boolean not null default false,
  -- The owner has seen the terms and agreed. Not a technical switch.
  approved boolean not null default false,
  approved_on date,
  notes text check (notes is null or char_length(notes) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint data_sources_approved_check check (not approved or approved_on is not null),
  constraint data_sources_secret_check check (not requires_key or cardinality(secret_names) > 0)
);
create index if not exists data_sources_kind_idx on data_sources (kind, label);

comment on column data_sources.approved is
  'The owner has read this source''s terms and agreed to them. An unapproved source must not run.';
comment on column data_sources.caching_max_days is
  'The cap the terms state, not how long Veldrune chooses to keep an answer. Null: no stated cap.';
comment on column data_sources.leaves_veldrune is
  'What this source receives, for keeping the Privacy page true.';

-- ---------------------------------------------------------------------
-- 2. What is already in use, recorded as it is (and what is not confirmed)
-- ---------------------------------------------------------------------
insert into data_sources
  (key, kind, label, provider, used_for, license, license_url, attribution_text, attribution_url,
   caching_max_days, display_rules, leaves_veldrune, requires_key, secret_names, paid, approved,
   approved_on, notes)
values
  -- The store locator, as built Dec 7, 2026 (store_picker_phase73)
  ('osm', 'store_locator', 'Stores near you', 'OpenStreetMap (Overpass API)',
   'Shopping > Our stores: the stores within the household''s radius, their addresses and opening hours.',
   'ODbL 1.0 (OpenStreetMap contributors)', 'https://www.openstreetmap.org/copyright',
   '© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright',
   null,
   'Attribution is printed under every store result (StoreFinder.tsx). The answers are kept as a service for '
   'the app, not republished as a competing copy of the map.',
   'The household''s ZIP or a place someone types, and the search radius. Nothing about a person.',
   false, '{}', false, true, '2026-12-07',
   'The terms state no caching cap; Veldrune keeps an area''s answer 30 days (DIRECTORY_MAX_AGE_DAYS). '
   'Overpass asks that clients be reasonable: no bulk downloads, one area at a time.'),

  ('nominatim', 'geocode', 'ZIP and place lookup', 'OpenStreetMap (Nominatim)',
   'Turning the household''s ZIP, or a typed place, into a point (location-lookup, store-directory, weather).',
   'ODbL 1.0 (OpenStreetMap contributors)', 'https://www.openstreetmap.org/copyright',
   '© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright',
   null,
   'Only the point and a readable place name are kept; the answers are not shown as a map, so the credit '
   'sits with the store list that uses them.',
   'A ZIP code, or a city and state. Nothing about a person.',
   false, '{}', false, true, '2026-12-07',
   'Nominatim asks for at most one request a second and no bulk geocoding; location-lookup asks once per ZIP '
   'and keeps the answer a year (zip_lookups). It answers 403 from Supabase''s network (Dec 8, 2026), so '
   'Zippopotam answers first and chips.'),

  ('zippopotam', 'geocode', 'ZIP lookup, first answer', 'Zippopotam.us',
   'Turning a ZIP, or a "City, ST", into a point. Asked before Nominatim, since Nominatim refuses the edge network.',
   'Not documented by the provider', 'https://api.zippopotam.us/',
   null, null,
   null,
   'Only used to compute a point and a place name; nothing is displayed from it as its own content.',
   'A ZIP code, or a city and state. Nothing about a person.',
   false, '{}', false, true, '2026-12-07',
   'The provider publishes no license text that has been read. It is free and keyless, and it is the first '
   'answer for every ZIP, so its terms matter more than its size suggests: confirm them before relying on it.'),

  ('photon', 'geocode', 'Typed place, last fallback', 'Photon (komoot)',
   'A city and state typed into Find stores, when Zippopotam does not know it.',
   'ODbL 1.0 (OpenStreetMap contributors)', 'https://www.openstreetmap.org/copyright',
   '© OpenStreetMap contributors', 'https://www.openstreetmap.org/copyright',
   null,
   'Same as the other map answers: the point is used, the credit is printed with the store list.',
   'The place someone types. Nothing about a person.',
   false, '{}', false, false, null,
   'Not approved: only a fallback, and it answers 403 from Supabase''s network (Dec 8, 2026), so it has '
   'never answered in production. Review its terms before it is relied on.'),

  -- The offers adapters, as built Dec 10, 2026 (offers_phase82, offer_sources_phase84)
  ('manual', 'offers', 'Typed in', 'Veldrune (a member types the deal)',
   'Shopping > Offers: deals a member enters by hand.',
   'Veldrune''s own data', null, null, null,
   null,
   'Shown to the household that typed it, and to nobody else (row-level security).',
   'Nothing leaves Veldrune.',
   false, '{}', false, true, '2026-12-10',
   'Its runs are recorded in offer_source_runs; its offers count towards the household''s own history.'),

  ('flyer_upload', 'offers', 'From a flyer', 'Veldrune (read on the member''s phone)',
   'Shopping > Offers: the prices a member ticks after their phone reads a flyer photo.',
   'Veldrune''s own data', null, null, null,
   null,
   'Shown to the household that read the flyer, and to nobody else. The flyer photo is not published.',
   'Nothing: the photo is read on the phone and never uploaded.',
   false, '{}', false, true, '2026-12-10',
   'Part 3 of the brief moves the photo into the household''s own Storage folder; this row''s '
   'leaves_veldrune is updated then.'),

  ('licensed', 'offers', 'Store feed', 'A licensed store feed (not chosen yet)',
   'Shopping > Offers: prices from a partner or licensed feed, once one is approved.',
   'Not chosen yet', null, null, null,
   null,
   'Whatever the chosen feed''s terms require; recorded here when one is chosen.',
   'Not known until a feed is chosen.',
   true, '{LICENSED_OFFERS_KEY}', true, false, null,
   'A stub: licensedAdapter refuses to run whether or not the key is set. It stays off until a feed is '
   'approved, its terms are recorded here and its key is set.'),

  -- Deals and flyers already running (deals_phase38, flipp_flyers_phase68)
  ('kroger_api', 'deals', 'Kroger prices', 'Kroger (Products API)',
   'Shopping > Deals and Weekly ad: Kroger''s prices and stock at the household''s chosen branches.',
   'Kroger API developer agreement', 'https://developer.kroger.com/',
   null, null,
   null,
   'Prices are shown with the store and the day they were checked; the tab links to kroger.com for the product.',
   'Item names and barcodes to look up, and the store number (never the household or a person).',
   true, '{KROGER_CLIENT_ID,KROGER_CLIENT_SECRET}', false, true, '2026-12-03',
   'The developer agreement has not been read line by line here. Confirm whether it requires a "Powered by '
   'Kroger" mark where prices show; the Deals tab currently links to kroger.com instead.'),

  ('flipp', 'deals', 'Store flyers', 'Flipp',
   'Shopping > Weekly ad and Deals: the flyers of the chains near the household, with their sale prices.',
   'Not confirmed in writing', 'https://flipp.com/',
   null, null,
   null,
   'Thumbnails and item cutouts are Flipp''s own URLs and are not rehosted; each flyer shows its store and dates.',
   'The household''s ZIP. Nothing about a person.',
   false, '{}', false, false, null,
   'FLAGGED, NOT APPROVED: flipp-flyers reads Flipp''s public flyer endpoints from the server. The owner has '
   'not confirmed Flipp''s terms allow it, and the brief''s rule is that no site is read until its terms are '
   'confirmed. Nothing new is built on it; this row is here so the gap is visible on the admin page instead '
   'of only in a handoff note.')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- 3. The store directory says which provider produced each answer
-- ---------------------------------------------------------------------
alter table store_directory add column if not exists source text not null default 'osm';
alter table store_directory drop constraint if exists store_directory_source_check;
alter table store_directory add constraint store_directory_source_check
  check (source ~ '^[a-z][a-z0-9_]{1,39}$');

-- A kept answer belongs to one provider and one area. Re-keyed, so a second
-- provider (Part 2) writes its own row rather than overwriting OSM's.
alter table store_directory drop constraint if exists store_directory_pkey;
alter table store_directory add constraint store_directory_pkey primary key (source, area_key);

comment on column store_directory.source is
  'The provider that produced this answer (data_sources.key), so the app can say where it came from '
  'and a second provider cannot overwrite another''s cache.';

-- ---------------------------------------------------------------------
-- 4. What an admin may read: the terms, and counts
-- ---------------------------------------------------------------------
-- Every registered source with its terms and its live facts. Nothing else is
-- readable: the table has no policies and no grants. Household counts are held
-- to the same 10-household minimum as every other platform total, so a source
-- used by one or two households reads as "under 10", not as a number.
create or replace function admin_data_sources()
returns table (
  key text,
  kind text,
  label text,
  provider text,
  used_for text,
  license text,
  license_url text,
  attribution_text text,
  attribution_url text,
  caching_max_days integer,
  display_rules text,
  leaves_veldrune text,
  requires_key boolean,
  secret_names text[],
  paid boolean,
  approved boolean,
  approved_on date,
  notes text,
  last_run_at timestamptz,
  last_finished_at timestamptz,
  last_offers_found integer,
  last_error text,
  runs_7d integer,
  failed_7d integer,
  households_7d integer,
  households_suppressed boolean,
  offers_current integer,
  areas_kept integer,
  last_fetched_at timestamptz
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
  with week as (
    select r.source,
           count(*)::integer as runs,
           count(*) filter (where r.error is not null)::integer as failed,
           count(distinct r.household_id)::integer as households
      from offer_source_runs r
     where r.started_at >= now() - interval '7 days'
     group by r.source
  ),
  latest as (
    select distinct on (r.source) r.source, r.started_at, r.finished_at, r.offers_found, r.error
      from offer_source_runs r
     order by r.source, r.started_at desc
  ),
  live as (
    select o.source, count(*)::integer as offers
      from offers o
     where o.ends_on is null or o.ends_on >= current_date
     group by o.source
  ),
  dirs as (
    select d.source,
           count(*)::integer as areas,
           max(d.fetched_at) as fetched
      from store_directory d
     group by d.source
  )
  select s.key, s.kind, s.label, s.provider, s.used_for,
         s.license, s.license_url, s.attribution_text, s.attribution_url,
         s.caching_max_days, s.display_rules, s.leaves_veldrune,
         s.requires_key, s.secret_names, s.paid, s.approved, s.approved_on, s.notes,
         l.started_at, l.finished_at, l.offers_found, l.error,
         coalesce(w.runs, 0), coalesce(w.failed, 0),
         case when coalesce(w.households, 0) >= analytics_min_households()
              then w.households end,
         coalesce(w.households, 0) between 1 and analytics_min_households() - 1,
         coalesce(v.offers, 0),
         d.areas, d.fetched
    from data_sources s
    left join week w on w.source = s.key
    left join latest l on l.source = s.key
    left join live v on v.source = s.key
    left join dirs d on d.source = s.key
   order by case s.kind
              when 'store_locator' then 1
              when 'geocode' then 2
              when 'offers' then 3
              else 4
            end,
            s.label;
end;
$$;
revoke all on function admin_data_sources() from public, anon;
grant execute on function admin_data_sources() to authenticated;

-- ---------------------------------------------------------------------
-- 5. Reading and writing the register
-- ---------------------------------------------------------------------
alter table data_sources enable row level security;
-- No policies and no grants: rows are terms, not app data. Later phases that
-- need one read it through the admin function or through the adapter that owns
-- the key, never from the browser.
revoke all on data_sources from anon, authenticated;

-- A source's terms may only change by a migration, deliberately. Writing them
-- from the dashboard would let the page that reports a rule also change it.
comment on table data_sources is
  'Every outside source Veldrune reads, with its license, attribution, caching cap, display rules and '
  'whether the owner has approved its terms (data_sources_phase87). Closed to the app; read through '
  'admin_data_sources() by a platform admin. Terms are changed by migration, never from the dashboard.';

-- ---------------------------------------------------------------------
-- Checks to run in the SQL editor after applying
-- ---------------------------------------------------------------------
--   select key, kind, approved, requires_key, paid, caching_max_days
--     from data_sources order by kind, key;
--     -- 9 rows; licensed and photon and flipp are approved = false
--
--   select count(*) as rows, count(distinct source) as providers
--     from store_directory;
--     -- every existing row now says 'osm'
--
--   select conname, pg_get_constraintdef(oid) as def
--     from pg_constraint where conrelid = 'store_directory'::regclass and contype = 'p';
--     -- primary key (source, area_key)
--
--   select relrowsecurity from pg_class where relname = 'data_sources';   -- true
--   select has_table_privilege('authenticated', 'data_sources', 'select') as app_reads,
--          has_table_privilege('anon', 'data_sources', 'select') as anon_reads;
--     -- false, false
--
--   select p.proname,
--          has_function_privilege('authenticated', p.oid, 'execute') as app_can,
--          has_function_privilege('anon', p.oid, 'execute') as anon_can
--     from pg_proc p join pg_namespace n on n.oid = p.pronamespace
--    where n.nspname = 'public' and p.proname = 'admin_data_sources';
--     -- app_can true, anon_can false
--
--   -- as a platform admin, in the app's SQL role:
--   select key, label, approved, last_run_at, offers_current, areas_kept,
--          households_7d, households_suppressed
--     from admin_data_sources();
--     -- every source; households_7d null where fewer than 10 households ran it
--
--   -- as anyone else (a Host is enough):
--   select count(*) from admin_data_sources();   -- 0
