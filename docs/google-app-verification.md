# Leaving Google's Testing status

Status: **published to In production, Dec 12, 2026, without verification.** The
seven-day expiry no longer applies to tokens issued since then, and
`GOOGLE_TESTING_MODE` in `src/features/calendar/syncStatus.ts` is `false`.
Google shows an "unverified app" consent screen and caps the app at 100 users;
full verification below is still not started.

**Dec 12, 2026:** the owner moved the consent screen back to Testing that
morning, then published it to In production the same day. The code switch was
flipped with it, so the bar no longer warns about a seven-day expiry. The
serial reconnection below is history from the Testing period, kept because
putting the app back into Testing brings it all back.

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

The Calendar tab's Host bar names the last successful sync ("Last synced Dec 8,
3:45 PM.") and, once that is seven days old or more, says syncing has stopped
and asks for Reconnect. The rule is `syncAge()` in
`src/features/calendar/syncStatus.ts`, tested beside it, and the warning is
scanned at three widths in light and dark as the page `Calendar sync stopped`
(`?oldsync=1` in the sample stand-in). The pull records every failure in
`calendar_sync_runs`, shown on the admin dashboard. The bar still cannot say
*why* a sync stopped: an expired token and an unreachable network read the same
until someone presses Reconnect and the message comes back.

## Moving to In production, without verification

This is the free way out of the weekly reconnect, and it is not verification:
Google shows an "unverified app" consent screen and caps the app at 100 users,
but it stops expiring refresh tokens after seven days. Nothing in Veldrune's
database, Edge Functions or secrets changes — the client id, the client secret
and the redirect URI all stay as they are, so there is nothing to redeploy.

- [ ] In the Google Cloud console open APIs & Services > OAuth consent screen
      (labelled **Audience** in the current console) and confirm the scopes are
      still only `openid`, `email` and `calendar.events`. Its **Publishing
      status** sits at the top of that page.
- [ ] Choose **Publish app** and confirm **In production**. The console shows the
      app's public details on the same page; the URLs already recorded
      (`/welcome`, `/privacy`, `/terms`) are what it asks for, and they can stay
      on the Vercel address until the domain moves.
- [ ] Set `GOOGLE_TESTING_MODE = false` in `src/features/calendar/syncStatus.ts`
      and commit (Dec 12, 2026: this is now the only code change). It drops the
      seven-day rule and the Host bar's "sign-ins in testing expire" sentence in
      one move; the three-day silence warning stays, since a production
      connection can still be revoked, and it is tested in both modes. Left as
      it is, the bar would blame Testing for the eighth quiet day.
- [ ] Press Reconnect once as the Host, then confirm an `ok` row in
      `calendar_sync_runs` and that the last sync moves on the admin dashboard.
- [ ] Leave it alone for eight days and confirm a pull still succeeds. That
      sync, not the console's status line, is the proof this was worth doing.
- [ ] Tell Hosts Reconnect is now only for a revoked grant or a changed Google
      password.
- [ ] Update the open item in `CLAUDE.md` (the seven-day note) and the status at
      the top of this file. `docs/release-checklist.md` needs no change: nothing
      about the calls moves.

Publishing back to Testing is the reverse switch, and Google applies the
seven-day expiry to the tokens it issues while the app sits there. A token
already issued is best treated as suspect rather than assumed safe.

## Before starting (verification)

- [ ] The owned domain, **`veldruneapp.com`**, with Search Console verifying
      it — a public home page and a privacy policy that answer on it. The app
      already has `/welcome`, `/privacy` and `/terms`; what is missing is Search
      Console ownership of the domain, and those pages reachable at
      `veldruneapp.com/…` rather than only on the Vercel preview address.
- [ ] Decide the redirect URI. It is on `supabase.co` now
      (`…supabase.co/functions/v1/google-calendar-callback`). Verification wants
      it on the owned domain, and the way to get there without a paid Supabase
      custom domain is a **Vercel rewrite** to the callback function. Record the
      final URI before touching the console. The connect and callback functions
      now read the optional `GOOGLE_REDIRECT_URI` secret when it is set, so the
      move needs that secret, the rewrite and a redeploy of those two functions;
      without the secret they keep using the Supabase callback.
- [ ] Confirm the only sensitive scope is `calendar.events`, and that
      `google-calendar-pull` still deletes only what Google reports as deleted
      (see the calendar notes in docs/PROJECT.md) — reviewers ask what the app does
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
