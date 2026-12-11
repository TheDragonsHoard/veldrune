# Asking Flipp for FlyerKit access

Dec 11, 2026. A runbook for the one Flipp route its own terms contemplate:
applying for FlyerKit, their official circular API. This is a business
conversation, not a code change; the app already keeps a place for a licensed
feed (`LICENSED_OFFERS_KEY` in `offer-sources`), so nothing is built until
terms exist.

## Read this first: what FlyerKit is for

FlyerKit is Flipp's API for **retailers and publishers** embedding a circular
in their own properties. Its documentation says it "gives retailers like
yourself access to the structured data that powers the Flipp circular
platform", and v3 said an access token exists "to ensure that only the
intended merchant's data is filtered through the API".

That is not quite what Veldrune does. Veldrune shows a household *every*
grocery chain's flyer near its ZIP, across chains it does not own. So the
first question to Flipp is not "may we have a token" but **"does FlyerKit
serve a multi-retailer consumer app, or only a retailer's own
publications?"** If the answer is the latter, FlyerKit is not a route, and the
remaining options are stopping the Flipp read and destroying the stored rows,
or a bespoke data licence.

Ask before writing any code.

## Where to send it

The contact form at <https://corp.flipp.com/contact-us/> has an inquiry
selector: Retailers, Brands, **Media Partners**, Careers, Customer Feedback.
Choose **Media Partners** — the closest match for an app that displays
content — and say in the first line that this is a FlyerKit API access
question, so it reaches the right team rather than customer support.

Flipp has no self-service signup and publishes no partner email; the token
comes from "your Flipp technical contact", which means the form is the way in.

## The message

> Hello — I run Veldrune, a small household app that keeps a family's
> shopping list, budget and weekly deals in one place, in the US. I'd like
> to ask about FlyerKit API access and whether our use is one you support.
>
> What we would do with it: a household enters its ZIP once, and the app
> shows the grocery flyers near that ZIP — sale item, price, validity
> dates, item image — beside the household's own shopping list, so people
> can see what is on sale before they shop. Calls are made from our
> server, never the browser; answers are cached per ZIP for about a day;
> only the ZIP leaves the app. We would display Flipp's copyright notice as
> its `/copyright` endpoint returns it, and link each item back to the
> publication. We do not resell data or run ads of our own.
>
> Three questions:
> 1. Does FlyerKit support a multi-retailer consumer app, or is it limited
>    to a retailer's own publications? Our households see every chain near
>    them.
> 2. If it is available to us, what are the terms and cost for a free app
>    with no revenue yet?
> 3. Is a token issued per merchant or per account, and what attribution
>    do you require on screen?
>
> Happy to share more about the app or a demo. Thank you.

Keep it to that. Do not describe the current `flipp-flyers` read: it is the
thing being replaced, and volunteering it invites a conversation about a
licence breach rather than a licence.

## What to have ready

- The app's public pages: `https://www.veldruneapp.com`, `/privacy`,
  `/terms`.
- The honest scale: a household app, not a consumer platform. Volume is
  small, which is an argument for a low or no cost.
- What leaves the app today: the ZIP only (see `docs/data-sources.md`).
- Where the terms land if Flipp says yes: `data_sources`, the `flipp` row,
  with `approved`, `caching_max_days` and the licence terms as Flipp states
  them.

## What happens next

1. Send the form. Record the date and any reply in the `flipp` row's
   `notes`.
2. If Flipp says yes and states terms: set the row to `approved`, write the
   caching allowance into `caching_max_days`, and only then build the
   FlyerKit adapter behind `LICENSED_OFFERS_KEY`.
3. If Flipp says no or does not answer: the owner's remaining choices are
   unchanged — keep the rows knowingly flagged, or stop and destroy them
   (`docs/flipp-flyers.md`).

Nothing in the app changes until there is an answer.
