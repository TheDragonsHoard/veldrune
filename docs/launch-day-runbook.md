# Veldrune launch-day runbook

Dec 15, 2026. This runbook walks through every open item in
`docs/launch-readiness.md`, in that order. Item numbers below match sections
1–6 of that checklist. Tick each box as it is done and write the date beside
it.

The code is ready. Most steps are dashboard or DNS work, not code. Where a
step needs a migration or a code change, the change is named and must be
tested before launch.

## Before you start

- [ ] Sign in where needed: Vercel, Supabase, Resend, Google Cloud console,
      Google Search Console, Codeberg and the DNS host for `veldruneapp.com`.
- [ ] Run `npx supabase link` once if the CLI is not linked to the production
      project. Check with `npx supabase projects list`.
- [ ] Confirm Node is `26.15.0`: `node -v`.
- [ ] Confirm the sample Chrome profile is signed in for `npm run probe` and
      the browser checks. Do not delete that profile.
- [ ] Never paste secret values into chat, the repo or a migration. Put them
      in the provider dashboard, in `npx supabase secrets set`, or in Vercel's
      environment settings.
- [ ] Choose one launch commit. All release checks in step 5 run on it.

### Production snapshot, Dec 15, 2026 (read-only check)

Checked with `npx supabase secrets list`, `npx supabase functions list` and
`npx supabase migration list --remote` against project `veldrune`:

- Migrations: 147 local and 147 remote, in agreement (last is
  `20261215170000_data_sources_launch_review`).
- Functions: all 19 ACTIVE. `google-calendar-connect` and
  `google-calendar-callback` are from Dec 8, 2026, so they do **not** have the
  new `GOOGLE_REDIRECT_URI` support until step 4.2 redeploys them.
- Secrets already set: `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`,
  `STATE_SECRET`, `APP_URL`, `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
  `PUSH_HOOK_SECRET`, `DEALS_HOOK_SECRET`, `KROGER_CLIENT_ID`,
  `KROGER_CLIENT_SECRET`, `USDA_API_KEY`, `GYMFIT_API_KEY`, `RESEND_API_KEY`,
  `GARDEN_HOOK_SECRET`, `FLIPP_HOOK_SECRET`.
- Secrets from the launch list that are still missing:
  `RESEND_WEBHOOK_SECRET`. Optional `GOOGLE_REDIRECT_URI`,
  `SUPPORT_EMAIL_FROM` and `VAPID_SUBJECT` are not set.
- `KROGER_PRICE_TERMS` is not set, which is the required launch state.
- Vercel variables and DNS/auth settings need the dashboard checks in step 2;
  this snapshot does not cover them.

---

## 1. Licensing and legal decisions (owner)

### 1.1 Privacy, Terms and contact email

- [ ] Confirm `VITE_CONTACT_EMAIL` is set in Vercel (Production) and in the
      local `.env.local` for builds. Check that `/privacy`, `/terms` and
      `/contact` show the expected contact address and the Dec 15, 2026
      Updated date.
- [ ] Read `/privacy` and `/terms` once more on the launch build. The
      "What leaves Veldrune" list must match what the app sends at launch:
      no Kroger prices, no map lookup, up to 60 days for a kept store answer,
      named credits, and Resend for auth mail and support replies.

### 1.2 TheMealDB (recipe library)

Choose one path:

**Path A: buy the supporter key (recommended if you want the library).**

- [ ] Buy the one-off TheMealDB supporter key. Keep it out of the repo.
- [ ] In Vercel, add `VITE_THEMEALDB_KEY` to Production (and Preview if
      wanted), then redeploy. A production build with no key leaves the
      library off automatically.
- [ ] Record approval by a new migration named with
      `npx supabase migration new themealdb_approved`. In that file set the
      `themealdb` row in `data_sources` to `approved = true`,
      `approved_on = current_date`, and add a note naming the supporter key
      and date. Add a check query:
      `select key, approved, approved_on from data_sources where key = 'themealdb';`
- [ ] Apply it:
      `npx supabase db push --remote --dry-run --yes`, then
      `npx supabase db push --remote --yes`.
- [ ] Redeploy the app (Vercel) and check Find recipes: the recipe library
      loads and returns recipes. Check `/admin/sources` shows TheMealDB
      approved.

**Path B: launch without the recipe library.**

- [ ] Confirm `VITE_THEMEALDB_KEY` is unset in Vercel Production. A production
      build without it already hides the Recipe library tab, the Kitchen
      overview row and library suggestions, and makes no TheMealDB calls. To
      be explicit (or to turn it off in every build), add
      `VITE_RECIPE_LIBRARY=off` to Production and redeploy. Do not ship the
      development key `1` in a public build.
- [ ] Check the production site: Find recipes opens on From the web, the
      Kitchen overview has no Recipe library row, What can I make? lists book
      recipes only, and Privacy's "What leaves Veldrune" has no TheMealDB line.
- [ ] Keep the `themealdb` row `approved = false` in `data_sources`.

### 1.3 Flipp (store flyers)

- [ ] Check the email from the Dec 11, 2026 FlyerKit enquiry. The follow-up
      is due about Dec 25, 2026, with `contactus@flipp.com`.
- [ ] If Flipp answers with terms that allow this use: record the terms and
      `approved`/`caching_max_days` in `data_sources` by migration, then
      build the licensed adapter behind `LICENSED_OFFERS_KEY`. Do not launch
      that adapter until it is tested.
- [ ] If there is no permission by launch, choose one:
  - [ ] **Stop the Flipp read and delete the stored rows.** Follow
        `docs/flipp-shutdown.md`. This removes the risk and is the clean
        launch state.
  - [ ] **Keep it knowingly flagged** (the owner's Dec 11, 2026 decision).
        No code change. The `flipp` row stays `approved = false` and
        `caching_max_days = 0`; nothing new is built on it. Record the date
        and decision in `/admin/sources` notes by migration.

### 1.4 Kroger

- [ ] No action if prices stay off. Confirm the Supabase secret
      `KROGER_PRICE_TERMS` is **not** set to `allowed`. Only set it after
      Kroger agrees in writing.
- [ ] Verify later in step 4 (`npm run probe`): `find-deals` status must show
      `kroger: true` and `krogerPrices: false`.
- [ ] The `locations` action stays on: Our stores uses Kroger's branch list
      and stores nothing.

### 1.5 Store locator

- [ ] Launch with no map source: no action. Our stores shows "Store lookups
      are off", Kroger's branch list and Add a store yourself.
- [ ] If you instead add a permitted source before launch: put the provider
      in `supabase/functions/_shared/storeProviders.ts`, add a register
      migration for `data_sources`, deploy `store-directory`, and verify with
      `npm run probe -- --only=store-directory` and the Our stores page.
      Do not restore Overpass without written permission.

### 1.6 GBIF and iNaturalist

- [ ] No action while Veldrune is free and has no ads. If Veldrune becomes
      commercial, remove the non-commercial datasets (`OPEN_LICENSES` and the
      `data_sources` notes) before taking money.

### 1.7 LICENSE

- [ ] Confirm the Codeberg repository is public and reachable, and that the
      Welcome page's source link opens it. AGPL-3.0 needs the source to stay
      available to network users.

---

## 2. Domain, hosting and email

### 2.1 Domain and Search Console

- [ ] In Vercel, add `veldruneapp.com` (and `www.veldruneapp.com` if used) to
      the production project. Follow Vercel's DNS records at the DNS host.
      Wait until Vercel shows the domain valid and HTTPS is issued.
- [ ] Open `https://www.veldruneapp.com/welcome`, `/privacy`, `/terms` and
      `/contact` on the real domain. Confirm no redirect loop and no mixed
      content.
- [ ] In Google Search Console, add the `veldruneapp.com` property and verify
      it by DNS TXT record. Keep the verification record in place.

### 2.2 Resend domain and Supabase Auth SMTP

- [ ] In Resend, add the sending subdomain `mail.veldruneapp.com`. Put its SPF
      and DKIM records at the DNS host. Wait until Resend shows **Verified**.
- [ ] Create a Resend API key with sending access only for that domain. Copy
      it once and keep it out of the repo.
- [ ] In Supabase dashboard > Authentication > Emails > SMTP Settings, enable
      custom SMTP:

      | Field | Value |
      | --- | --- |
      | Sender email | `no-reply@mail.veldruneapp.com` |
      | Sender name | `Veldrune` |
      | Host | `smtp.resend.com` |
      | Port | `465` |
      | Username | `resend` |
      | Password | the `re_…` Resend key |

- [ ] In Authentication > Rate Limits, raise **Emails per hour** above the
      default 30 if you expect many sign-ups.
- [ ] Test on production: sign up at `/sign-up` with an address you can open.
      The page says "Check your email". The message arrives within a minute
      from `Veldrune <no-reply@mail.veldruneapp.com>`. The link lands on `/app`
      signed in. Press **Send the link again** once and confirm the second
      message arrives.
- [ ] If mail fails, check Resend > Logs first, then Supabase > Logs > Auth.

### 2.3 Supabase Auth URL configuration

In Supabase dashboard > Authentication > URL Configuration:

- [ ] Set **Site URL** to `https://www.veldruneapp.com` (use the final domain
      you chose). If the apex is the main host, use that exact host.
- [ ] Add to **Redirect URLs**: `https://www.veldruneapp.com/app` (and the
      apex `/app` if both hosts are kept). Remove temporary preview or
      localhost entries you do not need in production.
- [ ] Confirm **Confirm email** is on at Authentication > Sign In / Providers
      > Email.
- [ ] In Google Cloud console > APIs & Services > Credentials, open the OAuth
      2.0 client. Add the production callback URI. Keep the current Supabase
      URI until the new one is proved working (see step 3).

### 2.4 Resend webhook

- [ ] Deploy `resend-webhook` with `--no-verify-jwt` (step 4 covers all
      functions).
- [ ] Set the Supabase secret `RESEND_WEBHOOK_SECRET` to the signing secret
      Resend shows for the endpoint.
- [ ] In Resend > Webhooks, add
      `https://<project-ref>.supabase.co/functions/v1/resend-webhook` and
      subscribe to email delivery events (delivered, bounced, failed, or the
      events Resend offers for the endpoint).
- [ ] Send a test support reply from `/admin/issues` to an address with
      Email me support replies on, and confirm its delivery status changes in
      the app.

### 2.5 Vercel environment variables

In Vercel > Project > Settings > Environment Variables (Production):

- [ ] `VITE_SUPABASE_URL`
- [ ] `VITE_SUPABASE_ANON_KEY`
- [ ] `VITE_CONTACT_EMAIL`
- [ ] `VITE_THEMEALDB_KEY` if the supporter key was bought
- [ ] Redeploy production after changing variables. Vite reads these at build
      time, so a variable change needs a new build.
- [ ] Check the deployed page source shows the production Supabase URL, not a
      local or staging one.

---

## 3. Google Calendar verification

The consent screen is **In production, unverified** since Dec 12, 2026. This
works for launch below 100 users with an "unverified app" warning. Full
verification is needed only for a wider launch.

### 3.1 If launching under 100 users

- [ ] No action. Keep the unverified warning in mind for the first day.

### 3.2 For a wider launch

- [ ] Confirm the public pages answer on `veldruneapp.com`: home (`/welcome`
      or `/`), `/privacy` and `/terms`.
- [ ] Move the redirect URI off `supabase.co`. The connect and callback
      functions already read `GOOGLE_REDIRECT_URI` when it is set and fall
      back to the Supabase callback otherwise:
  - [ ] Choose the public URI, for example
        `https://www.veldruneapp.com/api/google-calendar-callback`, and set
        the Supabase secret `GOOGLE_REDIRECT_URI` to it.
  - [ ] Add a Vercel rewrite in `vercel.json` from that public path to
        `https://<project-ref>.supabase.co/functions/v1/google-calendar-callback`.
        The rewrite must be placed before the catch-all `/index.html` rewrite.
  - [ ] Redeploy Vercel and the two Google functions
        (`google-calendar-connect`, `google-calendar-callback`).
  - [ ] Add the new URI in Google Cloud console Authorized redirect URIs.
        Keep the old Supabase URI until a connect round trip works.
        (With `GOOGLE_REDIRECT_URI` set, the old URI is no longer requested,
        so keep it only while testing the rollback way: unset the secret and
        redeploy.)
  - [ ] Connect Google Calendar on production, confirm the callback returns
        to Veldrune signed in, and run a pull and push round trip.
  - [ ] Remove the old Supabase URI from Google once the new URI works.
- [ ] Fill the OAuth consent screen: app name **Veldrune**, support email,
      developer contact, logo, and the home/privacy/terms URLs on the owned
      domain.
- [ ] Check the scopes are only `openid`, `email` and `calendar.events`.
      Paste the justification from `docs/google-verification-answers.md`.
- [ ] Record and upload the demo video (unlisted YouTube) using the script in
      `docs/google-verification-answers.md`.
- [ ] Complete the Limited Use disclosure. The Privacy page's "If you connect
      Google Calendar" section already names Google's API Services User Data
      Policy and Limited Use requirements.
- [ ] Submit the verification request. Expect a first reply in days. Fix any
      item a rejection names and resubmit.
- [ ] After approval: update `APP_URL` and `GOOGLE_REDIRECT_URI` if they
      changed, redeploy `google-calendar-connect`, `google-calendar-callback`,
      `google-calendar-pull` and `google-calendar-push`, then run
      `npm run probe` and a real connect/pull/push test.

---

## 4. Supabase production configuration

### 4.1 Secrets

Set these with `npx supabase secrets set NAME=value`, or from a gitignored env
file if your CLI version supports it. Do not commit values or put them in the
repo. Check names with `npx supabase secrets list` (it shows names, not
values).

Required:

- [ ] `GOOGLE_CLIENT_ID`
- [ ] `GOOGLE_CLIENT_SECRET`
- [ ] `STATE_SECRET`
- [ ] `APP_URL` — `https://www.veldruneapp.com`
- [ ] `GOOGLE_REDIRECT_URI` — only if step 3 moved the callback off
      `supabase.co`
- [ ] `VAPID_PUBLIC_KEY`
- [ ] `VAPID_PRIVATE_KEY`
- [ ] `PUSH_HOOK_SECRET`
- [ ] `DEALS_HOOK_SECRET`
- [ ] `KROGER_CLIENT_ID`
- [ ] `KROGER_CLIENT_SECRET`
- [ ] `USDA_API_KEY`
- [ ] `GYMFIT_API_KEY` (1,000 requests a month app-wide)
- [ ] `RESEND_API_KEY`
- [ ] `RESEND_WEBHOOK_SECRET`

Optional, as needed:

- [ ] `SUPPORT_EMAIL_FROM` (defaults to `Veldrune Support <admin@veldruneapp.com>`)
- [ ] `VAPID_SUBJECT` (an https: or mailto: contact)
- [ ] `FLIPP_HOOK_SECRET` — only if Flipp stays on
- [ ] `OWNER_EMAIL`, `RESEND_FROM` — only if Flipp stays on and store
      requests should email you

Must stay unset unless decided:

- [ ] Confirm `KROGER_PRICE_TERMS` is unset (or not `allowed`)
- [ ] Confirm `OFFER_VISION_KEY` and `LICENSED_OFFERS_KEY` are unset
- [ ] If Flipp is shut down: remove `FLIPP_HOOK_SECRET` and `OWNER_EMAIL`
      after the function is deleted

### 4.2 Edge Functions

Deploy all 19 functions. Use `--no-verify-jwt` for the eight that check their
own secret or session.

- [ ] Deploy normally:

      ```
      npx supabase functions deploy offer-sources
      npx supabase functions deploy google-calendar-connect
      npx supabase functions deploy google-calendar-pull
      npx supabase functions deploy google-calendar-push
      npx supabase functions deploy import-recipe
      npx supabase functions deploy delete-account
      npx supabase functions deploy nutrition-lookup
      npx supabase functions deploy location-lookup
      npx supabase functions deploy store-directory
      npx supabase functions deploy health-food
      npx supabase functions deploy health-workouts
      ```

- [ ] Deploy with `--no-verify-jwt`:

      ```
      npx supabase functions deploy google-calendar-callback --no-verify-jwt
      npx supabase functions deploy send-push --no-verify-jwt
      npx supabase functions deploy find-deals --no-verify-jwt
      npx supabase functions deploy garden-check --no-verify-jwt
      npx supabase functions deploy admin-actions --no-verify-jwt
      npx supabase functions deploy resend-webhook --no-verify-jwt
      npx supabase functions deploy support-digest --no-verify-jwt
      npx supabase functions deploy flipp-flyers --no-verify-jwt
      ```

- [ ] If Flipp is shut down, do **not** deploy `flipp-flyers`. Delete it
      instead (see `docs/flipp-shutdown.md`). The production count becomes 18
      functions; update the docs that say 19.
- [ ] In Supabase Dashboard > Edge Functions, confirm every deployed function
      is ACTIVE and the JWT setting matches the list above.
- [ ] Redeploy all four Google functions after any change to shared Google
      code or redirect settings.

### 4.3 VAPID key pair and push

- [ ] Open `src/features/notifications/push.ts`. Confirm its VAPID public key
      equals the `VAPID_PUBLIC_KEY` secret pair. If the pair was replaced,
      update the source, commit, rebuild and redeploy Vercel.
- [ ] On production HTTPS, sign in, open the bell, press **Turn on** for
      notifications, allow permission, and confirm a test notification reaches
      the device.
- [ ] Confirm the service worker is served from the production origin and the
      bell shows no development-only notice.

### 4.4 Platform admins and support

- [ ] Seed the platform admin account(s) in `platform_admins` by SQL
      migration or SQL editor, for example by matching the admin's
      `auth.users` email or user id. Never seed by a public API.
- [ ] Sign in as the admin and open `/admin` and `/admin/sources`. Confirm the
      Admin link appears in the header and the overview loads.
- [ ] Confirm someone watches `/account/reports` and the support digest.
      Check the Issues page's daily and weekly settings, and turn on email
      notices for the admin address if wanted.

### 4.5 Vault and pg_cron

- [ ] In the Supabase SQL editor, list jobs:
      `select jobname, schedule, active from cron.job order by jobname;`
      Confirm the expected jobs are active (deals, garden, budget, medication,
      home, houseplants, weekly digest, health, support, price history,
      retention, store tidy and the others created by migrations).
- [ ] Check recent runs:
      `select jobname, status, start_time from cron.job_run_details order by start_time desc limit 20;`
      Fix any failed job before launch.
- [ ] Confirm Vault entries exist without printing values:
      `select name from vault.secrets order by name;`
      Expected names include the deals, push, garden, support-digest and
      offer purge entries created by migrations.
- [ ] Confirm the deployed functions are live before a scheduled job fires.
      Jobs that call missing functions fail until then.

### 4.6 Backups

- [ ] Decide where the weekly backup runs: keep this PC's Task Scheduler
      "Veldrune weekly backup", or move `tools/backup.cmd` to a machine that
      stays on.
- [ ] Run one backup now: `npm run backup`. Confirm a new
      `veldrune-YYYY-MM-DD.json.gz` file appears in the backup folder, a
      `veldrune-YYYY-MM-DD-files` folder holds the copied photos and
      attachments, and the log has no error. `--no-files` skips the file copy.
- [ ] Read the restore note in `CLAUDE.md`: apply migrations to a fresh
      project, then insert the rows. Keep it with the backup files.

---

## 5. Repository and CI

### 5.1 Codeberg Actions

- [ ] In the Codeberg repository, enable Actions (Settings > Units).
- [ ] Push the launch commit or open a pull request. Confirm
      `.forgejo/workflows/checks.yml` runs types, lint, tests, audit, build
      and the functions' Deno check, and passes.
- [ ] Note that Codeberg's hosted runner caps jobs at 10 minutes. Keep the
      browser checks local before release, or add a self-hosted runner.

### 5.2 Full release checklist on the launch commit

Run these locally in this order. If a migration changed the schema, first run
`npx supabase gen types typescript --remote --schema public > src/lib/database.types.ts`
and redeploy every affected function.

- [ ] `npx tsc -b` — no errors
- [ ] `npm run lint` — zero problems
- [ ] `npm test` — every test passes
- [ ] `npm audit --omit=dev --audit-level=high` — no high or critical advisory
- [ ] `npm run build` — builds clean
- [ ] `deno check --node-modules-dir=none supabase/functions/*/index.ts` —
      all functions check clean (18 if Flipp is removed)
- [ ] `npm run check:pages -- --build` — all pages at three widths, no errors,
      no sideways scroll, no axe problems in light and dark, prints black on
      white. Keep `--extras` too.
- [ ] `npm run check:smoke -- --build` — main paths work, no console errors
- [ ] `node tools/csp-probe.mjs` — no unexpected violations on the sample
      server
- [ ] `APP_BASE=https://www.veldruneapp.com node tools/csp-probe.mjs --live`
      — signed in against production; no violations, photo origin named
- [ ] `npm run test:security` — all rules hold on the linked project. Update
      the recorded count if Flipp's tests were removed.
- [ ] `npm run probe` — read-only functions answer 200 for a real session.
      Check `find-deals` status shows `kroger: true`, `krogerPrices: false`.
- [ ] `npx supabase migration list --remote` — local and remote agree
- [ ] `npx supabase db push --remote --dry-run --yes` — names nothing pending

### 5.3 Deploy and tag

- [ ] Merge the launch commit to `main` and confirm the Vercel production
      deploy succeeds.
- [ ] Re-check the production pages and the env vars in step 2.5.
- [ ] Tag the launch commit in git if the project uses tags.

---

## 6. Deliberately off at launch

- [ ] Confirm the paid flyer reader (`OFFER_VISION_KEY`) and licensed feed
      (`LICENSED_OFFERS_KEY`) are stubs and their secrets are unset.
- [ ] Confirm Kroger prices, weekly ad and stock are off under
      `KROGER_PRICE_TERMS`.
- [ ] Confirm the store lookup has no source and the Our stores page says so.
- [ ] Confirm no paid service was turned on. Free services only: Supabase
      free, Resend free, Vercel, the free public APIs and the supporter key
      only if bought.
- [ ] Confirm `/privacy` and `/admin/sources` describe the same state.

---

## After launch

Check these on the live site in the first hour:

- [ ] A new person signs up, confirms the email and creates a household.
- [ ] A second person is invited and joins.
- [ ] Adding a shopping item works live in both browsers.
- [ ] Google Calendar connects, pushes one event and pulls one change.
- [ ] Phone notifications turn on and a test notification arrives.
- [ ] `/admin` loads for a platform admin; `/account/reports` files a test
      report.
- [ ] The last `cron.job_run_details` rows are successful.
- [ ] A backup file exists and is not empty.

If something fails after deploy, roll back the Vercel deployment to the
previous build. Database migrations are append-only: do not edit an applied
migration; write a new one to undo a change.
