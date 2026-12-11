# Asking Flipp for FlyerKit access

Dec 11, 2026. A runbook for the one Flipp route its own terms contemplate:
applying for FlyerKit, their official circular API. This is a business
conversation, not a code change; the app already keeps a place for a licensed
feed (`LICENSED_OFFERS_KEY` in `offer-sources`), so nothing is built until
terms exist.

**Sent Dec 11, 2026** to `contactus@flipp.com`, with a follow-up due about
Dec 25. The `flipp` row's `notes` records it
(`20261211224725_flipp_enquiry_sent.sql`); any reply goes there too.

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

Email **contactus@flipp.com** — the address Flipp itself publishes as the
contact link in its own press releases. Subject: `FlyerKit API access —
multi-retailer consumer app`. Put the whole message below in the body; no web
form on their site can carry it.

The contact form at <https://corp.flipp.com/contact-us/> looks like the front
door and is not usable for this. Its five tabs ask (checked Dec 11, 2026):

- Retailers: name, email, phone, company, number of store locations,
  website, a "Reason for Inquiry" line, and how you heard of Flipp.
- Brands: the same, with role, country and industry in place of the store
  count.
- Media Partners: name, role, email, phone, company, website, pageviews a
  month and country. **No message box at all.**
- Careers and Customer Feedback: each has an "Enter a message" box, and
  neither reaches the partnership team.

So the 250 words have nowhere to go on that page. A media-partner submission
is a lead, not a question: they write back, and the conversation happens by
email.

There is no self-service signup. The FlyerKit docs say a token comes from
"your Flipp account manager" (v3) or "your Flipp technical contact" (v4), and
`contactus@flipp.com` is the published way to reach that person.

## The message

Copy the block below into the email as it is; the first line is the subject.

```text
Subject: FlyerKit API access: multi-retailer consumer app

Hello, could this reach whoever handles FlyerKit and retailer API partnerships? I run Veldrune, a household app for families, roommates and multigenerational homes in the US, and I would like to ask about FlyerKit access and whether our use is one you support.

What Veldrune is. One place to run a household's week: a shared calendar, a shopping list every member can add to, a budget with bills and who paid what, a meal plan built from the household's own recipes, a pantry that knows what is in stock, chores and allowance for the kids, pets, a garden and a private health journal. It is free and has no ads, and it is deliberately small: household by household, not a consumer platform.

What FlyerKit would let us do. A household enters its ZIP once, and the app shows the grocery flyers near that ZIP (sale item, price, validity dates, item image) beside the list it is already writing. One tap puts a sale item on the list. The same data powers a weekly-ad view, "where it is cheapest", and a meal plan that leans on what is on sale. Calls are made from our server, never the browser; answers are cached per ZIP for about a day; only the ZIP leaves the app. We would display Flipp's copyright notice as its /copyright endpoint returns it and link each item back to the publication. We do not resell data or run ads of our own.

Why it is worth your while. A household plans dinner, writes the list and decides where to shop in the same five minutes. Circular content that arrives in that moment does what a flyer on a retailer's own page cannot: it meets the list the family is actually going to buy. That is a trip that happens, a flyer that gets read, and a decision made before anyone leaves the house, with the retailer's name and price on the screen.

Three questions:

1. Does FlyerKit support a multi-retailer consumer app, or is it limited to a retailer's own publications? Our households see every chain near them.
2. If it is available to us, what are the terms and cost for a free app with no revenue yet?
3. Is a token issued per merchant or per account, and what attribution do you require on screen?

Happy to share more, or give a short demo. Thank you.
```

Keep it to that. The pitch is the household and the moment the flyer data
lands in it. It never describes the current `flipp-flyers` read, which is the
thing being replaced: volunteering that invites a conversation about a licence
breach rather than a licence.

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

1. Sent Dec 11, 2026 (the `flipp` row's `notes` records it). A reply is
   recorded there too, by migration rather than a dashboard edit.
2. If nothing comes back in about two weeks, submit the Media Partners tab
   (company Veldrune, its website, pageviews a month) and email again, naming
   the date the form went in: the form records the company, the email carries
   the questions.
3. If Flipp says yes and states terms: set the row to `approved`, write the
   caching allowance into `caching_max_days`, and only then build the
   FlyerKit adapter behind `LICENSED_OFFERS_KEY`.
4. If Flipp says no or does not answer: the owner's remaining choices are
   unchanged — keep the rows knowingly flagged, or stop and destroy them
   (`docs/flipp-flyers.md`).

Nothing in the app changes until there is an answer.
