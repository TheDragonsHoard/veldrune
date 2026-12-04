-- =====================================================================
-- Veldrune: message attachments
-- Photos and files on messages, kept in a private Storage bucket.
--   * Files live at <conversation_id>/<random>/<file name>, and only people
--     who can read that conversation can upload or open them.
--   * send_message() saves a message and its files together, so other
--     people's open threads never see a message before its files.
--   * Up to 4 files per message, 10 MB each, images, PDFs, text and
--     common Office files.
-- Run after lists_private_phase15.sql, and BEFORE the app that reads
-- message_attachments is deployed.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Private bucket with size and type limits enforced by Storage
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'message-attachments',
  'message-attachments',
  false,
  10485760,
  array[
    'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic', 'image/heif',
    'application/pdf', 'text/plain',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  ]
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- The conversation a stored file belongs to: the first folder of its path.
-- Returns null for anything that isn't a conversation id.
create or replace function attachment_conversation_id(object_name text)
returns uuid
language plpgsql immutable
as $$
begin
  return split_part(object_name, '/', 1)::uuid;
exception when others then
  return null;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Storage access: read and upload in conversations you can read;
--    delete only files you uploaded. No updates, so files can't be swapped.
-- ---------------------------------------------------------------------
drop policy if exists message_files_select on storage.objects;
create policy message_files_select on storage.objects for select to authenticated
  using (
    bucket_id = 'message-attachments'
    and can_read_conversation(attachment_conversation_id(name))
  );

drop policy if exists message_files_insert on storage.objects;
create policy message_files_insert on storage.objects for insert to authenticated
  with check (
    bucket_id = 'message-attachments'
    and can_read_conversation(attachment_conversation_id(name))
  );

drop policy if exists message_files_delete on storage.objects;
create policy message_files_delete on storage.objects for delete to authenticated
  using (
    bucket_id = 'message-attachments'
    and owner_id = auth.uid()::text
  );

-- ---------------------------------------------------------------------
-- 3. Which files belong to which message
-- ---------------------------------------------------------------------
create table if not exists message_attachments (
  id               uuid primary key default gen_random_uuid(),
  message_id       uuid not null references messages(id) on delete cascade,
  conversation_id  uuid not null references conversations(id) on delete cascade,
  storage_path     text not null unique,
  file_name        text not null check (char_length(file_name) between 1 and 200),
  mime_type        text not null,
  size_bytes       bigint not null check (size_bytes >= 0),
  created_by       uuid not null references people(id) on delete cascade,
  created_at       timestamptz not null default now()
);
create index if not exists message_attachments_message_idx on message_attachments (message_id);

-- Read where you can read the conversation. Rows are written only by send_message().
alter table message_attachments enable row level security;
drop policy if exists message_attachments_select on message_attachments;
create policy message_attachments_select on message_attachments for select
  using (can_read_conversation(conversation_id));

-- ---------------------------------------------------------------------
-- 4. A message can be just attachments, so text may now be empty.
--    send_message() and edit_message() require text or a file.
-- ---------------------------------------------------------------------
alter table messages drop constraint if exists messages_body_check;
alter table messages add constraint messages_body_check check (char_length(body) <= 4000);

-- ---------------------------------------------------------------------
-- 5. Send a message with optional files
-- files_input: [{ "path": "...", "name": "photo.jpg" }, ...]
-- Size and type are read from Storage, not trusted from the browser.
-- ---------------------------------------------------------------------
create or replace function send_message(
  conversation_input uuid,
  body_input text,
  files_input jsonb default '[]'::jsonb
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
  if char_length(new_body) = 0 and file_count = 0 then
    raise exception 'Write a message or attach a file.';
  end if;
  if char_length(new_body) > 4000 then
    raise exception 'Messages can be up to 4,000 characters.';
  end if;

  insert into messages (conversation_id, sender_id, body)
  values (conversation_input, me, new_body)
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

-- ---------------------------------------------------------------------
-- 6. Editing: text may be cleared only when the message has a file
-- ---------------------------------------------------------------------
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
  if char_length(new_body) = 0
     and not exists (select 1 from message_attachments a where a.message_id = m.id) then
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

-- 1. The bucket is private with its limits (expect: f, 10485760, 10 types)
-- select public, file_size_limit, array_length(allowed_mime_types, 1)
-- from storage.buckets where id = 'message-attachments';

-- 2. Three storage policies (expect 3 rows)
-- select policyname, cmd from pg_policies
-- where schemaname = 'storage' and tablename = 'objects' and policyname like 'message_files_%';

-- 3. The attachments table has RLS and one select policy (expect: t, 1)
-- select relrowsecurity, (select count(*) from pg_policies where tablename = 'message_attachments')
-- from pg_class where relname = 'message_attachments';

-- 4. Functions are in place (expect 3 rows)
-- select proname, prosecdef from pg_proc
-- where proname in ('send_message', 'edit_message', 'attachment_conversation_id');
