# Overpass API: asking for the block to be lifted

Status: **not sent.** Two letters are ready below — one to FOSSGIS, one to
OpenStreetMap France. Fill in the placeholders, send each as described, then
record the dates and any replies here.

Dec 11, 2026. The store locator's only free source is OpenStreetMap through
Overpass, and Overpass has closed its door on Veldrune:

- `overpass-api.de` answers **"Your queries are permanently banned from
  overpass-api.de"**.
- `overpass.openstreetmap.fr` answers **"This service is only available to
  white-listed usages"**.

Nothing in the app can change that. Only the owner can write to the operators,
and this file holds both letters.

## Where to send it

`overpass-api.de` is run by **FOSSGIS e.V.**, whose terms of use name
**info@fossgis.de** as the contact
(<https://fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/>). That is
the address for this request.

The French instance has its own letter, and its own address: OpenStreetMap
France takes infrastructure requests as a GitHub issue at
<https://github.com/osm-fr/infrastructure/issues>. Two 2026 requests show the
form to match — `#671` (Tailomi) and `#677` (NavTrail): a title beginning
"Request: white-listing for …", then what the app is, what it queries, its
volume and caching, and how it identifies itself.

Read both before sending, because they were answered differently. `#671` had
its block **released** two days after asking (etienneJr, Nov 24, 2026), and in
the same thread cquest, an OSM-FR member, wrote that the instance "is not meant
to be used in production", that the asking app "does not match our usage
policy" because it took in-app purchases, and pointed at a daily planet file,
Osmium or GeoDesk. `#677` has had no reply. OSM-FR's policy at
<https://openstreetmap.fr/usage> asks for visible attribution, use open to the
public, a non-profit site and app, moderate traffic and a full User-Agent —
Veldrune is free and carries the credit, but its store list sits behind a free
account, which the policy's "no login" line does not like. The second letter
says so rather than letting them find it.

The wiki page and OSM-FR's server table still say the old instance stopped on
29 January 2022, but the chapter's forum shows one being brought back in 2025
(`overpass.vm.openstreetmap.fr`, shared with cartes.app), which is what answers
the whitelist notice now. `#669` shows the same 403 was once a misconfiguration
that blocked everyone.

Send both: they are different operators and different instances, and either one
reaching yes puts the map back. The German instance is still tried first, so a
French listing alone costs one refused request per fresh look until the order
in `storeProviders.ts` is changed (see below).

## Before you send

1. Fill in your name, the address you want replies at, and the app's URL. The
   second letter goes up as a GitHub issue from your own account, so replies
   reach that account and the address on it.
2. Both letters claim the same attribution, so check it is right: the app shows
   "Report a map error" beside "© OpenStreetMap contributors" (the provider's
   `alsoShow` in `supabase/functions/_shared/storeProviders.ts`), which is the
   fixthemap link FOSSGIS's terms spell out and the visible credit OSM-FR's
   policy asks for. It has been live since Dec 11, 2026 (the function was
   redeployed with the provider seam, then with the source blocks), and a
   cached answer carries the credits too, so nothing needs deploying.
3. Check the User-Agent in `storeProviders.ts` still reads
   `Veldrune/1.0 (household app; store picker)`; both letters quote it.
4. **For the FOSSGIS letter only: the contact address must be live.** Their
   terms require the operator's email to be easy to find on the app's website.
   On Dec 11, 2026 it was not: the deployed `/contact` page printed
   `contact.tsx`'s fallback line about the Account page, because
   `VITE_CONTACT_EMAIL` had not reached the production build. It is set in
   Vercel now, and the 17:44 deployment shows it — the page reads
   "Questions or requests: write to ..." with a `mailto:` link. Vite inlines
   the value at build time, so look at the live page once more before sending:
   a deploy without the variable brings the old fallback line back without any
   error.
5. A reply from FOSSGIS arrives by email; OSM-FR answers in the GitHub thread,
   which notifies the account rather than a mailbox, so watch both.

## The email (FOSSGIS)

```text
Subject: Request to lift the block on overpass-api.de — Veldrune, a small household app

Dear FOSSGIS OSM team,

I run Veldrune (https://veldruneapp.com), a small web app that keeps a
household's shopping list, calendar and chores in one place. One part of it,
"Our stores", shows the grocery shops near a household's ZIP so people can
choose the branch they shop at. It uses Overpass for that and nothing else.

On 11 December 2026 our calls to overpass-api.de came back "Your queries are
permanently banned from overpass-api.de", and the French instance answered
that it is "only available to white-listed usages". I understand why: until
that day our function retried the main instance three times per fresh look and
then asked the French instance twice more — up to five requests for one
place — when it should have asked once and been patient. That was our
mistake.

What the app asks now:

- One query per household place: food shops (shop=supermarket, grocery,
  wholesale, department_store, variety_store, greengrocer, health_food,
  butcher, and convenience stores that carry a brand) within the household's
  radius (1 to 100 miles, 25 by default) of one point, "out center tags 400",
  JSON.
- Each answer is kept 30 days in our own database, so a place is asked about
  once a month.
- A person can force at most 15 fresh looks an hour (the limit is per person,
  not per household). There is no daily job and no bulk download.
- One connection at a time, no parallel scripts, the query in the POST body,
  and a User-Agent that names the app: "Veldrune/1.0 (household app; store
  picker)". There is no Referer: the call is made by a Supabase Edge Function,
  not by a browser.
- Each instance is asked once. A refusal rests that source for six hours, and
  we serve the answer we kept instead of asking again. We are not changing our
  address or User-Agent to get round the block.

The app is free — no ads, no subscription, nothing sold — and the store list
is a small part of it, looked at only when a household opens it or changes its
location.

Attribution is shown wherever the data appears: "© OpenStreetMap contributors",
linked to the copyright page, and a "Report a map error" link to
https://www.openstreetmap.org/fixthemap.

Could you lift the block, or tell me the usage level you would accept? I am
happy to add a contact address to every query, to follow any limits you set, or
to move to a self-hosted instance or a Geofabrik extract if you would prefer
that. I am not asking for more than the published terms allow.

Thank you for running the service.

[Your name]
[Your email]
[App URL]
```

## The second letter (OpenStreetMap France)

```text
Title: Request: white-listing for Veldrune, a small household app (store list near a ZIP)

Bonjour,

Since 11 December 2026 our store lookup receives HTTP 403 "This service is
only available to white-listed usages" from overpass.openstreetmap.fr. I would
like to ask whether a small, free app can be on that list — and, if not, what
you would prefer we do instead.

What it is

- Veldrune (https://veldruneapp.com) is a household app: shopping list, calendar
  and chores in one place. Its "Our stores" card shows the grocery shops near a
  household's ZIP so people can choose the branch they shop at.
- Free to use: no ads, no subscription, nothing sold. It is not a mapping
  product, and the store list is one card of it.

What we query

- One around-query per place: named food shops (supermarket, grocery, wholesale,
  department_store, variety_store, greengrocer, health_food, butcher, and
  convenience stores with a brand) within the household's radius (1 to 100
  miles, 25 by default) of one point, "out center tags 400", JSON,
  [timeout:25]. No area or country-wide queries.

Volume and caching

- Every answer is kept 30 days in our own database, so a place is asked about
  once a month.
- A person can force at most 15 fresh looks an hour. No daily job, no bulk
  download, one connection at a time, the query in the POST body.

Identification

- User-Agent: Veldrune/1.0 (household app; store picker). I am happy to add
  &contact= as your wiki suggests, or whatever else you use.
- The calls are made by a Supabase Edge Function, so they come from Supabase's
  shared network rather than a fixed server of ours. Other projects run behind
  the same addresses, which is why I have not asked for an IP to be listed:
  tell me what you would accept and I will follow it.
- One thing may count against us under https://openstreetmap.fr/usage: the
  store list sits behind a free account, because a household's location and
  stores are private, so there is a login. Nothing is paid, and anyone can
  create one.
- Wherever the data appears we show "© OpenStreetMap contributors", linked to
  the copyright page, and a "Report a map error" link to fixthemap.

I understand the instance is not meant for production, that its answers carry
no guarantee, and that a listing can be withdrawn at any time. Our volume is
one look per place per month, so I am asking for a release of the block, not a
promise of service. If you would rather this app did not use your instance at
all, say so and I will stop asking and move to a self-hosted instance, a daily
planet file or GeoDesk, as #669 and #671 suggest.

Merci beaucoup for running the service!

[Your name]
[Your email]
```

## If they say yes

Five things, in this order:

1. **Clear the block.** `store_source_blocks` holds one row per source, with
   `blocked_until` six hours after the refusal. Delete the `osm` row through the
   CLI (`npx supabase db query --remote --yes -f <file>`, which owns the table)
   rather than waiting it out, so the next look asks Overpass again instead of
   serving the kept copy.
2. **Approve the source — when it is actually true.** The register's own rule
   is that an unapproved source must not run: set `data_sources.approved`,
   `approved_on` and a line in `notes` for the `osm` row
   (`data_sources_phase87`). That row covers both instances, so if one operator
   said yes and the other did not, do this after step 5, once the app has
   stopped asking the instance that still refuses it.
3. **Correct the docs.** `docs/data-sources.md`'s verdict table and its
   "Overpass: not usable as it stands" paragraph say the opposite of yes. One
   yes rewrites the verdict to name the instance that answered and keeps the
   other's ban beside it; `docs/release-checklist.md` row 11 can drop its
   `store-directory` caveat once a fresh place answers.
4. **Prove it.** `npm run probe -- --near=<a place never looked up>` must answer
   200 with `cached: false`; a cached answer would prove nothing, and the probe
   prints the reason when a look fails.
5. **Put the listed instance first.** `OVERPASS_ENDPOINTS` in
   `_shared/storeProviders.ts` is the one place the order lives: a French
   listing means moving the French entry first (or dropping the German one),
   so a fresh look does not spend its one request on a source that still
   refuses it. The block row and the register row are keyed by the provider
   (`osm`), so one clear covers both instances.

## If they say no

The app already works without the map: Our stores shows Kroger's own branch
list (from its free API, which stores nothing) and takes a store typed in by
hand, and the Deals tab reads the household's flyers. The remaining ways back
to a map are, in order of cost:

1. **A self-hosted Overpass instance.** Free software, but it needs a server
   with the OSM extract for the area, which is a paid host.
2. **A Geofabrik extract** read directly. Free data, but it needs storage and
   an import step, and it is a bigger job than the locator is worth today.
3. **A licensed store dataset.** Ruled out for now: paid services stay off
   until the app makes its own money (owner, Dec 2, 2026).

## What changed so it does not happen again

`storeProviders.ts` asks each instance once, never retries a refusal, and
`store-directory` records a refusal in `store_source_blocks` and rests that
source for six hours (`store_source_blocks_phase87e`). A resting source serves
the answer it kept, marked `stale`, instead of calling again. The decisions are
recorded in the source register (`source_decisions_phase87f`) and in
`docs/data-sources.md`.
