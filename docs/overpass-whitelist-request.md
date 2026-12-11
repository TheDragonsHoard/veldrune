# Overpass API: asking OpenStreetMap France to whitelist the store list

Status: **not sent.** One letter is ready below, to OpenStreetMap France. The
German route is closed on purpose: FOSSGIS runs `overpass-api.de`, that server
has banned the app permanently, and no letter is being written to them. Post
the issue described, then record the date and the reply here.

Dec 11, 2026. The store locator's only free source is OpenStreetMap through
Overpass, and Overpass has closed its door on Veldrune:

- `overpass-api.de` answers **"Your queries are permanently banned from
  overpass-api.de"**.
- `overpass.openstreetmap.fr` answers **"This service is only available to
  white-listed usages"**.

The German instance is finished with the app, and the owner decided on Dec 11,
2026 not to write to FOSSGIS about it. A permanent ban is not a queue to wait
in, and continuing to ask is what made it permanent. So the app no longer
touches that server: `OVERPASS_ENDPOINTS` in `_shared/storeProviders.ts` holds
the French instance alone, and a fresh look costs one request instead of two.
What remains is the French instance, whose maintainers publish the usages they
allow.

## Where to send it

OpenStreetMap France takes infrastructure requests as a GitHub issue at
<https://github.com/osm-fr/infrastructure/issues>. Two 2026 requests show the
form to match — `#671` (Tailomi) and `#677` (NavTrail): a title beginning
"Request: white-listing for …", then what the app is, what it queries, its
volume and caching, and how it identifies itself.

Read both before posting, because they were answered differently. `#671` had
its block **released** two days after asking (etienneJr, Nov 24, 2026), and in
the same thread cquest, an OSM-FR member, wrote that the instance "is not meant
to be used in production", that the asking app "does not match our usage
policy" because it took in-app purchases, and pointed at a daily planet file,
Osmium or GeoDesk. `#677` has had no reply. OSM-FR's policy at
<https://openstreetmap.fr/usage> asks for visible attribution, use open to the
public, a non-profit site and app, moderate traffic and a full User-Agent —
Veldrune is free and carries the credit, but its store list sits behind a free
account, which the policy's "no login" line does not like. The letter says so
rather than letting them find it.

The wiki page and OSM-FR's server table still say the old instance stopped on
29 January 2022, but the chapter's forum shows one being brought back in 2025
(`overpass.vm.openstreetmap.fr`, shared with cartes.app), which is what answers
the whitelist notice now. `#669` shows the same 403 was once a misconfiguration
that blocked everyone.

## Before you send

1. Fill in your name and the address you want replies at. The issue goes up
   from your own GitHub account, so replies reach that account and the address
   on it.
2. Check the attribution is right: the app shows "Report a map error" beside
   "© OpenStreetMap contributors" (the provider's `alsoShow` in
   `supabase/functions/_shared/storeProviders.ts`), which is the fixthemap link
   OSM-FR's policy and OpenStreetMap's copyright guidelines ask for. It has
   been live since Dec 11, 2026 (the function was redeployed with the provider
   seam, then with the source blocks), and a cached answer carries the credits
   too, so nothing needs deploying.
3. Check the User-Agent in `storeProviders.ts` still reads
   `Veldrune/1.0 (household app; store picker)`; the letter quotes it.
4. Check the site names an operator address. It is not a condition OSM-FR
   states, but a request from a site nobody can reply to reads as a scraper.
   `/contact` shows one through `VITE_CONTACT_EMAIL`, live since the Dec 11,
   2026 deployment; without the variable the page falls back to the Account
   page and the address is gone.
5. OSM-FR answers in the GitHub thread, which notifies the account rather than
   a mailbox, so watch the issue rather than an inbox.

## The letter (OpenStreetMap France)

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

Four things, in this order:

1. **Clear the block.** `store_source_blocks` holds one row per source, with
   `blocked_until` six hours after the refusal. Delete the `osm` row through the
   CLI (`npx supabase db query --remote --yes -f <file>`, which owns the table)
   rather than waiting it out, so the next look asks Overpass again instead of
   serving the kept copy.
2. **Approve the source.** The register's own rule is that an unapproved source
   must not run: set `data_sources.approved`, `approved_on` and a line in
   `notes` for the `osm` row (`data_sources_phase87`). The row covers the
   provider, and the provider has one instance now, so a listing is the whole
   source — nothing else has to be switched off first.
3. **Correct the docs.** `docs/data-sources.md`'s verdict table and its
   "Overpass: not usable as it stands" paragraph say the opposite of yes;
   `docs/release-checklist.md` row 11 can drop its `store-directory` caveat
   once a fresh place answers.
4. **Prove it.** `npm run probe -- --near=<a place never looked up>` must answer
   200 with `cached: false`; a cached answer would prove nothing, and the probe
   prints the reason when a look fails.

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

`storeProviders.ts` asks its one instance once, never retries a refusal, and
`store-directory` records a refusal in `store_source_blocks` and rests that
source for six hours (`store_source_blocks_phase87e`). A resting source serves
the answer it kept, marked `stale`, instead of calling again. The German
instance was dropped the same day, so no request reaches it at all. The
decisions are recorded in the source register (`source_decisions_phase87f`) and
in `docs/data-sources.md`.
