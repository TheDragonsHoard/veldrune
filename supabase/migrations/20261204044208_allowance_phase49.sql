-- =====================================================================
-- Veldrune allowance_phase49: chores that earn points, an allowance and rewards.
--
-- Owner decisions (Dec 3, 2026): points, shown as money (one point is one
-- cent); the Host can turn the allowance off; and the Host can set up a
-- rewards list of their own, bought with points.
--
--   allowance_settings   per household: money_on (show points as dollars and
--                        record payouts), rewards_on (the rewards list).
--                        Points are earned while either is on.
--   chore_definitions.points, one_off_chores.points   what a chore is worth
--   points_ledger        every earning and spending: chores, bonuses,
--                        payouts, rewards, adjustments
--   rewards              the Host's list: a title, a cost in points
--   reward_requests      a member asks; the Host approves (points are taken
--                        then) or declines
--
-- A chore marked done earns its points for the person it was given to
-- (a parent ticking a child's chore still pays the child); un-ticking takes
-- them back. "The Host" is anyone with Household settings (manage_household).
-- Each person sees their own points; the Host sees everyone's; people who
-- manage someone without a login see theirs. All writes go through functions.
-- =====================================================================

create table if not exists allowance_settings (
  household_id uuid primary key references households(id) on delete cascade,
  money_on     boolean not null default false,
  rewards_on   boolean not null default false,
  updated_at   timestamptz not null default now()
);

alter table chore_definitions add column if not exists points integer not null default 0 check (points between 0 and 100000);
alter table one_off_chores add column if not exists points integer not null default 0 check (points between 0 and 100000);

create table if not exists rewards (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  title        text not null check (length(btrim(title)) between 1 and 120),
  description  text check (description is null or length(description) <= 300),
  cost         integer not null check (cost between 1 and 1000000),
  active       boolean not null default true,
  created_by   uuid references people(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index if not exists rewards_household_idx on rewards (household_id);

create table if not exists reward_requests (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  reward_id    uuid references rewards(id) on delete set null,
  reward_title text not null,
  cost         integer not null,
  person_id    uuid not null references people(id) on delete cascade,
  status       text not null default 'requested' check (status in ('requested', 'approved', 'declined')),
  requested_by uuid references people(id) on delete set null,
  requested_at timestamptz not null default now(),
  decided_by   uuid references people(id) on delete set null,
  decided_at   timestamptz
);
create index if not exists reward_requests_household_idx on reward_requests (household_id, status);

create table if not exists points_ledger (
  id                uuid primary key default gen_random_uuid(),
  household_id      uuid not null references households(id) on delete cascade,
  person_id         uuid not null references people(id) on delete cascade,
  amount            integer not null check (amount <> 0),
  kind              text not null check (kind in ('chore', 'bonus', 'payout', 'reward', 'adjust')),
  note              text check (note is null or length(note) <= 200),
  chore_assignment_id uuid unique references chore_assignments(id) on delete set null,
  one_off_chore_id  uuid unique references one_off_chores(id) on delete set null,
  reward_request_id uuid unique references reward_requests(id) on delete set null,
  created_by        uuid references people(id) on delete set null,
  created_at        timestamptz not null default now()
);
create index if not exists points_ledger_person_idx on points_ledger (household_id, person_id, created_at desc);

-- ---------------------------------------------------------------------
-- Who sees whose points
-- ---------------------------------------------------------------------
create or replace function can_see_points(hid uuid, pid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select is_active_member(hid)
     and (pid = current_person_id() or has_permission(hid, 'manage_household') or can_manage_person(pid))
$$;
grant execute on function can_see_points(uuid, uuid) to authenticated;

alter table allowance_settings enable row level security;
alter table rewards enable row level security;
alter table reward_requests enable row level security;
alter table points_ledger enable row level security;

drop policy if exists allowance_settings_select on allowance_settings;
create policy allowance_settings_select on allowance_settings for select to authenticated
  using (is_active_member(household_id));
drop policy if exists rewards_select on rewards;
create policy rewards_select on rewards for select to authenticated
  using (is_active_member(household_id));
drop policy if exists reward_requests_select on reward_requests;
create policy reward_requests_select on reward_requests for select to authenticated
  using (can_see_points(household_id, person_id));
drop policy if exists points_ledger_select on points_ledger;
create policy points_ledger_select on points_ledger for select to authenticated
  using (can_see_points(household_id, person_id));

revoke insert, update, delete on allowance_settings, rewards, reward_requests, points_ledger from authenticated, anon;

-- ---------------------------------------------------------------------
-- Earning: chores marked done pay their points; un-ticking takes them back
-- ---------------------------------------------------------------------
create or replace function allowance_is_on(hid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce((select money_on or rewards_on from allowance_settings where household_id = hid), false)
$$;
grant execute on function allowance_is_on(uuid) to authenticated;

create or replace function chore_assignments_points()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  d chore_definitions%rowtype;
begin
  if new.status = 'done' and old.status is distinct from 'done' then
    select * into d from chore_definitions where id = new.definition_id;
    if d.points > 0 and allowance_is_on(d.household_id) then
      insert into points_ledger (household_id, person_id, amount, kind, note, chore_assignment_id, created_by)
      values (d.household_id, new.person_id, d.points, 'chore', d.title, new.id, coalesce(new.done_by, current_person_id()))
      on conflict (chore_assignment_id) do nothing;
    end if;
  elsif old.status = 'done' and new.status is distinct from 'done' then
    delete from points_ledger where chore_assignment_id = new.id;
  end if;
  return new;
end;
$$;
drop trigger if exists chore_assignments_points on chore_assignments;
create trigger chore_assignments_points
  after update of status on chore_assignments
  for each row execute function chore_assignments_points();

create or replace function one_off_chores_points()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.status = 'done' and old.status is distinct from 'done' then
    if new.points > 0 and allowance_is_on(new.household_id) then
      insert into points_ledger (household_id, person_id, amount, kind, note, one_off_chore_id, created_by)
      values (new.household_id, new.assigned_to, new.points, 'chore', new.title, new.id, coalesce(new.done_by, current_person_id()))
      on conflict (one_off_chore_id) do nothing;
    end if;
  elsif old.status = 'done' and new.status is distinct from 'done' then
    delete from points_ledger where one_off_chore_id = new.id;
  end if;
  return new;
end;
$$;
drop trigger if exists one_off_chores_points on one_off_chores;
create trigger one_off_chores_points
  after update of status on one_off_chores
  for each row execute function one_off_chores_points();

-- ---------------------------------------------------------------------
-- The Host's settings and values
-- ---------------------------------------------------------------------
create or replace function set_allowance_settings(hid uuid, money_on_input boolean, rewards_on_input boolean)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not has_permission(hid, 'manage_household') then
    raise exception 'Only the Host can change the allowance.';
  end if;
  insert into allowance_settings (household_id, money_on, rewards_on)
  values (hid, coalesce(money_on_input, false), coalesce(rewards_on_input, false))
  on conflict (household_id) do update
    set money_on = excluded.money_on, rewards_on = excluded.rewards_on, updated_at = now();
end;
$$;
grant execute on function set_allowance_settings(uuid, boolean, boolean) to authenticated;

create or replace function set_chore_points(definition_id_input uuid, points_input integer)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  hid uuid;
begin
  select household_id into hid from chore_definitions where id = definition_id_input;
  if hid is null or not has_permission(hid, 'manage_household') then
    raise exception 'Only the Host can set what chores are worth.';
  end if;
  update chore_definitions set points = greatest(coalesce(points_input, 0), 0) where id = definition_id_input;
end;
$$;
grant execute on function set_chore_points(uuid, integer) to authenticated;

create or replace function set_one_off_points(one_off_id_input uuid, points_input integer)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  hid uuid;
begin
  select household_id into hid from one_off_chores where id = one_off_id_input;
  if hid is null or not has_permission(hid, 'manage_household') then
    raise exception 'Only the Host can set what chores are worth.';
  end if;
  update one_off_chores set points = greatest(coalesce(points_input, 0), 0) where id = one_off_id_input;
end;
$$;
grant execute on function set_one_off_points(uuid, integer) to authenticated;

-- A bonus (positive), a payout of money (recorded as negative), or a correction
create or replace function add_points(hid uuid, person_id_input uuid, amount_input integer, kind_input text, note_input text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not has_permission(hid, 'manage_household') then
    raise exception 'Only the Host can give or pay out points.';
  end if;
  if kind_input not in ('bonus', 'payout', 'adjust') or coalesce(amount_input, 0) = 0 then
    raise exception 'Enter an amount.';
  end if;
  if not exists (select 1 from memberships where household_id = hid and person_id = person_id_input
                  and starts_on <= current_date and (ends_on is null or ends_on >= current_date)) then
    raise exception 'That person isn''t in this household.';
  end if;
  insert into points_ledger (household_id, person_id, amount, kind, note, created_by)
  values (hid, person_id_input,
          case when kind_input = 'payout' then -abs(amount_input)
               when kind_input = 'bonus' then abs(amount_input)
               else amount_input end,
          kind_input, nullif(btrim(note_input), ''), current_person_id());
end;
$$;
grant execute on function add_points(uuid, uuid, integer, text, text) to authenticated;

create or replace function delete_points_entry(entry_id uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  e points_ledger%rowtype;
begin
  select * into e from points_ledger where id = entry_id;
  if e.id is null or not has_permission(e.household_id, 'manage_household') then
    raise exception 'Only the Host can remove an entry.';
  end if;
  if e.kind in ('chore', 'reward') then
    raise exception 'Un-tick the chore, or decline the reward, instead.';
  end if;
  delete from points_ledger where id = e.id;
end;
$$;
grant execute on function delete_points_entry(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Balances
-- ---------------------------------------------------------------------
create or replace function points_balances(hid uuid)
returns table (person_id uuid, display_name text, balance bigint, earned_this_week bigint, pending bigint)
language sql stable security definer set search_path = public
as $$
  select p.id, p.display_name,
         coalesce((select sum(amount) from points_ledger l where l.household_id = hid and l.person_id = p.id), 0),
         coalesce((select sum(amount) from points_ledger l where l.household_id = hid and l.person_id = p.id
                    and l.amount > 0 and l.created_at >= date_trunc('week', now() + interval '1 day') - interval '1 day'), 0),
         coalesce((select sum(cost) from reward_requests r where r.household_id = hid and r.person_id = p.id and r.status = 'requested'), 0)
    from memberships m join people p on p.id = m.person_id
   where m.household_id = hid
     and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
     and can_see_points(hid, p.id)
   order by p.id <> current_person_id(), p.display_name
$$;
grant execute on function points_balances(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Rewards
-- ---------------------------------------------------------------------
create or replace function save_reward(reward_id_input uuid, hid uuid, title_input text, description_input text, cost_input integer, active_input boolean)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  new_id uuid;
begin
  if not has_permission(hid, 'manage_household') then
    raise exception 'Only the Host can change the rewards.';
  end if;
  if reward_id_input is null then
    insert into rewards (household_id, title, description, cost, active, created_by)
    values (hid, btrim(title_input), nullif(btrim(description_input), ''), cost_input, coalesce(active_input, true), current_person_id())
    returning id into new_id;
    return new_id;
  end if;
  update rewards set title = btrim(title_input), description = nullif(btrim(description_input), ''),
                     cost = cost_input, active = coalesce(active_input, true)
   where id = reward_id_input and household_id = hid;
  if not found then
    raise exception 'That reward wasn''t found.';
  end if;
  return reward_id_input;
end;
$$;
grant execute on function save_reward(uuid, uuid, text, text, integer, boolean) to authenticated;

create or replace function delete_reward(reward_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  hid uuid;
begin
  select household_id into hid from rewards where id = reward_id_input;
  if hid is null or not has_permission(hid, 'manage_household') then
    raise exception 'Only the Host can change the rewards.';
  end if;
  delete from rewards where id = reward_id_input;
end;
$$;
grant execute on function delete_reward(uuid) to authenticated;

create or replace function balance_of(hid uuid, pid uuid)
returns bigint
language sql stable security definer set search_path = public
as $$
  select coalesce(sum(amount), 0) from points_ledger where household_id = hid and person_id = pid
$$;
revoke all on function balance_of(uuid, uuid) from public, anon, authenticated;

-- Asked by the person, or by someone who manages them. Points are held, not taken, until approved.
create or replace function request_reward(reward_id_input uuid, person_id_input uuid)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  r rewards%rowtype;
  held bigint;
  new_id uuid;
  host uuid;
  who text;
begin
  select * into r from rewards where id = reward_id_input;
  if r.id is null or not r.active or not is_active_member(r.household_id) then
    raise exception 'That reward wasn''t found.';
  end if;
  if not coalesce((select rewards_on from allowance_settings where household_id = r.household_id), false) then
    raise exception 'Rewards are turned off.';
  end if;
  if not can_manage_person(person_id_input) then
    raise exception 'You can only ask for yourself, or for someone you manage.';
  end if;
  select coalesce(sum(cost), 0) into held from reward_requests
   where household_id = r.household_id and person_id = person_id_input and status = 'requested';
  if balance_of(r.household_id, person_id_input) - held < r.cost then
    raise exception 'Not enough points yet.';
  end if;
  insert into reward_requests (household_id, reward_id, reward_title, cost, person_id, requested_by)
  values (r.household_id, r.id, r.title, r.cost, person_id_input, current_person_id())
  returning id into new_id;

  select display_name into who from people where id = person_id_input;
  for host in
    select distinct m.person_id from memberships m join people p on p.id = m.person_id
     where m.household_id = r.household_id and p.user_id is not null
       and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
       and person_has_permission(m.person_id, r.household_id, 'manage_household')
       and m.person_id <> current_person_id()
  loop
    insert into notifications (person_id, household_id, kind, title, body)
    values (host, r.household_id, 'reward_request', left(who || ' would like: ' || r.title, 120), 'Approve or decline it on Chores > Rewards.');
  end loop;
  return new_id;
end;
$$;
grant execute on function request_reward(uuid, uuid) to authenticated;

create or replace function decide_reward(request_id_input uuid, approve boolean)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  q reward_requests%rowtype;
  person_login uuid;
begin
  select * into q from reward_requests where id = request_id_input;
  if q.id is null then
    raise exception 'That request wasn''t found.';
  end if;
  -- The Host decides; the person (or whoever asked) may withdraw their own request
  if not has_permission(q.household_id, 'manage_household')
     and not (approve = false and (q.requested_by = current_person_id() or q.person_id = current_person_id())) then
    raise exception 'Only the Host can approve rewards.';
  end if;
  if q.status <> 'requested' then
    raise exception 'That request was already decided.';
  end if;
  if approve and balance_of(q.household_id, q.person_id) < q.cost then
    raise exception 'They don''t have enough points any more.';
  end if;
  update reward_requests set status = case when approve then 'approved' else 'declined' end,
                             decided_by = current_person_id(), decided_at = now()
   where id = q.id;
  if approve then
    insert into points_ledger (household_id, person_id, amount, kind, note, reward_request_id, created_by)
    values (q.household_id, q.person_id, -q.cost, 'reward', q.reward_title, q.id, current_person_id());
  end if;
  select p.user_id into person_login from people p where p.id = q.person_id;
  if person_login is not null and q.person_id <> current_person_id() then
    insert into notifications (person_id, household_id, kind, title, body)
    values (q.person_id, q.household_id, 'reward_decided',
            left(case when approve then 'Approved: ' else 'Not this time: ' end || q.reward_title, 120),
            case when approve then q.cost || ' points spent.' else 'Your points weren''t spent.' end);
  end if;
end;
$$;
grant execute on function decide_reward(uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------
-- Phones: reward notifications go with chores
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
    when n.kind in ('chore_pushed', 'chore_scheduled', 'reward_request', 'reward_decided') then 'chores'
    when n.kind = 'budget_due' then 'budget_due'
    when n.kind = 'chores_done' then 'chores_done'
    when n.kind = 'deals' then 'deals'
    when n.kind in ('garden_frost', 'garden_task') then 'garden'
    when n.kind in ('med_due', 'med_missed', 'med_refill') then 'meds'
    else 'other'
  end
$$;
revoke execute on function push_category(notifications) from public, anon, authenticated;

-- ---------- Check queries (run after applying) ----------
-- select relname, relrowsecurity from pg_class where relname in ('allowance_settings', 'rewards', 'reward_requests', 'points_ledger');
-- select column_name from information_schema.columns where table_name = 'chore_definitions' and column_name = 'points';
