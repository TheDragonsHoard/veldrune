# Veldrune engineering audit — December 6, 2026

A baseline assessment of the codebase as it stands, with a prioritised plan.
Findings are recorded as found; the *Applied* table below says what has since been
fixed, so this stays an honest record rather than a wish list.

## How the audit was run

Measured rather than assumed:

| Check | Command | Result |
| --- | --- | --- |
| Types | `npx tsc -b` | 0 errors (strict, both projects) |
| Lint | `npm run lint` | 0 problems |
| Unit tests | `npm test` | 645 tests, 43 files, all pass |
| Build | `npm run build` | passes in ~2 s; first download 24.6 kB gzip + react 82 kB + supabase 57 kB + ui-kit 43 kB |
| Pages | `npm run check:pages -- --build` | 64 pages × 3 widths, no console errors, no sideways scroll |
| Accessibility | same run (axe-core) | 0 problems, desktop width, light and dark |
| Smoke | `npm run check:smoke -- --build` | 19/19 paths |
| Dependencies | `npm audit --omit=dev` | 0 vulnerabilities |
| Stack | `package.json`, tsconfig, `vite.config.ts` | Vite 8.4, React 19.3, TS 6.0.3, React Router 7.18, TanStack Query 5.107, Supabase JS 2.120; all versions pinned exactly |

Scale: 388 TypeScript files / ~58,700 lines, 11,055 lines of CSS, 93 migrations,
100 tables, 192 RLS policies, 273 `security definer` functions, 10 Edge Functions.

### The same measurements, Dec 11, 2026

Five days of work later, measured again the same way, so a reader can see which
figures still describe the app:

| Check | Result |
| --- | --- |
| Types | 0 errors |
| Lint | 0 problems |
| Unit tests | 965 tests, 72 files |
| Build | passes (1.1 s); react, supabase and ui-kit still in their own chunks |
| Pages | 112 pages × 3 widths, no console errors, no sideways scroll |
| Accessibility | axe at desktop **and phone** width, light and dark: 0 problems |
| Scale | 505 TypeScript files / ~83,600 lines, 13,015 lines of CSS, 145 migration files, 19 Edge Functions |
| Run later the same day | `check:smoke` 36 steps, `npm audit --omit=dev` 0 vulnerabilities, the security tests 432 checks holding; a full session counted 213 requests |

The Dec 6 figures above are kept as the baseline the findings were written
against. The database counts (tables, policies, functions, security rules) are
not repeated here: they need the linked CLI project.

## Applied since the assessment (Dec 6, 2026)

| Finding | What changed | Verified by |
| --- | --- | --- |
| H2 (partly) | `check.mjs` now scans every page at **desktop and phone width** in light and dark (the same page is resized, not reloaded); `smoke.mjs` gained two keyboard steps: the first Tab is Skip to content and moves focus to `#main`, and a dialog takes focus and returns it on Escape | full `check:pages -- --build`, `check:smoke -- --build` 21/21 |
| M2 | One exact Node version everywhere: `.nvmrc` at `24.14.0`, `engines: {"node": "24.x"}` in `package.json` (loosened from the exact patch on Dec 8, 2026: Vercel can only choose a major, so its 24.22.3 failed engine-strict against a 24.14.0 pin), and `node-version: 24.14.0` in both CI jobs. This PC was on 25.8.1; `nvm use 24.14.0` moved the nvm symlink (`C:\nvm4w\nodejs`) to it | `node -v` → v24.14.0; `npm run build` and `npm test` (658/658) on it; `engines` and workflow read back after the edit. A CI run is still needed to confirm the pinned image |
| M3 | `npm audit --omit=dev --audit-level=high` as a CI step | CI run |
| M2 (follow-up) | `.editorconfig` (four spaces, LF, UTF-8, final newline; two spaces for JSON and YAML) and `.gitattributes` (`* text=auto eol=lf`, CRLF only for `*.cmd`, binaries marked) declare the style the code already followed, so editors and checkouts agree without relying on each machine's `core.autocrlf`. `.npmrc` sets `engine-strict=true`, making the Node pin a hard install gate | `git check-attr` on text, `.cmd` and `.png` paths; `npm config get engine-strict` → true; `npm install --dry-run` on 24.14.0 (exit 0, no dependency engine conflict); file census (no tabs in 600 text files, one asset without a final newline) |
| M2 (Node 26, Dec 15, 2026) | Moved to Node 26.15.0 for Vercel's current LTS: `.nvmrc` and both CI jobs at 26.15.0, `engines: {"node": "26.x"}` in `package.json` and the lockfile root (Vercel can choose only a major, so the range stays 26.x) | `node -v` → v26.15.0; `npx tsc -b`, `npm run lint`, `npm test` (1,004/1,004) and `npm run build` passed on it |
| H1 | `HealthJournal.tsx` reduced from 1,300 lines to a page shell; entries, the entry editor, appointments, the visit summary and the text helpers now live in `src/features/health/journal/` | `tsc`, `lint`, focused page checks (journal and visit summary, both widths and schemes), smoke |
| H3 (partly) | The first three data-layer hook tests: `useShopping.test.ts`, `useBudget.test.ts` and `usePets.test.ts` under happy-dom, with each `*Api.ts` module mocked the way `useMessageEditing.test.ts` does. They cover the cache key, one request shared between consumers, the derived values (today's pushed pet chores), the once-per-burst live reload, month switching and the error path. `npm test` is now 658 tests in 46 files | `npm test`, `tsc`, `lint` |
| M1 | The five hand-rolled `YYYY-MM-DD` builders (`calendarUtils`, `choreUtils`, `journalText`, `budgetApi`, `homeMath`) and `trendsApi` now call `localDay` / `localMonth`; `utcDayKey` stays UTC and says why | `tsc`, `npm test` |
| M5 | One `formatTime`, `formatMomentTime` and three `format*Day` helpers in `lib/dates.ts`, taking a day string or a `Date`; the per-feature copies in meds, the journal, `PetsBoard`, `MembersPanel`, the emergency card and the visit summary are gone | `tsc`, `npm test` |

## What is already strong (verified, not assumed)

- **Database is the permission boundary.** 192 row-level security policies, and
  136 rules exercised through `supabase/tests/security_rules.sql` that act as
  each kind of person and roll back. The UI only hides controls; it is never the
  check. This is the right architecture and the hardest part to retrofit.
- **Migrations are append-only and numbered**, with the hosted project's history
  recorded. Types are generated from the live schema.
- **Type discipline is real**: `strict`, no suppressions (`0` `@ts-ignore`),
  `0` `eslint-disable`, only 2 `any` in the source tree.
- **No obvious injection surface**: `0` `dangerouslySetInnerHTML`, `0` `eval`,
  `0` `window.confirm`, `0` secrets in tracked files; every `target="_blank"`
  (13) has a `rel`.
- **Errors are observable in production** (`report_app_error`, release-stamped,
  scrubbed) and never contain the person or household.
- **Loading, empty and error states are consistent**, data loads through one
  cache layer (`useAsyncData`), and pages are code-split.
- **Accessibility is structural, not appended**: one `h1` per page, tab bars from
  Radix, "Skip to content" as the first Tab stop, AA enforced at the token level
  for 12 palettes × 2 modes × 3 contrasts, with a test proving every combination.

## Findings

Each finding keeps the words it was written in on Dec 6, 2026. Where the work
has since been done, the heading says so and the Applied table above is the
record: as of Dec 11, 2026, **H1, H4 and M7 are fixed; H2 and H3 are partly
fixed; M8 is a standing rule; M4 is applied apart from the optional lint rule it
suggests**; M1, M2, M3, M5 and M6 are applied.

### Critical

None found. There is no evidence of an exploitable vulnerability, data-loss path
or broken authorization in the code as it stands. This is a statement about
what was examined (frontend, migrations, policies, functions, headers, deps), not
a penetration test.

### High

**H1. `HealthJournal.tsx` is 1,300 lines in one component.** *(Fixed — see Applied.)*
*What:* journal entries, appointments, the visit summary, printing and the
morning-nudge settings live in one file with one large render tree (next largest
file is 517 lines).
*Why it matters:* every change to any of those five concerns risks the others,
and it is the hardest file for a new developer to enter.
*Where:* `src/features/health/HealthJournal.tsx`; the pure rules already live in
`health/*Math.ts`.
*Change:* split along the seams that already exist — `JournalEntries`,
`Appointments`, `VisitSummary`, `NudgeSettings`, each with the hook that owns its
state, the way `useRecipeReader` does for the recipe page.
*Risk:* behaviour drift during extraction; do it in one concern per commit.
*Verify:* `tsc`, `lint`, focused page check (`Health journal`, `Health visit`),
smoke step, and the printed summary in light and dark (the checker already prints
the emergency cards; add the summary the same way).

**H2. Accessibility evidence stops at desktop width and at automated checks.**
*(Partly fixed — see Applied.)*
*What:* axe runs at 1280 px only (light and dark); phone and tablet widths are
checked for layout, not contrast; there is no automated keyboard or focus test;
no screen-reader pass is recorded.
*Why it matters:* phone-only styles (44 px targets, 16 px fields, single-pane
messages) are exactly where contrast and target-size regressions hide, and the
brief asks for WCAG 2.2 AA evidence rather than an intention.
*Change:* scan axe at phone width too (one extra pass in `check.mjs`; `--dark`
already exists for shots), and add a short keyboard smoke: skip link focuses
`#main`, a dialog traps and restores focus, Escape closes it, tabs respond to
arrow keys.
*Verify:* the extended `check:pages` run itself; a failing palette then shows up
before deploy.

**H3. Tests cover the maths, not the data layer.** *(Partly fixed — see Applied.)*
*What:* 645 tests, but zero in `auth`, `calendar`, `households`, `lists`,
`members`, `notifications`, `dashboard` and `legal`; every `*Api.ts` is untested
because it imports `lib/supabase.ts` at module scope.
*Why it matters:* permission-aware reads and cache keys are where real defects
land (the handoff already records one: `useEvents` calling permissions inside its
own load).
*Change:* follow the pattern that already works (`useMessageEditing.test.ts`
mocks its API module under happy-dom) for the two or three hooks with the most
branching (`useShopping`, `useBudget`, `usePets`), then add one test per new
policy-sensitive loader as a standing rule.
*Verify:* `npm test`; no `.env` dependency (`vitest.config.ts` keeps `envDir`
clean, so this stays CI-safe).

**H4. Security headers end at three, with no Content-Security-Policy.**
*(Fixed Dec 11, 2026 — the header is enforced.)*
*What:* `vercel.json` sets `nosniff`, `X-Frame-Options: DENY` and a referrer
policy; there is no CSP, and no `Permissions-Policy`.
*Why it matters:* a CSP is the last line of defence if any user-supplied text
ever reaches an HTML sink; frame and referrer policy alone do not bound where
scripts may load from.
*Change (needs approval — it changes deployment):* ship `Content-Security-Policy`
in report-only first, collecting violations, then enforce. It must allow
Supabase HTTPS/WSS, the app's own fonts and bundled assets (nothing is fetched
from Google), `blob:` workers (OCR, barcode writer), the inline style variables
`ThemeProvider` writes onto `<html>`, the ad images the browser loads (Flipp's
thumbnails and item cutouts, Kroger's product images), and the keyless APIs the
browser calls directly (TheMealDB, the National Weather Service, iNaturalist,
GBIF).
*Verify:* production build, every page check, sign-in, a receipt OCR read, a
barcode scan, push registration.

*Status, Dec 11, 2026:* the policy is in `vercel.json` as
`Content-Security-Policy-Report-Only`, and the allow-list in it was measured
rather than guessed, with `node tools/csp-probe.mjs`. That script serves the
sample app with the same header on every document and reads the browser's own
`securitypolicyviolation` events across twelve pages. **One violation fired:**
`script-src-elem · inline`, on every page, from the dev server's React refresh
preamble; the production `index.html` has no inline script, so
`script-src 'self'` holds there. Style attributes, fonts, workers and
same-origin calls raised nothing, so `'unsafe-inline'` in `style-src` is the
one concession the app needs.

What that run cannot prove: the external origins (Supabase HTTPS and WSS,
Flipp's thumbnails and cutouts, Kroger's product images, Open Food Facts', the
Weather Service, iNaturalist, GBIF, TheMealDB, Clinical Tables, Wikidata) are
never contacted, because the sample stand-in answers inside the page.

*The real-project pass, same day.* `npm run probe` with `APP_BASE` on the
production preview passed all eight read-only functions (store-directory,
location-lookup, find-deals and its locations action, flipp-flyers,
nutrition-lookup, health-food, health-workouts), each 200 from inside the page,
which is the call path `connect-src` governs. The report-only pass over the
*signed-in* pages did not complete: `node tools/csp-probe.mjs --live` needs a
signed-in saved profile, and the profile had been signed out by then (its
localStorage held no session; Supabase rotates a refresh token on every use, and
the repeated opens most likely burned it). Google refuses an automated sign-in,
so that one step is the owner's. The public pages that could run
(`/sign-in`, `/welcome`, `/privacy`, `/terms`) raised **no violations**, so
fonts, bundled assets and style attributes are clean in the production build
with no inline script.

*Enforced, Dec 11, 2026.* The plan changed once it was measured: a recipe photo
failed to render under report-only because Storage's host was not in `img-src`,
so `https://*.supabase.co` was added, and the same probe across twelve pages
then reported no violations and showed the photo loading at 1600 px. With that,
the header became `Content-Security-Policy` proper. Production was checked after
the deploy: the enforcing header is present, no report-only header remains, and
`img-src` names `*.supabase.co`.

The proxy's page checks cover the signed-in pages, and `npm run probe` covers
the functions' calls, which is the path `connect-src` governs. Still unproven:
message attachments, plant photos and flyer uploads load from the same Storage
host, but the household this was checked against holds none of the three, so
those paths were never seen on screen. The storage host itself is proven: a
signed-in run against production on Dec 11, 2026 (11 pages, then a recipe's own
page) reported no violations, and the recipe photo rendered at 1600 px from it.
There is also still no report collector:
a violation now fails closed rather than being counted.

### Medium

**M1. Local date formatting is hand-rolled in five places beside `lib/dates.ts`.**
*(Applied Dec 6, 2026.)* `calendarUtils.ts`, `choreUtils.ts`, the journal's date
line (now in `health/journal/`, formerly `HealthJournal.tsx`), `budgetApi.ts`
and `homeMath.ts` each built `YYYY-MM-DD` themselves. The values are correct
today (`utcDayKey` is deliberately UTC), but this is precisely the class of bug
the handoff records fixing once already (evening → tomorrow in UTC). Route them
through `lib/dates.ts`.

**M2. Local and CI Node versions differ, and nothing declares one.**
Local v25.8.1, CI `node-version: 24`, no `engines` field. Add `engines` and pin
CI to the same major, or add `.nvmrc`. *(Applied Dec 6, 2026: one exact version
in all three places, and this PC switched to it — see the table below.)*

**M3. CI does not fail on a vulnerable dependency.** `npm audit` is available and
currently clean; adding `npm audit --omit=dev --audit-level=high` to the `app`
job costs seconds and makes the clean state enforceable.

**M4. 257 type assertions, with no stated rule.** *(Rule written Dec 11, 2026 —
now in `CLAUDE.md` under Conventions.)* They are concentrated in the `sql.ts`
helpers and typed-row reads, which is defensible, but "when is `as` allowed" was
tribal knowledge. The rule names the three places a cast belongs; a lint rule to
keep new ones deliberate is still worth considering.

**M5. Duplicated small helpers.** *(Applied Dec 6, 2026.)* `formatTime` was
re-declared per feature
(`PetsBoard`, journal, meds). One `formatTime` in `lib/dates.ts` would remove the
drift risk.

**M6. Colour literals outside the theme.** *(Applied Dec 11, 2026.)* Every colour
value now lives in `tokens.css` (the Deep Forest first-paint palette, and the
`--print-*` values the printed sheets need), and the `#fff` on a primary button
is gone: its contrast comes from the palette's `primaryText`. The only hex left
outside `tokens.css` is `#000` inside the tab bar's mask gradients in
`responsive.css`, where it means "opaque", not "black".

**M7. Dead CSS accumulates between passes.** *(Applied Dec 11, 2026.)* This
session removed `.my-chore*`, `.chore-def*`, `.routine-row` boxes and others.
There was no unused-rule check, and the suggested `stylelint` pass would not
have given one: stylelint lints the rules you have, it cannot know which classes
the app renders. The check is `tools/dead-css.mjs` (`npm run css:dead`), with no
new dependency: every class in every stylesheet, looked for as a whole word in
`src` and `index.html`, with the classes built from a template string reported
apart from the dead ones.

Its first run found 15 names nothing mentions. Eight were genuinely unused and
are gone: `.admin-grid`, `.admin-figure`, `.admin-figure__value`,
`.admin-figure__label`, `.store-summary`, `.store-summary__count`, the bare
`.calendar-actions` container (its `__end` child stays) and the bare
`.routine-manage` grid (its rows stay), along with the `.calendar-actions
.btn--sm` sizing that hung off that container. The other seven were not classes
or not ours: `budget-pill--paid`, `--part` and `--overdue` are built as
`budget-pill--${...}`, Recharts writes its own three at runtime, and `.woff2`
came from inside a `url()`. Both readings are built into the tool now, so the
next run's list is the next batch to delete.

*Verify:* `npm run build` and `npm run lint` clean, then a focused page check
(the admin pages, the pets manager and Our stores, three widths, axe at desktop
and phone width in light and dark): all passed.

A second check came with the styling pass of Dec 12, 2026: `tools/css-audit.mjs`
(`npm run css:audit`) reads the same 45 stylesheets as rules rather than looking
for rendered classes, and reports a selector written in two or more files and a
property given two different values by two files, because there the import
loaded later wins and the other value is dead. Its first run found 11 selectors
in two or more files (outside `responsive.css`, whose job is to restate a
component in a phone, tablet or print block). Seven were removed the same day:
an unreachable `.library-grid` in `chores.css` that `css:dead` could not see
because the garden library renders the same class name; a copy of `.brand` in
`components.css`; and `formAlign.css`, folded into `shoppingKitchen.css`, with
its `--form-control-height` moved to `tokens.css` beside the calendar's cell, the
overview's gap and its column minimum, which had each been declared in a `:root`
block of the stylesheet that happened to spend them. That last move also fixed a
hidden dependency: `petsFeeding.css` and `recipeImport.css` were reading
`--form-control-height` out of a file named for neither.

The two that were left for a decision are settled. `.overview`,
`.overview-main` and `.overview-side` now live only in `householdLayout.css`,
which took the 1.55fr that `dashboard.css` had been winning with, so the page
looks the same and the file that describes the overview owns it. `.routine-list`
belongs to the pets styles; the fitness list is `.fitness-route-list`. The gap
that the fitness sheet used to lend that class by accident is now stated in
`pets.css`, so nothing moved. `npm run css:audit` then reports no selector in two
files and no property with two values.

*Verify, Dec 12, 2026:* the same 12 pages shot before and after (36 images). 32
were byte-identical; the kitchen overview differed only in PNG encoding (0
pixels different, measured); the three pets shots differed by 606 pixels inside
the two extra-feeding time fields, which default to the clock. `tsc`, `lint` and
the production build were clean, and all 114 pages passed at three widths with
no axe problems in light or dark.

**M8. `tools/sample-data/check.mjs` is a 500-line bespoke harness.** It earns its
keep, but the page list is maintained by hand; keep the rule that a new page is
added there in the same commit.

### Low

- 12 inline `style={{}}` — charts, the planting calendar and the taxonomy ladder
  pass computed geometry, which is legitimate; the rest are one-off sizing.
- One `console.*` and one `TODO` in the whole tree.
- `page-heading` (legacy) still appears inside a few nested blocks; it is a
  heading group, not a page title, so it is not a hierarchy bug — rename it when
  those blocks are next touched.

## Roadmap

| Batch | Work | Why now | Verify |
| --- | --- | --- | --- |
| 1 | Phone-width axe pass + keyboard smoke (H2) | Cheapest real increase in accessibility evidence; catches the class of bug the palette tests cannot | `check:pages`, `check:smoke` |
| 2 | `engines`/`.nvmrc`, `npm audit` in CI (M2, M3) | One-line changes that make the current clean state enforced | CI run, `npm ci` |
| 3 | Date helpers consolidated (M1, M5) | Small, mechanical, retires a known bug class | `npm test`, page checks |
| 4 | Three data-layer hook tests (H3) | Locks in the cache-key and permission behaviour the handoff keeps patching | `npm test` |
| 5 | `HealthJournal` split (H1) | Largest maintainability liability; no behaviour change intended | focused page check, smoke, print |
| 6 | ~~CSP in report-only, then enforce (H4)~~ Done Dec 11, 2026 | It needed deployment approval and an observation window | the probe across twelve pages, then production read back after the deploy |

Not recommended: a stylesheet rewrite, a state-management replacement, or a
test-coverage percentage target. None of the three has a measured problem behind
it, and each would cost more than it returns at this size.

## Limits of this audit

- No live penetration test, and the security tests were not re-run in this pass
  (they need the linked CLI project, not available in CI).
- Axe cannot judge reading order, focus behaviour or screen-reader output; those
  remain manual (H2).
- Performance is reported from build output and request counts (213 in the last
  full session), not from field Core Web Vitals, which need production traffic.
- Deno-side functions were type-checked by CI's `deno check`, not executed here.
