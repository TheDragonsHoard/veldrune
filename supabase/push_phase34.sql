-- =====================================================================
-- Veldrune: phone notifications (Web Push)
-- Run after messaging_notify_phase18.sql (notifications.message_count), and
-- BEFORE the app that saves push subscriptions is deployed.
--
-- Owner, Dec 2, 2026: what lands in the bell should also reach people's
-- phones, even with the app closed.
--
--   * Each phone or browser that turns notifications on is a row in
--     push_subscriptions (its push address and keys), saved and removed only
--     through save_push_subscription() and delete_push_subscription().
--     People see only their own.
--   * When a notification is created, or a message notification gains another
--     message, a trigger asks the send-push Edge Function to deliver it, using
--     pg_net (free, built into Supabase). It only calls when the person has a
--     phone signed up, and a failed call never stops the notification itself.
--   * The function's address and the secret it checks are kept in Supabase
--     Vault (push_function_url, push_hook_secret), never in this file.
--     With either missing, nothing is sent and the bell works as before.
-- =====================================================================

create extension if not exists pg_net;

create table if not exists push_subscriptions (
  id            uuid primary key default gen_random_uuid(),
  person_id     uuid not null references people(id) on delete cascade,
  endpoint      text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh        text not null check (char_length(p256dh) between 20 and 200),
  auth          text not null check (char_length(auth) between 10 and 100),
  device        text check (device is null or char_length(device) <= 200),
  created_at    timestamptz not null default now(),
  last_sent_at  timestamptz
);
create index if not exists push_subscriptions_person_idx on push_subscriptions (person_id);

alter table push_subscriptions enable row level security;

drop policy if exists push_subscriptions_select on push_subscriptions;
create policy push_subscriptions_select on push_subscriptions for select
  using (person_id = current_person_id());

-- ---------------------------------------------------------------------
-- 1. Turning notifications on and off for this phone
-- ---------------------------------------------------------------------
-- A push address belongs to one browser. If someone else signed in on it
-- before, it moves to whoever turns notifications on now.
create or replace function save_push_subscription(endpoint_input text, p256dh_input text, auth_input text, device_input text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := current_person_id();
begin
  if me is null then
    raise exception 'Sign in to turn on notifications.';
  end if;
  if endpoint_input is null or endpoint_input !~ '^https://' then
    raise exception 'This browser gave an address notifications can''t be sent to.';
  end if;

  insert into push_subscriptions (person_id, endpoint, p256dh, auth, device)
  values (me, endpoint_input, p256dh_input, auth_input, left(device_input, 200))
  on conflict (endpoint) do update
    set person_id = me, p256dh = excluded.p256dh, auth = excluded.auth,
        device = excluded.device, created_at = now(), last_sent_at = null;
end;
$$;

create or replace function delete_push_subscription(endpoint_input text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  delete from push_subscriptions
  where endpoint = endpoint_input and person_id = current_person_id();
end;
$$;

grant execute on function save_push_subscription(text, text, text, text) to authenticated;
grant execute on function delete_push_subscription(text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. New notifications go to the person's phones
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

drop trigger if exists notifications_send_push on notifications;
create trigger notifications_send_push
  after insert or update of message_count on notifications
  for each row execute function notifications_send_push();
