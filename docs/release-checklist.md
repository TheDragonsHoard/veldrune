# Veldrune release checklist

Run these before a release (a Vercel deploy after merging to `main`). Most of
them also run in CI on every push and pull request (`.forgejo/workflows/checks.yml`
on Codeberg: types, lint, tests, audit, build and the functions' `deno check`;
`.github/workflows/checks.yml` on GitHub adds the page checks and smoke test);
the three that need this PC are marked.

| # | Check | Command | Passing means |
| --- | --- | --- | --- |
| 1 | Types | `npx tsc -b` | no errors |
| 2 | Lint | `npm run lint` | zero problems |
| 3 | Unit tests | `npm test` | every file passes (1,004 in 77 files on Dec 15, 2026, including the capitalised-label guard, which fails if a label goes back to a plain element or `.sr-only` loses `text-transform: none` (checked by breaking that rule on purpose), including Caps' own three: the written words are the copy a reader gets, and the stylesheet leaves it uncapitalised, including the Ledger's own nine: a column named in its own case for a screen reader, its stack markup, a Tab stop only while a table overflows, every column's name kept in a stacked table, explicit row and cell roles for a stacked one (and none for a table that fits), and the stylesheet read to keep `display: none` out of that table's head) |
| 4 | Dependency audit | `npm audit --omit=dev --audit-level=high` | CI runs it on every push and pull request: no high or critical advisory in a runtime dependency (a build tool's own advisories never reach a browser, so they are out of scope); `found 0 vulnerabilities` on Dec 11, 2026 |
| 5 | Production build | `npm run build` | builds clean; page and vendor chunks emitted |
| 6 | Edge Function types | `deno check --node-modules-dir=none supabase/functions/*/index.ts` | runs in CI on Deno 2.9.6, and on this PC since Dec 9, 2026 (Deno 2.9.9, installed with `npm install -g deno`): all 19 functions check clean |
| 7 | Pages and accessibility | `npm run check:pages` (add `-- --build` to scan the built app) | CI runs it on the built app on every push and pull request: every page shows at phone, tablet and desktop width, axe finds no WCAG 2.1 A/AA problem in light or dark, prints are black on white. Every run now prints the emergency card and the visit summary in all 12 palettes (dark, standard) plus light soft, light high and dark high — 15 theme choices read from `lib/theme.ts`, so a palette added tomorrow is covered without editing the check — and fails unless each sheet is black text on a white page; the print colours are literals in tokens.css rather than palette tokens, so no palette, mode or contrast can tint them (a one-off sweep on Dec 12, 2026 covered 36 choices × 2 printouts the same way). With `--extras` the same block checks Our stores' stale answer twice — `?stale=1` (the stand-in answering as the function does when a map source rests) and `?stale=1&nosource=1` (no source in use at all): each note must name the day and the kept stores must still list. The full run of Dec 12, 2026 passed all 116 pages at the three widths and the 29 edge pages at 601 and 1024px, axe found no problem on 116 pages in both modes, and both prints were black on white: on the dev server at `86b3a63` (213 requests) and again on the production build with `-- --build` (211, repeated at `fa28a4d`, `5f92e5b`, `6201eed`, `fbf4ab8`, `3fdfb3f`, `c06a277`, `8a793b4` (the pill commit and the docs after it) and `d9e70d5` (the last commit of that round) on Dec 12, 2026, none of the last five needing a reload). The first full run after the stale-answer page was added, on `30f404e` (Dec 13, 2026), passed all 117 pages at the three widths and the 29 edge pages at 601 and 1024px, axe found no problem on 117 pages in both modes, both prints were black on white, the 15-theme print sweep and the stale note passed, and the session made 213 requests, as the Dec 12 dev-server run did. The production build ran again on Dec 13, 2026 at `5bb3756`: 117 pages at the three widths, 29 edge pages, axe clean in both modes, both prints and the 15-theme sweep black on white, both stale notes (a resting source and no source in use at all), 211 requests; and once more on Dec 15, 2026 at `554ddf1` (the 60-day stale notes and the aligned admin sample rows), the same 117 pages and 29 edge pages, axe clean in both modes, both prints and the 15-theme sweep black on white, both stale notes, 211 requests. A run interrupted at ten minutes had reported `Shopping no ZIP` and `Manage no ZIP` missing their selector at desktop width while phone and tablet passed; both pages passed alone at all three widths and in this full run, so it is the slow first load under a long run, not these pages. The two counts differ by two calls with no page reloaded in either run, so treat the figure as a like-for-like comparison only within one kind of server. The `6201eed` run printed `Showed only after a reload: Chores home (phone)` once: five fresh loads of that page at 390px afterwards took 1.1 to 1.4 seconds each with no console or network error, so it is the slow first load the harness already waits 15 seconds for and reloads once, not a fault in the page. The keyboard case widens one table on purpose and checks the box's own rule — it becomes a named region and a Tab stop only while it overflows, and the arrow keys scroll it — since every table that used to overflow on a phone now stacks into cards: nutrition, budget shares, Trends, price history, the planting calendar and the admin dashboard's tables. It also opens the price-history dialog from a shopping item, and the garden's ZIP, Say it, Put away, Add a receipt and Show at checkout dialogs, and scans each in both schemes at desktop and phone width (the price history once with its chart and once with its table), because a page scan never sees a dialog |
| 8 | Security header | `node tools/csp-probe.mjs` (add `--live` to see the real origins; it reads `APP_BASE`, default `http://localhost:5173`, so `APP_BASE=https://www.veldruneapp.com` probes production signed in with the saved profile, and `APP_BASE=http://localhost:4173` probes a local build) | the browser reports no `securitypolicyviolation` beyond the dev server's own inline React preamble, so a newly added outside origin (an image host, an API) shows up here before the header breaks a page. **The header is enforced since Dec 11, 2026** (`Content-Security-Policy` in `vercel.json`): the same 12 pages, with the policy injected as enforcing, reported no violation and the recipe photo loaded from Supabase Storage at 1600 px, so the run now tests what users get rather than what would be reported. Dec 11, 2026: the sample run and the dev `--live` run each showed one `script-src-elem · inline` on all 11 pages; the built app at `localhost:4173`, with the saved session copied across and the same 11 pages visited, reported none. It also lists every image origin it saw and flags any the policy does not name: a recipe page fetched its photo from the project's own Supabase Storage origin, which `img-src` omitted until Dec 11, 2026, when `https://*.supabase.co` was added — and the violation stream did **not** flag that image, so the origin list, not the violation list, is what catches a missing photo host. **Dec 11, 2026, production, signed in:** the 11 pages plus a recipe's own page reported no violations, every image origin was named (`f.wishabi.net`, `www.themealdb.com`, the project's Supabase Storage and the app itself), and the recipe photo rendered at 1600 px. The probe now follows the first recipe card that shows a photo, and says whether the photo rendered, so the Storage origin is exercised on every live run rather than depending on which recipe comes first |
| 9 | Smoke test | `npm run check:smoke` (add `-- --build`) | CI runs it on every push and pull request: the main paths work and nothing logs an error (40 steps on Dec 12, 2026, and all 40 again on Dec 13, 2026 on the production build at `5bb3756`, including the Offers tab's one-tap Add to list and an item's price history, tables of figures read as cards on a phone at 390px (the food week and a bill's shares) with every figure named and no sideways scroll, including logging a food, then a meal planned for the day, and a suggested one, a member logging her own and adding a goal, the admin Health card's counts, a crop's own variety, a household started from the New household page, and Our stores saying lookups are off with Kroger's branch list beneath it) |
| 10 | Database rules | `npm run test:security` **(this PC, linked project)** | every row-level-security and function-grant rule holds (432 on Dec 12, 2026 and the same 432 on Dec 13, 2026 at `5bb3756`, the source register's included) |
| 11 | Signed-in functions | `npm run probe` **(this PC, signed-in browser)** | each read-only Edge Function answers 200 for a real session; `store-directory` answers `reason: 'no_source'` for any place never looked up, since no map instance is asked (both public ones refused the app and were dropped, see `docs/data-sources.md`), and serves a kept answer with the day it was looked up (marked `stale`, `staleReason: 'no_source'`, since Dec 13, 2026), with a note that a kept list is held for up to 60 days; deployed Dec 15, 2026 as version 23; a probe the same day answered 200 on a drawn ZIP (`no_source`, no kept row) and on the household's own ZIP 37172 from the 30-day cache (looked up 2026-12-08; `store_directory` began Dec 7, so no kept row is 30 days old yet and `stale` cannot appear live before early January 2027) |
| 12 | Migrations | `npx supabase migration list --remote`, and `npx supabase db push --remote --dry-run --yes` before applying a new one **(this PC, linked project)** | local and remote agree (147 each on Dec 15, 2026); the dry run names only the migration about to be applied, and that migration's own check queries are run once it is |

If a migration changed the schema, regenerate the types before step 1:

```
npx supabase gen types typescript --remote --schema public > src/lib/database.types.ts
```

and redeploy every Edge Function the change touches (`npx supabase functions
deploy <name>`, `--no-verify-jwt` for the ones that check their own secret).

## The signed-in probe

`npm run probe` opens the real app in the saved Chrome profile
(`%LOCALAPPDATA%\Veldrune\browser-profile`), uses the session the app already
holds, and calls each read-only function from inside the page — so the browser
enforces CORS exactly as it does for the app. A bare 500 (a worker that dies
before it can send its headers) reaches the page as a CORS error, which is why a
Node-only check cannot see it.

Options: `-- --near=37172` (the store lookup for one place) and
`-- --only=store-directory,location-lookup`.

### Results, Dec 9, 2026 (household 487d7871, app at localhost:5173)

| Function | Call used | Answer | Note |
| --- | --- | --- | --- |
| `store-directory` | `{ householdId }` / `{ householdId, near }` | 200 | `reason: 'no_source'` for a place never looked up, since no map instance is asked; a place kept from the last 30 days still answers its stored list, marked `cached`, and an older kept one answers it too, marked `stale` with its date (166 stores within 25 miles of 37172, kept Dec 9, 2026) |
| `location-lookup` | `{ householdId, zip: '37172' }` | 200 | kept for a year in `zip_lookups` |
| `find-deals` | `{ action: 'status' }` | 200 | `kroger: true` and `krogerPrices: false`: the keys are set, but no Kroger price is fetched or kept until `KROGER_PRICE_TERMS=allowed` is set after Kroger agrees in writing, since its terms forbid what the Deals tab does (`source_decisions_phase87f`); the status line reads "prices off (its terms)" when the secret is unset |
| `flipp-flyers` | `{ action: 'status', householdId }` | 200 | flyers are on for this household |
| `nutrition-lookup` | `{ action: 'search', query: 'milk' }` | 200 | 10 USDA matches |
| `health-food` | `{ action: 'search', query: 'milk' }` | 200 | 25 USDA foods with 15 values each; the second run came from the 1-hour cache |
| `health-workouts` | `{ action: 'search', query: 'squat' }` | 200 | 20 exercises; the second run came from the 1-hour cache. Before Dec 8, 2026 this answered **502** *GymFit is not set up yet* while `GYMFIT_API_KEY` was unset, which replaced an earlier misleading *GymFit isn't answering right now* (the key check threw inside the `fetch` catch) |
| `health-workouts (suggest)` | `{ action: 'suggest', daysPerWeek: 2, minutes: 30 }`, only with `-- --suggest` | 200 | 2 days, 10 exercises, credited to GymFit (Dec 8, 2026, once the key was set) |

Superseded on Dec 11, 2026, when the last map source was dropped and a fresh
place started answering `reason: 'no_source'`: the fresh path was exercised on
Dec 9, 2026 with `-- --only=store-directory,location-lookup --near=43055`, a
place never looked up before, so both answered `cached: false`:
`store-directory` 200 in 2.8 s (a live Overpass look) and `location-lookup` 200
in 1.5 s (Zippopotam and the zone map). The 37172 answers above stay cached, as
designed.

### Results, Dec 10, 2026 (household 487d7871, app at localhost:5173)

All seven calls above answered 200 again, nothing changed: `store-directory` and
`location-lookup` from their caches (1310 ms and 836 ms), `find-deals` `kroger:
true`, flyers on, 10 USDA matches, 25 foods, 20 exercises. A fresh place,
`-- --only=store-directory,location-lookup --near=90210`, answered `cached:
false` for both: 200 in 1.3 s and 200 in 1.0 s. No function was redeployed
between the two runs, so this is the same code answering.

Superseded for the store lookup on Dec 11, 2026, when no map instance was left
to ask: a place never looked up now answers `reason: 'no_source'`, so
`cached: false` with shops is no longer a possible answer. The `location-lookup`
half still holds, since a ZIP's coordinates are still looked up fresh at
Zippopotam and kept for a year.

### Results, Dec 11, 2026 (household 487d7871, app at localhost:5173)

`store-directory` was redeployed twice (the provider seam, then the source block).
A place never looked up before, `--near=83702`, answered `cached: false` in 2.0 s
and wrote its row with `source: 'osm'` and `origin_source: 'zippopotam'`, so the
seam and the geocoder's credit work on a live look.

Then Overpass refused. `--near=10001` answered **503** in 2.7 s —
`overpass-api.de: answered an error instead of shops; overpass.openstreetmap.fr:
answered 403` — and wrote a six-hour block in `store_source_blocks`;
`--near=10002` answered **503** in 0.65 s without calling anyone. That is the
expected answer until the owner chooses a source that allows this use (see
`docs/data-sources.md`): `overpass-api.de` says *Your queries are permanently
banned*, and the French instance *only available to white-listed usages*. Both
instances were dropped the same day on the owner's decision, so a look from
here on answers `reason: 'no_source'` and names no one. The other functions
still answer 200, and a place looked up before still answers 200
from its kept copy, marked `cached` under 30 days old and `stale` with its date
after that (Dec 13, 2026: the kept list is served rather than `no_source`).

The whole probe ran again afterwards, all eight calls answering 200: that
`store-directory` from the 30-day cache (2.4 s, the household's own place,
credited to OpenStreetMap), `location-lookup` from the year cache (832 ms),
`find-deals` `kroger: true` with `krogerPrices: false` — prices off under its
terms until `KROGER_PRICE_TERMS=allowed` (458 ms) — and 15 Kroger branches
from its locations answer (1.2 s), flyers on (1.4 s), 10 USDA matches
(1.3 s), 25 foods (1.9 s) and 20 exercises (1.5 s). Nothing failed.

The eight calls ran once more on **Dec 12, 2026**, before the accessibility work
was signed off, with `npm run test:security` in the same pass: store-directory
from the 30-day cache (1.0 s), location-lookup from the year cache (572 ms),
find-deals `kroger: true` with `krogerPrices: false` (519 ms), 15 Kroger
branches (778 ms), flyers on (778 ms), 10 USDA matches (2.5 s), 25 foods
(1.6 s) and 20 exercises (1.3 s) — every one 200 for a signed-in call, and all
432 rules holding. The two cached answers mean this run did not exercise a fresh
map look, so it was done on its own the same day:
`npm run probe -- --only=store-directory --near=59718` (a place never looked up)
answered 200 in 1.7 s — `no map instance is asked`, since both public Overpass
servers refused the app and were dropped. That look is now the probe's default:
it draws a ZIP from a list of well-known places (and tries another one if the
answer says it came from the 30-day cache), so a plain `npm run probe` exercises
the fresh path; `--near=` still pins one place. An answer kept from an earlier
look and served while a map source rests is named `STALE kept answer` with its
date, so it can't pass for a fresh one. That branch is in the deployed
function, but no kept answer can show as `stale` yet (Dec 15, 2026):
`store_directory` began on Dec 7, 2026, so every kept row is under 30 days old
and the 30-day cache answers first. Probing the household's own place
(`--near=37172`) on Dec 15, 2026 answered 200 in 1.3 s from the 30-day cache,
"looked up 2026-12-08", not `stale`; the first kept rows pass 30 days in early
January 2027, when a row can come back marked `stale` with
`staleReason: 'no_source'`. The page's note for both reasons is checked on the
sample server too:
`npm run check:pages -- --extras` opens Our stores with `?stale=1` (a resting
source) and `?stale=1&nosource=1` (no source in use), where the stand-in answers
as the function does, and each note must name the day above the kept stores. The smoke test ran on the same tree at
`2446084`: all 40 steps, nothing logged an error.

Once the source was out of the code, version 22 was deployed and the answer
checked from a signed-in browser: `-- --only=store-directory --near=83201`, a
place never looked up, answered 200 in 1.3 s with no map instance asked. On Dec
15, 2026 the kept-answer change went out as **version 23**, and
`npm run probe -- --only=store-directory` drew ZIP 59801 and answered 200 in
1.4 s (`no map instance is asked`): a drawn ZIP has no kept row, so that is the
`no_source` shape rather than a stale list, which needs a kept row over 30 days
old (so not before early January 2027). The kept-list notes now say a kept list is held for up
to 60 days (the tidy job's age), and the `--extras` stale check requires that
sentence in both notes (passed Dec 15, 2026). The sample stand-in's admin rows
were brought into line with the sample household the same day: its name is The
Hollis House in every admin row, the closed account belongs to no household,
the Admin member list carries Sam (no login, Member) beside Ana as Manager (and
both now show the sample household's creation date, Jan 1, 2026, or the day
their timeline says they joined), and each analyst download sample carries its
own view's columns. Our
stores showed **Store lookups are off**, the sentence naming Kroger's branch
list and **Add a store yourself**, and that branch list beneath it (one branch
for the ZIP), with nothing logged to the console. Those branches come from
Kroger's own locations endpoint, which stores nothing, and
`-- --only="find-deals (locations)"` answered 200 with 15 branches for ZIP
37203 in 1.0 s.

### What the probe does not call, and why

| Function | Why not |
| --- | --- |
| `google-calendar-connect`, `-callback` | writes OAuth state / needs a consent code |
| `google-calendar-pull`, `-push` | change the household's calendar |
| `import-recipe` | fetches an arbitrary site and counts against 20 an hour |
| `flipp-flyers` (refresh, request) | replaces flyers, or emails the owner about a store |
| `find-deals` (check, ad) | replaces the household's deals and weekly ad |
| `health-workouts` (`suggest`) by default | spends the person's one suggested week a day and up to 7 GymFit requests, so it waits for `-- --suggest`; the plain run uses `search` instead |
| `send-push`, `garden-check` | database-only secrets; not callable from the app |
| `delete-account`, `admin-actions` | destructive or platform-only |
| `offer-sources` | writes the household's offers; its purge action answers only to a secret from Vault, not to a session |
| `resend-webhook` | takes Resend's signed delivery reports; a call without `svix-id`, `svix-timestamp` and `svix-signature` is refused |
| `support-digest` | checks `x-support-secret` from Vault and is called only by the daily support job |

The probe found two live failures on its first run (Dec 8, 2026): functions
passing the sign-in id where `rate_limits` needs a `people.id`, and Nominatim
and Photon answering 403 from Supabase's network. Both are fixed in
`_shared/rateLimit.ts` callers, `store-directory` and `location-lookup`; see
CLAUDE.md for the rules.

## After a change to a function's data source

Run `npm run probe` and, if it names a service (an `error`/`detail` pair), check
that service from this PC and from the function — they can disagree, as Nominatim
does. The store list's behaviour is documented in docs/PROJECT.md and
`docs/data-sources.md`: Zippopotam names the place, no Overpass instance is
asked since Dec 11, 2026, so a place never looked up answers
`reason: 'no_source'` at once, and one kept is served with the day it was looked
up, marked `cached` under 30 days old and `stale` (with its `staleReason`)
after that. A refusal is still rested six hours (`store_source_blocks`) and a
resting source serves its kept answer marked `stale` too.
