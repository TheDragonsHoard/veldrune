# Veldrune release checklist

Run these before a release (a Vercel deploy after merging to `main`). Most of
them also run in CI (`.github/workflows/checks.yml`) on every push and pull
request; the three that need this PC are marked.

| # | Check | Command | Passing means |
| --- | --- | --- | --- |
| 1 | Types | `npx tsc -b` | no errors |
| 2 | Lint | `npm run lint` | zero problems |
| 3 | Unit tests | `npm test` | every file passes (888 in 66 files on Dec 10, 2026) |
| 4 | Production build | `npm run build` | builds clean; page and vendor chunks emitted |
| 5 | Edge Function types | `deno check --node-modules-dir=none supabase/functions/*/index.ts` | runs in CI, and here since Dec 9, 2026 (Deno 2.9.9 installed with `npm install -g deno`): all 18 functions check clean |
| 6 | Pages and accessibility | `npm run check:pages` (add `-- --build` to scan the built app) | every page shows at phone, tablet and desktop width, axe finds no WCAG 2.1 A/AA problem in light or dark, prints are black on white (106 pages, 211 requests a session on Dec 10, 2026) |
| 7 | Smoke test | `npm run check:smoke` (add `-- --build`) | the main paths work and nothing logs an error (33 steps on Dec 10, 2026, including logging a food, then a meal planned for the day, and a suggested one, a member logging her own and adding a goal, the admin Health card's counts, a crop's own variety, and a household started from the New household page) |
| 8 | Database rules | `npm run test:security` **(this PC, linked project)** | every row-level-security and function-grant rule holds (355 on Dec 10, 2026, the health build's included) |
| 9 | Signed-in functions | `npm run probe` **(this PC, signed-in browser)** | each read-only Edge Function answers a real session (below) |
| 10 | Migrations | `npx supabase migration list --remote` | local and remote agree (127 each on Dec 10, 2026, no drift) |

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
| `store-directory` | `{ householdId }` / `{ householdId, near }` | 200 | 166 stores within 25 miles of 37172; served from the 30-day cache after the first look |
| `location-lookup` | `{ householdId, zip: '37172' }` | 200 | kept for a year in `zip_lookups` |
| `find-deals` | `{ action: 'status' }` | 200 | `kroger: true` (the Kroger keys are set) |
| `flipp-flyers` | `{ action: 'status', householdId }` | 200 | flyers are on for this household |
| `nutrition-lookup` | `{ action: 'search', query: 'milk' }` | 200 | 10 USDA matches |
| `health-food` | `{ action: 'search', query: 'milk' }` | 200 | 25 USDA foods with 15 values each; the second run came from the 1-hour cache |
| `health-workouts` | `{ action: 'search', query: 'squat' }` | 200 | 20 exercises; the second run came from the 1-hour cache. Before Dec 8, 2026 this answered **502** *GymFit is not set up yet* while `GYMFIT_API_KEY` was unset, which replaced an earlier misleading *GymFit isn't answering right now* (the key check threw inside the `fetch` catch) |
| `health-workouts (suggest)` | `{ action: 'suggest', daysPerWeek: 2, minutes: 30 }`, only with `-- --suggest` | 200 | 2 days, 10 exercises, credited to GymFit (Dec 8, 2026, once the key was set) |

The fresh path was exercised on Dec 9, 2026 with `-- --only=store-directory,location-lookup --near=43055`, a place never looked up before, so both answered `cached: false`: `store-directory` 200 in 2.8 s (a live Overpass look) and `location-lookup` 200 in 1.5 s (Zippopotam and the zone map). The 37172 answers above stay cached, as designed.

### Results, Dec 10, 2026 (household 487d7871, app at localhost:5173)

All seven calls above answered 200 again, nothing changed: `store-directory` and
`location-lookup` from their caches (1310 ms and 836 ms), `find-deals` `kroger:
true`, flyers on, 10 USDA matches, 25 foods, 20 exercises. A fresh place,
`-- --only=store-directory,location-lookup --near=90210`, answered `cached:
false` for both: 200 in 1.3 s and 200 in 1.0 s. No function was redeployed
between the two runs, so this is the same code answering.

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

The probe found two live failures on its first run (Dec 8, 2026): functions
passing the sign-in id where `rate_limits` needs a `people.id`, and Nominatim
and Photon answering 403 from Supabase's network. Both are fixed in
`_shared/rateLimit.ts` callers, `store-directory` and `location-lookup`; see
CLAUDE.md for the rules.

## After a change to a function's data source

Run `npm run probe` and, if it names a service (an `error`/`detail` pair), check
that service from this PC and from the function — they can disagree, as Nominatim
does. The store list's fallbacks are documented in CLAUDE.md (Zippopotam first,
Overpass retried, the French instance as the keyless second source, and a kept
answer marked `stale` when both are busy).
