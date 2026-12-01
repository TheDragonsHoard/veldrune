-- =====================================================================
-- Veldrune: Phase 2 schema, calendar sync
-- Adds: calendar_connections, event_shares, sync_links, my_calendar_status()
-- Run after household_phase1.sql.
-- =====================================================================

-- Google connection per person. This table holds refresh tokens, so RLS is
-- on with NO policies: only Edge Functions (service role) can read or write it.
create table calendar_connections (
  id                  uuid primary key default gen_random_uuid(),
  person_id           uuid not null unique references people(id) on delete cascade,
  google_email        text not null,
  google_calendar_id  text not null default 'primary',
  refresh_token       text not null,
  sync_token          text,
  connected_at        timestamptz not null default now(),
  last_synced_at      timestamptz
);
alter table calendar_connections enable row level security;

-- Safe status for the app. It never returns the token.
create or replace function my_calendar_status()
returns table (google_email text, last_synced_at timestamptz)
language sql stable security definer set search_path = public
as $$
  select c.google_email, c.last_synced_at
  from calendar_connections c
  where c.person_id = current_person_id()
$$;

-- Which events an admin has chosen to push to each person.
create table event_shares (
  event_id    uuid not null references events(id) on delete cascade,
  person_id   uuid not null references people(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (event_id, person_id)
);
alter table event_shares enable row level security;

-- Anyone who can see the event can see who it's shared with.
create policy event_shares_select on event_shares for select
  using (exists (
    select 1 from events e
    where e.id = event_shares.event_id
      and can_see_scoped(e.household_id, e.scope, e.scope_ref)
  ));

-- Only admins can share, and only with someone in the same household.
create policy event_shares_insert on event_shares for insert
  with check (exists (
    select 1 from events e
    where e.id = event_shares.event_id
      and is_active_admin(e.household_id)
      and exists (
        select 1 from memberships m
        where m.person_id = event_shares.person_id
          and m.household_id = e.household_id
      )
  ));

create policy event_shares_delete on event_shares for delete
  using (exists (
    select 1 from events e
    where e.id = event_shares.event_id
      and is_active_admin(e.household_id)
  ));

-- Maps each Veldrune event to its Google event id, per person. Used for
-- pushed events and for events imported from Google. Service role only.
create table sync_links (
  event_id           uuid not null references events(id) on delete cascade,
  person_id          uuid not null references people(id) on delete cascade,
  google_event_id    text not null,
  remote_updated_at  timestamptz,
  primary key (event_id, person_id)
);
alter table sync_links enable row level security;

create index sync_links_google_idx on sync_links(person_id, google_event_id);
