# The platform admin dashboard

Dec 7, 2026 · `admin_dashboard_phase9` (migration), `admin-actions` (Edge Function)

A place to run the service: accounts, households, support reports and Google Calendar health. It is not a window into
households. Every page shows metadata — counts, dates, status, who did what — and never message bodies, calendar event
contents, recipe notes or a pet's health details. `src/features/admin/AdminHiddenNote.tsx` says so on every page.

## How access works

- `platform_admins(user_id)` lists the accounts that may use `/admin`. It is separate from a household's Host: a Host
  runs one household, a platform admin runs the service, and neither implies the other.
- `is_platform_admin()` is a `security definer` function that answers from that table.
- Adds and removals are deliberate SQL by the owner. Nothing in the app can make someone an admin.
- Every read is a function named `admin_*` that returns nothing for a non-admin, so a non-admin sees an empty page
  rather than an error, and a non-admin gets zero rows rather than a hint about what exists.

## Adding the first admin

There is no way to do this in the app, on purpose: an admin is made by SQL in the Supabase SQL editor.

```sql
-- Use the address you sign in with.
insert into platform_admins (user_id)
select id from auth.users where email = 'you@example.com'
on conflict (user_id) do nothing;

-- Confirm it, and that the server agrees.
select a.user_id, u.email, a.created_at
  from platform_admins a join auth.users u on u.id = a.user_id;
select is_platform_admin();   -- true while signed in as that account
```

If the address isn't in `auth.users` yet, sign up in the app first. To remove an admin, delete the row; the
people's accounts and households are untouched.

## The link

The Admin link appears in the top bar on wide screens and in the phone menu, and only when
`is_platform_admin()` says yes. No household page links to `/admin`, and there is no second copy of the check in
the browser: `/admin`, every `admin_*` function and the `platform_admins` select policy all ask the database.

## What is where

| Page | Route | Reads | Writes |
| --- | --- | --- | --- |
| Overview | `/admin` | `admin_overview()`, `admin_growth`, `admin_feature_use`, `admin_issue_trends`, `admin_data_used`, `admin_database_size` | — |
| Users | `/admin/users` | `admin_users(search, status)` | `admin-actions` (disable, enable, resend sign-up) |
| Households | `/admin/households` | `admin_households`, `admin_household_members`, `admin_household_roles` | `admin_member_remove`, `admin_member_role`, `admin_household_rename`, `admin_household_archive` |
| Issues | `/admin/issues` | `admin_issues`, `admin_issue_events` | `admin_issue_set_status`, `admin_issue_note`, `admin_issue_reply` |
| Integrations | `/admin/integrations` | `admin_calendar()` | `admin_calendar_resync`, `admin_calendar_disconnect` |
| Audit log | `/admin/audit` | `admin_audit(search)` | — (append-only) |

## The overview and its charts

Every chart is an aggregate computed in the database; nothing on the page is a message, an event or a note.
Recharts 3.11.0 draws them, in the lazy `/admin` chunk only, with `--chart-*` and theme tokens so every palette,
light and dark, and every contrast level work.

| Chart | Function | What it counts |
| --- | --- | --- |
| Growth | `admin_growth(days)` | Accounts and households in total, households added per bucket, and people active per bucket |
| What people use | `admin_feature_use(days)` | Records and distinct households per feature, in two charts so each keeps its own scale |
| Support over time | `admin_issue_trends(days)` | Reports per bucket, stacked by status |
| Support by category | `admin_issue_trends(days)` | Reports per category in the window |
| What the database holds | `admin_data_used()`, `admin_database_size()` | Rows per public table and `pg_database_size` |

- The range picker (7, 30, 90 days or all time) lives in `?days=`, and the database buckets by day up to 31 days and
  by week after that (UTC, since this is about the service rather than a household's time zone).
- Each chart has a title, one plain-language sentence, the same numbers as a table (`Show as table`) and an empty
  state. Data-used is always the whole database, whatever the window.
- Weekly active people come from `people.last_active`, which `touch_last_active()` writes at most once a day when a
  signed-in person opens the app (their own row; nothing else).
- Report categories (`issues.category`): `bug`, `account`, `calendar`, `billing`, `data`, `other`. Reports filed
  before the category existed are `other`.
- Storage and egress are measured in Supabase, so the page links to the usage dashboard instead of copying them.

## Errors

`app_errors` holds two kinds of failure, both scrubbed before they are stored:

- **In the app** (`source = 'app'`, kinds `error`, `rejection`, `render`): `report_app_error()`, called by the
  browser's reporter and crash screen. `npm run errors` still reads this log.
- **In an Edge Function** (`source = 'function'`, kind `function`): every function serves through
  `supabase/functions/_shared/serve.ts`, which catches whatever its handler didn't, calls the service-only
  `report_function_error(function, message, stack)` and answers a plain 500. Only the function's name and the
  error's name, message and stack are sent; never the request, its body, a person or a household.

The database strips emails, ids, tokens, query strings and long numbers again, keeps one row per distinct error with
an occurrence count, and refuses new rows past 2,000 or 50 new in an hour. The overview's **Recent errors** card reads
`admin_recent_errors(limit)`, so an admin sees the newest scrubbed errors, where each happened and when.

## The audit log

`admin_audit_log` has a select policy for platform admins and no other policy, and no table grant for insert, update or
delete. The only writers are `admin_log()` (signed-in admins) and `admin_log_service()` (the Edge Function, service
role only). Every admin write calls one of them **before** it acts, and each requires a reason of at least 10
characters, so an action that can't be recorded doesn't happen.

## Google Calendar

`calendar_sync_runs` records one row per pull or push attempt, written by the Google functions with the service role
through `log_calendar_sync()`. The dashboard shows connected or not, `last_synced_at`, the last failure and which
function reported it, and a count for the last 24 hours. Refresh tokens and sync tokens are never selected.

- **Queue a re-sync** can't pull for a household (the pull runs as that household), so it records the request in
  `calendar_resync_requests`, notifies the household's Hosts, and the next successful pull marks it done.
- **Disconnect** removes the household's `calendar_connections` row, as the Host's own disconnect does.

## Support queue

- A person reports from `/account/reports` (the phone menu's "Report a problem"): household, a category, a short
  title, what happened. `report_issue()` keeps them to five open reports. Categories: bug, account, calendar, billing,
  data, other; an unknown one is filed as other, and the queue filters by category.
- Statuses: open, in progress, resolved. Internal notes are for admins only. A reply writes `issue_events` and inserts
  a notification for the reporter (kind `issue_reply`), so it reaches their bell and their phone if they turned that
  on; they never read the internal thread.
- `my_issues()` is what a person sees of their own reports: title, status, dates, household.
- `my_issue_replies()` (phase 15, extended phase 16) is both sides of the conversation on those reports: support's replies with each one's delivery (*Delivered*, *Sent*, *Email failed* or *In the app only*) and the person's own messages. The Report a problem page shows them under each report and offers **Reply**, which writes through `reply_to_my_issue()` (kind `reporter`, reason not needed, only on their own report) and tells any platform admin who also has a household. Internal notes are never returned.
- The person's data download (`export_my_data()`) carries the thread as `support[].messages` and `support[].replies`, each message with `delivery` and `delivery_at`.

## Support desk (support_inbox_phase13, Dec 8, 2026)

- **Email copies.** A reply always reaches the bell. If the person ticked *Email me support replies* in Your profile >
  Notifications (`people.email_notices`, off by default), the app asks `admin-actions` to email the same words. The
  sender is `Veldrune Support <admin@veldruneapp.com>` (`SUPPORT_EMAIL_FROM` can change it to another verified
  address), sent through Resend with `RESEND_API_KEY`. Without the key, or with the choice off, nothing is emailed and
  the reply records `skipped`; a refused send records `failed` with Resend's message. `sent` means Resend accepted it.
  **`delivered`** comes from Resend's signed webhook (see below); until it is configured, a reply stops at **Emailed**.
- **Templates.** `support_templates` holds the five replies (bug acknowledged, fix shipped, need more details,
  calendar reconnect, account locked). They are seeded by the migration, read through `admin_support_templates()` and
  edited through `admin_save_support_template()`; an edit needs a reason and is logged (`support.template.*`). The
  reply box offers them by name.
- **Broadcasts.** `admin_broadcast_audience(household)` counts the people a notice would reach (household members
  with a sign-in, or everyone). `admin_broadcast()` then writes one `notifications` row per person (kind
  `support_broadcast`), records `support_broadcasts`, and logs `support.broadcast`; both need a platform admin, and the
  app shows the count and asks for confirmation before sending. Replies and broadcasts never email everyone: only a
  reply, only to the person who asked for email.
- **Privacy.** Admins see report text, category, household name and the reporter's name and sign-in address; they
  still cannot read messages, events, recipes or health records. The email copy contains only the reply's words.

## Check queries

Run after applying the migration:

```sql
-- 1. The tables exist with RLS on, and the log has no write policy.
select c.relname, c.relrowsecurity as rls, (select count(*) from pg_policies p where p.tablename = c.relname) as policies
  from pg_class c
 where c.relname in ('platform_admins','admin_audit_log','issues','issue_events','calendar_sync_runs','calendar_resync_requests')
 order by 1;
-- expect: every row rls = true; admin_audit_log 1 policy; calendar_sync_runs 0

-- 2. Nobody but a platform admin reads the queue (replace the uuid with a non-admin account).
select count(*) from admin_users(null, null, 50);   -- 0
select count(*) from admin_audit_log;               -- 0

-- 3. The audit log cannot be changed.
select has_table_privilege('authenticated', 'admin_audit_log', 'update');   -- false
select has_table_privilege('authenticated', 'admin_audit_log', 'delete');   -- false

-- 4. A reply reaches the reporter.
select kind, title from notifications where kind = 'issue_reply' order by created_at desc limit 5;

-- 5. The aggregates answer only an admin.
select count(*) from admin_growth(30);        -- 0 unless signed in as an admin
select count(*) from admin_data_used();       -- 0 unless signed in as an admin
select admin_database_size();                 -- null unless signed in as an admin
select has_function_privilege('anon', 'admin_growth(integer)', 'execute');   -- false
```

`npm run test:security` covers all of this with real claims: a Host is not an admin, a Host reads no admin rows and
cannot write the log or the templates and cannot broadcast, a platform admin reads every account, household and
reply template, an admin action needs a real reason and lands in the log, a reply becomes the reporter's notification
and starts with no email delivery, a broadcast counts and reaches everyone with a sign-in, email notices are the
person's own choice, and nobody signed out can run an admin function.

## Account actions (admin_accounts_phase14, Dec 8, 2026)

Every action here needs a platform admin, a reason of 10 characters, and writes `admin_audit_log` first.

- **Password reset.** *Send password reset* on a user emails Supabase's reset link (`admin-actions`' `send_password_reset`, logged `auth.send_password_reset`).
- **Export.** *Export account data* downloads JSON of the account (email, dates, confirmed, last sign-in), the profile, households and roles, counts, email-notice choice and the support reports with their replies. Never messages, events, recipes, notes or health records (`admin_export_user`).
- **Timeline.** Sign-up, confirmation, last sign-in, household joins and leaves, reports and admin actions about the account; no content (`admin_user_timeline`).
- **Two-step delete.** *Delete account…* asks for a reason and the account's email, then a final **Delete permanently**. `admin-actions`' `delete_user` calls `admin_close_account()`, which runs the person's own close rules (`close_my_account_base`, including the only-Host refusal) with their claims, then deletes the sign-in with the service role. A refused close changes nothing.

Household-level actions, under *People and roles* on a household:

- **Invitations.** Pending invitations with who invited whom, **Resend** (the same Supabase invitation email) and **Cancel** (`admin_cancel_invitation`, status revoked, logged).
- **Role permissions.** Pick a role, see its five permissions as checkboxes, and the before/after line (`Before: 2 · After: 3 · Adding manage_calendar`). **Preview and save…** then **Save permission change**; the database validates the keys, writes the log with before and after, and updates the role (`admin_set_role_permissions`).
- **Google Calendar.** *Disconnect Google* removes the household's stored Google connections and event links and tells its Hosts the reconnect steps (`admin_google_disconnect`); nothing else is touched.
- **Reset schedules.** The preview counts the checked shopping items, scheduled and pushed chores, and today's pet care entries; tick what to clear, give a reason, **Preview reset…**, then **Reset selected**. What it removes: checked list items, proposed/scheduled chore assignments and open pushed chores, and today's pet care entries. Pets, routines, lists and history stay (`admin_schedule_preview`, `admin_reset_schedules`).

## Delivery webhook

`resend-webhook` is deployed without JWT verification. Resend signs each request; the function checks `svix-id`, `svix-timestamp` (five minutes' tolerance) and `svix-signature` with `RESEND_WEBHOOK_SECRET` before changing anything. `email.delivered` marks the reply **delivered**; a bounce, complaint or failure marks it **failed**. The reply is found by the `delivery_id` Resend answered when it accepted the mail. Add the endpoint in Resend (Webhooks), subscribe to at least *delivered*, *bounced* and *complained*, and set the secret:

```bash
npx supabase secrets set RESEND_WEBHOOK_SECRET=whsec_...
npx supabase functions deploy resend-webhook --no-verify-jwt
```

Without the secret the function answers 503 and replies stay at **Emailed**. The signature check and the event-to-state mapping live in `_shared/webhookSignature.ts`; `webhookSignature.test.ts` proves them against an HMAC computed independently with `node:crypto` (accepted signature, several signatures, changed body, wrong key, replay older than five minutes, missing headers, and delivered/bounced/opened mapping).

## Deploying

```bash
npx supabase functions deploy admin-actions --no-verify-jwt
```

It checks the caller's own JWT, then `platform_admins`, and only then uses the service role. Its only secret needs are
the ones Supabase provides (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) plus `APP_URL` for the
invitation redirect and password-reset link. Email replies also read `RESEND_API_KEY` (Resend, free tier) and,
optionally, `SUPPORT_EMAIL_FROM`. Until `veldruneapp.com` is verified in Resend, use a sender Resend accepts (for example
`onboarding@resend.dev`) or replies are recorded as failed; when the key is missing they are recorded as skipped.

## Known limits

- The dashboard's pages are in `npm run check:pages` (`Admin overview`, `Admin users`, `Admin households`, `Admin
  households archived`, `Admin issues`, `Admin integrations`, `Admin audit`, and `Report a problem`). The sample
  stand-in answers `is_platform_admin` with `true` and returns metadata rows for every `admin_*` function, so the three
  widths and the axe scan cover them. That is a development convenience only: the real gate is the database's.
- `people` has no disabled flag: disabling a login sets `auth.users.banned_until` through the Auth admin API and
  leaves the household's data alone.
- The audit log is newest first, searchable, filterable by group (Accounts, Support, Households, Calendar) and by a **From/To** date range, and paged 50 at a time with **Load older** (`admin_audit_page(group, search, before, limit, from, to)`, by id).
- An admin export is metadata and the person's own support thread. It is not a full copy of their private content, by
  design; only the person's own *Download my data* gets everything about them, including email notices and replies.
- Schedule reset removes queued or checked rows, not pets, routines or price history. It is confirmed and logged.
- `delivered` appears only after Resend's webhook is configured; until then a reply says **Emailed** once Resend accepts
  it.
