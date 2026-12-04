-- =====================================================================
-- Veldrune: live Pets board
-- Publishes the pet tables and pushed chores to Realtime, so the Pets
-- board updates when someone logs a task, finishes a pushed chore on the
-- Chores page, or a manager edits routines. Realtime applies each table's
-- existing select policy, so people only receive their own household's
-- changes.
-- Run after messaging_attachments_phase16.sql. Safe to run more than once.
-- =====================================================================

do $$
declare
  t text;
begin
  foreach t in array array['pet_logs', 'one_off_chores', 'pet_routines', 'pets'] loop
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
-- Check queries: run these after the migration
-- ---------------------------------------------------------------------

-- 1. All five tables are published (expect: messages, one_off_chores, pet_logs, pet_routines, pets)
-- select tablename from pg_publication_tables
-- where pubname = 'supabase_realtime' order by tablename;
