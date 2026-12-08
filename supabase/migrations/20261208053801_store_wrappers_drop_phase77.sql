-- =====================================================================
-- store_wrappers_drop_phase77: drop the store pickers' old wrappers
-- Dec 8, 2026.
--
-- store_picker_phase73 replaced the Host's Kroger store picker
-- (set_deal_store) and the flyer tab's branch picker (set_flipp_branch) with
-- Our stores, where any member chooses a store and its branches through
-- follow_store() and add_store_branch(). The two old functions were kept then
-- only as wrappers, so an app already open from before that change could
-- still save; phase 73 said to drop them once nothing calls them.
--
-- Nothing does: the app reads and writes the branches through Our stores, and
-- both functions' work (following the store, adding the branch, and letting
-- sync_kroger_deal_store() point the prices at the first Kroger branch) is
-- what the new functions already do.
-- =====================================================================

drop function if exists set_flipp_branch(uuid, text, text, text);
drop function if exists set_deal_store(uuid, text, text);

-- ---------------------------------------------------------------------
-- Check after applying:
--   select proname from pg_proc
--    where proname in ('set_flipp_branch', 'set_deal_store');
--     -- no rows
-- ---------------------------------------------------------------------
