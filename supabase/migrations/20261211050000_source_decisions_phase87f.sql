-- =====================================================================
-- source_decisions_phase87f: the two open source decisions, made
-- Dec 11, 2026.
--
-- 1. KROGER — the price side is off, the store list stays.
--    Its Acceptable Use prohibits comparing products or prices among other
--    retailers, keeping copies of responses longer than the cache header
--    permits, and gathering response data into a database. Veldrune's Deals
--    tab does all three. find-deals now fetches and keeps no Kroger price
--    (deals, weekly ad, stock) unless KROGER_PRICE_TERMS=allowed is set, which
--    is only after Kroger agrees in writing. Its `locations` endpoint, which
--    stores nothing and is what the endpoint is for, still fills Our stores.
--
-- 2. OVERPASS — not usable as it stands.
--    overpass-api.de answered "Your queries are permanently banned" and the
--    French instance "only available to white-listed usages". The locator now
--    asks each instance once, rests a refusing source for six hours
--    (store_source_blocks_phase87e) and serves what it kept, marked stale.
--    Kroger's own branch list and stores added by hand cover the gap; asking
--    Overpass for a whitelist entry is the free way back to every chain.
--
-- The register is the record: a decision that changes what the app may do is
-- written here, by migration, never from the dashboard.
-- =====================================================================

update data_sources
   set notes = 'OWNER DECISION, Dec 11, 2026: the price side is off. find-deals fetches and keeps no Kroger price (deals, weekly ad, stock) unless KROGER_PRICE_TERMS=allowed is set, which is only after Kroger agrees in writing. The store locator still uses the locations endpoint, which stores nothing. Reason: the Acceptable Use prohibits comparing prices among retailers, keeping responses beyond the cache header, and gathering them into a database.',
       updated_at = now()
 where key = 'kroger_api';

update data_sources
   set notes = 'OWNER DECISION, Dec 11, 2026: not usable as it stands. overpass-api.de answered "Your queries are permanently banned" and the French instance "only available to white-listed usages". The locator now asks each instance once, rests a refusing source six hours in store_source_blocks, and serves what it kept marked stale. Kroger''s own branch list and stores added by hand cover the gap; a whitelist request is the free way back to every chain.',
       updated_at = now()
 where key = 'osm';

-- ---------------------------------------------------------------------
-- Checks to run after applying
-- ---------------------------------------------------------------------
--   select key, approved, left(notes, 60) from data_sources where key in ('kroger_api', 'osm');
--   select char_length(notes) from data_sources where key in ('kroger_api', 'osm');   -- both <= 1000
