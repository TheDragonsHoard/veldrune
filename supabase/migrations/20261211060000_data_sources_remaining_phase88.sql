-- =====================================================================
-- data_sources_remaining_phase88: the register catches up with the app
-- Dec 11, 2026
--
-- phase87 opened the register with the sources the shopping work had
-- touched: the store locator, the geocoders, the offers adapters and the
-- two deals sources. That left the app's other outside services with no
-- row at all, so the table's promise ("every outside source Veldrune
-- reads, with its license, attribution and caching cap") was true for
-- nine rows and false for the rest of the app.
--
-- This migration adds the ten that were missing:
--
--   open_food_facts   barcode lookups in the pantry
--   open_prices       reported prices behind Deals
--   themealdb         the recipe library in Find recipes
--   usda              FoodData Central, nutrition everywhere
--   nlm               condition lookup (MedlinePlus, Clinical Tables)
--   inaturalist       plant names, classification and photos
--   gbif              botanical authorship and name status
--   nws               the forecast on the overview, calendar and garden
--   gymfit            the suggested workout week
--   resend            auth mail and support replies
--
-- Two of them are recorded as NOT approved, because their terms do not
-- allow what the app does today:
--
--   * themealdb: the free key `1` is for development and educational use.
--     "You cannot publish apps to an appstore unless you are a paid
--     subscriber" (terms_of_use.php), and the FAQ expects a commercial
--     app to join a paid support tier. The library ships on `1`.
--   * Nothing else here is a conflict. iNaturalist and GBIF carry a
--     watch note rather than a refusal: some of their content is under a
--     non-commercial licence, which a paid Veldrune would have to drop.
--
-- `kind` gains the values these rows need; the existing check only
-- allowed the four shopping kinds. No policies or grants change: the
-- table is still closed to the app and read through admin_data_sources().
--
-- Nothing to redeploy, nothing to regenerate: no Edge Function reads
-- this table, and the app never reads it.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Kinds beyond the shopping four
-- ---------------------------------------------------------------------
alter table data_sources drop constraint if exists data_sources_kind_check;
alter table data_sources add constraint data_sources_kind_check
  check (kind in (
    -- phase 87: the store locator, geocoders, offers and deals
    'store_locator', 'geocode', 'offers', 'deals',
    -- phase 88: the rest of the app's outside services
    'catalogue', 'recipes', 'nutrition', 'health',
    'taxonomy', 'weather', 'fitness', 'email'
  ));

-- ---------------------------------------------------------------------
-- 2. The ten rows
-- ---------------------------------------------------------------------
insert into data_sources
  (key, kind, label, provider, used_for, license, license_url, attribution_text, attribution_url,
   caching_max_days, display_rules, leaves_veldrune, requires_key, secret_names, paid, approved,
   approved_on, notes)
values

  -- Pantry barcodes, in use since pantry_barcodes_phase30 (Dec 2, 2026)
  ('open_food_facts', 'catalogue', 'Barcode lookups', 'Open Food Facts',
   'Pantry > Scan to add: a barcode becomes a product name, brand, amount and image.',
   'ODbL 1.0 (Open Database License)', 'https://opendatacommons.org/licenses/odbl/1.0/',
   '© Open Food Facts contributors (ODbL)', 'https://world.openfoodfacts.org',
   null,
   'Product names, brands and images are shown in the pantry; the credit belongs beside them. A database '
   'built from the answers stays under the ODbL, so it cannot be relicensed as closed data.',
   'The barcode number only. Nothing about a person or a household.',
   false, array[]::text[], false, true, '2026-12-02',
   'Read Dec 11, 2026: the project licenses its database under the ODbL 1.0 and asks for credit wherever '
   'the data shows. GAP, not yet fixed: the pantry scan shows no Open Food Facts credit today.'),

  -- Reported prices behind Deals, in use since deals_phase38
  ('open_prices', 'deals', 'Reported prices', 'Open Prices (Open Food Facts)',
   'Shopping > Deals: recent reported sales prices for watched items that have a barcode.',
   'ODbL 1.0 (Open Food Facts project)', 'https://opendatacommons.org/licenses/odbl/1.0/',
   '© Open Prices contributors (ODbL)', 'https://prices.openfoodfacts.org',
   null,
   'Shown as a reported price with the store and the day it was seen, beside the household''s own prices; '
   'the credit belongs with the Deals tab''s sources.',
   'Barcodes and item names.',
   false, array[]::text[], false, true, '2026-12-03',
   'Read Dec 11, 2026: an Open Food Facts project, so the ODbL and its credit apply. GAP, not yet fixed: '
   'the Deals tab prints no Open Prices credit today.'),

  -- The recipe library, in use since the Find recipes page
  ('themealdb', 'recipes', 'Recipe library', 'TheMealDB (TheDataDB Ltd)',
   'Kitchen > Find recipes, and the ingredient ideas behind Suggest: recipes searched by what is in the '
   'pantry.',
   'TheMealDB Terms of Use: the free key is for development and education; a public or commercial release '
   'needs a supporter key',
   'https://www.themealdb.com/terms_of_use.php',
   'Recipe data from TheMealDB', 'https://www.themealdb.com',
   null,
   'A found recipe opens for review before it is saved. Content may be copied and modified if the official '
   'endpoints are used, no copyright or trademark notice may be removed, and reselling the API is '
   'prohibited.',
   'The ingredient words searched for. Nothing about a person.',
   false, array[]::text[], true, false, null,
   'NOT APPROVED — READ DEC 11, 2026. terms_of_use.php: "You may use our API to lookup data and artwork '
   'for your development projects. You cannot publish apps to an appstore unless you are a paid '
   'subscriber." The FAQ expects a commercial app to join a paid tier (a one-off supporter payment). The '
   'app ships on the free key 1, so the library is in use outside its terms. Fix: buy the supporter key, '
   'or stop calling it in release builds.'),

  -- Nutrition, in use since nutrition_phase43
  ('usda', 'nutrition', 'Food composition', 'USDA FoodData Central',
   'Recipe nutrition, the health journal''s food search, and meal plan totals.',
   'Public domain (CC0 1.0), a U.S. Government work', 'https://fdc.nal.usda.gov/',
   'U.S. Department of Agriculture, Agricultural Research Service', 'https://fdc.nal.usda.gov/',
   null,
   'Values are shown as a food label with percentages of the daily value; the credit belongs where the '
   'numbers and the source list are shown.',
   'Ingredient and food names. Nothing about a person.',
   true, array['USDA_API_KEY'], false, true, '2026-12-03',
   'Read Dec 11, 2026: FoodData Central''s data are public domain (CC0); USDA asks to be credited, which '
   'the recipe page''s source list does.'),

  -- Condition lookup, in use since health_lists_phase55
  ('nlm', 'health', 'Condition lookup', 'U.S. National Library of Medicine (MedlinePlus Connect; Clinical Tables)',
   'Manage > Diet and health: looking up a condition by name or ICD-10 code, and its plain-language '
   'summary.',
   'U.S. Government work, public domain; a few MedlinePlus items carry third-party rights',
   'https://medlineplus.gov/about/using/usingcontent/',
   'MedlinePlus, U.S. National Library of Medicine', 'https://medlineplus.gov/',
   null,
   'A looked-up condition is shown with its code and MedlinePlus''s own summary, linked back to '
   'MedlinePlus, with the not-medical-advice note.',
   'The words typed into the lookup, and the code chosen.',
   false, array[]::text[], false, true, '2026-12-04',
   'Read Dec 11, 2026: NLM content is free to use and reuse; MedlinePlus asks to be credited and says a '
   'few items come from others. Called from the browser, so no key.'),

  -- Plant names and photos, in use since houseplants_phase51
  ('inaturalist', 'taxonomy', 'Plant names and photos', 'iNaturalist',
   'Houseplants and the garden library: a plant''s full classification, common names, summary and a photo.',
   'Creative Commons, chosen by each observer; photographs are shown only when CC-licensed',
   'https://www.inaturalist.org/pages/terms',
   'Photos © their observers (CC), data from iNaturalist', 'https://www.inaturalist.org',
   null,
   'Only CC-licensed photos are shown, credited to the observer, with a link to the taxon page. The '
   'summary comes from Wikipedia under its own licence, linked.',
   'The plant name searched for.',
   false, array[]::text[], false, true, '2026-12-04',
   'OPEN_LICENSES in the app drops the -nc photographs if Veldrune becomes a paid product, since a '
   'non-commercial licence cannot cover one.'),

  -- Botanical authorship, same feature
  ('gbif', 'taxonomy', 'Name authorship', 'GBIF',
   'A plant''s botanical author, whether a name is accepted or a synonym, and its key.',
   'Creative Commons, chosen per dataset (CC0, CC BY or CC BY-NC)',
   'https://www.gbif.org/terms',
   'GBIF.org', 'https://www.gbif.org',
   null,
   'Names and authorship are shown on the classification card with a link to GBIF. A dataset under a '
   'non-commercial licence may not be used in a paid product.',
   'The plant name.',
   false, array[]::text[], false, true, '2026-12-04',
   'WATCH: GBIF publishes under whichever licence its publishers choose, and some of those are CC BY-NC. '
   'A paid Veldrune would have to stop reading those datasets, or ask for a commercial licence.'),

  -- The forecast, in use since garden_phase39 and the Today card
  ('nws', 'weather', 'Forecast', 'National Weather Service (NOAA)',
   'The overview''s Today card, the calendar, the forecast page, the garden''s frost warning and the '
   'houseplant advice.',
   'U.S. Government work, public domain', 'https://www.weather.gov/disclaimer',
   'National Weather Service', 'https://www.weather.gov',
   null,
   'Forecast words and figures are shown with the place they are for; NWS asks that its data not be '
   'presented as Veldrune''s own, and that no endorsement be implied.',
   'The coordinates of the household''s place, or of the person''s own.',
   false, array[]::text[], false, true, '2026-12-04',
   'Public domain. NWS''s disclaimer asks for no claim of endorsement and no implication that NWS endorses '
   'Veldrune. Called from the browser, so no key.'),

  -- The suggested workout week, in use since health_fitness_phase80
  ('gymfit', 'fitness', 'Workout plans', 'GymFit',
   'Health > Workouts: a suggested week of exercises for a goal, an experience level and equipment.',
   'GymFit API terms of service (a kept copy no older than an hour; only ids and names in a saved routine)',
   null,
   'Exercise data from GymFit', 'https://gymfit.app/',
   0,
   'Exercises are shown with GymFit''s credit; a saved routine keeps only their ids and names, and '
   'instructions are fetched when an exercise is opened.',
   'The goal, experience, equipment and minutes chosen.',
   true, array['GYMFIT_API_KEY'], false, true, '2026-12-08',
   'Free plan: 1,000 requests a month for the whole app, so the week is composed by '
   '_shared/workoutPlan.ts and one suggested week a day is allowed. The terms cap a kept copy at an hour '
   '(gymfit_cache, and caching_max_days is 0 because an hour is under a day) and allow only exercise ids '
   'and names in a saved routine (workout_routine_items).'),

  -- Sign-in and support mail, in use since auth and support_inbox_phase13
  ('resend', 'email', 'Sign-in and support email', 'Resend',
   'Supabase Auth''s confirmation and reset mail, and the support replies admin-actions sends.',
   'Resend Terms of Service', 'https://resend.com/legal/terms',
   null, null,
   null,
   'Mail is sent, never displayed: the sender is Veldrune, and a reply comes from the support address.',
   'The person''s email address, and the words of a confirmation, a reset or a support reply.',
   true, array['RESEND_API_KEY', 'RESEND_WEBHOOK_SECRET'], false, true, '2026-12-07',
   'Free tier: 3,000 messages a month, 100 a day and 3 verified domains. The webhook marks a support reply '
   'delivered or failed. Nothing in the app stores message bodies.')

on conflict (key) do nothing;

-- ---------------------------------------------------------------------
-- Checks to run in the SQL editor after applying
-- ---------------------------------------------------------------------
--   select key, kind, approved, requires_key, paid, caching_max_days
--     from data_sources order by kind, key;
--     -- 19 rows; not approved: photon, licensed, kroger_api, flipp, themealdb
--
--   select count(*) as rows, count(*) filter (where approved) as approved,
--          count(*) filter (where not approved) as not_approved
--     from data_sources;
--     -- 19 rows, 14 approved, 5 not
--
--   select key, char_length(display_rules) as rules, char_length(notes) as notes
--     from data_sources where char_length(notes) > 900;
--     -- 0 rows (the column's check caps notes at 1,000)
--
--   -- as a platform admin:
--   select key, kind, label, approved, households_7d, households_suppressed
--     from admin_data_sources();
--     -- every row, the ten new ones at the end by kind
--
--   select conname, pg_get_constraintdef(oid) as def
--     from pg_constraint where conrelid = 'data_sources'::regclass and contype = 'c';
--     -- the kind check lists all twelve kinds
