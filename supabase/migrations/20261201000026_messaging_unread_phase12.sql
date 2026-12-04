-- =====================================================================
-- Veldrune: unread message counts
-- Read positions were kept on conversation_members, but household
-- channels have no member rows (access comes from household membership),
-- and the app never recorded reads. This adds one read position per
-- person per conversation, for every kind of conversation.
-- Run after lists_phase11.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Read positions
-- ---------------------------------------------------------------------
create table if not exists conversation_reads (
  conversation_id  uuid not null references conversations(id) on delete cascade,
  person_id        uuid not null references people(id) on delete cascade,
  last_read_at     timestamptz not null default now(),
  primary key (conversation_id, person_id)
);

-- Your own read positions only. Writes go through mark_conversation_read().
alter table conversation_reads enable row level security;
drop policy if exists conversation_reads_select on conversation_reads;
create policy conversation_reads_select on conversation_reads for select
  using (person_id = current_person_id());

-- Carry over the positions direct and group members already had
insert into conversation_reads (conversation_id, person_id, last_read_at)
select cm.conversation_id, cm.person_id, cm.last_read_at
from conversation_members cm
on conflict (conversation_id, person_id) do nothing;

-- ---------------------------------------------------------------------
-- 2. Mark a conversation read (same signature as before)
-- ---------------------------------------------------------------------
create or replace function mark_conversation_read(cid uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := current_person_id();
begin
  if me is null or not can_read_conversation(cid) then
    return;
  end if;

  insert into conversation_reads (conversation_id, person_id, last_read_at)
  values (cid, me, now())
  on conflict (conversation_id, person_id) do update set last_read_at = excluded.last_read_at;

  -- Keep the older column in step for direct and group conversations
  update conversation_members
  set last_read_at = now()
  where conversation_id = cid and person_id = me;
end;
$$;

-- ---------------------------------------------------------------------
-- 3. Unread counts for the signed-in user
-- Messages from other people sent after your read position. A
-- conversation you've never opened counts everything others have sent.
-- Conversations with nothing unread are left out.
-- ---------------------------------------------------------------------
create or replace function my_unread_counts()
returns table (conversation_id uuid, unread integer)
language sql stable security definer set search_path = public
as $$
  select m.conversation_id, count(*)::integer
  from messages m
  left join conversation_reads r
    on r.conversation_id = m.conversation_id
   and r.person_id = current_person_id()
  where m.sender_id <> current_person_id()
    and m.created_at > coalesce(r.last_read_at, '-infinity'::timestamptz)
    and can_read_conversation(m.conversation_id)
  group by m.conversation_id
$$;

-- ---------------------------------------------------------------------
-- Check queries: run these after the migration
-- ---------------------------------------------------------------------

-- 1. The table exists with RLS on (expect: t, t)
-- select to_regclass('public.conversation_reads') is not null as table_exists,
--        relrowsecurity from pg_class where relname = 'conversation_reads';

-- 2. Both functions exist and are security definer (expect 2 rows, t)
-- select proname, prosecdef from pg_proc
-- where proname in ('mark_conversation_read', 'my_unread_counts');

-- 3. Read positions carried over (expect equal counts)
-- select (select count(*) from conversation_members) as members,
--        (select count(*) from conversation_reads) as reads;
