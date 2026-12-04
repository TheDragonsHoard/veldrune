-- =====================================================================
-- Veldrune account_fix_phase46b: close_my_account() for someone who joined
-- a household today. A membership can't end before it starts, so one that
-- began today is removed instead of ended yesterday. Otherwise unchanged.
-- =====================================================================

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
      -- Ended yesterday, so they're out today; a membership that began today is removed instead
      update memberships set ends_on = current_date - 1 where id = h.membership_id and starts_on < current_date;
      delete from memberships where id = h.membership_id and starts_on >= current_date;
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
