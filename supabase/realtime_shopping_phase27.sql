-- =====================================================================
-- Veldrune: live shopping list
-- Publishes shopping items and stores to Realtime, so the list updates
-- for everyone when someone adds, checks off, prices or removes an item,
-- or adds or removes a store. Realtime applies each table's existing
-- select policy, so people only receive their own household's changes.
-- Run after shopping_prices_phase22.sql. Safe to run more than once, and
-- works with the app before or after.
-- =====================================================================

do $$
declare
  t text;
begin
  foreach t in array array['shopping_items', 'stores'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- Check query: run after the migration
-- ---------------------------------------------------------------------

-- Both tables are published, alongside the earlier ones
-- select tablename from pg_publication_tables
-- where pubname = 'supabase_realtime' order by tablename;
