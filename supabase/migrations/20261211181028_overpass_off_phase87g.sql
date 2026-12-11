-- =====================================================================
-- overpass_off_phase87g: Overpass is off, not just refused (Dec 11, 2026).
--
-- overpass-api.de banned Veldrune's queries permanently, and the French
-- instance allows only white-listed usages, which the app's is not. The owner
-- dropped both the same day rather than keep knocking on a door already shut:
-- OVERPASS_ENDPOINTS is empty, store-directory asks no instance and answers
-- reason 'no_source', and only an answer kept in the last 30 days still shows.
-- No whitelist request is planned.
--
-- Kroger's own branch list (its locations endpoint, which stores nothing) and
-- stores added by hand cover the gap. The ways back are an operator saying
-- yes, a self-hosted Overpass on a Geofabrik extract, or a licensed dataset,
-- which is paid and stays off until the app earns.
--
-- This supersedes the Overpass note in source_decisions_phase87f, which still
-- described a whitelist request as the free way back.
-- =====================================================================

update data_sources
   set notes = 'OWNER DECISION, Dec 11, 2026 (overpass_off_phase87g): both public instances were dropped and no whitelist request is planned. overpass-api.de banned the app permanently ("Your queries are permanently banned from overpass-api.de") and overpass.openstreetmap.fr allows only white-listed usages, so OVERPASS_ENDPOINTS is empty, store-directory asks no instance and answers reason ''no_source'', and only an answer kept in the last 30 days still shows. Kroger''s own branch list and stores added by hand cover the gap. Ways back: an operator saying yes, a self-hosted Overpass on a Geofabrik extract, or a licensed dataset (paid, off until the app earns).',
       updated_at = now()
 where key = 'osm';

-- ---------------------------------------------------------------------
-- Checks to run after applying
-- ---------------------------------------------------------------------
--   select key, approved, left(notes, 90) from data_sources where key = 'osm';
--   select char_length(notes) from data_sources where key = 'osm';   -- <= 1000
