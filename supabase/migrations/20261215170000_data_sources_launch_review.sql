-- =====================================================================
-- data_sources_launch_review: licensing review for launch
-- Dec 15, 2026
--
-- Walk through the launch checklist's source decisions and record what
-- changed in the code since phase 88:
--
--   * themealdb: the recipe library now reads VITE_THEMEALDB_KEY (public
--     build-time config, not a Supabase secret), defaulting to the
--     development key 1. Still not approved until a supporter key is bought;
--     set the variable and flip approved by migration, or stop calling the
--     library in release builds.
--   * open_food_facts: the scan-to-pantry review shows the ODbL credit
--     ("© Open Food Facts contributors (ODbL)") with a link to
--     world.openfoodfacts.org.
--   * open_prices: the Deals tab's "Where the prices come from" section shows
--     the ODbL credit ("© Open Prices contributors (ODbL)") with a link to
--     prices.openfoodfacts.org.
--
-- The other rows' decisions are already recorded: flipp kept knowingly
-- (87d, enquiry sent), kroger prices off unless agreed in writing (87f),
-- osm dropped and not approved (87g, 87h), licensed and photon unapproved,
-- gbif/inaturalist watched for NC content. Nothing else changes here.
--
-- Conditions to run in the SQL editor after applying:
--   select key, approved, char_length(notes) from data_sources
--    where key in ('themealdb', 'open_food_facts', 'open_prices');
--   -- all notes <= 1000, themealdb still approved false
-- =====================================================================

update data_sources
   set notes = 'NOT APPROVED — READ DEC 11, 2026. terms_of_use.php: "You may use our API to lookup data and artwork for your development projects. You cannot publish apps to an appstore unless you are a paid subscriber." The FAQ expects a commercial app to join a paid tier (one-off supporter payment). Dec 15, 2026: the library now reads VITE_THEMEALDB_KEY (public build-time config, not a secret), defaulting to the development key 1. Set a supporter key and flip approved by migration once bought, or stop calling it in release builds.',
       updated_at = now()
 where key = 'themealdb';

update data_sources
   set notes = 'Read Dec 11, 2026: the ODbL 1.0 requires credit wherever the data shows. ATTRIBUTION FIXED, Dec 15, 2026: the scan-to-pantry review shows "© Open Food Facts contributors (ODbL)" with a link to world.openfoodfacts.org whenever Open Food Facts supplied the product.',
       updated_at = now()
 where key = 'open_food_facts';

update data_sources
   set notes = 'Read Dec 11, 2026: an Open Food Facts project under the ODbL 1.0; credit wherever the data shows. ATTRIBUTION FIXED, Dec 15, 2026: the Deals tab shows "© Open Prices contributors (ODbL)" with a link to prices.openfoodfacts.org.',
       updated_at = now()
 where key = 'open_prices';
