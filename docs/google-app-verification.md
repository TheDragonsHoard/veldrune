# Leaving Google's Testing status

Status: **not started.** The owner's decision of Dec 1, 2026 stands — the app
stays in Testing and no money is spent. This is the checklist for the day that
decision changes.

**Dec 12, 2026:** the owner moved the consent screen back to Testing, so the
seven-day expiry below applies again and the weekly reconnect is the settled
state, not a stopgap. Nothing here is scheduled.

## What it changes

In Testing, Google expires every refresh token after **seven days**, which is
why a Host has to press Reconnect weekly. That is now a permanent cost of the
current decision: the connection this household made on Dec 1, 2026 stopped on
Dec 8, 2026, seven days later to the hour, which is what Testing does. Moving
to **In production** ends that expiry. It does not require verification, and it
is free: Google shows an "unverified app" consent screen instead, and the app is
capped at 100 users (the figure Google publishes as of December 2026).

Full verification removes the warning and the cap.

### What the app does about it today

The Calendar tab's Host bar says "Google sign-ins in testing expire about every
seven days. If syncing stops, use Reconnect", and the pull records each failure
in `calendar_sync_runs` (shown on the admin dashboard). What it cannot do yet is
tell a Host that syncing *has* stopped: `my_calendar_status()` returns
`last_synced_at`, but the bar prints only the address and the standing warning.
A staleness line there is the one change this decision makes worth doing.

## Before starting

- [ ] The owned domain, **`veldruneapp.com`**, with Search Console verifying
      it — a public home page and a privacy policy that answer on it. The app
      already has `/welcome`, `/privacy` and `/terms`; what is missing is Search
      Console ownership of the domain, and those pages reachable at
      `veldruneapp.com/…` rather than only on the Vercel preview address.
- [ ] Decide the redirect URI. It is on `supabase.co` now
      (`…supabase.co/functions/v1/google-calendar-callback`). Verification wants
      it on the owned domain, and the way to get there without a paid Supabase
      custom domain is a **Vercel rewrite** to the callback function. Record the
      final URI before touching the console.
- [ ] Confirm the only sensitive scope is `calendar.events`, and that
      `google-calendar-pull` still deletes only what Google reports as deleted
      (see the calendar notes in CLAUDE.md) — reviewers ask what the app does
      with user data and expect the answer to match the code. `calendar.events`
      is a **sensitive** scope, not a **restricted** one: verification asks for
      a justification, but no CASA security assessment is needed, so nothing has
      to be budgeted for one.

## In the Google Cloud console

- [ ] OAuth consent screen: app name, user support email, developer contact,
      logo, and the app's home page, privacy policy and terms URLs on the owned
      domain.
- [ ] Scopes: `openid`, `email` and `calendar.events`, with a written
      justification for the sensitive one — Google asks why creating and editing
      events is needed, and "so a household calendar can sync both ways" is the
      truthful answer. The first two are non-sensitive, and the console usually
      lists them on its own.
- [ ] Authorized redirect URIs: add the final domain URI **and keep the Supabase
      one until the deploy is proved**, then remove it.
- [ ] Authorized JavaScript origins, if any browser origin is used.
- [ ] Demo video (unlisted YouTube is fine) showing the consent screen, the
      connect flow, an event crossing from Veldrune to Google and back, and where
      a person disconnects.
- [ ] Limited Use disclosure: Veldrune stores refresh tokens server-side only,
      sends calendar data to Google for the household's own calendar, and shares
      it with nobody — the privacy page says so in "If you connect Google
      Calendar", naming Google's API Services User Data Policy and its Limited
      Use requirements (added Dec 11, 2026).

## Submitting

- [ ] Request verification, answering the data-use questionnaire honestly:
      calendar data is used only to sync the household's calendar, is not sold,
      is not used for advertising, and is not read by anyone else in the app.
- [ ] Expect a first response in days, not hours; a rejection names the missing
      item, and the usual ones are the privacy page not mentioning Google data,
      or a scope the demo doesn't exercise.

## After approval

- [ ] Move `APP_URL` and the redirect URI to the owned domain, redeploy
      `google-calendar-connect`, `-callback`, `-pull` and `-push`, and re-run
      `npm run probe` and a real connect/pull/push round trip.
- [ ] Only if a **new OAuth client** is created (a new Cloud project, or one
      scoped to the new domain): update `GOOGLE_CLIENT_SECRET` in Supabase secrets
      and the console together. Verifying an app does not rotate it. Never paste
      either into the repo or a chat.
- [ ] Tell Hosts they can reconnect once and stop reconnecting weekly.
- [ ] Update the open item in `CLAUDE.md` and the calendar rows in
      `docs/release-checklist.md`, and delete the "back to Testing" note at the
      top of this file.

## What does not change

- Refresh tokens stay server-side only; the browser never sees one.
- `calendar.events` stays the only sensitive scope.
- Nothing else in the app starts leaving Veldrune. Privacy's "What leaves
  Veldrune" section already covers Google Calendar and needs no new entry
  unless the domain move changes where the callback lives.
