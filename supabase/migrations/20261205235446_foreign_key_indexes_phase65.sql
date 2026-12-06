-- =====================================================================
-- Indexes for the foreign keys whose parent rows the app deletes
--
-- Postgres doesn't index a foreign key's columns, so deleting the parent
-- checks every child row. Most child tables in Veldrune are family-scale,
-- where that check reads a few pages and needs nothing. These are the
-- foreign keys whose child tables grow with real use and whose parent is
-- removed by an ordinary action:
--
--   messages.reply_to_id             deleting a message that was quoted
--   notifications.recipe_id          deleting a recipe
--   pet_logs.pet_id                  deleting a pet
--   pet_logs.pantry_item_id          deleting a pantry item
--   pet_logs.one_off_chore_id        deleting a chore
--   houseplant_care.plant_id         deleting a houseplant
--   houseplant_log.care_id           deleting a care routine
--   health_journal.event_id          cancelling an appointment
--   shopping_prices.replaced_by_receipt  deleting a receipt
--   chore_assignments.definition_id  deleting a chore
--
-- Left alone on purpose: a person is never deleted (their profile stays as
-- "Former member"), and the other parents (a household, a store, a role, a
-- unit, a plant photo, a garden bed, a book) touch a household's worth of
-- rows. budget_charges.bill_id and the points ledger's columns already
-- lead a partial index.
-- =====================================================================

create index if not exists messages_reply_to_idx
  on messages (reply_to_id) where reply_to_id is not null;

create index if not exists notifications_recipe_idx
  on notifications (recipe_id) where recipe_id is not null;

create index if not exists pet_logs_pet_idx on pet_logs (pet_id);
create index if not exists pet_logs_pantry_item_idx
  on pet_logs (pantry_item_id) where pantry_item_id is not null;
create index if not exists pet_logs_one_off_chore_idx
  on pet_logs (one_off_chore_id) where one_off_chore_id is not null;

create index if not exists houseplant_care_plant_idx on houseplant_care (plant_id);
create index if not exists houseplant_log_care_idx
  on houseplant_log (care_id) where care_id is not null;

create index if not exists health_journal_event_idx
  on health_journal (event_id) where event_id is not null;

create index if not exists shopping_prices_replaced_by_idx
  on shopping_prices (replaced_by_receipt) where replaced_by_receipt is not null;

create index if not exists chore_assignments_definition_idx
  on chore_assignments (definition_id);

-- ---------- Check queries (run after applying) ----------
-- select indexname from pg_indexes
--  where indexname in ('messages_reply_to_idx', 'notifications_recipe_idx',
--    'pet_logs_pet_idx', 'pet_logs_pantry_item_idx', 'pet_logs_one_off_chore_idx',
--    'houseplant_care_plant_idx', 'houseplant_log_care_idx',
--    'health_journal_event_idx', 'shopping_prices_replaced_by_idx',
--    'chore_assignments_definition_idx');                    -- 10 rows
