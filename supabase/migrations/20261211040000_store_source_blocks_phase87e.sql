-- =====================================================================
-- store_source_blocks_phase87e: rest a store source that refused us
-- Dec 11, 2026.
--
-- overpass-api.de answered the store locator with "Your queries are
-- permanently banned from overpass-api.de", and the French instance with
-- "This service is only available to white-listed usages". Both were being
-- asked again on every look, three times over on the main one, which is what
-- earns that kind of answer and makes it worse.
--
-- A block is the function's own memory: when a source refuses it (403, a ban,
-- a whitelist notice), it writes the source here for six hours and answers
-- from what it already kept instead of calling again. It is the function's
-- table alone: no policies, no grants to the app, nobody signed in can read or
-- write it.
--
-- This does not make a dead source work. It keeps Veldrune from being the
-- problem while the owner chooses a source that allows this use.
-- =====================================================================

create table if not exists store_source_blocks (
  source text primary key check (source ~ '^[a-z][a-z0-9_]{1,39}$'),
  blocked_until timestamptz not null,
  reason text not null check (char_length(reason) between 1 and 300),
  updated_at timestamptz not null default now()
);

comment on table store_source_blocks is
  'Store sources that asked Veldrune to stop (store_source_blocks_phase87e). Written and read by the '
  'store-directory function alone, six hours at a time, so a refusal is not answered with more requests.';

alter table store_source_blocks enable row level security;
revoke all on store_source_blocks from anon, authenticated;

-- ---------------------------------------------------------------------
-- Checks to run after applying
-- ---------------------------------------------------------------------
--   select relrowsecurity from pg_class where relname = 'store_source_blocks';       -- true
--   select has_table_privilege('authenticated', 'store_source_blocks', 'select');    -- false
--   select count(*) from store_source_blocks;                                        -- 0
