-- =====================================================================
-- Veldrune: pushed one-off chores
-- Managers can push a chore to one person for a specific day. These skip
-- schedule approval and notify the person right away.
-- =====================================================================

create table one_off_chores (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  title         text not null check (char_length(trim(title)) between 1 and 120),
  notes         text check (notes is null or char_length(notes) <= 500),
  assigned_to   uuid not null references people(id) on delete cascade,
  due_on        date not null,
  status        text not null default 'open' check (status in ('open', 'done')),
  created_by    uuid references people(id) on delete set null,
  created_at    timestamptz not null default now(),
  done_at       timestamptz,
  done_by       uuid references people(id) on delete set null
);
create index one_off_chores_household_idx on one_off_chores (household_id, due_on);

alter table one_off_chores enable row level security;
-- Everyone in the household can see pushed chores, like scheduled ones.
-- Changes go through the functions below.
create policy one_off_chores_select on one_off_chores for select
  using (is_active_member(household_id));

-- Push a chore to one member. Notifies them unless they pushed it to themselves.
create or replace function push_one_off_chore(
  hid uuid,
  person_input uuid,
  title_input text,
  notes_input text,
  due_input date
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  caller_name text;
  due_value date := coalesce(due_input, current_date);
  note_value text := nullif(trim(coalesce(notes_input, '')), '');
  when_text text;
  new_id uuid;
begin
  if caller is null or not has_permission(hid, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to push chores.';
  end if;
  if char_length(trim(coalesce(title_input, ''))) = 0 then
    raise exception 'Name the chore.';
  end if;
  if not exists (
    select 1 from memberships m
    where m.household_id = hid
      and m.person_id = person_input
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
  ) then
    raise exception 'Choose someone in this household.';
  end if;
  if due_value < current_date then
    raise exception 'Choose today or a later day.';
  end if;

  insert into one_off_chores (household_id, title, notes, assigned_to, due_on, created_by)
  values (hid, trim(title_input), note_value, person_input, due_value, caller)
  returning id into new_id;

  if person_input <> caller then
    select display_name into caller_name from people where id = caller;
    when_text := case
      when due_value = current_date then 'today'
      else to_char(due_value, 'Dy Mon DD')
    end;

    insert into notifications (person_id, household_id, kind, title, body)
    values (
      person_input,
      hid,
      'chore_pushed',
      'New chore: ' || trim(title_input),
      coalesce(caller_name, 'A household manager') || ' asked for this. Due ' || when_text || '.'
        || coalesce(' ' || note_value, '')
    );
  end if;

  return new_id;
end;
$$;

-- Mark a pushed chore done or open again. The person it's for, or a manager, can do this.
create or replace function set_one_off_done(assign_id uuid, done_input boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  o one_off_chores%rowtype;
  caller uuid := current_person_id();
begin
  select * into o from one_off_chores where id = assign_id;
  if o.id is null then
    raise exception 'That chore was not found.';
  end if;
  if o.assigned_to is distinct from caller
     and not has_permission(o.household_id, 'manage_content') then
    raise exception 'Only the person it is for, or a manager, can mark it done.';
  end if;

  update one_off_chores
  set status = case when done_input then 'done' else 'open' end,
      done_at = case when done_input then now() else null end,
      done_by = case when done_input then caller else null end
  where id = o.id;
end;
$$;

-- Remove a pushed chore that's no longer needed. Managers only.
create or replace function delete_one_off_chore(chore_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  o one_off_chores%rowtype;
begin
  select * into o from one_off_chores where id = chore_id;
  if o.id is null then
    raise exception 'That chore was not found.';
  end if;
  if not has_permission(o.household_id, 'manage_content') then
    raise exception 'Only managers can remove a pushed chore.';
  end if;

  delete from one_off_chores where id = o.id;
end;
$$;
