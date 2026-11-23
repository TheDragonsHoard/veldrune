-- =====================================================================
-- Veldrune: profiles, connections, and messaging
-- Run after household_phase1.sql, calendar_sync_phase2.sql, and
-- calendar_push_phase2b.sql.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Shareable handles: connect without exposing emails
-- ---------------------------------------------------------------------
alter table people add column if not exists handle text unique;

update people
set handle = 'vr-' || substr(md5(id::text), 1, 8)
where handle is null;

alter table people
    alter column handle set default 'vr-' || substr(md5(gen_random_uuid()::text), 1, 8);

-- ---------------------------------------------------------------------
-- 2. Shared household helper
-- ---------------------------------------------------------------------
create or replace function share_household(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
select exists (
    select 1
    from memberships m1
             join memberships m2 on m2.household_id = m1.household_id
    where m1.person_id = a
      and m2.person_id = b
      and m1.starts_on <= current_date
      and (m1.ends_on is null or m1.ends_on >= current_date)
      and m2.starts_on <= current_date
      and (m2.ends_on is null or m2.ends_on >= current_date)
)
           $$;

-- ---------------------------------------------------------------------
-- 3. Connections
-- ---------------------------------------------------------------------
create type connection_status as enum ('pending', 'accepted');

create table connections (
                             id            uuid primary key default gen_random_uuid(),
                             requester_id  uuid not null references people(id) on delete cascade,
                             addressee_id  uuid not null references people(id) on delete cascade,
                             status        connection_status not null default 'pending',
                             created_at    timestamptz not null default now(),
                             responded_at  timestamptz,
                             check (requester_id <> addressee_id)
);

-- One row per pair of people, whichever side asked first
create unique index connections_pair_idx
    on connections (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

create or replace function are_connected(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
select exists (
    select 1 from connections c
    where c.status = 'accepted'
      and least(c.requester_id, c.addressee_id) = least(a, b)
      and greatest(c.requester_id, c.addressee_id) = greatest(a, b)
)
           $$;

-- Messaging allowed between connected people, or people who share a household
create or replace function may_message(a uuid, b uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
select are_connected(a, b) or share_household(a, b)
           $$;

-- ---------------------------------------------------------------------
-- 4. Conversations and messages
-- ---------------------------------------------------------------------
create type conversation_kind as enum ('direct', 'group', 'household');

create table conversations (
                               id            uuid primary key default gen_random_uuid(),
                               kind          conversation_kind not null,
                               household_id  uuid references households(id) on delete cascade,
                               title         text,
                               created_by    uuid not null references people(id) on delete cascade,
                               created_at    timestamptz not null default now(),
                               check ((kind = 'household') = (household_id is not null))
);

-- Exactly one household channel per household
create unique index conversations_household_idx
    on conversations (household_id) where kind = 'household';

create table conversation_members (
                                      conversation_id  uuid not null references conversations(id) on delete cascade,
                                      person_id        uuid not null references people(id) on delete cascade,
                                      joined_at        timestamptz not null default now(),
                                      last_read_at     timestamptz not null default now(),
                                      primary key (conversation_id, person_id)
);

create table messages (
                          id               uuid primary key default gen_random_uuid(),
                          conversation_id  uuid not null references conversations(id) on delete cascade,
                          sender_id        uuid not null references people(id) on delete cascade,
                          body             text not null check (char_length(body) between 1 and 4000),
                          created_at       timestamptz not null default now()
);
create index messages_conversation_idx on messages(conversation_id, created_at);

-- Central rule: can the current user see this conversation?
--   household channel: any active member of that household
--   direct or group:   anyone listed as a member
create or replace function can_read_conversation(cid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
select exists (
    select 1 from conversations c
    where c.id = cid
      and (
        (c.kind = 'household' and is_active_member(c.household_id))
            or exists (
            select 1 from conversation_members cm
            where cm.conversation_id = c.id
              and cm.person_id = current_person_id()
        )
        )
)
           $$;

-- ---------------------------------------------------------------------
-- 5. Functions the app calls (all checks happen here)
-- ---------------------------------------------------------------------

-- Look up someone by handle. Returns only id and display name.
create or replace function find_person_by_handle(code text)
returns table (person_id uuid, display_name text)
language sql stable security definer set search_path = public
as $$
select p.id, p.display_name
from people p
where p.handle = lower(trim(code))
  and current_person_id() is not null
    $$;

-- Send a connection request by handle. If they already asked you, this accepts it.
create or replace function request_connection(target_handle text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
me uuid := current_person_id();
  target uuid;
  existing connections%rowtype;
  new_id uuid;
begin
  if me is null then raise exception 'Create a profile first.'; end if;

select p.id into target
from people p
where p.handle = lower(trim(target_handle));
if target is null then
    raise exception 'No one has that code. Check it and try again.';
end if;
  if target = me then
    raise exception 'You cannot connect with yourself.';
end if;

select * into existing
from connections c
where least(c.requester_id, c.addressee_id) = least(me, target)
  and greatest(c.requester_id, c.addressee_id) = greatest(me, target);

if existing.id is not null then
    if existing.status = 'accepted' then
      raise exception 'You are already connected.';
end if;
    if existing.requester_id = me then
      raise exception 'Your request is already waiting for a reply.';
end if;
    -- They asked first, so this request accepts theirs
update connections
set status = 'accepted', responded_at = now()
where id = existing.id;
return existing.id;
end if;

insert into connections (requester_id, addressee_id)
values (me, target)
    returning id into new_id;
return new_id;
end;
$$;

-- Accept or decline a request addressed to you.
create or replace function respond_connection(connection_id uuid, accept boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare
me uuid := current_person_id();
begin
  if me is null then raise exception 'Create a profile first.'; end if;

  if accept then
update connections
set status = 'accepted', responded_at = now()
where id = connection_id and addressee_id = me and status = 'pending';
else
delete from connections
where id = connection_id and addressee_id = me and status = 'pending';
end if;

  if not found then
    raise exception 'That request is no longer available.';
end if;
end;
$$;

-- Remove a connection, from either side.
create or replace function remove_connection(connection_id uuid)
returns void
language sql security definer set search_path = public
as $$
delete from connections c
where c.id = connection_id
  and (c.requester_id = current_person_id() or c.addressee_id = current_person_id())
    $$;

-- The current user's connections, with the other person's name.
create or replace function list_my_connections()
returns table (
  connection_id uuid,
  person_id uuid,
  display_name text,
  status connection_status,
  incoming boolean
)
language sql stable security definer set search_path = public
as $$
select
    c.id,
    case when c.requester_id = current_person_id() then c.addressee_id else c.requester_id end,
    p.display_name,
    c.status,
    (c.addressee_id = current_person_id() and c.status = 'pending')
from connections c
         join people p
              on p.id = case when c.requester_id = current_person_id() then c.addressee_id else c.requester_id end
where c.requester_id = current_person_id()
   or c.addressee_id = current_person_id()
order by p.display_name
    $$;

-- Create a conversation.
--   kind 'household': the household channel (created once, then reused)
--   kind 'direct':    one other person, reused if it already exists
--   kind 'group':     two or more other people chosen by the sender
create or replace function create_conversation(
  kind_input text,
  title_input text,
  household_input uuid,
  member_ids uuid[]
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
me uuid := current_person_id();
  kind_value conversation_kind := kind_input::conversation_kind;
  new_id uuid;
  existing uuid;
  others uuid[];
  other uuid;
begin
  if me is null then raise exception 'Create a profile first.'; end if;

  -- Household channel
  if kind_value = 'household' then
    if household_input is null or not is_active_member(household_input) then
      raise exception 'You are not a member of that household.';
end if;

select c.id into existing
from conversations c
where c.kind = 'household' and c.household_id = household_input;
if existing is not null then return existing; end if;

insert into conversations (kind, household_id, created_by)
values ('household', household_input, me)
    returning id into new_id;
return new_id;
end if;

  -- Direct and group: everyone chosen, excluding the sender
select array_agg(distinct x) into others
from unnest(member_ids) as x
where x is not null and x <> me;

if others is null or array_length(others, 1) is null then
    raise exception 'Choose at least one other person.';
end if;

  if kind_value = 'direct' and array_length(others, 1) <> 1 then
    raise exception 'A direct message is between two people.';
end if;

  foreach other in array others loop
    if not may_message(me, other) then
      raise exception 'You can only message people you are connected to or share a household with.';
end if;
end loop;

  -- Reuse an existing one-to-one conversation
  if kind_value = 'direct' then
select c.id into existing
from conversations c
         join conversation_members a on a.conversation_id = c.id and a.person_id = me
         join conversation_members b on b.conversation_id = c.id and b.person_id = others[1]
where c.kind = 'direct'
  and (select count(*) from conversation_members x where x.conversation_id = c.id) = 2
    limit 1;
if existing is not null then return existing; end if;
end if;

insert into conversations (kind, title, created_by)
values (kind_value, nullif(trim(title_input), ''), me)
    returning id into new_id;

insert into conversation_members (conversation_id, person_id)
values (new_id, me);

insert into conversation_members (conversation_id, person_id)
select new_id, o from unnest(others) as o;

return new_id;
end;
$$;

-- Names of everyone in a conversation the caller can read.
create or replace function conversation_people(cid uuid)
returns table (person_id uuid, display_name text)
language sql stable security definer set search_path = public
as $$
select p.id, p.display_name
from people p
where can_read_conversation(cid)
  and (
    exists (
        select 1 from conversation_members cm
        where cm.conversation_id = cid and cm.person_id = p.id
    )
        or exists (
        select 1
        from conversations c
                 join memberships m on m.household_id = c.household_id
        where c.id = cid
          and c.kind = 'household'
          and m.person_id = p.id
          and m.starts_on <= current_date
          and (m.ends_on is null or m.ends_on >= current_date)
    )
    )
order by p.display_name
    $$;

-- Mark a conversation as read for the caller.
create or replace function mark_conversation_read(cid uuid)
returns void
language sql security definer set search_path = public
as $$
update conversation_members
set last_read_at = now()
where conversation_id = cid
  and person_id = current_person_id()
    $$;

-- ---------------------------------------------------------------------
-- 6. Row-level security
-- ---------------------------------------------------------------------

-- Connections: read your own. Changes go through the functions above.
alter table connections enable row level security;
create policy connections_select on connections for select
                                                        using (requester_id = current_person_id() or addressee_id = current_person_id());

-- Conversations: read the ones you can see. Created through create_conversation().
alter table conversations enable row level security;
create policy conversations_select on conversations for select
                                                            using (can_read_conversation(id));

-- Membership rows: see your own, and the rows of conversations you can read.
alter table conversation_members enable row level security;
create policy conversation_members_select on conversation_members for select
                                                                          using (person_id = current_person_id() or can_read_conversation(conversation_id));
create policy conversation_members_update on conversation_members for update
                                                                          using (person_id = current_person_id())
                                                                      with check (person_id = current_person_id());

-- Messages: read in conversations you can see. Send only as yourself.
-- Delete your own messages only.
alter table messages enable row level security;
create policy messages_select on messages for select
                                                  using (can_read_conversation(conversation_id));
create policy messages_insert on messages for insert
  with check (sender_id = current_person_id() and can_read_conversation(conversation_id));
create policy messages_delete on messages for delete
using (sender_id = current_person_id());

-- ---------------------------------------------------------------------
-- 7. Live updates: new messages appear without refreshing
-- ---------------------------------------------------------------------
alter publication supabase_realtime add table messages;
