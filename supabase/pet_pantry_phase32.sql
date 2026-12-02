-- =====================================================================
-- Veldrune: pet care uses the pantry
-- Run after pets_phase7.sql, pet_chore_link_phase14.sql and
-- pantry_units_phase21.sql, and BEFORE the app that reads the new
-- pet_routines columns is deployed.
--
-- Owner, Dec 2, 2026: feeding and other pet care should come out of the
-- pantry, so pet food, kitty litter and puppy pads go on the shopping list
-- when they run low.
--
--   * A routine can use a pantry item: "Breakfast uses 1 cup of Dog food",
--     "Change pads uses 1 Puppy pad". set_routine_pantry() sets it.
--   * Logging the task, however it's logged (the Pets board, a pushed chore
--     being finished, an extra feeding), takes that amount out of the pantry.
--     Extra feedings use the pet's first feeding routine that has a link.
--   * The log remembers what it took (pet_logs.pantry_item_id, pantry_used), so
--     undoing it puts back exactly that, even if less was left than asked.
--   * When the pantry item drops to its Low at level, or runs out if it has
--     none, it goes on the shopping list, unless it's already waiting there.
-- =====================================================================

alter table pet_routines
  add column if not exists pantry_item_id uuid references pantry_items(id) on delete set null,
  add column if not exists pantry_amount numeric check (pantry_amount is null or (pantry_amount > 0 and pantry_amount <= 100000));

alter table pet_logs
  add column if not exists pantry_item_id uuid references pantry_items(id) on delete set null,
  add column if not exists pantry_used numeric check (pantry_used is null or pantry_used >= 0);

-- ---------------------------------------------------------------------
-- 1. Linking a routine to a pantry item (both null to unlink)
-- ---------------------------------------------------------------------
create or replace function set_routine_pantry(routine_id_input uuid, pantry_item_input uuid, amount_input numeric)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  hid uuid;
begin
  select household_id into hid from pet_routines where id = routine_id_input;
  if hid is null or not has_permission(hid, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to manage pet routines.';
  end if;
  if pantry_item_input is null then
    update pet_routines set pantry_item_id = null, pantry_amount = null where id = routine_id_input;
    return;
  end if;
  if not exists (select 1 from pantry_items where id = pantry_item_input and household_id = hid) then
    raise exception 'Choose an item from this household''s pantry.';
  end if;
  if amount_input is null or amount_input <= 0 or amount_input > 100000 then
    raise exception 'Enter how much each time uses.';
  end if;
  update pet_routines set pantry_item_id = pantry_item_input, pantry_amount = amount_input where id = routine_id_input;
end;
$$;

grant execute on function set_routine_pantry(uuid, uuid, numeric) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Logging a task takes from the pantry (before insert, so the log can
--    record what it took)
-- ---------------------------------------------------------------------
create or replace function pet_logs_use_pantry()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  item_id uuid;
  amount numeric;
  before_qty numeric;
  after_qty numeric;
  low_line numeric;
  item_name text;
  pet_name text;
begin
  if new.routine_id is not null then
    select r.pantry_item_id, r.pantry_amount into item_id, amount
    from pet_routines r where r.id = new.routine_id;
  elsif new.kind = 'feed' then
    -- An extra feeding uses the pet's food, from its first linked feeding routine
    select r.pantry_item_id, r.pantry_amount into item_id, amount
    from pet_routines r
    where r.pet_id = new.pet_id and r.kind = 'feed' and r.active and r.pantry_item_id is not null
    order by r.sort_order, r.created_at
    limit 1;
  end if;

  if item_id is null or amount is null then
    return new;
  end if;

  select p.quantity, p.low_at, p.name into before_qty, low_line, item_name
  from pantry_items p where p.id = item_id and p.household_id = new.household_id
  for update;
  if before_qty is null then
    return new;  -- the item was removed from the pantry
  end if;

  after_qty := greatest(0, before_qty - amount);
  update pantry_items set quantity = after_qty, updated_at = now() where id = item_id;
  new.pantry_item_id := item_id;
  new.pantry_used := before_qty - after_qty;

  -- Just dropped to low (or ran out, with no Low at set): on the list it goes
  low_line := coalesce(low_line, 0);
  if before_qty > low_line and after_qty <= low_line
     and not exists (
       select 1 from shopping_items si
       where si.household_id = new.household_id
         and si.checked_at is null
         and ingredient_key(si.name) = ingredient_key(item_name)
     )
  then
    select name into pet_name from pets where id = new.pet_id;
    insert into shopping_items (household_id, name, notes, added_by)
    values (new.household_id, item_name,
            left('Running low after ' || coalesce(pet_name, 'pet') || '''s ' || lower(new.title), 500),
            new.done_by);
  end if;

  return new;
end;
$$;

drop trigger if exists pet_logs_use_pantry on pet_logs;
create trigger pet_logs_use_pantry
  before insert on pet_logs
  for each row execute function pet_logs_use_pantry();

-- ---------------------------------------------------------------------
-- 3. Undoing a log puts back exactly what it took
-- ---------------------------------------------------------------------
create or replace function pet_logs_return_pantry()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if old.pantry_item_id is not null and coalesce(old.pantry_used, 0) > 0 then
    update pantry_items set quantity = quantity + old.pantry_used, updated_at = now()
    where id = old.pantry_item_id;
  end if;
  return old;
end;
$$;

drop trigger if exists pet_logs_return_pantry on pet_logs;
create trigger pet_logs_return_pantry
  after delete on pet_logs
  for each row execute function pet_logs_return_pantry();
