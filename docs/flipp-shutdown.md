# Flipp shutdown plan

Dec 15, 2026. Use this plan only if the owner chooses to stop the Flipp
flyer read and destroy the stored flyer rows, as described in
`docs/launch-readiness.md` section 1 and `docs/flipp-flyers.md`. If Flipp
agrees to FlyerKit terms, do not run this plan.

The plan removes every Flipp request and every stored flyer row, then removes
the code that calls it. It also removes the Flipp-derived deals written by
`find-deals` (`deals.source = 'flipp'`), which come from the same data.

## What uses Flipp today

| Part | Where |
| --- | --- |
| Edge Function | `supabase/functions/flipp-flyers/index.ts` (deployed `--no-verify-jwt`, checks `x-flipp-secret` for the daily job) |
| Daily trigger | `supabase/functions/find-deals/index.ts` calls `flipp-flyers` with `{action:'all'}` at the end of its daily job (`refreshFlipp`) |
| Flipp reader | `supabase/functions/_shared/flippRead.ts` and `flippRead.test.ts` |
| Flipp deal match | `flippDeals()` and `flyerItems()` in `supabase/functions/_shared/dealsMatch.ts` and `dealsMatch.test.ts` |
| Store name match | `supabase/functions/_shared/storeMatch.ts` and `src/features/shopping/deals/storeMatch.ts` (with `storeMatch.test.ts`), used only by Flipp code |
| Tables and functions | `flipp_settings`, `flipp_flyers`, `flipp_items`, `flipp_store_requests`; functions `set_flipp_settings()`, `set_flipp_stores()`, `request_flipp_store()`, `replace_household_flipp()`; old table `flipp_store_locations`; `deal_runs` columns `flipp_run_at`, `flipp_flyers`, `flipp_items`, `flipp_error` |
| Deals rows | `deals` rows with `source = 'flipp'`, plus the `flipp` value in `deals_source_check` |
| App UI | `flippApi.ts`, `FlyersSection.tsx`, `FlyerSaleGroups.tsx`, `flyerGroups.ts` (with test), `flyerAdd.ts`, `flyerText.ts`; parts of `DealsPanel.tsx`, `WeeklyAdPanel.tsx` and `dealMath.ts` |
| Privacy and headers | `src/features/legal/PrivacyPage.tsx` (Flipp line under "What leaves Veldrune"); `vercel.json` CSP `img-src https://f.wishabi.net` |
| Tools and samples | `tools/sample-data/supabaseStandIn.ts` (Flipp rows, RPCs and function), `tools/probe-functions.mjs` (flipp-flyers probe), `tools/csp-probe.mjs` (image origin note) |
| Tests | Flipp block in `supabase/tests/security_rules.sql`; `listRevealUsage.test.ts` names `FlyerSaleGroups.tsx` and `FlyersSection.tsx`; `flyerGroups.test.ts`, `storeMatch.test.ts` |
| Docs | `docs/flipp-flyers.md`, `docs/flyerkit-application.md`, `docs/data-sources.md`, `docs/release-checklist.md`, `docs/launch-readiness.md`, `CLAUDE.md` |
| Secrets | `FLIPP_HOOK_SECRET` (required for the daily call); optional `OWNER_EMAIL`, `RESEND_FROM` for store-request email |

## Order of operations

Do the steps in this order so the daily job stops before the function is
deleted, and the app stops reading before the tables are dropped.

1. Stop the code that reads and refreshes Flipp, and deploy it.
2. Apply the database migration that destroys the stored rows and tables.
3. Delete the `flipp-flyers` function and its secrets.
4. Update tests, tools, samples and docs.
5. Run the checks and deploy.

Old browser tabs opened before step 1 may still ask for the dropped tables
until they reload. That is acceptable; say so if households are active.

---

## 1. Code changes

### 1.1 `supabase/functions/find-deals/index.ts`

- [ ] Remove the `refreshFlipp()` function and its call at the end of the
      daily `all` action.
- [ ] Remove `FLIPP_TIMEOUT_MS` and the `x-flipp-secret` request block.
- [ ] Remove imports and calls that read Flipp flyers or write `'flipp'`
      deals: `flippDeals()`, `flyerItems()`, `followsMerchant` from
      `_shared/storeMatch.ts`, and any `flipp` entries in the status answer.
- [ ] Keep Kroger (locations only while `KROGER_PRICE_TERMS` is unset),
      Open Prices and the paid-provider stub.
- [ ] Deploy `find-deals` (step 5).

### 1.2 `supabase/functions/_shared/` and `flipp-flyers/`

- [ ] Delete `supabase/functions/flipp-flyers/index.ts` (and the folder).
- [ ] Delete `supabase/functions/_shared/flippRead.ts` and
      `flippRead.test.ts`.
- [ ] Remove `flippDeals()` and `flyerItems()` from
      `supabase/functions/_shared/dealsMatch.ts` and remove their tests from
      `dealsMatch.test.ts`.
- [ ] Delete `supabase/functions/_shared/storeMatch.ts` and the app copy
      `src/features/shopping/deals/storeMatch.ts` with `storeMatch.test.ts`,
      since only Flipp code uses them. If any non-Flipp caller remains after
      the edits, move the pure rule it needs and keep its test.
- [ ] Keep `_shared/dealsMatch.ts` tests for the head-noun rules, Kroger,
      Open Prices and provider matching.

### 1.3 `src/features/shopping/deals/`

- [ ] Delete `flippApi.ts` (`useFlipp`, `fetchFlipp`, `refreshFlipp`,
      `setFlyers`, `refreshFlyers`, `setFlippStores`, `requestFlippStore`,
      `useFlyersOnOpen`), `FlyersSection.tsx`, `FlyerSaleGroups.tsx`,
      `flyerGroups.ts`, `flyerGroups.test.ts`, `flyerAdd.ts`, `flyerText.ts`.
- [ ] Update `DealsPanel.tsx`: remove `useFlipp`, `groupFlyerSales`,
      `FlyerSaleGroups`, `storeForMerchant`, the flyer chips and the note
      that says no `'flipp'` source has run yet. Keep the Kroger/Open Prices
      deals, "Where it's cheapest for you", pins and sources section.
- [ ] Update `WeeklyAdPanel.tsx`: remove `useFlipp`, `FlyerSaleGroups`,
      `FlyersSection`, `FLYER_PAGE`, the flyer group list, and the
      "Flyers near you" disclosure. Keep the Kroger weekly ad, search,
      departments, sort and paging.
- [ ] Review `adPlaces.ts` and `AdFilterBar.tsx`: keep the store chips only
      where they still narrow non-Flipp sales (for example a store's deals).
      Remove uses that only filtered flyer groups. Keep
      `adPlaces.test.ts` if the helper stays.
- [ ] Update `dealMath.ts`: remove `'flipp'` from `DealSource`, the
      `Store flyer` label and any Flipp-only branches. Update its tests.
- [ ] Update `listRevealUsage.test.ts`: remove
      `features/shopping/deals/FlyerSaleGroups.tsx` and
      `features/shopping/deals/FlyersSection.tsx` from the list.
- [ ] Check `capsUsage.test.ts` and any shopping test that uses flyer
      labels; fix names it expects.
- [ ] Check `src/features/shopping/deals/DealsPanel.tsx` for an empty-state
      sentence that mentions flyers; rewrite it to name only the remaining
      sources.

### 1.4 Privacy, headers and tools

- [ ] `src/features/legal/PrivacyPage.tsx`: remove the Flipp line from "What
      leaves Veldrune". Keep Google, Resend and the other providers.
- [ ] `vercel.json`: remove `https://f.wishabi.net` from the CSP `img-src`
      list (Flipp's image host).
- [ ] `tools/sample-data/supabaseStandIn.ts`: remove the `flipp_settings`,
      `flipp_store_requests`, `flipp_flyers`, `flipp_items` sample rows, the
      four Flipp RPCs and the `flipp-flyers` function answer. Remove the
      `flipp_*` columns from the sample `deal_runs` row. Keep the `flipp`
      `data_sources` sample row if the sources page check needs the register
      row; update its note to say it is retired.
- [ ] `tools/probe-functions.mjs`: remove the `flipp-flyers` probe block.
      The function count in any comment or report drops by one.
- [ ] `tools/csp-probe.mjs`: remove any Flipp image-origin note or check.

### 1.5 Tests and docs

- [ ] `supabase/tests/security_rules.sql`: remove the Flipp flyers section
      (the checks for members reading, Manager refusing, outsiders, service
      role replacing, and function grants). Update the expected check count
      and the figures in the docs after the next run.
- [ ] Update `docs/data-sources.md`: mark Flipp stopped and stored rows
      destroyed; note that the register row stays as a record.
- [ ] Update `docs/flipp-flyers.md` and `docs/flyerkit-application.md` with a
      header saying the feature is retired and the enquiry closed.
- [ ] Update `docs/launch-readiness.md` section 1: mark the Flipp item done
      with the shutdown date.
- [ ] Update `docs/release-checklist.md`: remove the `flipp-flyers` probe row
      and the "flyers on" line from the Dec 11 results, and update the
      function count.
- [ ] Update `CLAUDE.md`: remove or mark the Flipp feature bullet, the
      `flipp-flyers` function description, the secret line and the
      migration order notes for the new shutdown migration. Do not edit old
      migration files.

---

## 2. Database migration

Create it with `npx supabase migration new flipp_shutdown`. Do not edit old
migrations. The draft below is the intended content; adjust comments and the
`data_sources` note to the real date.

```sql
-- =====================================================================
-- flipp_shutdown: stop the Flipp flyer read and destroy what it stored
-- <date>
--
-- The owner chose to retire the Flipp read because its EULA does not permit
-- storing and showing the flyers. This removes the tables, functions,
-- columns and Flipp-matched deals. The flipp row in data_sources stays as a
-- record and is marked retired.
--
-- Deploy the app and find-deals without Flipp before applying this.
-- Condition checks after applying:
--   select count(*) from deals where source = 'flipp';                 -- 0
--   select to_regclass('public.flipp_flyers'),
--          to_regclass('public.flipp_items'),
--          to_regclass('public.flipp_settings'),
--          to_regclass('public.flipp_store_requests'),
--          to_regclass('public.flipp_store_locations');               -- five null
--   select pg_get_constraintdef(oid) from pg_constraint
--    where conname = 'deals_source_check';                             -- no 'flipp'
--   select key, approved, notes from data_sources where key = 'flipp';
-- =====================================================================

-- 1. Deals that came from Flipp flyer items
delete from deals where source = 'flipp';

alter table deals drop constraint if exists deals_source_check;
alter table deals add constraint deals_source_check
  check (source in ('kroger', 'open_prices', 'provider'));

-- 2. Flyer refresh log columns on deal_runs
alter table deal_runs
  drop column if exists flipp_run_at,
  drop column if exists flipp_flyers,
  drop column if exists flipp_items,
  drop column if exists flipp_error;

-- 3. Stored flyers, settings, requests and the old store picker table
drop table if exists flipp_store_requests;
drop table if exists flipp_items;
drop table if exists flipp_flyers;
drop table if exists flipp_settings;
drop table if exists flipp_store_locations;

-- 4. Functions that wrote or managed Flipp data
drop function if exists request_flipp_store(uuid, text, text);
drop function if exists set_flipp_stores(uuid, text[]);
drop function if exists set_flipp_settings(uuid, boolean, text);
drop function if exists replace_household_flipp(uuid, jsonb, jsonb);

-- 5. Keep the register row as a record; it is not a switch
update data_sources
   set notes = '<record the retirement date, the reason and that the stored flyers were destroyed>',
       updated_at = now()
 where key = 'flipp';
```

Notes on the migration:

- `deals` rows with `source = 'flipp'` must be deleted before the constraint
  is tightened. Any `offer_source_runs` or other table that records `flipp`
  as a source is left alone unless it holds flyer content; check
  `select * from offer_source_runs where source = 'flipp'` first. Only
  `flipp_flyers`, `flipp_items`, `flipp_settings`, `flipp_store_requests`
  and the `deal_runs` columns hold Flipp data.
- Check that nothing references `flipp_store_locations` before dropping it:
  `select conname, conrelid::regclass from pg_constraint where confrelid = 'flipp_store_locations'::regclass;`
  No app code reads it today; if a constraint exists, drop it in this
  migration too or leave the empty table for a later migration.
- After applying, regenerate types:
  `npx supabase gen types typescript --remote --schema public > src/lib/database.types.ts`
  then run `npx tsc -b`. The generated file must lose the Flipp tables, RPCs
  and `deal_runs` columns.
- Apply with:
  `npx supabase db push --remote --dry-run --yes`, then
  `npx supabase db push --remote --yes`.

---

## 3. Delete the function and secrets

After the migration and the `find-deals` deploy:

- [ ] Delete the Edge Function. In Supabase Dashboard > Edge Functions, delete
      `flipp-flyers`. Or with the CLI:
      `npx supabase functions delete flipp-flyers`.
- [ ] Remove the secrets that served it:
      `npx supabase secrets unset FLIPP_HOOK_SECRET`.
      Also unset `OWNER_EMAIL` and `RESEND_FROM` if nothing else uses them.
- [ ] Confirm in Supabase > Edge Functions that `flipp-flyers` is gone and
      the remaining functions are ACTIVE.
- [ ] Confirm no scheduled job still calls it. `find-deals` no longer does;
      there was no separate `flipp` cron job. Check `cron.job` for any job
      whose command mentions `flipp` and delete it if one was added by hand.
- [ ] Delete any local `flipp-flyers` artifacts or logs that contain flyer
      data from this PC. The `npm run backup` archives still hold old flyer
      rows from before the shutdown; keep or destroy them according to the
      owner's record policy, and do not restore the Flipp tables into a new
      project.

---

## 4. Checks before and after deploy

Order:

1. Run `npx tsc -b`, `npm run lint` and `npm test`.
2. Run the focused page checks on the shopping tabs:
   `npm run check:pages -- --only=Deals,Weekly ad` (and the full check
   before release). Confirm the Deals and Weekly ad pages show no flyer
   blocks, no errors and no sideways scroll, and no axe problems in light
   and dark.
3. Run `npm run check:smoke -- --build`.
4. Apply the migration (step 2) and delete the function and secret (step 3).
5. Deploy the app to Vercel and deploy `find-deals`:
   `npx supabase functions deploy find-deals --no-verify-jwt`.
6. Run `npm run test:security` and record the new check count.
7. Run `npm run probe`. `flipp-flyers` is no longer probed; `find-deals`
   status must answer 200 with no Flipp source.
8. Run `node tools/csp-probe.mjs` and, on production,
   `APP_BASE=https://www.veldruneapp.com node tools/csp-probe.mjs --live`.
   The image origin `f.wishabi.net` should no longer be seen or named.
9. Check the admin Sources page and Privacy page: Flipp is shown as retired
   and absent from "What leaves Veldrune".
10. Run `npx supabase migration list --remote` and confirm local and remote
    agree.

## What stays

- Our stores, Kroger's branch list, Open Prices, typed deals, flyers read on
  the phone (`FlyerDialog`, `parseFlyer.ts`) and the licensed-feed stub are
  separate from Flipp and stay.
- `flipp_store_locations` was the old store picker table. Nothing reads it
  today; dropping it does not change Our stores or `store_branches`.
- Store request email secrets are optional and unrelated to the flyer read
  once the function is gone.
