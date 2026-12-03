-- =====================================================================
-- Veldrune: diets, allergies and health conditions
-- Run after household_phase1.sql and roles_members_phase4b.sql, and BEFORE
-- the app that reads person_diets is deployed.
--
-- Owner, Dec 3, 2026: each person can record dietary needs and health
-- conditions; recipes, meal plans and the garden are tailored to them.
--
--   * Diets and allergies (person_diets) are shared with everyone the person
--     shares a household with, so whoever cooks can plan.
--   * Health conditions (person_health) are private to the person unless they
--     choose to share them with their households.
--   * A person edits their own. People without a login (children, relatives
--     managed by the household) are edited by anyone with the Members
--     permission in a household they belong to, who can also see their health
--     conditions.
--   * The keys are fixed lists the app understands (src/features/health/rules.ts
--     keeps the same lists); "avoid" is free text for anything else.
-- =====================================================================

create table if not exists person_diets (
  person_id   uuid primary key references people(id) on delete cascade,
  diets       text[] not null default '{}' check (diets <@ array[
    'vegetarian', 'vegan', 'pescatarian', 'gluten_free', 'dairy_free', 'low_carb', 'low_sodium',
    'halal', 'kosher', 'no_pork', 'no_alcohol', 'low_fodmap']::text[]),
  allergies   text[] not null default '{}' check (allergies <@ array[
    'milk', 'egg', 'peanut', 'tree_nut', 'soy', 'wheat', 'fish', 'shellfish', 'sesame']::text[]),
  avoid       text[] not null default '{}' check (cardinality(avoid) <= 30),
  updated_at  timestamptz not null default now()
);

create table if not exists person_health (
  person_id   uuid primary key references people(id) on delete cascade,
  conditions  text[] not null default '{}' check (conditions <@ array[
    'diabetes', 'high_blood_pressure', 'high_cholesterol', 'celiac', 'lactose_intolerance',
    'kidney_disease', 'kidney_stones', 'gout', 'reflux', 'ibs', 'blood_thinners', 'pregnancy']::text[]),
  shared      boolean not null default false,
  updated_at  timestamptz not null default now()
);

alter table person_diets enable row level security;
alter table person_health enable row level security;

-- ---------------------------------------------------------------------
-- Who may change a person's profile: themselves, or (for people with no
-- login) someone with the Members permission in a household they share
-- ---------------------------------------------------------------------
create or replace function can_manage_person(pid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select pid = current_person_id()
    or exists (
      select 1
      from people p
      join memberships theirs on theirs.person_id = p.id
      where p.id = pid
        and p.user_id is null
        and theirs.starts_on <= current_date
        and (theirs.ends_on is null or theirs.ends_on >= current_date)
        and has_permission(theirs.household_id, 'manage_members')
    )
$$;

grant execute on function can_manage_person(uuid) to authenticated;

drop policy if exists person_diets_select on person_diets;
create policy person_diets_select on person_diets for select
  using (person_id = current_person_id() or shares_household_with(person_id));

drop policy if exists person_health_select on person_health;
create policy person_health_select on person_health for select
  using (
    person_id = current_person_id()
    or (shared and shares_household_with(person_id))
    or (person_id <> current_person_id() and can_manage_person(person_id))
  );

-- ---------------------------------------------------------------------
-- Saving (the only way to write either table)
-- ---------------------------------------------------------------------
create or replace function set_person_diet(person_id_input uuid, diets_input text[], allergies_input text[], avoid_input text[])
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not can_manage_person(person_id_input) then
    raise exception 'You can only change your own diet, or that of someone you manage.';
  end if;
  insert into person_diets (person_id, diets, allergies, avoid, updated_at)
  values (
    person_id_input,
    coalesce(diets_input, '{}'),
    coalesce(allergies_input, '{}'),
    coalesce((select array_agg(left(trim(a), 60)) from unnest(avoid_input) a where trim(a) <> ''), '{}'),
    now()
  )
  on conflict (person_id) do update
    set diets = excluded.diets, allergies = excluded.allergies, avoid = excluded.avoid, updated_at = now();
end;
$$;

create or replace function set_person_health(person_id_input uuid, conditions_input text[], shared_input boolean)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not can_manage_person(person_id_input) then
    raise exception 'You can only change your own health information, or that of someone you manage.';
  end if;
  insert into person_health (person_id, conditions, shared, updated_at)
  values (person_id_input, coalesce(conditions_input, '{}'), coalesce(shared_input, false), now())
  on conflict (person_id) do update
    set conditions = excluded.conditions, shared = excluded.shared, updated_at = now();
end;
$$;

grant execute on function set_person_diet(uuid, text[], text[], text[]) to authenticated;
grant execute on function set_person_health(uuid, text[], boolean) to authenticated;

-- ---------------------------------------------------------------------
-- For the app: which of a household's people the caller may edit
-- (themselves, and managed people without a login if they manage members)
-- ---------------------------------------------------------------------
create or replace function editable_profiles(household_id_input uuid)
returns table (person_id uuid, can_edit boolean, has_login boolean)
language sql stable security definer set search_path = public
as $$
  select m.person_id, can_manage_person(m.person_id), p.user_id is not null
  from memberships m join people p on p.id = m.person_id
  where m.household_id = household_id_input
    and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
    and is_active_member(household_id_input)
$$;

grant execute on function editable_profiles(uuid) to authenticated;
