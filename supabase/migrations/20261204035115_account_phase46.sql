-- =====================================================================
-- Veldrune account_phase46: download your data, and close your account.
--
-- export_my_data(): everything Veldrune holds about the signed-in person,
--   as one JSON document (Account > Download my data). Secrets are left out:
--   Google refresh tokens and phone notification keys.
--
-- close_my_account(): the database half of deleting an account. The
--   delete-account Edge Function calls it as the person, then removes their
--   sign-in and the stored files of any household that went with them.
--     * A household where nobody else has a login is deleted with everything
--       in it (and the people without a login it managed).
--     * Elsewhere they leave the household; if they're its only Host and
--       others have logins, nothing happens and they're told to make someone
--       else Host first.
--     * Their own things go: diets, health, rewards cards, private lists,
--       notifications, devices, settings, connections, Google link,
--       pending invitations to their email.
--     * What they shared with the household stays (recipes, list items,
--       messages, logs), under the name "Former member".
--   Safe to run twice.
-- =====================================================================

create or replace function export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := current_person_id();
begin
  if me is null then
    raise exception 'Sign in to download your data.';
  end if;

  return jsonb_build_object(
    'exported_at', now(),
    'about', 'Everything Veldrune holds about you. Things you added to a household (recipes, list items, chores) are listed where they name you as the one who added them.',
    'account', (select jsonb_build_object('email', u.email, 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at)
                  from auth.users u join people p on p.user_id = u.id where p.id = me),
    'profile', (select to_jsonb(p) from people p where p.id = me),
    'households', coalesce((select jsonb_agg(jsonb_build_object(
                    'household', h.name, 'household_id', h.id, 'role', r.name,
                    'joined', m.starts_on, 'left', m.ends_on) order by m.starts_on)
                  from memberships m join households h on h.id = m.household_id
                  join household_roles r on r.id = m.role_id where m.person_id = me), '[]'),
    'diets_and_allergies', (select to_jsonb(d) from person_diets d where d.person_id = me),
    'health', (select to_jsonb(x) from person_health x where x.person_id = me),
    'rewards_cards', coalesce((select jsonb_agg(to_jsonb(c)) from rewards_cards c where c.owner_id = me), '[]'),
    'phone_notifications', jsonb_build_object(
        'devices', (select count(*) from push_subscriptions s where s.person_id = me),
        'muted', (select to_jsonb(p) from push_preferences p where p.person_id = me)),
    'chore_view_settings', coalesce((select jsonb_agg(to_jsonb(c)) from chore_view_settings c where c.person_id = me), '[]'),
    'google_calendar', coalesce((select jsonb_agg(jsonb_build_object(
                    'google_email', c.google_email, 'calendar', c.google_calendar_id,
                    'connected_at', c.connected_at, 'last_synced_at', c.last_synced_at))
                  from calendar_connections c where c.person_id = me), '[]'),
    'connections', coalesce((select jsonb_agg(to_jsonb(c)) from connections c where me in (c.requester_id, c.addressee_id)), '[]'),
    'messages_sent', coalesce((select jsonb_agg(jsonb_build_object(
                    'conversation_id', m.conversation_id, 'sent_at', m.created_at, 'edited_at', m.edited_at,
                    'body', m.body, 'shared', m.shared_title) order by m.created_at)
                  from messages m where m.sender_id = me), '[]'),
    'conversations', coalesce((select jsonb_agg(to_jsonb(c)) from conversation_members c where c.person_id = me), '[]'),
    'notifications', coalesce((select jsonb_agg(to_jsonb(n) order by n.created_at desc)
                  from (select * from notifications where person_id = me order by created_at desc limit 500) n), '[]'),
    'recipes_added', coalesce((select jsonb_agg(to_jsonb(r)) from recipes r where r.created_by = me), '[]'),
    'recipe_comments', coalesce((select jsonb_agg(to_jsonb(c)) from recipe_comments c where c.person_id = me), '[]'),
    'recipe_photos_added', coalesce((select jsonb_agg(to_jsonb(p)) from recipe_made_photos p where p.person_id = me), '[]'),
    'lists_created', coalesce((select jsonb_agg(to_jsonb(l) || jsonb_build_object('items',
                    coalesce((select jsonb_agg(to_jsonb(i)) from list_items i where i.list_id = l.id), '[]')))
                  from lists l where l.created_by = me), '[]'),
    'list_items_added', coalesce((select jsonb_agg(to_jsonb(i)) from list_items i where i.created_by = me), '[]'),
    'events_created', coalesce((select jsonb_agg(to_jsonb(e)) from events e where e.created_by = me), '[]'),
    'chores_assigned', coalesce((select jsonb_agg(to_jsonb(c)) from chore_assignments c where c.person_id = me), '[]'),
    'one_off_chores_assigned', coalesce((select jsonb_agg(to_jsonb(c)) from one_off_chores c where c.assigned_to = me), '[]'),
    'pet_care_logged', coalesce((select jsonb_agg(to_jsonb(p)) from pet_logs p where p.done_by = me), '[]'),
    'meals_planned', coalesce((select jsonb_agg(to_jsonb(m)) from meal_plan m where m.created_by = me), '[]'),
    'garden_plantings', coalesce((select jsonb_agg(to_jsonb(g)) from garden_plantings g where g.created_by = me), '[]'),
    'shopping_items_added', coalesce((select jsonb_agg(to_jsonb(s)) from shopping_items s where s.added_by = me), '[]'),
    'prices_recorded', coalesce((select jsonb_agg(to_jsonb(s)) from shopping_prices s where s.recorded_by = me), '[]'),
    'receipts', coalesce((select jsonb_agg(to_jsonb(r)) from receipts r where me in (r.created_by, r.paid_by)), '[]'),
    'budget_bill_shares', coalesce((select jsonb_agg(to_jsonb(b)) from budget_bill_shares b where b.person_id = me), '[]'),
    'budget_charge_shares', coalesce((select jsonb_agg(to_jsonb(b)) from budget_charge_shares b where b.person_id = me), '[]'),
    'budget_payments', coalesce((select jsonb_agg(to_jsonb(b)) from budget_settlements b where me in (b.from_person, b.to_person)), '[]')
  );
end;
$$;

revoke all on function export_my_data() from public, anon;
grant execute on function export_my_data() to authenticated;

create or replace function close_my_account()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := current_person_id();
  my_email text;
  h record;
  host_role uuid;
  other_logins int;
  other_hosts int;
  gone_households uuid[] := '{}';
  gone_conversations uuid[] := '{}';
  managed uuid[];
  i int;
begin
  if me is null then
    raise exception 'Sign in to delete your account.';
  end if;
  select u.email into my_email from auth.users u join people p on p.user_id = u.id where p.id = me;

  -- First, check every household, so nothing changes if one blocks it
  for h in
    select m.id as membership_id, m.household_id, m.role_id, hh.name
      from memberships m join households hh on hh.id = m.household_id
     where m.person_id = me and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
  loop
    select id into host_role from household_roles where household_id = h.household_id and system_key = 'host';
    select count(*) into other_logins
      from memberships m join people p on p.id = m.person_id
     where m.household_id = h.household_id and m.person_id <> me and p.user_id is not null
       and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date);
    if other_logins > 0 and h.role_id = host_role then
      select count(*) into other_hosts
        from memberships m
       where m.household_id = h.household_id and m.person_id <> me and m.role_id = host_role
         and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date);
      if other_hosts = 0 then
        raise exception 'You''re the only Host of %. Make someone else its Host on the Manage tab first, then delete your account.', h.name;
      end if;
    end if;
  end loop;

  -- Then leave each household, or delete it when nobody else there has a login
  for h in
    select m.id as membership_id, m.household_id
      from memberships m
     where m.person_id = me and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
  loop
    select count(*) into other_logins
      from memberships m join people p on p.id = m.person_id
     where m.household_id = h.household_id and m.person_id <> me and p.user_id is not null
       and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date);
    if other_logins = 0 then
      -- People without a login who belong only to this household go with it
      select coalesce(array_agg(p.id), '{}') into managed
        from memberships m join people p on p.id = m.person_id
       where m.household_id = h.household_id and p.user_id is null and p.id <> me
         and not exists (select 1 from memberships o where o.person_id = p.id and o.household_id <> h.household_id);
      gone_conversations := gone_conversations || coalesce(
        (select array_agg(id) from conversations where household_id = h.household_id), '{}');
      delete from households where id = h.household_id;
      for i in 1 .. coalesce(array_length(managed, 1), 0) loop
        begin
          delete from people where id = managed[i];
        exception when foreign_key_violation then
          -- Still named somewhere outside the household: keep the row, without the name
          update people set display_name = 'Former member', handle = null where id = managed[i];
        end;
      end loop;
      gone_households := gone_households || h.household_id;
    else
      update memberships set ends_on = current_date - 1 where id = h.membership_id;
    end if;
  end loop;

  -- Their own things
  delete from person_diets where person_id = me;
  delete from person_health where person_id = me;
  delete from rewards_cards where owner_id = me;
  delete from push_subscriptions where person_id = me;
  delete from push_preferences where person_id = me;
  delete from chore_view_settings where person_id = me;
  delete from notifications where person_id = me;
  delete from budget_reminders where person_id = me;
  delete from calendar_connections where person_id = me;
  delete from sync_links where person_id = me;
  delete from connections where me in (requester_id, addressee_id);
  delete from conversation_reads where person_id = me;
  delete from message_reactions where person_id = me;
  delete from conversation_members where person_id = me;
  delete from list_items where list_id in (select id from lists where scope = 'person' and scope_ref = me);
  delete from lists where scope = 'person' and scope_ref = me;
  if my_email is not null then
    delete from household_invitations where lower(email) = lower(my_email) and status = 'pending';
  end if;

  -- What stays in households now reads "Former member"
  update people set display_name = 'Former member', handle = null, user_id = null where id = me;

  return jsonb_build_object('households', to_jsonb(gone_households), 'conversations', to_jsonb(gone_conversations));
end;
$$;

revoke all on function close_my_account() from public, anon;
grant execute on function close_my_account() to authenticated;

-- ---------- Check queries (run after applying) ----------
-- select has_function_privilege('anon', 'export_my_data()', 'execute');         -- false
-- select has_function_privilege('authenticated', 'close_my_account()', 'execute'); -- true
