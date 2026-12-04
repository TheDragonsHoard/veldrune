-- =====================================================================
-- Veldrune: choosing which notifications reach your phone
-- Run after push_phase34.sql and chore_overview_phase35.sql, and BEFORE the
-- app that reads push_preferences is deployed.
--
-- Owner, Dec 2, 2026: each person picks which kinds of notification buzz
-- their phone. The bell still shows everything; this only decides what is
-- sent to devices. One choice per person, for all their devices.
--
-- Kinds, as the app shows them (push_category()):
--   message_direct     direct and group messages
--   message_household  the household channel
--   recipe_comment     comments on recipes you wrote or discussed
--   chores             chores pushed to you, and schedules approved
--   budget_due         bill reminders
--   chores_done        chores and pet tasks done (Hosts who asked)
--   other              anything added later, until it gets its own switch
-- =====================================================================

create table if not exists push_preferences (
  person_id   uuid primary key references people(id) on delete cascade,
  muted       text[] not null default '{}'
              check (muted <@ array['message_direct', 'message_household', 'recipe_comment', 'chores', 'budget_due', 'chores_done', 'other']::text[]),
  updated_at  timestamptz not null default now()
);

alter table push_preferences enable row level security;

drop policy if exists push_preferences_select on push_preferences;
create policy push_preferences_select on push_preferences for select
  using (person_id = current_person_id());

create or replace function set_push_muted(muted_input text[])
returns void
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := current_person_id();
begin
  if me is null then
    raise exception 'Sign in to choose notifications.';
  end if;
  insert into push_preferences (person_id, muted, updated_at)
  values (me, coalesce((select array_agg(distinct m order by m) from unnest(muted_input) m), '{}'), now())
  on conflict (person_id) do update set muted = excluded.muted, updated_at = now();
end;
$$;

grant execute on function set_push_muted(text[]) to authenticated;

-- Which switch a notification falls under
create or replace function push_category(n notifications)
returns text
language sql stable security definer set search_path = public
as $$
  select case
    when n.kind = 'message' then
      case when (select c.kind from conversations c where c.id = n.conversation_id) = 'household'
           then 'message_household' else 'message_direct' end
    when n.kind = 'recipe_comment' then 'recipe_comment'
    when n.kind in ('chore_pushed', 'chore_scheduled') then 'chores'
    when n.kind = 'budget_due' then 'budget_due'
    when n.kind = 'chores_done' then 'chores_done'
    else 'other'
  end
$$;

revoke execute on function push_category(notifications) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- The push trigger from push_phase34.sql, now skipping muted kinds before
-- calling send-push at all
-- ---------------------------------------------------------------------
create or replace function notifications_send_push()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  fn_url text;
  hook_secret text;
begin
  if new.read_at is not null then
    return new;
  end if;
  -- A message notification only goes out again when another message arrives
  if tg_op = 'UPDATE' and new.message_count <= old.message_count then
    return new;
  end if;
  if not exists (select 1 from push_subscriptions where person_id = new.person_id) then
    return new;
  end if;
  -- The person turned this kind off for their phone (push_prefs_phase37)
  if exists (
    select 1 from push_preferences p
    where p.person_id = new.person_id and push_category(new) = any(p.muted)
  ) then
    return new;
  end if;

  begin
    select decrypted_secret into fn_url from vault.decrypted_secrets where name = 'push_function_url';
    select decrypted_secret into hook_secret from vault.decrypted_secrets where name = 'push_hook_secret';
    if fn_url is null or hook_secret is null then
      return new;
    end if;

    -- pg_net sends after the transaction commits, so the function sees the row
    perform net.http_post(
      url := fn_url,
      body := jsonb_build_object('notification_id', new.id),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', hook_secret),
      timeout_milliseconds := 10000
    );
  exception when others then
    -- Phones are a bonus; the notification itself must always be saved
    raise warning 'push not sent: %', sqlerrm;
  end;
  return new;
end;
$$;

revoke execute on function notifications_send_push() from public, anon, authenticated;
