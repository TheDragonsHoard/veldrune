-- =====================================================================
-- Veldrune setup_phase47: the first-run setup guide on the overview.
--
-- People with Household settings see "Get your household set up" until
-- every step is done or they dismiss it. setup_progress() says which steps
-- are done, in one request; dismiss_setup() hides it for that person in
-- that household, on every device.
-- =====================================================================

create table if not exists setup_dismissals (
  person_id    uuid not null references people(id) on delete cascade,
  household_id uuid not null references households(id) on delete cascade,
  dismissed_at timestamptz not null default now(),
  primary key (person_id, household_id)
);

alter table setup_dismissals enable row level security;
drop policy if exists setup_dismissals_select on setup_dismissals;
create policy setup_dismissals_select on setup_dismissals for select to authenticated
  using (person_id = current_person_id());

create or replace function setup_progress(hid uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  me uuid := current_person_id();
begin
  if me is null or not is_active_member(hid) then
    raise exception 'You''re not in that household.';
  end if;

  return jsonb_build_object(
    'dismissed', exists (select 1 from setup_dismissals where person_id = me and household_id = hid),
    -- Someone else is in the household, or has been invited
    'people', exists (select 1 from memberships where household_id = hid and person_id <> me)
              or exists (select 1 from household_invitations where household_id = hid),
    -- You've said what you eat (any answer, even "none", counts once saved)
    'diets', exists (select 1 from person_diets where person_id = me),
    'store', exists (select 1 from deal_settings where household_id = hid and kroger_location_id is not null)
             or exists (select 1 from stores where household_id = hid),
    'garden', exists (select 1 from garden_settings where household_id = hid),
    'calendar', exists (select 1 from calendar_connections where household_id = hid),
    'push', exists (select 1 from push_subscriptions where person_id = me)
  );
end;
$$;

revoke all on function setup_progress(uuid) from public, anon;
grant execute on function setup_progress(uuid) to authenticated;

create or replace function dismiss_setup(hid uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := current_person_id();
begin
  if me is null or not is_active_member(hid) then
    raise exception 'You''re not in that household.';
  end if;
  insert into setup_dismissals (person_id, household_id) values (me, hid)
  on conflict do nothing;
end;
$$;

revoke all on function dismiss_setup(uuid) from public, anon;
grant execute on function dismiss_setup(uuid) to authenticated;

-- ---------- Check queries (run after applying) ----------
-- select relrowsecurity from pg_class where relname = 'setup_dismissals';   -- true
-- select has_function_privilege('anon', 'setup_progress(uuid)', 'execute'); -- false
