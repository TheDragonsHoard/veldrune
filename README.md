# Veldrune

A household command center for families, roommates and multigenerational homes: a shared calendar, shopping list, pantry, recipe book, meal plan, chores, pets, garden, budget and messages, with roles and permissions for everyone in the home. Each person can have a login, or be managed by someone who does.

It runs in the browser and installs to a phone's home screen, works offline for reading and shopping ticks, and sends phone notifications.

Live at **[veldruneapp.com](https://www.veldruneapp.com)**. Designed, built and tested by [Philip R. McDavid-Hodder](https://thedragonshoard.dev). [Read the case study.](https://thedragonshoard.dev/work/veldrune/)

## Built with

| Part | What |
| --- | --- |
| App | Vite, React 19, TypeScript, React Router, TanStack Query, Radix UI, motion; plain CSS from design tokens (`src/styles/tokens.css`) |
| Backend | Supabase: Postgres with row-level security on every table, Auth (Google sign-in), Realtime, Storage, Edge Functions (Deno), pg_cron and pg_net |
| Free services | Google Calendar API, Kroger Products API, USDA FoodData Central, Open Food Facts and Open Prices, TheMealDB, the National Weather Service, the USDA plant hardiness zone map, Wikidata |
| Hosting | Vercel (the app), Supabase (everything else) |

## Getting started

You need Node 24 and a Supabase project.

```bash
npm ci
cp .env.example .env.local   # then fill in the two values
npm run dev
```

`.env.local` holds the project's public address and anonymous key (Supabase dashboard > Project Settings > API):

```
VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon key>
```

Never commit `.env.local`, and never put a service-role key in the app.

### Without a database

```bash
npm run dev:sample
```

serves the whole app at http://localhost:5199 on sample data, with no sign-in. Changes aren't kept. It's the quickest way to look at a page.

## Scripts

| Command | Does |
| --- | --- |
| `npm run dev` | The app against your Supabase project |
| `npm run dev:sample` | The app on sample data (port 5199) |
| `npm run build` | Type check and production build into `dist/` |
| `npm test` | Unit tests (Vitest), in America/Chicago time, without `.env.local` (as in CI) |
| `npm run lint` | ESLint; kept at zero problems |
| `npm run test:security` | The row-level security tests against the linked Supabase project (`supabase/tests/security_rules.sql`); every change they make is undone |
| `npm run errors` | Veldrune's error log: what broke in people's browsers (`-- --days 30`, `-- --stack`) |
| `npm run backup` | A copy of every row in the database plus the stored files, saved to `OneDrive\Veldrune backups` (see Backups) |
| `npm run check:pages` | Every page at phone, tablet and desktop width in a real browser: content shows, no errors, no sideways scroll, an axe-core accessibility scan in light and dark mode, and a count of database requests. `-- --build` checks the production build, `-- --only=Meds,Rewards` checks just those pages, `-- --shots` saves screenshots. First time: `npx playwright install chromium` |

CI runs the type check, lint, tests, audit, build and `deno check` on the Edge Functions on every push and pull request: `.forgejo/workflows/checks.yml` on Codeberg (whose hosted runners cap jobs at 10 minutes, so the browser checks stay local), and `.github/workflows/checks.yml` on GitHub, which also runs the page checks and smoke test.

## Project layout

```
src/
  components/      shared UI (Button, Card, Tabs, dialogs...), icons, the app shell
  features/        one folder per area: page, components, API module, hooks, and pure maths with tests beside it
  lib/             Supabase client and generated types, data loading, offline cache
  styles/          tokens.css and one stylesheet per area
supabase/
  migrations/      migrations, named by version, applied in order
  tests/           the row-level security tests
  functions/       Edge Functions; _shared/ holds code used by several, some of it also read by the app
tools/
  sample-data/     the sample-data stand-in and the page checker (development only)
```

`CLAUDE.md` is the full handoff: conventions, every feature with the owner's decisions behind it, the migration order and the deployment notes.

## Database changes

Migrations live in `supabase/migrations/`, and the hosted project records which have run.

```bash
npx supabase migration new <name>                 # then write the SQL in the new file
npx supabase db push --remote --dry-run --yes     # see what would run
npx supabase db push --remote --yes               # apply it
npx supabase gen types typescript --remote --schema public > src/lib/database.types.ts
npx tsc -b
npm run test:security
```

Row-level security is the real permission check; the app only hides or shows controls.

## Edge Functions

```bash
npx supabase functions deploy <name>
```

`delete-account` deletes the signed-in person's account (Account page). `google-calendar-callback`, `send-push`, `find-deals` and `garden-check` are deployed with `--no-verify-jwt`; each checks its own secret header or the caller's sign-in instead. The secrets each function needs are listed by name in docs/PROJECT.md. They're set with `npx supabase secrets set` and never written into the repo.

## Backups

`npm run backup` reads every table through the Supabase CLI (read-only; no Docker needed) and saves one `veldrune-YYYY-MM-DD.json.gz` file, keeping the latest 8. It also copies the stored files (photos and attachments in Supabase Storage) into `veldrune-YYYY-MM-DD-files/` beside that file; pass `--no-files` to skip the copy. If Storage cannot be read, the row backup is still saved and the failure is printed. Windows Task Scheduler runs it every Sunday as "Veldrune weekly backup" (`tools/backup.cmd`, logging to `%LOCALAPPDATA%\Veldrune\backup.log`). To set it up on another PC:

```powershell
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c "<repo>\tools\backup.cmd"'
$trigger = New-ScheduledTaskTrigger -Weekly -DaysOfWeek Sunday -At 10am
Register-ScheduledTask -TaskName 'Veldrune weekly backup' -Action $action -Trigger $trigger -Settings (New-ScheduledTaskSettingsSet -StartWhenAvailable)
```

A backup holds rows and the copied stored files, not the schema (that's `supabase/migrations/`). To restore, apply the migrations to a fresh project, insert the rows, then upload each file back into its bucket.

## Deploying

Vercel builds `main` (`npm run build`, output `dist/`); `vercel.json` sends every path to the app. Database migrations must be applied before the app that reads them is deployed.

## License

Veldrune is licensed under the [GNU Affero General Public License v3.0](LICENSE) (AGPL-3.0).
