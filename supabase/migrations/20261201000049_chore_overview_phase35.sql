-- =====================================================================
-- Veldrune: the overview's chores card, and "done" notifications
-- Run after chores_phase6.sql, push_chores_phase8.sql, pet_chore_link_phase14.sql
-- and messaging_notify_phase18.sql (notifications.message_count), and BEFORE
-- the app that reads chore_view_settings is deployed.
--
-- Owner, Dec 2, 2026: the overview shows each person their own chores plus
-- pet tasks nobody has been given yet. The Host (anyone with Household
-- settings) chooses for themselves:
--   * whether their card shows everyone's chores instead, and
--   * whether they're notified when chores and pet tasks are done.
--
--   * chore_view_settings holds one row per person per household, changed
--     only through set_chore_view_settings(). Each person sees only their own.
--   * Done notifications gather into one unread bell item per Host per day
--     ("3 done today: Feed Rex, by Ana"), the way message notifications do,
--     so phones buzz once per item and the bell doesn't fill up. Nobody is
--     told about what they did themselves.
-- =====================================================================

create table if not exists chore_view_settings (
  household_id  uuid not null references households(id) on delete cascade,
  person_id     uuid not null references people(id) on delete cascade,
  show_all      boolean not null default false,
  notify_done   boolean not null default false,
  updated_at    timestamptz not null default now(),
  primary key (household_id, person_id)
);

alter table chore_view_settings enable row level security;

drop policy if exists chore_view_settings_select on chore_view_settings;
create policy chore_view_settings_select on chore_view_settings for select
  using (person_id = current_person_id());

create or replace function set_chore_view_settings(household_id_input uuid, show_all_input boolean, notify_done_input boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := current_person_id();
begin
  if me is null or not has_permission(household_id_input, 'manage_household') then
    raise exception 'Only the Host can change these settings.';
  end if;
  insert into chore_view_settings (household_id, person_id, show_all, notify_done, updated_at)
  values (household_id_input, me, coalesce(show_all_input, false), coalesce(notify_done_input, false), now())
  on conflict (household_id, person_id) do update
    set show_all = excluded.show_all, notify_done = excluded.notify_done, updated_at = now();
end;
$$;

grant execute on function set_chore_view_settings(uuid, boolean, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- Telling Hosts who asked, one gathered bell item per day
-- ---------------------------------------------------------------------
create or replace function notify_chore_done(hid uuid, doer uuid, what text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  host uuid;
  doer_name text;
  existing uuid;
  line text;
begin
  select display_name into doer_name from people where id = doer;
  line := left(what, 120) || coalesce(', by ' || doer_name, '');

  for host in
    select s.person_id from chore_view_settings s
    where s.household_id = hid and s.notify_done
      and s.person_id is distinct from doer
      and person_has_permission(s.person_id, hid, 'manage_household')
  loop
    select n.id into existing from notifications n
    where n.person_id = host and n.household_id = hid and n.kind = 'chores_done'
      and n.read_at is null and n.created_at >= date_trunc('day', now())
    order by n.created_at desc limit 1
    for update;

    if existing is null then
      insert into notifications (person_id, household_id, kind, title, body, message_count)
      values (host, hid, 'chores_done', 'Done: ' || left(what, 80), line, 1);
    else
      update notifications
      set message_count = message_count + 1,
          title = (message_count + 1) || ' done today',
          body = 'Latest: ' || line,
          created_at = now()
      where id = existing;
    end if;
  end loop;
end;
$$;

revoke execute on function notify_chore_done(uuid, uuid, text) from public, anon, authenticated;

-- Scheduled chores ticked off
create or replace function chore_assignments_notify_done()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  hid uuid;
  chore_title text;
begin
  if new.status = 'done' and old.status is distinct from 'done' then
    select d.household_id, d.title into hid, chore_title from chore_definitions d where d.id = new.definition_id;
    if hid is not null then
      perform notify_chore_done(hid, coalesce(new.done_by, current_person_id()), coalesce(chore_title, 'A chore'));
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists chore_assignments_notify_done on chore_assignments;
create trigger chore_assignments_notify_done
  after update of status on chore_assignments
  for each row execute function chore_assignments_notify_done();

-- Pushed (one-off) chores finished, including pet tasks pushed as chores
create or replace function one_off_chores_notify_done()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'done' and old.status is distinct from 'done' then
    perform notify_chore_done(new.household_id, coalesce(new.done_by, current_person_id()), new.title);
  end if;
  return new;
end;
$$;

drop trigger if exists one_off_chores_notify_done on one_off_chores;
create trigger one_off_chores_notify_done
  after update of status on one_off_chores
  for each row execute function one_off_chores_notify_done();

-- Pet tasks logged. A log made by finishing a pushed chore is already told above.
create or replace function pet_logs_notify_done()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  pet_name text;
begin
  if new.one_off_chore_id is null then
    select name into pet_name from pets where id = new.pet_id;
    perform notify_chore_done(new.household_id, coalesce(new.done_by, current_person_id()),
                              coalesce(pet_name || ': ', '') || new.title);
  end if;
  return new;
end;
$$;

drop trigger if exists pet_logs_notify_done on pet_logs;
create trigger pet_logs_notify_done
  after insert on pet_logs
  for each row execute function pet_logs_notify_done();

revoke execute on function chore_assignments_notify_done() from public, anon, authenticated;
revoke execute on function one_off_chores_notify_done() from public, anon, authenticated;
revoke execute on function pet_logs_notify_done() from public, anon, authenticated;
