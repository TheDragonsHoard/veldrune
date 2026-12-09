# Leaving Google's Testing status

Status: **not started.** The owner's decision of Dec 1, 2026 stands — the app
stays in Testing and no money is spent. This is the checklist for the day that
decision changes.

## What it changes

In Testing, Google expires every refresh token after **seven days**, which is
why a Host has to press Reconnect weekly. Moving to **In production** ends that
expiry. It does not require verification, and it is free: Google shows an
"unverified app" consent screen instead, and the app is capped at 100 users.

Full verification removes the warning and the cap.

## Before starting

- [ ] An owned domain, with **Search Console** verifying it — a public home page
      and a privacy policy that both live on that domain. Veldrune's privacy page
      is `/privacy` today; it needs to answer on the domain Google sees.
- [ ] Decide the redirect URI. It is on `supabase.co` now
      (`…supabase.co/functions/v1/google-calendar-callback`). Verification wants
      it on the owned domain, and the way to get there without a paid Supabase
      custom domain is a **Vercel rewrite** to the callback function. Record the
      final URI before touching the console.
- [ ] Confirm the only sensitive scope is `calendar.events`, and that
      `google-calendar-pull` still deletes only what Google reports as deleted
      (see the calendar notes in CLAUDE.md) — reviewers ask what the app does with
      user data and expect the answer to match the code.

## In the Google Cloud console

- [ ] OAuth consent screen: app name, user support email, developer contact,
      logo, and the app's home page, privacy policy and terms URLs on the owned
      domain.
- [ ] Scopes: `calendar.events` only, with a written justification for each —
      Google asks why creating and editing events is needed, and "so a household
      calendar can sync both ways" is the truthful answer.
- [ ] Authorized redirect URIs: add the final domain URI **and keep the Supabase
      one until the deploy is proved**, then remove it.
- [ ] Authorized JavaScript origins, if any browser origin is used.
- [ ] Demo video (unlisted YouTube is fine) showing the consent screen, the
      connect flow, an event crossing from Veldrune to Google and back, and where
      a person disconnects.
- [ ] Limited Use disclosure: Veldrune stores refresh tokens server-side only,
      sends calendar data to Google for the household's own calendar, and shares
      it with nobody — the privacy page must already say this.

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
- [ ] Update `GOOGLE_CLIENT_SECRET` in Supabase secrets and the console together;
      never paste either into the repo or a chat.
- [ ] Tell Hosts they can reconnect once and stop reconnecting weekly.
- [ ] Update the open item in `CLAUDE.md` and the calendar rows in
      `docs/release-checklist.md`.

## What does not change

- Refresh tokens stay server-side only; the browser never sees one.
- `calendar.events` stays the only sensitive scope.
- Nothing else in the app starts leaving Veldrune. Privacy's "What leaves
  Veldrune" section already covers Google Calendar and needs no new entry
  unless the domain move changes where the callback lives.
