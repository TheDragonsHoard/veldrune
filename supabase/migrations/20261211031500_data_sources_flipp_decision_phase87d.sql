-- =====================================================================
-- data_sources_flipp_decision_phase87d: the owner's decision, and one column
-- Dec 11, 2026
--
-- 1. Flipp. phase87c recorded that the EULA prohibits what flipp-flyers does
--    and left it running. The owner has since decided, Dec 11, 2026, to keep
--    it knowingly (option 3 of three: stop and purge, ask for FlyerKit access,
--    or keep it flagged). This records that decision on the row, so the next
--    person reading /admin/sources sees "known and accepted" rather than
--    "nobody got to it", and so building on it stays out of scope.
--    Still approved = false: the decision accepts the risk, it does not make
--    the terms allow it.
--
-- 2. store_directory.origin_source. Part 2 returns the credit each source
--    requires, and a ZIP's point can come from Zippopotam, Nominatim or
--    Photon. A kept answer that doesn't say which one produced it can only
--    credit the provider, so the geocoder's credit would silently disappear
--    from cached answers (most of them, since an area is kept 30 days).
--    Nullable: rows written before this say nothing rather than guess.
--
-- Works with the app before or after: the column is only read by the
-- store-directory function, and nothing reads `notes` but the admin page.
-- =====================================================================

-- Rewritten rather than appended: the row's notes are already near this
-- column's 1,000-character check, and the decision is worth more than the
-- earlier wording. The quotes themselves live in phase 87c's display_rules.
update data_sources set
  notes =
    'READ DEC 11, 2026 — PROHIBITED. The EULA reaches the website ("this application, affiliated website, '
    'and the service"), licenses personal non-commercial use only, and 2.2 forbids republishing content on '
    'a site, putting it in any database, commercial use, and obtaining it by scraping. Veldrune reads Flipp '
    'endpoints (flipp-flyers) and stores the results in flipp_flyers and flipp_items, shown on Weekly ad and '
    'Deals. OWNER DECISION, Dec 11, 2026: keep it knowingly, flagged and unapproved, with no new feature '
    'built on it. The alternatives remain: stop and destroy the stored rows (6.1), or ask Flipp for '
    'FlyerKit partner access, the only route its terms contemplate.',
  updated_at = now()
where key = 'flipp';

alter table store_directory add column if not exists origin_source text;
comment on column store_directory.origin_source is
  'Which geocoder produced this area''s point (zippopotam, nominatim, photon), so a cached answer still '
  'carries the credit that geocoder requires. Null means the row predates it.';

-- ---------------------------------------------------------------------
-- Checks to run after applying
-- ---------------------------------------------------------------------
--   select key, approved, notes like '%OWNER DECISION%' as decision_recorded
--     from data_sources where key = 'flipp';           -- false, true
--
--   select column_name, is_nullable from information_schema.columns
--    where table_name = 'store_directory' and column_name = 'origin_source';  -- YES
--
--   select source, origin_source, count(*) from store_directory group by 1, 2;
--     -- existing rows: 'osm', null
