# Veldrune launch readiness checklist

Dec 15, 2026. The application code is ready to launch: every check in
`docs/release-checklist.md` passes on the current tree (types, lint, 1,004
tests, audit, build, Deno check, 117 pages × three widths with axe, smoke,
432 security checks, signed-in probe, 147 migrations applied). What remains is
external account setup, production configuration and owner decisions.

See also: `docs/launch-day-runbook.md` (these items in order, with commands and
checks), `docs/flipp-shutdown.md` (the Flipp retirement plan) and
`docs/google-verification-answers.md` (home page text, scope justification and
demo video script).

## 1. Licensing and legal decisions (owner)

- [x] **Review Privacy and Terms** (`/privacy`, `/terms`): reviewed Dec 15, 2026;
      "What leaves Veldrune" now says Kroger prices are not fetched, no map service
      is asked today, a kept place answer lasts up to 60 days, credits are named,
      and Resend is used for auth mail as well as support replies. Terms gained a
      Software section naming AGPL-3.0 and the shared Updated date is Dec 15, 2026.
      Confirm `VITE_CONTACT_EMAIL` is set in Vercel and `.env.local` before launch.
- [ ] **TheMealDB**: the free key `1` is development/education only ("you cannot
      publish apps to an appstore unless you are a paid subscriber"). Buy the
      one-off supporter key, set `VITE_THEMEALDB_KEY` in Vercel, and flip the
      `themealdb` row in `data_sources` to approved by migration. Otherwise
      leave the key unset: a production build without it hides the recipe
      library automatically (or set `VITE_RECIPE_LIBRARY=off` to be explicit).
- [ ] **Flipp**: the current read and storage conflict with its EULA
      (`caching_max_days = 0`). The FlyerKit enquiry was sent Dec 11, 2026, with
      a follow-up due about Dec 25. Before launch: get FlyerKit/licence terms
      (`docs/flyerkit-application.md`), or stop the Flipp read and destroy the
      stored rows (`docs/flipp-shutdown.md`).
- [ ] **Kroger**: its price side stays off until Kroger agrees in writing
      (`KROGER_PRICE_TERMS=allowed`, `source_decisions_phase87f`). Deals launch
      on flyers, Open Prices and the household's own prices; Our stores uses the
      `locations` endpoint, which stores nothing.
- [ ] **Store locator**: no map instance is asked (Overpass dropped Dec 11, 2026).
      Our stores shows "Store lookups are off", Kroger's branch list and manual
      entry. Launch like that, or add a permitted source in
      `supabase/functions/_shared/storeProviders.ts` plus a register migration.
- [ ] **GBIF / iNaturalist**: some datasets are CC BY-NC; if Veldrune turns
      commercial, drop the NC ones (`OPEN_LICENSES` and the `data_sources` row).
- [x] **Attribution**: audited Dec 15, 2026 against `data_sources`. Open Food
      Facts (scan review and pantry), Open Prices (Deals), Zippopotam.us/GeoNames
      (Our stores and location panels), TheMealDB (Find recipes, Kitchen overview
      and library suggestions), USDA FoodData Central with Agricultural Research
      Service named (recipe nutrition and food journal), MedlinePlus with U.S.
      National Library of Medicine named (condition lookup), National Weather
      Service (forecast page, Today card, calendar grid and garden frost),
      iNaturalist (photo credits and taxonomy links), GBIF.org (taxonomy links) and
      GymFit (workout rows and suggestion dialog) display their credit where their
      data appears. Flipp remains knowingly unapproved and Kroger prices stay off;
      see `docs/data-sources.md`.
- [x] **LICENSE**: AGPL-3.0 (`LICENSE`), with a visible source repository link
      on the Welcome page and the license noted in README, meeting the
      network-use source offer of AGPL §13. Keep the repository publicly
      available while serving the app.

## 2. Domain, hosting and email

- [ ] Point **veldruneapp.com** at Vercel production and verify it in Search
      Console.
- [ ] **Resend**: verify the sending subdomain (`mail.veldruneapp.com`, SPF and
      DKIM records), then set Supabase Auth custom SMTP (`smtp.resend.com`,
      port 465, user `resend`, sender `no-reply@mail.veldruneapp.com`) and raise
      the emails-per-hour rate limit (`docs/auth-email.md`). Until then, auth
      mail is on Resend's test sender or Supabase's limited built-in mail.
- [ ] **Supabase Auth URL configuration**: Site URL is the production domain,
      redirect allowlist includes the production `/app`, Confirm email is on,
      and the Google provider URI points at the production callback.
- [ ] **Resend webhook**: point the Resend webhook at `resend-webhook` with
      `RESEND_WEBHOOK_SECRET` set.
- [ ] **Vercel environment variables**: `VITE_SUPABASE_URL`,
      `VITE_SUPABASE_ANON_KEY`, `VITE_CONTACT_EMAIL`, and `VITE_THEMEALDB_KEY`
      once the supporter key is bought.

## 3. Google Calendar verification

The consent screen is **In production, unverified** since Dec 12, 2026: no
seven-day token expiry, but an "unverified app" warning and a 100-user cap.
Launching under 100 users needs nothing more. For wider launch
(`docs/google-app-verification.md`):

- [ ] Home, privacy and terms pages reachable on veldruneapp.com.
- [ ] Move the redirect URI off `supabase.co` with a Vercel rewrite to the
      callback function; record the final URI.
- [ ] Consent screen details, `calendar.events` justification, demo video,
      Limited Use disclosure and verification request.
- [ ] After approval: update `APP_URL` and the redirect URI, redeploy the four
      Google functions, and re-run `npm run probe`.

## 4. Supabase production configuration

- [ ] **Secrets set** (`npx supabase secrets set`, never in the repo):
      `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `STATE_SECRET`, `APP_URL`,
      `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `PUSH_HOOK_SECRET`,
      `DEALS_HOOK_SECRET`, `KROGER_CLIENT_ID`, `KROGER_CLIENT_SECRET`,
      `USDA_API_KEY`, `GYMFIT_API_KEY` (1,000 requests/month app-wide),
      `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`; optionally
      `SUPPORT_EMAIL_FROM`, `VAPID_SUBJECT`.
- [ ] **Edge Functions deployed**: all 19, with `--no-verify-jwt` on
      `google-calendar-callback`, `send-push`, `find-deals`, `garden-check`,
      `admin-actions`, `resend-webhook`, `support-digest` and `offer-sources`.
- [ ] **VAPID public key** in `src/features/notifications/push.ts` matches the
      secret pair, and push uses the production HTTPS origin.
- [ ] **Platform admins** seeded in `platform_admins` by SQL, and someone is
      watching the support inbox/digest.
- [ ] **Vault and pg_cron** entries exist on the hosted project (migrations
      create them); confirm scheduled jobs are running.
- [ ] **Backups**: weekly `npm run backup` currently runs from this PC's Task
      Scheduler. It now copies the stored photos and attachments into
      `veldrune-YYYY-MM-DD-files` beside the row backup (use `--no-files` to
      skip). Keep it or move it to a machine that stays on; the restore
      procedure is apply migrations, insert rows, then upload the files back.

## 5. Repository and CI

- [ ] Enable Actions on the Codeberg repository (Settings > Units) so
      `.forgejo/workflows/checks.yml` runs types, lint, tests, audit, build and
      the functions' Deno check on push and pull request.
- [ ] The browser checks (`check:pages` + `check:smoke`, about 20 minutes)
      exceed Codeberg's hosted runner caps (10 minutes at `codeberg-medium`):
      keep running them locally before release, or add a self-hosted Forgejo
      runner / another CI. The GitHub workflow still runs them if mirrored there.
- [ ] Run the full `docs/release-checklist.md` once on the launch commit:
      `npx tsc -b`, `npm run lint`, `npm test`, `npm audit --omit=dev
      --audit-level=high`, `npm run build`, `deno check --node-modules-dir=none`,
      `npm run check:pages -- --build`, `node tools/csp-probe.mjs --live`,
      `npm run check:smoke -- --build`, `npm run test:security`, `npm run probe`,
      `npx supabase migration list --remote`.

## 6. Deliberately off at launch

No action unless the owner chooses otherwise:

- `OFFER_VISION_KEY` (paid flyer reader) and `LICENSED_OFFERS_KEY` (licensed
  store feed) are stubs, off until chosen.
- Kroger prices, weekly ad and stock are off under its terms; flyers, Open
  Prices and own prices cover Deals.
- The OpenStreetMap store lookup has no source; Our stores falls back to
  Kroger's branch list and manual stores.
- Paid services stay off until the app earns (owner rule, Dec 2, 2026).
