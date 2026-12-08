-- =====================================================================
-- flipp_deals_phase76: the stores' own flyers as a deal source
-- Dec 8, 2026, owner's report: "the deals and weekly ads are only showing
-- Kroger. They should show all of the stores I follow or add."
--
-- Kroger is the only chain whose prices Veldrune can ask for directly with a
-- free API. Walmart, Aldi, Food Lion and the rest publish flyers and nothing
-- else, and Veldrune already pulls those through Flipp for Flyers near you
-- (flipp_flyers_phase68), priced items included. find-deals now matches those
-- items to the household's watched items (source 'flipp'), so Deals covers
-- every store the flyers carry, not Kroger alone.
--
-- This migration only allows the new source value: no new table, no new
-- service, and nothing leaves Veldrune that did not already.
-- =====================================================================

alter table deals drop constraint if exists deals_source_check;
alter table deals add constraint deals_source_check
  check (source in ('kroger', 'open_prices', 'provider', 'flipp'));

-- ---------------------------------------------------------------------
-- Check after applying:
--   select pg_get_constraintdef(oid) from pg_constraint where conname = 'deals_source_check';
--     -- CHECK ((source = ANY (ARRAY['kroger','open_prices','provider','flipp'])))
-- ---------------------------------------------------------------------
