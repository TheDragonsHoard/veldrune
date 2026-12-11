-- =====================================================================
-- overpass_not_approved_phase87h: bring the register's flag in line with
-- the decision (Dec 11, 2026).
--
-- data_sources_phase87 recorded the OSM row as approved on 2026-12-07, when
-- the store locator used it. Both public instances have since refused the app
-- and the owner dropped them (overpass_off_phase87g), so leaving approved
-- true would contradict the register's own rule: an unapproved source must
-- not run, and this one may not run at all. Turning the flag off is the
-- record of that, not a new policy.
--
-- The note overpass_off_phase87g wrote is kept, with the missing flag stated
-- in front of it, so the row reads correctly on /admin/sources.
-- =====================================================================

update data_sources
   set approved = false,
       approved_on = null,
       notes = 'NOT APPROVED, Dec 11, 2026 (overpass_not_approved_phase87h): the owner dropped both public instances, so nothing may ask them. '
               || notes,
       updated_at = now()
 where key = 'osm';

-- ---------------------------------------------------------------------
-- Checks to run after applying
-- ---------------------------------------------------------------------
--   select key, approved, approved_on, char_length(notes) as note_len,
--          left(notes, 90)
--     from data_sources where key = 'osm';    -- approved false, approved_on null, note_len <= 1000
