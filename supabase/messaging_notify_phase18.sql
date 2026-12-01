-- =====================================================================
-- Veldrune: notifications for new messages
-- Each new message notifies everyone else who can read the conversation.
-- To keep the bell quiet, there is one unread notification per person per
-- conversation: later messages update it ("3 new messages in ...") and
-- bump it to the top. Opening the conversation marks it read. Your own
-- messages never notify you, and edits don't notify anyone.
-- Run after realtime_pets_phase17.sql, and BEFORE the app that reads
-- notifications.conversation_id is deployed.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Link a notification to its conversation, and count what it covers
-- ---------------------------------------------------------------------
alter table notifications
  add column if not exists conversation_id uuid references conversations(id) on delete cascade;
alter table notifications
  add column if not exists message_count integer not null default 1;

-- At most one unread notification per person per conversation
create unique index if not exists notifications_open_conversation_idx
  on notifications (person_id, conversation_id)
  where read_at is null and conversation_id is not null;

-- ---------------------------------------------------------------------
-- 2. A new message notifies everyone else who can read the conversation
-- ---------------------------------------------------------------------
create or replace function notify_new_message()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  c conversations%rowtype;
  sender_name text;
  place text;
  preview text;
  recipient uuid;
begin
  select * into c from conversations where id = new.conversation_id;
  if c.id is null then
    return new;
  end if;

  select display_name into sender_name from people where id = new.sender_id;
  sender_name := coalesce(sender_name, 'Someone');

  -- A message can be just files; those are saved in the same transaction
  preview := case
    when char_length(new.body) = 0 then 'Sent an attachment'
    when char_length(new.body) > 140 then left(new.body, 139) || '…'
    else new.body
  end;

  place := case c.kind
    when 'household' then 'Household · ' || coalesce((select h.name from households h where h.id = c.household_id), 'Household')
    when 'group' then coalesce(nullif(trim(c.title), ''), 'your group')
    else null
  end;

  for recipient in
    -- Direct and group: the conversation's members
    select cm.person_id
    from conversation_members cm
    where c.kind <> 'household'
      and cm.conversation_id = c.id
      and cm.person_id <> new.sender_id
    union
    -- Household channel: current members of the household
    select m.person_id
    from memberships m
    where c.kind = 'household'
      and m.household_id = c.household_id
      and m.person_id <> new.sender_id
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
  loop
    insert into notifications (person_id, household_id, kind, title, body, conversation_id, message_count)
    values (
      recipient,
      c.household_id,
      'message',
      case when c.kind = 'direct' then 'New message from ' || sender_name
           else sender_name || ' in ' || place end,
      case when c.kind = 'direct' then preview
           else sender_name || ': ' || preview end,
      c.id,
      1
    )
    on conflict (person_id, conversation_id) where read_at is null and conversation_id is not null
    do update set
      message_count = notifications.message_count + 1,
      title = case when c.kind = 'direct'
                   then (notifications.message_count + 1) || ' new messages from ' || sender_name
                   else (notifications.message_count + 1) || ' new messages in ' || place end,
      body = excluded.body,
      created_at = now();
  end loop;

  return new;
end;
$$;

drop trigger if exists messages_notify on messages;
create trigger messages_notify
  after insert on messages
  for each row execute function notify_new_message();

-- ---------------------------------------------------------------------
-- 3. Opening a conversation also clears its notification
-- (Same as messaging_unread_phase12, plus the last statement.)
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

  update notifications
  set read_at = now()
  where person_id = me and conversation_id = cid and read_at is null;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. The bell updates live. Realtime applies notifications_select, so
--    each person only receives their own.
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- Check queries: run these after the migration
-- ---------------------------------------------------------------------

-- 1. New columns exist (expect 2 rows)
-- select column_name from information_schema.columns
-- where table_name = 'notifications' and column_name in ('conversation_id', 'message_count');

-- 2. The trigger is in place (expect 1 row)
-- select tgname from pg_trigger where tgname = 'messages_notify';

-- 3. Notifications are published to Realtime (expect 1 row)
-- select tablename from pg_publication_tables
-- where pubname = 'supabase_realtime' and tablename = 'notifications';
