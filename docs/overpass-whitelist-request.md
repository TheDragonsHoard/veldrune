# Overpass API: the store map is off

Status: **no request is planned.** Both public Overpass instances refused the
app and the owner removed them on Dec 11, 2026, so the store locator asks no
one. This file keeps the record: what happened, what the app does now, and what
would have to be true to turn the map back on.

Dec 11, 2026. The store locator's only free source is OpenStreetMap through
Overpass, and both public instances closed their door on Veldrune:

- `overpass-api.de` answers **"Your queries are permanently banned from
  overpass-api.de"**.
- `overpass.openstreetmap.fr` answers **"This service is only available to
  white-listed usages"**.

Letters to both operators were drafted in this file and then withdrawn. The
German instance banned the app for good, and a permanent ban is not argued
with; the French instance is documented as not meant for production, lists the
usages it allows, and the app's is not among them. Asking twice when the answer
is already no is also how a ban becomes permanent, so the decision was to stop
rather than to keep knocking.

## What the app does now

- `OVERPASS_ENDPOINTS` in `supabase/functions/_shared/storeProviders.ts` is
  empty on purpose. A look fails at once, and nothing is sent to an Overpass
  instance. The one outside call left on this path is Zippopotam, which names
  the household's own place once when no name is saved for it.
- `store-directory` answers `reason: 'no_source'`. An answer kept from the last
  30 days still comes back marked `cached`; an older one is not passed off as
  today's. So a place looked up in the last 30 days goes on listing the stores
  it found, and the notice appears for every other place: the map is off
  without a household's own list vanishing.
- Our stores says **Store lookups are off** and points at the two routes that
  still work: Kroger's own branch list (from its free API, which stores
  nothing) and **Add a store yourself**.
- A refusal is still rested for six hours in `store_source_blocks`, so the day
  an instance is allowed again nothing has to be rewired.
- The source register's `osm` row says the same thing: `approved = false` with
  no approval date (`overpass_not_approved_phase87h`), so the record and the
  code agree, and the admin page cannot read it as a source in use.

This is live, not planned. `store-directory` version 22 was deployed and
checked on Dec 11, 2026: a signed-in call for a place never looked up
(`-- --only=store-directory --near=83201`) answered 200 in 1.3 s with no map
instance asked, and Our stores showed **Store lookups are off** with Kroger's
branch list beneath it and no console error.

## What would turn it back on

In order of cost:

1. **An operator says yes.** The code side is one line in
   `OVERPASS_ENDPOINTS`; the provider object carries its credit and the
   function needs no change. The record side is a migration: the register's
   `osm` row is `approved = false` since Dec 11, 2026
   (`overpass_not_approved_phase87h`), and the register's own rule is that an
   unapproved source must not run, so the flag goes back on in the same change.
   That operator would have to agree that a free household app asking once a
   month per place is within their terms, and the request has to come from the
   owner, since it is their identity.
2. **A self-hosted Overpass instance.** Free software, but it needs a server
   with the OSM extract for the area, which is a paid host.
3. **A Geofabrik extract** read directly. Free data, but it needs storage and
   an import step, and it is a bigger job than the locator is worth today.
4. **A licensed store dataset.** Ruled out for now: paid services stay off
   until the app makes its own money (owner, Dec 2, 2026).

## The record, if a letter is ever sent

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
public, a non-profit site and app, moderate traffic and a full User-Agent. The
app is free and carries the credit, but its store list sits behind a free
account, which the policy's "no login" line does not like — that is the first
thing to answer in any request.

The wiki page and OSM-FR's server table still say the old instance stopped on
29 January 2022, but the chapter's forum shows one being brought back in 2025
(`overpass.vm.openstreetmap.fr`, shared with cartes.app), which is what answers
the whitelist notice now. `#669` shows the same 403 was once a misconfiguration
that blocked everyone.

FOSSGIS runs `overpass-api.de`, and its terms name **info@fossgis.de** as the
contact (<https://fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/>).
Its requirements are worth knowing even with no letter going: visible
attribution, a link to <https://www.openstreetmap.org/fixthemap>, an operator
email easy to find on the site, a User-Agent naming the app, at most two
downloading connections (one for scripts), no mass downloads, and commercial
use only if it is not a substantial part of the product.

## What changed so it does not happen again

`storeProviders.ts` no longer retries a refusal — it asks an instance once,
and right now it asks none. `store-directory` records a refusal in
`store_source_blocks` and rests that source for six hours
(`store_source_blocks_phase87e`), and a resting source serves the answer it
kept, marked `stale`, instead of calling again. The decisions are recorded in
the source register (`source_decisions_phase87f`, superseded for Overpass by
`overpass_off_phase87g` and `overpass_not_approved_phase87h`) and in
`docs/data-sources.md`.
