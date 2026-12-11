# Flipp flyers and deals

Dec 7, 2026. What Flipp is, what was checked against the live service, what is
built, and what it costs to keep true.

## Status

Built and working (Dec 7, 2026): the tables and functions
(`20261207120000_flipp_flyers_phase68.sql`,
`20261207130000_flipp_settings_revoke.sql`,
`20261207140000_flipp_stores_phase69.sql`,
`20261207150000_flipp_stores_anyone_phase70.sql` and
`20261208032635_flipp_deals_phase76.sql`, which turns the flyer prices into the
deals the Deals tab shows), the `flipp-flyers` Edge Function (deployed), and
Shopping > Weekly ad > **Flyers near you**. Off until a Host turns it on.

The daily refresh runs: `FLIPP_HOOK_SECRET` is set on the project, and
`find-deals` — which pg_cron already runs every day at 12:00 UTC — calls
`flipp-flyers` `{action:'all'}` at the end, with `x-flipp-secret`. That action
refreshes every household with flyers on whose last look is over 20 hours old,
so each household's flyers come back once a day without anyone pressing a
button. The hand refresh (twice an hour per person) still works alongside it.

## What Flipp is, and what flippscrape does

Flipp is the flyer aggregator behind most grocery stores' weekly ad pages.
`github.com/Kiizon/flippscrape` is a small Python script that calls two of
Flipp's own JSON endpoints and writes a CSV. It is **not** a library: it holds
two URLs, a 16-digit session id and a postal-code prompt. It also has **no
licence file** (`license: null` on GitHub), so its code can't be copied into
this repository. What it documents — the endpoints, and the shape of what they
return — is all that is reused here, reimplemented in TypeScript
(`supabase/functions/_shared/flippRead.ts`).

**This is an undocumented endpoint, and the data belongs to Flipp and the
stores.** The script's own README says it is for educational use and to respect
Flipp's terms. So the feature stays a switch that is off until the owner turns
it on, sends nothing but a ZIP code, keeps its requests to two hand refreshes an
hour per person, and shows the merchant's own name and flyer thumbnail rather
than storing or rehosting the artwork.

## What the terms say (read Dec 11, 2026)

The limits above lower the exposure; they do not make the feature permitted.
Flipp's Licensed Application End-User License Agreement (last updated June 13,
2023) defines "Licensed Application" to include the website — "this
application, affiliated website, and the service performed or provided by this
application" — so it reaches `flipp-flyers`, not only the phone app. Section
2.1 licenses personal, non-commercial use only, and §2.2 prohibits four things
Veldrune does: republishing the content on any site or application, including
it in any database or other storage, using it in a commercial product, and
obtaining it by scraping. Section 6.1 adds that on termination every copy must
be destroyed.

The owner decided on Dec 11, 2026 to keep the feature knowingly: it stays
flagged and unapproved (`data_sources.approved = false` for `flipp`), and **no
new feature is built on it**. The two alternatives remain: stop `flipp-flyers`,
its daily job, and destroy the stored rows, or ask Flipp for FlyerKit partner
access — the only route its terms contemplate, issued per merchant under a
partner agreement. The wording is recorded in `docs/data-sources.md` and in the
register's own row. How to ask Flipp, and what to say, is
`docs/flyerkit-application.md`.

## What was checked, live (Dec 7, 2026)

| Check | Result |
| --- | --- |
| `GET https://flyers-ng.flippback.com/api/flipp/data?locale=en&postal_code=37203&sid=<16 digits>` | 200; 51 flyers, 12 of them filed under `Groceries` |
| Same with `postal_code=M5V2H1` (Canada) | 200; the Canadian flyers |
| Same with `postal_code=90210` | 200 |
| Grocery stores returned for 37203 | Food Lion, Family Dollar, Publix, Costco, Kroger, ALDI, Sprouts — the stores this app already lists, so the Weekly ad tab gains real sales for the ones that only had links |
| `GET …/flyers/<id>/flyer_items?locale=en&sid=…` | 200; a bare array of 231 items, each `{ id, flyer_id, name, brand, price: '3.99', cutout_image_url, valid_from, valid_to }` |
| Flyer thumbnail (`thumbnail_url`) and item cutout image | 200, publicly fetchable |
| Flyer **page** images | 403 — Flipp's page art is not served to outsiders, so there is no page-by-page viewer to build |

The answer's own fields: a flyer has `id`, `merchant`, `merchant_logo`,
`thumbnail_url`, `categories` (with `Groceries` on the grocery ones),
`valid_from`, `valid_to`, and `path`. Items carry a price as a string, which is
sometimes a multi-buy (`2/$5`) — one number to show, or nothing.

## How it works

- **One new source, not a new Shopping page.** Shopping already has Deals
  (`?tab=deals`) and Weekly ad (`?tab=ad`). Flyer sales are listed on both
  tabs, under "On sale in this week's flyers": one block per store (the
  store's name and its flyer's dates, on a rule of its own) with the same rows
  and Add to list button the Kroger cards use, twelve per store, paged with
  Kroger's own list by one Show more and one "Showing X of Y on sale" line.
  The Deals tab lists them under its watched deals; the Weekly ad tab lists
  them beside Kroger's ad. Both read one grouping (`flyerGroups.ts`) and one
  search bar (`AdFilterBar`), under the same `?adq=`, so the words typed on one
  tab are already there on the other and the two can't show different flyers.
  A store chip row (`adPlaces.ts`, `?place=`) narrows either tab to one followed
  store; Kroger's ad and its flyer count as one store there.
  "Flyers near you" below the Weekly ad list keeps the picker, the flyer
  thumbnail and dates, the refresh and the "Don't see your store?" form, and
  points at that list rather than repeating it (`?flyer=<Flipp id>` keeps the
  open flyer across a refresh).
- **Only the stores the household follows.** Both the Weekly ad groups and the
  flyer deals `find-deals` writes are kept to the stores followed under Our
  stores (`stores.following`), matched by name with
  `_shared/storeMatch.ts`; a chain the household stopped following keeps its
  rows and old prices but is not shown or priced. There are two narrower
  choices on top of that: the flyer picker (`flipp_settings.merchants`, empty
  meaning every followed store Flipp carries) and the Deals tab's own filter
  for reported prices.
- **Fetching is in an Edge Function**, like `find-deals`: `flipp-flyers` takes
  the household's ZIP (its own, or the garden's), calls the two endpoints, and
  replaces the household's rows in one transaction
  (`replace_household_flipp()`). The browser never calls Flipp (CORS, and the
  ZIP would then leave from every phone).
- **Anyone in the household picks its stores.** Flipp answers with every flyer
  near the ZIP (a dozen grocery chains), which is not the same as the stores a
  household shops. `flipp_settings.merchants` holds the stores it chose —
  anyone taps chips under "Stores to show" and saves
  (`flipp_stores_anyone_phase70`: choosing stores is a preference, not a
  permission; the on/off switch and the ZIP stay the Host's) — and an empty
  list means every flyer. The picker opens with all of them ticked, and the
  function saves every grocery flyer, so unticking or reticking a store shows
  it at once without another fetch.
- **A store Flipp doesn't carry** can be asked for: the tab's "Don't see your
  store?" form records it in `flipp_store_requests` (one row per household per
  store, any member may ask, the row names who), and the tab lists what has
  been asked for. The request goes through `flipp-flyers` `{action:'request'}`,
  so the first ask for a store can also email the owner (Resend;
  `RESEND_API_KEY` and `OWNER_EMAIL`, with `RESEND_FROM` once a domain is
  verified). With no key it is recorded and shown, exactly as before.
  Asking cannot make Flipp carry a flyer, so the tab says it appears by
  itself once Flipp has it, rather than promising more.
- **Opening the tab looks by itself.** The first time the Weekly ad tab is
  opened in a session, if the household has no flyers or its look is over 20
  hours old, the app asks for a refresh once (`useFlyersOnOpen`); the button is
  still there for a second look, twice an hour.
- **Every grocery flyer is saved, one per store.** The function never narrows
  Flipp's answer to the household's own store rows: those are the handful it
  listed (often only the one whose ad it picked), and cutting the answer to
  them hid every other chain from the picker. A store that sends two books
  (ALDI and Publix each did for 37203) keeps the one with the most items.
  Flipp's own limits are applied while reading: a product name over 200
  characters or a brand over 80 is cut to fit rather than failing the whole
  look (which is how the first live fetch was lost), and a non-https image or
  logo is dropped.
- **Tables**: `flipp_settings` (the household's switch, ZIP and chosen stores),
  `flipp_flyers` (Flipp's flyer id, merchant, logo, thumbnail, valid from/to,
  item count) and `flipp_items` (flyer, Flipp's item id, name, brand, price in
  cents, image, valid dates). All three are select-only for members
  (`is_active_member(household_id)`); only the function writes, and only the
  Host changes the settings, through `set_flipp_settings()`. `deal_runs` keeps
  when it last ran, how many flyers and items came back, and what failed.
- **Refresh**: by hand, twice an hour per person, and off until the Host turns
  it on with a ZIP. Turning it off deletes what was fetched.
- **Privacy**: the Privacy page's "What leaves Veldrune" carries the Flipp line
  (the household's ZIP, only after a Host turns flyers on).
- **Sample data**: `tools/sample-data/supabaseStandIn.ts` answers the three
  tables and the function, so the Weekly ad page check and axe scan cover the
  section.
- **Security tests**: `supabase/tests/security_rules.sql` proves a member reads
  the flyers and items, a Manager can't turn them off, an outsider sees none
  and can't insert, `replace_household_flipp()` is the service role's alone,
  and nobody signed out can call `set_flipp_settings()`.

## Still to do

1. **The terms decision.** Keep it flagged, stop and purge it, or ask Flipp for
   FlyerKit (see `docs/flyerkit-application.md` for the enquiry). Only the
   owner can choose; see "What the terms say" above.
2. **The owner email is off until its key is set.** `flipp_store_requests`
   records every ask. The email goes through Resend (`RESEND_API_KEY`,
   `OWNER_EMAIL`, optional `RESEND_FROM`), the same provider the auth email
   plans for (see `docs/auth-email.md`); without those secrets the request is
   recorded and shown on the tab and nothing is sent, which is how it runs
   today. `onboarding@resend.dev` only reaches the Resend account's own address,
   so a verified domain is needed before it reaches anything else:
   `veldruneapp.com` is that domain, already the one support mail is addressed
   from, and verifying it in Resend (its SPF and DKIM records at the DNS host)
   is the step left.
3. **A store's page art** would need Flipp's own viewer; its page images answer
   403, so the tab shows thumbnails and item cutouts only, as now.
4. **Adding to the list under the household's store** goes through
   `storeMatch.ts`, which pairs Flipp's merchant names with the household's
   ("Walmart Supercenter" with "Walmart", "Sprouts Farmers Market" with
   "Sprouts"). A chain the household names very differently will go on the list
   without a store; the rules are one small file, easy to extend with an alias.
5. **The daily call's budget**: `find-deals` waits up to two minutes for
   `flipp-flyers`, which fetches each household's flyers in turn. At a few
   households that is quick; if it ever grows past the function's wall clock,
   the flyer refresh should move to its own cron entry.
