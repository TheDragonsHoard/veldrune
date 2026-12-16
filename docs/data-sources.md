# Data sources

Every outside source Veldrune reads has a row in `data_sources`, and a platform
admin can read them all at `/admin/sources`. The table is the promise the owner
made to themselves: no scraping, no unlicensed data, and terms written down
before a feature is built on them.

Nineteen rows as of Dec 11, 2026: the store locator and its geocoders, the
three offers adapters, the deals and flyer sources, and the rest of the app's
outside services — barcodes, prices, recipes, nutrition, conditions, plants,
weather, workouts and email.

The rule, in the owner's words (Dec 11, 2026):

> Don't scrape, crawl, or sniff any website or app for store data, ads, or deals
> unless I've confirmed in writing that its terms allow it. Use only licensed,
> open, or partner data sources. For each source, record its license,
> attribution requirement, caching limit, and display rules, and show that
> information in the admin dashboard.

## What a row holds

| Column | Meaning |
| --- | --- |
| `key` | The exact string the code writes: `offers.source`, `offer_source_runs.source`, `store_directory.source`. Never renamed. |
| `provider`, `kind`, `used_for` | Who it is, what sort of thing it is, and which screen reads it. |
| `license`, `license_url` | The terms as written down, and where they were read. |
| `requires_key`, `secret_names` | Whether it needs a key, and the *name* of the Supabase secret — never a value. |
| `attribution_text`, `attribution_url` | What must be printed wherever the data shows, and the link it points at. |
| `caching_max_days` | How long an answer may be kept. `null` means the terms set no limit; `0` means none may be kept at all. |
| `display_rules` | Where the data may appear, and to whom. |
| `leaves_veldrune` | What exactly leaves Veldrune when the feature runs. This is the Privacy page's "What leaves" list in table form. |
| `approved`, `approved_on`, `notes` | Whether the owner has read the terms and agreed. `false` is not a bug: it means the terms do not allow what the app does, or that nobody has read them yet. |

`approved` is a record, not a switch. Approving a source changes the terms a
person has read; it is a migration, never a dashboard edit, so the history of
who agreed to what stays in the repository.

## Adding a source

1. Read the source's terms and usage policy, and write down the license, the
   attribution, and any caching limit — quoting the clause that matters.
2. Add a row in a new migration. If a feature already uses the source, set
   `approved` honestly; if it does not, leave it `false`. A kind the check does
   not yet allow is one altered line in the same migration.
3. If it needs a key, keep it in Supabase secrets (`npx supabase secrets set`)
   and put only its name in `secret_names`.
4. Make every call that carries a key or household data from an Edge Function:
   a key never reaches a device, and the user agent is Veldrune's, not a
   household member's. The keyless public sources (TheMealDB, the Weather
   Service, iNaturalist, GBIF, NLM) are called from the browser, and each
   one's `leaves_veldrune` says so.
5. Show `attribution_text` wherever the data appears, and keep the Privacy
   page's "What leaves Veldrune" true.
6. If it is a store locator, it is one object in
   `supabase/functions/_shared/storeProviders.ts` and nothing else changes: the
   function, the response and the page read the provider by key.

## Where each source stands (Dec 11, 2026)

| Source | Verdict | Why |
| --- | --- | --- |
| OpenStreetMap / Overpass | **Not used** | Both public instances refused: `overpass-api.de` answered "Your queries are permanently banned from overpass-api.de", and the French instance "only available to white-listed usages". The owner dropped both on Dec 11, 2026, so no instance is asked and a store look answers `no_source`. |
| Zippopotam.us (GeoNames) | OK, credit required | ODbL 1.0 + DbCL 1.0. The store list now prints "© Zippopotam.us Project, from GeoNames (ODbL)". |
| Nominatim, Photon | **Fallback only** | Both answer 403 from Supabase's network (Dec 8, 2026). Zippopotam answers every ZIP, and the store list carries its ODbL credit. |
| Kroger Products API | **Not approved** | The Acceptable Use policy prohibits comparing prices across retailers, keeping copies beyond the cache header, and gathering responses into a database — all three of which `find-deals` does. |
| Flipp | **Kept knowingly, flagged** | The EULA's "Licensed Application" includes the website, and four clauses of §2.2 prohibit what `flipp-flyers` does. The row's `caching_max_days` is `0`, which by this table's meaning is "none may be kept at all", and the app is over it: flyers are stored in `flipp_flyers` and `flipp_items` and shown on Weekly ad and Deals. The owner chose to keep it as it is, recorded in `notes`, not to build anything more on it; the two exits its terms contemplate are stopping and destroying the stored rows (§6.1) or asking Flipp for FlyerKit partner access, which was done on Dec 11, 2026 (its `notes` records the send); a reply is awaited, with a follow-up due about Dec 25. |
| TheMealDB | **Not approved** | The free key `1` is for development and education: "You cannot publish apps to an appstore unless you are a paid subscriber". Set `VITE_THEMEALDB_KEY` in Vercel to a supporter key once bought, then flip the row to approved by migration. A production build without the key leaves the library out automatically (no tab, overview row or suggestions, and no call); `VITE_RECIPE_LIBRARY=off` turns it off in every build. Development and sample builds still use key `1`. |
| Open Food Facts, Open Prices | OK, credit required | ODbL 1.0. The credit must be printed where the data shows, and a database built from it stays open. |
| USDA FoodData Central, National Weather Service, NLM | OK | U.S. Government works, public domain; each still asks to be credited where its figures show. |
| iNaturalist, GBIF | OK, with a watch | CC licences chosen per observation or dataset, and some of those are non-commercial: the app shows only CC photographs, and a paid Veldrune would have to drop the NC datasets. |
| GymFit | OK, free tier | 1,000 requests a month for the whole app, capped to one suggested week a day; the terms keep a copy no longer than an hour and a saved routine to ids and names. |
| Resend | OK | Free tier; carries a confirmation, a reset or a support reply, never a household's content. |

Three further rows are the app's own or a placeholder: `manual` (a member
types the deal), `flyer_upload` (read on the phone, nothing uploaded) and
`licensed` (a store feed not chosen yet, so `approved` is false and nothing
runs).

## The two decisions (Dec 11, 2026)

**Kroger: the price side is off, the store list stays.** Its Acceptable Use
prohibits comparing prices among retailers, keeping responses beyond the cache
header, and gathering them into a database — and the Deals tab did all three.
`find-deals` now fetches and keeps no Kroger price (deals, weekly ad, stock)
unless `KROGER_PRICE_TERMS=allowed` is set, which is only after Kroger agrees in
writing. Its `locations` endpoint stores nothing and is what the endpoint is
for, so Our stores still lists Kroger branches. Deals keep working from the
flyers, Open Prices and the household's own prices, which already cover every
other chain.

**Overpass: off.** No instance is asked. `overpass-api.de` banned the app
permanently and the French instance allows only listed usages, so the owner
dropped both on Dec 11, 2026 rather than keep knocking. A look answers
`reason: 'no_source'` (a cached answer from the last 30 days still shows), and
the page turns to Kroger's own branch list and stores added by hand. A
whitelist entry would be the free way back, but none is planned: the record
and what would restore the map are in `docs/overpass-whitelist-request.md`. The
register row is `approved = false` since that day — the matching record of the
decision, not the switch that stops the calls, which is the empty endpoint list
— so turning an instance back on takes both the code change and a migration. A
licensed dataset is the paid alternative, and stays off until the app makes
money (the owner's rule of Dec 2, 2026).

## Overpass: what happened, and what the app does now

`overpass-api.de` bans automated clients that query it repeatedly, and the
store locator was retrying every look three times over. Once banned, the
function kept asking — which is what makes a ban permanent. Neither server is
asked now (owner, Dec 11, 2026): the French instance lists the usages it
allows and the app's is not among them, and kumi, private.coffee and osm.jp do
not answer for us either.

So the function now:

- asks **no instance** at all, and answers 200 with `reason: 'no_source'`
  instead of waiting on one, so no Overpass request leaves Veldrune for a store
  search (Zippopotam may still name the household's place once);
- serves an answer kept in the last 30 days, marked `cached`, so a household
  that looked a place up recently still sees its stores and the day they were
  read;
- serves an older kept answer too, marked `stale` with the day it was looked up,
  rather than answering `no_source`: a household's own stores are not thrown away
  because the map is off (Dec 13, 2026; deployed Dec 15, 2026). The page says it is
  a kept list, names the day it was looked up, and says a kept list is held for up
  to 60 days, which is how long the tidy job keeps a row before clearing it (Dec 15,
  2026). In production no stale answer can show yet (Dec 15, 2026): the table
  began on Dec 7, 2026, so every kept row is under 30 days old until early
  January 2027 and the cache answers first; the probe of the household's ZIP
  37172 on Dec 15, 2026 answered `cached`, looked up 2026-12-08.
  `no_source` is now the answer only for a place never looked up;
- keeps the refusal bookkeeping for a source that comes back — a refusal is
  remembered in `store_source_blocks` for six hours, and a resting source's
  kept answer is marked `stale`, with its `staleReason` saying which of the
  three brought it back;
- gives `Our stores` a "Store lookups are off" notice, with "Add a store
  yourself" right there, rather than an error about a service nobody asked.

The ban is not something the app can fix by trying harder, and the owner
decided (Dec 11, 2026) to stop knocking, so no whitelist request is planned.
The routes back are a source that says yes (one line in `OVERPASS_ENDPOINTS`
and a register migration), a self-hosted instance, a Geofabrik extract, or a
licensed dataset, which stays off until the app makes money.

## Attribution audit (Dec 15, 2026)

Every non-null `attribution_text` in the register was checked against where its
data appears in the app:

| Source | Attribution text | Where it shows |
| --- | --- | --- |
| Open Food Facts | © Open Food Facts contributors (ODbL) | Scan review and the Pantry list |
| Open Prices | © Open Prices contributors (ODbL) | Deals sources section |
| Zippopotam.us | © Zippopotam.us Project, from GeoNames (ODbL) | Our stores (server credits) and Manage > Household location / Account > Household |
| TheMealDB | Recipe data from TheMealDB | Find recipes, Kitchen overview and library suggestions |
| USDA | U.S. Department of Agriculture, Agricultural Research Service | Recipe nutrition and food journal pickers |
| NLM | MedlinePlus, U.S. National Library of Medicine | Condition lookup summary |
| National Weather Service | National Weather Service | Forecast page, Today card, calendar grid note and garden frost forecast |
| iNaturalist | Photos © their observers (CC), data from iNaturalist | Photo credits and taxonomy links |
| GBIF | GBIF.org | Taxonomy links |
| GymFit | Exercise data from GymFit | Workout rows and the suggestion dialog |
| OpenStreetMap / Nominatim / Photon / Overpass | © OpenStreetMap contributors | Store list fallback credits; no Overpass service is asked today |

Kroger (locations only; prices off), Flipp (unapproved), manual entries,
flyer uploads, licensed feeds and Resend carry no attribution requirement in
the register. Open questions stay as listed above: TheMealDB's development key,
Flipp's terms, and the GBIF/iNaturalist non-commercial datasets.

## The admin page

`/admin/sources` (platform admins only) lists every row: what it is used for,
its terms and attribution, its cache limit, what leaves Veldrune, and whether it
is approved — with the household counts beside it, held to the same minimum of
ten as the price reports, so a source's usage never identifies a household.
