-- =====================================================================
-- Managing pets, and telling only the pet's owner when care is logged
--
-- A manager (manage_content) can remove a pet; its routines and care
-- history go with it, which the app says before asking.
--
-- When someone else logs care for a pet, its owner hears about it once
-- that day, not on every feeding. The notification names the pet and the
-- first task, and opens the Pets tab. People who are not the owner hear
-- nothing. notifications.pet_id also ties a notice to its pet, so it goes
-- when the pet does.
-- =====================================================================

alter table notifications
  add column if not exists pet_id uuid references pets(id) on delete cascade;
create index if not exists notifications_pet_idx
  on notifications (pet_id) where pet_id is not null;

-- ---------------------------------------------------------------------
-- 1. Removing a pet
-- ---------------------------------------------------------------------
create or replace function delete_pet(pet_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  p pets%rowtype;
begin
  select * into p from pets where id = pet_id_input;
  if p.id is null then
    raise exception 'That pet was not found.';
  end if;
  if not has_permission(p.household_id, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to manage pets.';
  end if;

  delete from pets where id = p.id;
end;
$$;
grant execute on function delete_pet(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 2. The owner hears when someone else logs their pet's care, once a day
-- ---------------------------------------------------------------------
create or replace function pet_logs_notify_owner()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  p pets%rowtype;
  doer text;
  owner_has_login boolean;
begin
  select * into p from pets where id = new.pet_id;
  if p.id is null or p.owner_id is null or p.owner_id = new.done_by then
    return new;
  end if;

  -- Only someone still in the household, with a sign-in to read it
  select exists (
    select 1 from people pe
    where pe.id = p.owner_id
      and pe.user_id is not null
      and exists (
        select 1 from memberships m
        where m.household_id = new.household_id
          and m.person_id = p.owner_id
          and m.starts_on <= current_date
          and (m.ends_on is null or m.ends_on >= current_date)
      )
  ) into owner_has_login;
  if not owner_has_login then
    return new;
  end if;

  -- One notice per pet per day, so a day of feedings doesn't fill the bell
  if exists (
    select 1 from notifications n
    where n.kind = 'pet_care'
      and n.person_id = p.owner_id
      and n.pet_id = p.id
      and n.created_at >= current_date
  ) then
    return new;
  end if;

  select display_name into doer from people where id = new.done_by;

  insert into notifications (person_id, household_id, kind, title, body, pet_id)
  values (
    p.owner_id,
    new.household_id,
    'pet_care',
    p.name || ': ' || new.title,
    coalesce(doer, 'Someone') || ' logged it. More of today''s care is on the Pets tab.',
    p.id
  );

  return new;
end;
$$;

drop trigger if exists pet_logs_notify_owner on pet_logs;
create trigger pet_logs_notify_owner
  after insert on pet_logs
  for each row execute function pet_logs_notify_owner();

-- ---------------------------------------------------------------------
-- 3. Phones: pet care rides the Chores switch
-- ---------------------------------------------------------------------
create or replace function push_category(n notifications)
returns text
language sql stable security definer set search_path = public
as $$
  select case
    when n.kind = 'message' then
      case when (select c.kind from conversations c where c.id = n.conversation_id) = 'household'
           then 'message_household' else 'message_direct' end
    when n.kind = 'recipe_comment' then 'recipe_comment'
    when n.kind in ('chore_pushed', 'chore_scheduled', 'reward_request', 'reward_decided', 'home_due', 'pet_care') then 'chores'
    when n.kind = 'budget_due' then 'budget_due'
    when n.kind = 'chores_done' then 'chores_done'
    when n.kind = 'deals' then 'deals'
    when n.kind in ('garden_frost', 'garden_task', 'plant_care') then 'garden'
    when n.kind in ('med_due', 'med_missed', 'med_refill') then 'meds'
    when n.kind = 'weekly_digest' then 'digest'
    when n.kind = 'health_appointment' then 'appointments'
    else 'other'
  end
$$;
revoke execute on function push_category(notifications) from public, anon, authenticated;

-- ---------- Check queries (run after applying) ----------
-- select proname from pg_proc where proname = 'delete_pet';                          -- one row
-- select tgname from pg_trigger where tgname = 'pet_logs_notify_owner';             -- one row
-- select column_name from information_schema.columns
--   where table_name = 'notifications' and column_name = 'pet_id';                   -- pet_id
