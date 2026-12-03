-- =====================================================================
-- Veldrune: reactions, replies, pins, shared cards, search and read receipts
-- Run after messaging_attachments_phase16.sql and messaging_notify_phase18.sql,
-- and BEFORE the app that reads messages.reply_to_id is deployed.
--
-- Owner, Dec 3, 2026:
--   * React to a message with one of a fixed set of emoji, and reply to a
--     particular message (the reply shows the message it answers).
--   * Search every conversation you can read.
--   * Read receipts: everyone in a conversation sees how far the others have
--     read (conversation_reads becomes readable to the conversation and is
--     published to Realtime). Typing uses Realtime broadcast and isn't stored.
--   * Pin messages to the top of a conversation (anyone in it), and share a
--     recipe, list or calendar event as a card that opens it.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Replies, pins and shared cards live on the message
-- ---------------------------------------------------------------------
alter table messages add column if not exists reply_to_id uuid references messages(id) on delete set null;
alter table messages add column if not exists pinned_at timestamptz;
alter table messages add column if not exists pinned_by uuid references people(id) on delete set null;
-- A shared item: what it is, and its title and detail as they were when shared
alter table messages add column if not exists shared_kind text check (shared_kind in ('recipe', 'list', 'event'));
alter table messages add column if not exists shared_id uuid;
alter table messages add column if not exists shared_household_id uuid references households(id) on delete set null;
alter table messages add column if not exists shared_title text;
alter table messages add column if not exists shared_detail text;
-- Who reacted with what, kept by toggle_reaction(): {"👍": [person ids]}
alter table messages add column if not exists reactions jsonb not null default '{}'::jsonb;

create index if not exists messages_pinned_idx on messages (conversation_id) where pinned_at is not null;

-- ---------------------------------------------------------------------
-- 2. Reactions: one row per person per emoji per message
-- ---------------------------------------------------------------------
create table if not exists message_reactions (
  message_id       uuid not null references messages(id) on delete cascade,
  conversation_id  uuid not null references conversations(id) on delete cascade,
  person_id        uuid not null references people(id) on delete cascade,
  emoji            text not null check (emoji in ('👍', '❤️', '😂', '😮', '😢', '🙏', '🎉')),
  created_at       timestamptz not null default now(),
  primary key (message_id, person_id, emoji)
);
create index if not exists message_reactions_conversation_idx on message_reactions (conversation_id);

alter table message_reactions enable row level security;
drop policy if exists message_reactions_select on message_reactions;
create policy message_reactions_select on message_reactions for select
  using (can_read_conversation(conversation_id));

-- Adds the reaction, or takes it away if you'd already given it. Returns true when added.
create or replace function toggle_reaction(message_id_input uuid, emoji_input text)
returns boolean
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := current_person_id();
  m messages%rowtype;
  added boolean;
begin
  if me is null then
    raise exception 'Please sign in first.';
  end if;
  select * into m from messages where id = message_id_input;
  if m.id is null or not can_read_conversation(m.conversation_id) then
    raise exception 'That message could not be found.';
  end if;
  delete from message_reactions where message_id = m.id and person_id = me and emoji = emoji_input;
  added := not found;
  if added then
    insert into message_reactions (message_id, conversation_id, person_id, emoji)
    values (m.id, m.conversation_id, me, emoji_input);
  end if;
  -- The summary on the message is what the app shows and what Realtime sends
  update messages
  set reactions = coalesce((
    select jsonb_object_agg(emoji, people)
    from (
      select emoji, jsonb_agg(person_id order by created_at) as people
      from message_reactions where message_id = m.id
      group by emoji
    ) x
  ), '{}'::jsonb)
  where id = m.id;
  return added;
end;
$$;

grant execute on function toggle_reaction(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Pins: anyone in the conversation can pin or unpin
-- ---------------------------------------------------------------------
create or replace function set_message_pinned(message_id_input uuid, pinned_input boolean)
returns messages
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := current_person_id();
  m messages%rowtype;
begin
  if me is null then
    raise exception 'Please sign in first.';
  end if;
  select * into m from messages where id = message_id_input;
  if m.id is null or not can_read_conversation(m.conversation_id) then
    raise exception 'That message could not be found.';
  end if;
  if pinned_input and m.pinned_at is null
     and (select count(*) from messages where conversation_id = m.conversation_id and pinned_at is not null) >= 20 then
    raise exception 'A conversation can have up to 20 pinned messages. Unpin one first.';
  end if;
  update messages
  set pinned_at = case when pinned_input then coalesce(pinned_at, now()) end,
      pinned_by = case when pinned_input then coalesce(pinned_by, me) end
  where id = m.id
  returning * into m;
  return m;
end;
$$;

grant execute on function set_message_pinned(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Sending: now with a reply and a shared item (both optional)
-- ---------------------------------------------------------------------
drop function if exists send_message(uuid, text, jsonb);

create or replace function send_message(
  conversation_input uuid,
  body_input text,
  files_input jsonb default '[]'::jsonb,
  reply_to_input uuid default null,
  share_kind_input text default null,
  share_id_input uuid default null
)
returns messages
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := current_person_id();
  new_body text := trim(coalesce(body_input, ''));
  files jsonb := coalesce(files_input, '[]'::jsonb);
  file_count int;
  f jsonb;
  obj storage.objects%rowtype;
  m messages%rowtype;
  s_household uuid;
  s_title text;
  s_detail text;
begin
  if me is null then
    raise exception 'Please sign in first.';
  end if;
  if not can_read_conversation(conversation_input) then
    raise exception 'That conversation isn''t available to you.';
  end if;
  if jsonb_typeof(files) <> 'array' then
    raise exception 'Invalid attachments.';
  end if;

  file_count := jsonb_array_length(files);
  if file_count > 4 then
    raise exception 'Attach up to 4 files per message.';
  end if;
  if char_length(new_body) = 0 and file_count = 0 and share_kind_input is null then
    raise exception 'Write a message or attach a file.';
  end if;
  if char_length(new_body) > 4000 then
    raise exception 'Messages can be up to 4,000 characters.';
  end if;

  -- A reply must answer a message in the same conversation
  if reply_to_input is not null
     and not exists (select 1 from messages where id = reply_to_input and conversation_id = conversation_input) then
    raise exception 'The message you''re replying to is gone.';
  end if;

  -- A shared item must be one you can see; its title is read here, not from the app
  if share_kind_input is not null then
    if share_kind_input = 'recipe' then
      select r.household_id, r.title, nullif(concat_ws(' · ', upper(left(r.course, 1)) || replace(substr(r.course, 2), '_', ' '), case when r.servings is not null then 'serves ' || r.servings end), '')
        into s_household, s_title, s_detail
      from recipes r where r.id = share_id_input and is_active_member(r.household_id);
    elsif share_kind_input = 'list' then
      select l.household_id, l.name,
             (select count(*) from list_items i where i.list_id = l.id and i.checked_at is null) || ' to do'
        into s_household, s_title, s_detail
      from lists l where l.id = share_id_input and can_see_list(l.household_id, l.scope, l.scope_ref);
    elsif share_kind_input = 'event' then
      select e.household_id, e.title,
             case when e.all_day then to_char(e.starts_at, 'Dy, Mon FMDD') else to_char(e.starts_at at time zone coalesce((select time_zone from budget_settings b where b.household_id = e.household_id), 'America/Chicago'), 'Dy, Mon FMDD, FMHH12:MI AM') end
        into s_household, s_title, s_detail
      from events e where e.id = share_id_input and can_see_scoped(e.household_id, e.scope, e.scope_ref);
    else
      raise exception 'That can''t be shared.';
    end if;
    if s_title is null then
      raise exception 'That item isn''t available to you.';
    end if;
  end if;

  insert into messages (conversation_id, sender_id, body, reply_to_id, shared_kind, shared_id, shared_household_id, shared_title, shared_detail)
  values (conversation_input, me, new_body, reply_to_input, share_kind_input,
          case when share_kind_input is not null then share_id_input end, s_household, left(s_title, 200), left(s_detail, 200))
  returning * into m;

  for f in select * from jsonb_array_elements(files) loop
    -- The file must be one you uploaded, in this conversation's folder
    select * into obj
    from storage.objects o
    where o.bucket_id = 'message-attachments'
      and o.name = f->>'path'
      and o.owner_id = auth.uid()::text
      and attachment_conversation_id(o.name) = conversation_input;

    if obj.id is null then
      raise exception 'An attachment didn''t finish uploading. Try again.';
    end if;

    insert into message_attachments
      (message_id, conversation_id, storage_path, file_name, mime_type, size_bytes, created_by)
    values (
      m.id,
      conversation_input,
      obj.name,
      left(coalesce(nullif(trim(f->>'name'), ''), 'file'), 200),
      coalesce(obj.metadata->>'mimetype', 'application/octet-stream'),
      coalesce((obj.metadata->>'size')::bigint, 0),
      me
    );
  end loop;

  return m;
end;
$$;

grant execute on function send_message(uuid, text, jsonb, uuid, text, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Search: messages you can read whose text contains every word
-- ---------------------------------------------------------------------
create extension if not exists pg_trgm with schema extensions;
create index if not exists messages_body_trgm_idx on messages using gin (body extensions.gin_trgm_ops);

create or replace function search_messages(query_input text)
returns table (id uuid, conversation_id uuid, sender_id uuid, body text, created_at timestamptz)
language sql stable security definer set search_path = public, extensions
as $$
  with words as (
    select '%' || replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_') || '%' as pattern
    from regexp_split_to_table(lower(trim(coalesce(query_input, ''))), '\s+') w
    where w <> ''
    limit 8
  )
  select m.id, m.conversation_id, m.sender_id, m.body, m.created_at
  from messages m
  where char_length(trim(coalesce(query_input, ''))) >= 2
    and can_read_conversation(m.conversation_id)
    and not exists (select 1 from words where m.body not ilike words.pattern)
  order by m.created_at desc
  limit 50
$$;

grant execute on function search_messages(text) to authenticated;

-- ---------------------------------------------------------------------
-- 6. Read receipts: the conversation sees everyone's read position
-- ---------------------------------------------------------------------
drop policy if exists conversation_reads_select on conversation_reads;
create policy conversation_reads_select on conversation_reads for select
  using (person_id = current_person_id() or can_read_conversation(conversation_id));

-- ---------------------------------------------------------------------
-- 6b. Message notifications: a shared card reads "Shared a recipe: ..."
--     (otherwise as in messaging_notify_phase18; the trigger is unchanged)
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

  -- A message can be just files (saved in the same transaction) or just a shared card
  preview := case
    when char_length(new.body) = 0 and new.shared_title is not null then 'Shared ' || case new.shared_kind when 'event' then 'an event' else 'a ' || new.shared_kind end || ': ' || new.shared_title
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

-- ---------------------------------------------------------------------
-- 7. Live: read positions. Reactions reach the app as updates to the
--    message's summary (messages.reactions), which row-level security
--    filters; message_reactions itself isn't published, because Realtime
--    sends delete events to every subscriber without checking access.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'message_reactions') then
    alter publication supabase_realtime drop table public.message_reactions;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'conversation_reads') then
    alter publication supabase_realtime add table public.conversation_reads;
  end if;
end;
$$;

alter table message_reactions replica identity default;

-- ---------------------------------------------------------------------
-- Check queries: run these after the migration
-- ---------------------------------------------------------------------
-- 1. New columns (expect 9 rows)
-- select column_name from information_schema.columns where table_name = 'messages'
--   and column_name in ('reply_to_id', 'pinned_at', 'pinned_by', 'shared_kind', 'shared_id', 'shared_household_id', 'shared_title', 'shared_detail', 'reactions');
-- 2. One send_message, with six arguments (expect 1 row, 6)
-- select pronargs from pg_proc where proname = 'send_message';
-- 3. Published: conversation_reads only (expect 1 row)
-- select tablename from pg_publication_tables where pubname = 'supabase_realtime' and tablename in ('message_reactions', 'conversation_reads');
