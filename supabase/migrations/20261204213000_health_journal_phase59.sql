-- =====================================================================
-- Veldrune: a person's health journal
-- Episodes (a seizure, a bad night), notes, and questions to remember for
-- a doctor. Each entry can point at the calendar appointment it belongs
-- to. A person's journal is private: themselves, and whoever manages them
-- (someone without a login, or the person who looks after them).
-- Run before the app that reads health_journal.
-- =====================================================================

create table if not exists health_journal (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  person_id uuid not null references people(id) on delete cascade,
  kind text not null,
  occurred_on date not null default current_date,
  title text not null,
  details text,
  event_id uuid references events(id) on delete set null,
  resolved_at timestamptz,
  created_by uuid not null references people(id),
  created_at timestamptz not null default now(),
  constraint health_journal_kind check (kind in ('episode', 'note', 'question')),
  constraint health_journal_title_len check (char_length(trim(title)) between 1 and 160),
  constraint health_journal_details_len check (details is null or char_length(details) <= 2000)
);
create index if not exists health_journal_person_idx
  on health_journal (person_id, occurred_on desc);
create index if not exists health_journal_household_idx
  on health_journal (household_id, occurred_on desc);

alter table health_journal enable row level security;

create or replace function can_see_health_journal(person_id_input uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select person_id_input = current_person_id()
    or can_manage_person(person_id_input);
$$;

grant execute on function can_see_health_journal(uuid) to authenticated;

create policy health_journal_select on health_journal for select to authenticated
  using (can_see_health_journal(person_id));

-- Writes go through the functions below, so there are no insert, update
-- or delete policies.

create or replace function save_health_journal_entry(
  hid uuid,
  person_input uuid,
  entry_id_input uuid,
  kind_input text,
  day_input date,
  title_input text,
  details_input text,
  event_input uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  caller uuid := current_person_id();
  new_id uuid;
begin
  if caller is null then
    raise exception 'Sign in first.';
  end if;
  if not can_see_health_journal(person_input) then
    raise exception 'That journal belongs to someone else.';
  end if;
  if not is_active_member(hid) then
    raise exception 'You are not in this household.';
  end if;
  if kind_input not in ('episode', 'note', 'question') then
    raise exception 'Choose what kind of entry this is.';
  end if;
  if char_length(trim(coalesce(title_input, ''))) = 0 then
    raise exception 'Say what happened, or what to remember.';
  end if;
  if event_input is not null and not exists (
    select 1 from events e where e.id = event_input and e.household_id = hid
  ) then
    raise exception 'That appointment was not found in this household.';
  end if;

  if entry_id_input is null then
    insert into health_journal (household_id, person_id, kind, occurred_on, title, details, event_id, created_by)
    values (
      hid,
      person_input,
      kind_input,
      coalesce(day_input, current_date),
      trim(title_input),
      nullif(trim(coalesce(details_input, '')), ''),
      event_input,
      caller
    )
    returning id into new_id;
  else
    update health_journal
    set kind = kind_input,
        occurred_on = coalesce(day_input, occurred_on),
        title = trim(title_input),
        details = nullif(trim(coalesce(details_input, '')), ''),
        event_id = event_input
    where id = entry_id_input and person_id = person_input and household_id = hid
    returning id into new_id;

    if new_id is null then
      raise exception 'That journal entry was not found.';
    end if;
  end if;

  return new_id;
end;
$$;

create or replace function delete_health_journal_entry(entry_id_input uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
begin
  select person_id into owner from health_journal where id = entry_id_input;
  if owner is null then
    return;
  end if;
  if not can_see_health_journal(owner) then
    raise exception 'That journal belongs to someone else.';
  end if;
  delete from health_journal where id = entry_id_input;
end;
$$;

create or replace function set_health_journal_resolved(entry_id_input uuid, resolved_input boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  owner uuid;
begin
  select person_id into owner from health_journal where id = entry_id_input;
  if owner is null then
    return;
  end if;
  if not can_see_health_journal(owner) then
    raise exception 'That journal belongs to someone else.';
  end if;
  update health_journal
  set resolved_at = case when resolved_input then now() else null end
  where id = entry_id_input;
end;
$$;

grant execute on function save_health_journal_entry(uuid, uuid, uuid, text, date, text, text, uuid) to authenticated;
grant execute on function delete_health_journal_entry(uuid) to authenticated;
grant execute on function set_health_journal_resolved(uuid, boolean) to authenticated;
