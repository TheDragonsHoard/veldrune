-- =====================================================================
-- Veldrune: editing sent messages
-- People can edit their own messages. Edits go through edit_message(),
-- which changes only the text and stamps edited_at, so there is still no
-- update policy on messages.
-- Run after messaging_unread_phase12.sql, and BEFORE the app that reads
-- messages.edited_at is deployed.
-- =====================================================================

alter table messages
  add column if not exists edited_at timestamptz;

-- Replace the text of one of your own messages. Returns the updated row.
-- Saving the same text again changes nothing and leaves edited_at alone.
create or replace function edit_message(message_id_input uuid, body_input text)
returns messages
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := current_person_id();
  m messages%rowtype;
  new_body text := trim(coalesce(body_input, ''));
begin
  if me is null then
    raise exception 'Please sign in first.';
  end if;

  select * into m from messages where id = message_id_input;
  if m.id is null or not can_read_conversation(m.conversation_id) then
    raise exception 'That message could not be found.';
  end if;
  if m.sender_id <> me then
    raise exception 'You can only edit your own messages.';
  end if;
  if char_length(new_body) = 0 then
    raise exception 'A message can''t be empty. Delete it instead.';
  end if;
  if char_length(new_body) > 4000 then
    raise exception 'Messages can be up to 4,000 characters.';
  end if;

  if new_body = m.body then
    return m;
  end if;

  update messages
  set body = new_body, edited_at = now()
  where id = m.id
  returning * into m;

  return m;
end;
$$;

-- ---------------------------------------------------------------------
-- Check queries: run these after the migration
-- ---------------------------------------------------------------------

-- 1. The column exists and allows nulls (expect: edited_at, YES)
-- select column_name, is_nullable from information_schema.columns
-- where table_schema = 'public' and table_name = 'messages' and column_name = 'edited_at';

-- 2. The function exists and is security definer (expect: t)
-- select prosecdef from pg_proc where proname = 'edit_message';

-- 3. Still no update policy on messages (expect 0 rows)
-- select policyname from pg_policies where tablename = 'messages' and cmd = 'UPDATE';
