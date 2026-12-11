-- =====================================================================
-- data_sources_terms_phase87c: Flipp's terms, read Dec 11, 2026
--
-- phase87 seeded `flipp` as "Not confirmed in writing", deliberately, so the
-- gap was visible instead of only living in a handoff note. It has now been
-- read, and it does not merely fail to permit what flipp-flyers does: it
-- prohibits it four separate ways.
--
-- The terms are Flipp's Licensed Application End-User License Agreement (last
-- updated June 13, 2023). Its scope is not limited to the phone app, because
-- the agreement defines the term that way:
--
--   "Licensed Application" means this application, affiliated website, and the
--   service performed or provided by this application, that is delivered to
--   You hereunder, together with any Update.
--
-- Section 2.1 grants a licence "for personal and non-commercial use" only.
-- Section 2.2 then lists what the user "may not" do, and four of its clauses
-- are exactly what Veldrune does today:
--
--   * "Republish, post, transmit, distribute or otherwise make available the
--     Application Content on any Internet, Intranet or Extranet site/application"
--     — the Weekly ad tab and the Deals tab display flyer items.
--   * "Incorporate, merge, combine or otherwise include the Application Content
--     in any database, compilation or other storage means" — flipp_flyers and
--     flipp_items are that database.
--   * "Use the Licensed Application in any commercial product or services" —
--     Veldrune is a product, and its plan is to earn from it.
--   * "Download, copy, capture, scrape or otherwise obtain the Application
--     Content not otherwise expressly permitted through the Licensed
--     Application" — flipp-flyers reads Flipp's endpoints directly.
--
-- Section 6.1 adds that on termination "You shall cease all use of the
-- Licensed Application, and destroy all copies, full or partial, of ... any
-- information permissibly downloaded or otherwise properly obtained".
--
-- The legitimate route is FlyerKit, Flipp's own API: it is issued under a
-- partner agreement with an access token, and its documentation describes it
-- for "merchant or publisher applications", with the token used to ensure only
-- the intended merchant's data is filtered through it. That is a conversation
-- with Flipp, not a key to request.
--
-- This migration records all of that. It changes NO code and stops nothing:
-- flipp-flyers, its pg_cron job and the tabs that read it are untouched. What
-- to do about it is the owner's decision, and the row now says so on
-- /admin/sources. caching_max_days is set to 0 because the terms permit no
-- storage at all, so the page reads "Not to be kept" rather than a number.
-- =====================================================================

update data_sources set
  license = 'Flipp Licensed Application End-User License Agreement (last updated June 13, 2023)',
  license_url = 'https://corp.flipp.com/legal/terms_of_use',
  attribution_text = null,
  attribution_url = null,
  -- Nothing may be kept: 2.2 forbids putting the content in any storage at all
  caching_max_days = 0,
  display_rules =
    'Section 2.1 grants a licence for personal and non-commercial use only. Section 2.2 prohibits republishing '
    'or otherwise making the content available on any site or application, including it in any database, '
    'compilation or other storage, using it in a commercial product or service, and downloading, copying, '
    'capturing or scraping it. Flyer thumbnails and item cutouts are Flipp''s own URLs and are not rehosted, '
    'which does not by itself satisfy the rest.',
  leaves_veldrune = 'The household''s ZIP. Nothing about a person.',
  paid = false,
  approved = false,
  approved_on = null,
  notes =
    'READ DEC 11, 2026 — PROHIBITED, APPROVAL WITHHELD. The agreement''s own definition reaches the website, '
    'not just the app ("this application, affiliated website, and the service ..."). Four clauses of 2.2 cover '
    'what Veldrune does: republishing content on a site, including it in a database, use in a commercial '
    'product, and obtaining it by scraping. Veldrune reads Flipp endpoints from flipp-flyers and stores the '
    'results in flipp_flyers and flipp_items, which the Weekly ad and Deals tabs display. The owner''s standing '
    'rule is that no site is read unless its terms confirm it; these terms do the opposite. Nothing was '
    'disabled by this migration. Options: stop flipp-flyers and its job (and destroy the stored rows, per '
    '6.1), ask Flipp for FlyerKit partner access, or keep it and accept the risk knowingly. FlyerKit is the '
    'only route the terms contemplate, and it is issued per merchant under a partner agreement.',
  updated_at = now()
where key = 'flipp';

-- ---------------------------------------------------------------------
-- Checks to run after applying
-- ---------------------------------------------------------------------
--   select key, approved, caching_max_days, license, license_url
--     from data_sources where key = 'flipp';
--     -- approved false, caching_max_days 0, the EULA as the license
--
--   select count(*) filter (where approved) as approved,
--          count(*) filter (where not approved) as not_approved
--     from data_sources;
--     -- 6 approved, 3 not (photon, licensed, kroger_api, flipp was already unapproved)
--
--   -- What the tabs currently hold, for the decision about 6.1:
--   select count(*) as flyers, coalesce(sum((select count(*) from flipp_items i
--                                             where i.flyer_id = f.id)), 0) as items
--     from flipp_flyers f;
--
--   select jobname, schedule from cron.job where jobname = 'find-deals';
