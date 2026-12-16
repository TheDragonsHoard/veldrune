# Google OAuth verification answers

Dec 15, 2026. Draft text for the Google Cloud OAuth consent screen and
verification request. Use it with `docs/google-app-verification.md`. Keep it
true to the app: only `openid`, `email` and `calendar.events` are requested,
refresh tokens stay on the server, data is used only for the household's own
calendar, and nothing is sold or shared.

## 1. Home page text

Google reviews the public home page for the owned domain
`https://www.veldruneapp.com`. The page must say what the app is and how it
uses Google user data. The `/welcome` page now carries a short Google Calendar
section (`Google Calendar, when you want it.`), added Dec 15, 2026. Keep the
links below in the consent screen, and expand that section if Google asks for
more detail.

Suggested home page section:

```
Veldrune is one calm place for everything a household runs on: the shared
calendar, the shopping list, the recipe book and meal plan, chores, pets,
the garden, the budget, and messages. It is for families, roommates and
multigenerational homes. Each person can have their own sign-in, or be
managed without one, and the household's Host sets what each role can see
and do.

Google Calendar is optional. A household's Host can connect one Google
Calendar to the household so events sync both ways:
- Events created in Veldrune for the household are added to the connected
  Google Calendar.
- Events from that Google Calendar appear in Veldrune, and edits or
  deletions made in Google are brought back to Veldrune.
- Veldrune asks only for the calendar.events scope. It does not read your
  contacts, email or other Google data.
- The Google refresh token is stored on Veldrune's server, never in the
  browser. Veldrune uses Google Calendar data only to run the household's
  own calendar. It does not sell it, use it for advertising, or share it
  with anyone else.
- Any household Host can disconnect the calendar at any time. Disconnecting
  removes Veldrune's access to that Google Calendar.

Veldrune is free to use, has no ads, and has no tracking across other sites.
Read the Privacy Policy (https://www.veldruneapp.com/privacy) and the Terms
of Service (https://www.veldruneapp.com/terms).
```

Also make sure these links are public and reachable without signing in:

- Home page: `https://www.veldruneapp.com/welcome`
- Privacy policy: `https://www.veldruneapp.com/privacy`
- Terms of service: `https://www.veldruneapp.com/terms`
- Contact: `https://www.veldruneapp.com/contact` (or the support email shown
  in the consent screen)

The Privacy page must keep its "If you connect Google Calendar" section,
which names Google's API Services User Data Policy and Limited Use
requirements. If the domain or paths change, update the consent screen and
this document together.

## 2. `calendar.events` scope justification

### Short version for the consent screen

```
Veldrune is a household app with an optional shared calendar. The
calendar.events scope lets a household sync its own calendar both ways with
Google Calendar: events created in Veldrune are added to the household's
Google Calendar, and events from that Google Calendar appear in Veldrune,
including edits and deletions. Veldrune does not read Gmail, Contacts or
other Google data. Calendar data is used only to run the household's own
calendar, is not sold or used for advertising, and is not shared with other
users or third parties. Refresh tokens stay on the server. A household Host
can disconnect at any time from the Calendar tab.
```

### Longer version, if the form asks for details

```
Veldrune is a free household command center for families, roommates and
multigenerational homes. Its Calendar tab shows household events beside
meals and a weather forecast. Connecting Google Calendar is optional and
starts only when a household Host chooses Connect Google Calendar.

The calendar.events scope is the smallest scope that supports the feature:
- Read events from the connected Google Calendar so they appear in
  Veldrune.
- Create household events in that Google Calendar when someone saves a
  household event in Veldrune.
- Remove the linked event when it is deleted in Google, and bring edits made
  in Google back to Veldrune. Veldrune does not otherwise edit existing
  events in Google.

Veldrune does not request calendar.readonly because it needs to write
household events to Google. It does not request calendar or other broader
scopes. It does not access Gmail, Contacts, Drive, profile data beyond
sign-in email, or other Google services.

Data use: Google Calendar event data is used only to display and sync the
household's own calendar inside Veldrune. It is stored in the household's
Veldrune calendar and is not used for advertising, sold, or shared with
third parties. The OAuth refresh token is stored server-side only and is
never sent to the browser. Only the household's active members can see the
household calendar, as set by the household's roles. A Host can disconnect
the calendar on the Calendar tab, which removes Veldrune's access and
deletes the stored connection. Veldrune's Privacy Policy describes this at
https://www.veldruneapp.com/privacy.

The consent screen requests only openid, email and calendar.events. A demo
video of the connect, sync and disconnect flow is included with this
request.
```

Fill the demo video URL in the form when the upload is ready. If a test
account is requested, give a demo household login that contains no real
family data; never give a real household or personal Google account.

## 3. Demo video script

Target length: 2 to 3 minutes. Upload it to YouTube as **Unlisted**. Use a
clean browser window at 1280×720 or larger, a demo household with no real
personal data, and a demo Google account you are allowed to show. Speak
clearly and show the browser address bar so reviewers can see
`veldruneapp.com`.

Record in this order:

### 0:00–0:15 — What Veldrune is

**Screen:** public home page at `https://www.veldruneapp.com/welcome`, then
sign in to the demo household.

**Voice:** "This is Veldrune, a free household app for families, roommates
and multigenerational homes. It brings the household's calendar, shopping
list, meals, chores, budget and messages into one place. Today I will show
the optional two-way Google Calendar sync and the calendar.events scope it
uses."

### 0:15–0:35 — Open the Calendar tab

**Screen:** open the household, open the **Calendar** tab. Show the month
grid and the household events. Point out the Host's Google Calendar bar.

**Voice:** "The Calendar tab shows household events, meals and weather.
Google Calendar is optional. Only a household Host can connect it, and only
when they choose to."

### 0:35–1:00 — Consent screen

**Screen:** press **Connect Google Calendar**. The Google consent screen
appears. Show the app name Veldrune, the scopes requested (`openid`, `email`
and `calendar.events` — if only calendar.events is listed visibly, point
that out), and the signed-in Google account. Continue and approve. The app
returns to Veldrune and shows **Google Calendar connected. Its events will
appear shortly.** Open the Google account's third-party connections page
and show Veldrune listed, if time allows.

**Voice:** "The Host presses Connect Google Calendar. Google shows exactly
what Veldrune asks for: sign-in, email and calendar.events. Veldrune does
not ask for Gmail, Contacts or other data. After I approve, Google returns
to Veldrune and the calendar is connected. The refresh token stays on
Veldrune's server and is never sent to the browser."

### 1:00–1:25 — Veldrune event appears in Google Calendar

**Screen:** Calendar tab. Add a household event, for example "Family
dinner", set a day and time, save. Show the message **Event saved and added
to Google Calendar.** Switch to a second tab with calendar.google.com and
show the same event on the same day.

**Voice:** "Now I add a household event in Veldrune. Because the household
calendar is connected, Veldrune writes that event to the household's Google
Calendar. Here it is in Google Calendar, with the same title and time."

### 1:25–1:50 — A Google change comes back to Veldrune

**Screen:** in Google Calendar, edit the event title and time (for example
to "Family dinner at 7"). Return to the Veldrune Calendar tab (reload or
open the tab so the sync runs). Show the updated title and time in
Veldrune. Then delete the event in Google Calendar, return to Veldrune and
show it is removed after the sync.

**Voice:** "Edits made in Google Calendar come back to Veldrune. I change the
time in Google, return to Veldrune, and the event is updated. When an event
is deleted in Google, the next sync removes the matching event in Veldrune.
Veldrune only acts on events Google reports as deleted and on linked events
it is allowed to sync."

### 1:50–2:15 — Privacy and Limited Use

**Screen:** open `https://www.veldruneapp.com/privacy` and scroll to "If you
connect Google Calendar". Highlight the sentences about server-side refresh
tokens, no advertising or selling, and disconnecting. Optionally show
`/admin/sources` or the account page.

**Voice:** "The Privacy Policy explains what Veldrune does with Google data.
Calendar data is used only for the household's own calendar. It is not sold,
not used for ads and not shared with anyone else. Refresh tokens are kept on
the server."

### 2:15–2:35 — Disconnect

**Screen:** return to the Calendar tab. Press **Disconnect** on the Google
Calendar bar. The confirmation says **Disconnect this calendar? Its events
will be removed from the household calendar.** Confirm. Show the bar back
at **Connect Google Calendar**. Optional: reopen the Google account's
third-party connections page and show Veldrune is removed.

**Voice:** "A Host can disconnect at any time. I press Disconnect and
confirm. Veldrune ends its connection to the Google Calendar, its events
are removed from the household calendar as the confirmation says, and
Google access ends."

### 2:35–2:45 — Close

**Screen:** Veldrune home or Welcome page, with the URL visible.

**Voice:** "That is Veldrune's Google Calendar sync: one optional household
calendar, the calendar.events scope, two-way sync, and a disconnect that
removes access. Thank you."

## Recording and upload checklist

- [ ] Use a real demo Google account, not a personal or customer account.
- [ ] Show no real names, emails, addresses or secret values. Use the demo
      household.
- [ ] Show the consent screen clearly enough to read the app name and scope.
- [ ] Show at least one write to Google and one change coming back.
- [ ] Show the Disconnect step and the confirmation.
- [ ] Show the production domain `veldruneapp.com` in the address bar.
- [ ] Upload to YouTube as Unlisted. Do not make it private: reviewers
      cannot open a private video.
- [ ] Put the video URL and a short description of each timestamp in the
      verification request.
