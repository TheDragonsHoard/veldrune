-- =====================================================================
-- Deleting a store keeps the history that names it
--
-- A store is removed from Shopping's store list (deleteStore). Prices and
-- receipts keep their rows and lose the store link (on delete set null),
-- and both tables grow with every trip, so the check would be a full
-- scan without these indexes. pantry_items, shopping_items,
-- pantry_barcodes and rewards_cards lose the link too, but a household
-- holds only a handful of each.
-- =====================================================================

create index if not exists shopping_prices_store_idx
  on shopping_prices (store_id) where store_id is not null;

create index if not exists receipts_store_idx
  on receipts (store_id) where store_id is not null;

-- ---------- Check queries (run after applying) ----------
-- select indexname from pg_indexes
--  where indexname in ('shopping_prices_store_idx', 'receipts_store_idx');   -- 2 rows
