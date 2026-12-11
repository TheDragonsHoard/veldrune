-- =====================================================================
-- data_sources_terms_phase87b: two rows read, Dec 11, 2026
--
-- phase87 seeded these two as "not documented" and "unread", because that was
-- the honest state then. Both documents have now been read, and they point in
-- opposite directions:
--
--   * Zippopotam.us is open data: ODbL 1.0 plus the Database Contents License,
--     from GeoNames, with no limits or restrictions stated. That is better than
--     the row said, and it brings an attribution requirement the app does not
--     currently meet (recorded below, not fixed here).
--
--   * Kroger's Public API Acceptable Use prohibits exactly what Veldrune does
--     with it. Its approval is withdrawn in this migration: approved = false
--     with the reason recorded, so /admin/sources shows it as not approved
--     rather than as an integration that is simply working.
--
-- No schema change, so nothing to regenerate. Works with the app before or
-- after: the page reads these rows, and nothing in the app reads `approved`.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Zippopotam.us: ODbL 1.0 (Database Contents License 1.0), data from GeoNames
-- ---------------------------------------------------------------------
update data_sources set
  license = 'ODbL 1.0, with the Database Contents License 1.0',
  license_url = 'https://opendatacommons.org/licenses/odbl/1.0/',
  attribution_text = '© Zippopotam.us Project, from GeoNames (ODbL)',
  attribution_url = 'https://zippopotam.us/',
  caching_max_days = null,
  display_rules =
    'The provider states no limits or restrictions of any kind. Its data is GeoNames under the ODbL, so '
    'the credit above is required wherever a place name or a point derived from it is shown to a person. '
    'Caching is encouraged by the provider; Veldrune keeps a ZIP''s answer a year (zip_lookups).',
  leaves_veldrune = 'A ZIP code, or a city and state. Nothing about a person.',
  approved_on = '2026-12-07',
  notes =
    'Read Dec 11, 2026: the site states the Open Database License 1.0 for the database and the Database '
    'Contents License 1.0 for its contents, draws on GeoNames, and says it has no hard limits or '
    'restrictions. GAP, not yet fixed: the app shows no Zippopotam.us or GeoNames credit today, because a '
    'ZIP only becomes a point here. The store list''s credit line is where it belongs (part 2 of the brief).',
  updated_at = now()
where key = 'zippopotam';

-- ---------------------------------------------------------------------
-- 2. Kroger: approval withdrawn, with the words that withdrew it
-- ---------------------------------------------------------------------
update data_sources set
  license = 'Kroger API Terms of Service and Public API Acceptable Use',
  license_url = 'https://developer.kroger.com/terms',
  caching_max_days = null,
  display_rules =
    'Product data must be displayed exactly as the API returns it (names and descriptions not shortened '
    'or altered). Comparing products or prices among other retailers is prohibited. Scraping, building '
    'databases from responses, and keeping cached copies longer than the response''s cache header are '
    'prohibited. The Branding Guidelines also apply.',
  paid = false,
  approved = false,
  approved_on = null,
  notes =
    'READ DEC 11, 2026 — CONFLICT, APPROVAL WITHDRAWN. Kroger''s Public API Acceptable Use for the Products '
    'API prohibits "Comparing products/prices among other retailers" and prohibits scraping, building '
    'databases from responses, or keeping cached copies longer than the cache header allows. Veldrune does '
    'both today: find-deals stores Kroger prices in deals, weekly_ad_items and store_stock and refreshes '
    'them daily, and the Deals tab, the list''s sale tags and "Where it''s cheapest" compare Kroger against '
    'flyer and Open Prices prices from other chains. The developer FAQ also lists Branding Guidelines that '
    'have not been read here. Nothing was removed by this migration; the feature is unchanged and the owner '
    'must decide whether to narrow it, ask Kroger for written permission, or stop using the Products API.',
  updated_at = now()
where key = 'kroger_api';

-- ---------------------------------------------------------------------
-- Checks to run after applying
-- ---------------------------------------------------------------------
--   select key, approved, approved_on, license, caching_max_days
--     from data_sources where key in ('zippopotam', 'kroger_api');
--     -- zippopotam: approved true, ODbL 1.0; kroger_api: approved false, approved_on null
--
--   select count(*) filter (where approved) as approved,
--          count(*) filter (where not approved) as not_approved
--     from data_sources;
--     -- 6 approved, 3 not (photon, licensed, kroger_api)
--
--   -- as a platform admin:
--   select key, approved, status_is_visible from (
--     select key, approved, true as status_is_visible from admin_data_sources()
--   ) x order by key;
