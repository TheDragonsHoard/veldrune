-- =====================================================================
-- Veldrune: houseplants (phase 51)
-- Garden > Houseplants: the household's indoor plants, each identified as
-- precisely as the person likes (iNaturalist's taxon with its whole
-- classification, down to subspecies, variety or form, and GBIF's key and
-- authorship), with care routines (water, feed, mist, repot...) that come due
-- on their own schedule and a log of what was done. Every member reads and
-- edits plants and routines through row-level security, like the garden;
-- marking care done and undoing it go through functions, which move the due
-- date. People given a routine hear about it on the day (kind plant_care,
-- under the Garden switch for phones). Must run before the app that reads
-- houseplants.
-- =====================================================================

create table houseplants (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references households(id) on delete cascade,
  nickname       text check (nickname is null or char_length(trim(nickname)) between 1 and 80),
  -- The name as identified: "Cattleya dowiana var. aurea"
  scientific_name text not null check (char_length(trim(scientific_name)) between 1 and 200),
  authorship     text check (authorship is null or char_length(authorship) <= 200),
  rank           text check (rank is null or char_length(rank) <= 30),
  common_name    text check (common_name is null or char_length(common_name) <= 120),
  -- A cultivar or trade name below the botanical name ('Thai Constellation')
  cultivar       text check (cultivar is null or char_length(cultivar) <= 120),
  inat_id        bigint,
  gbif_key       bigint,
  -- [{ "rank": "family", "name": "Orchidaceae" }, ...] from kingdom down
  classification jsonb not null default '[]'::jsonb check (jsonb_typeof(classification) = 'array'),
  -- The care guide entry it follows (houseplantCare.ts), usually its genus
  care_key       text check (care_key is null or care_key ~ '^[a-z][a-z-]{1,40}$'),
  room           text check (room is null or char_length(room) <= 60),
  light_spot     text check (light_spot is null or light_spot in ('low', 'medium', 'bright_indirect', 'direct')),
  pot            text check (pot is null or char_length(pot) <= 120),
  acquired_on    date,
  photo_url      text check (photo_url is null or (photo_url ~ '^https://' and char_length(photo_url) <= 500)),
  photo_credit   text check (photo_credit is null or char_length(photo_credit) <= 300),
  notes          text check (notes is null or char_length(notes) <= 2000),
  status         text not null default 'growing' check (status in ('growing', 'gone')),
  created_by     uuid references people(id) on delete set null,
  created_at     timestamptz not null default now()
);
create index houseplants_household_idx on houseplants (household_id);

create table houseplant_care (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  plant_id      uuid not null references houseplants(id) on delete cascade,
  kind          text not null check (kind in ('water', 'fertilize', 'mist', 'rotate', 'repot', 'prune', 'clean', 'pests', 'other')),
  label         text check (label is null or char_length(trim(label)) between 1 and 80),
  every_days    int not null check (every_days between 1 and 1095),
  -- Water and mist less from November to February: the interval is half again as long
  winter_slower boolean not null default false,
  next_due      date not null,
  assigned_to   uuid references people(id) on delete set null,
  notes         text check (notes is null or char_length(notes) <= 300),
  active        boolean not null default true,
  created_at    timestamptz not null default now()
);
create index houseplant_care_due_idx on houseplant_care (household_id, next_due) where active;

create table houseplant_log (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  plant_id     uuid not null references houseplants(id) on delete cascade,
  care_id      uuid references houseplant_care(id) on delete set null,
  kind         text not null,
  done_on      date not null,
  done_by      uuid references people(id) on delete set null,
  note         text check (note is null or char_length(note) <= 500),
  prev_due     date,
  created_at   timestamptz not null default now()
);
create index houseplant_log_plant_idx on houseplant_log (plant_id, created_at desc);

-- What plant-care reminders already went out (one per person per day)
create table houseplant_reminders (
  person_id  uuid not null references people(id) on delete cascade,
  day        date not null,
  primary key (person_id, day)
);

-- ---------- Row-level security ----------
alter table houseplants enable row level security;
create policy houseplants_select on houseplants for select using (is_active_member(household_id));
create policy houseplants_insert on houseplants for insert
  with check (is_active_member(household_id) and created_by = current_person_id());
create policy houseplants_update on houseplants for update
  using (is_active_member(household_id)) with check (is_active_member(household_id));
create policy houseplants_delete on houseplants for delete using (is_active_member(household_id));

alter table houseplant_care enable row level security;
create policy houseplant_care_select on houseplant_care for select using (is_active_member(household_id));
create policy houseplant_care_insert on houseplant_care for insert
  with check (
    is_active_member(household_id)
    and exists (select 1 from houseplants p where p.id = plant_id and p.household_id = houseplant_care.household_id)
    and (assigned_to is null or exists (
      select 1 from memberships m where m.household_id = houseplant_care.household_id and m.person_id = assigned_to
        and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)))
  );
create policy houseplant_care_update on houseplant_care for update
  using (is_active_member(household_id))
  with check (
    is_active_member(household_id)
    and exists (select 1 from houseplants p where p.id = plant_id and p.household_id = houseplant_care.household_id)
    and (assigned_to is null or exists (
      select 1 from memberships m where m.household_id = houseplant_care.household_id and m.person_id = assigned_to
        and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)))
  );
create policy houseplant_care_delete on houseplant_care for delete using (is_active_member(household_id));

-- The log is written only by the functions below
alter table houseplant_log enable row level security;
create policy houseplant_log_select on houseplant_log for select using (is_active_member(household_id));

alter table houseplant_reminders enable row level security;

-- ---------- Dates ----------
-- The interval from a day: half again as long in winter for routines that slow down
create or replace function houseplant_interval(c houseplant_care, from_day date)
returns int
language sql immutable
as $$
  select case
    when c.winter_slower and extract(month from from_day)::int in (11, 12, 1, 2)
      then ceil(c.every_days * 1.5)::int
    else c.every_days
  end
$$;

-- ---------- Doing and undoing ----------
create or replace function log_houseplant_care(care_id_input uuid, done_on_input date, note_input text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  c houseplant_care%rowtype;
  today date;
  done_day date;
  log_id uuid;
begin
  select * into c from houseplant_care where id = care_id_input for update;
  if c.id is null or caller is null or not is_active_member(c.household_id) then
    raise exception 'That care task was not found.';
  end if;
  today := (now() at time zone household_time_zone(c.household_id))::date;
  done_day := coalesce(done_on_input, today);
  if done_day > today then
    raise exception 'Choose today or an earlier day.';
  end if;
  insert into houseplant_log (household_id, plant_id, care_id, kind, done_on, done_by, note, prev_due)
  values (c.household_id, c.plant_id, c.id, c.kind, done_day, caller, nullif(trim(coalesce(note_input, '')), ''), c.next_due)
  returning id into log_id;
  update houseplant_care set next_due = done_day + houseplant_interval(c, done_day) where id = c.id;
  return log_id;
end;
$$;
grant execute on function log_houseplant_care(uuid, date, text) to authenticated;

-- A note on a plant without a routine (repotted, new leaf, pests spotted)
create or replace function add_houseplant_note(plant_id_input uuid, kind_input text, done_on_input date, note_input text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  p houseplants%rowtype;
  log_id uuid;
begin
  select * into p from houseplants where id = plant_id_input;
  if p.id is null or caller is null or not is_active_member(p.household_id) then
    raise exception 'That plant was not found.';
  end if;
  if kind_input not in ('water', 'fertilize', 'mist', 'rotate', 'repot', 'prune', 'clean', 'pests', 'other', 'note') then
    raise exception 'Unknown kind of care.';
  end if;
  insert into houseplant_log (household_id, plant_id, kind, done_on, done_by, note)
  values (p.household_id, p.id, kind_input, coalesce(done_on_input, current_date), caller, nullif(trim(coalesce(note_input, '')), ''))
  returning id into log_id;
  return log_id;
end;
$$;
grant execute on function add_houseplant_note(uuid, text, date, text) to authenticated;

-- Whoever logged it, or a manager, can take it back; the latest entry for a routine puts its date back
create or replace function undo_houseplant_care(log_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  l houseplant_log%rowtype;
begin
  select * into l from houseplant_log where id = log_id_input;
  if l.id is null or not is_active_member(l.household_id) then
    raise exception 'That entry was not found.';
  end if;
  if l.done_by is distinct from current_person_id() and not has_permission(l.household_id, 'manage_content') then
    raise exception 'Only the person who logged it, or a manager, can undo it.';
  end if;
  if l.care_id is not null and l.prev_due is not null and not exists (
    select 1 from houseplant_log o where o.care_id = l.care_id and o.created_at > l.created_at
  ) then
    update houseplant_care set next_due = l.prev_due where id = l.care_id;
  end if;
  delete from houseplant_log where id = l.id;
end;
$$;
grant execute on function undo_houseplant_care(uuid) to authenticated;

-- ---------- Daily reminder ----------
-- One notification per person a day, listing their plants' care due today or overdue
create or replace function send_houseplant_reminders()
returns void
language plpgsql security definer set search_path = public
as $$
declare
  r record;
begin
  for r in
    select c.household_id, c.assigned_to as person_id,
           count(*) as n,
           string_agg(
             (case c.kind when 'water' then 'water' when 'fertilize' then 'feed' when 'mist' then 'mist'
                when 'rotate' then 'turn' when 'repot' then 'repot' when 'prune' then 'prune'
                when 'clean' then 'dust' when 'pests' then 'check for pests' else coalesce(c.label, 'care for') end)
             || ' ' || coalesce(p.nickname, p.common_name, p.scientific_name),
             ', ' order by p.nickname, p.scientific_name) as what
    from houseplant_care c
    join houseplants p on p.id = c.plant_id and p.status = 'growing'
    join people pe on pe.id = c.assigned_to and pe.user_id is not null
    where c.active and c.assigned_to is not null
      and c.next_due <= (now() at time zone household_time_zone(c.household_id))::date
      and exists (
        select 1 from memberships m where m.household_id = c.household_id and m.person_id = c.assigned_to
          and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date))
    group by c.household_id, c.assigned_to
  loop
    if not exists (
      select 1 from houseplant_reminders h
      where h.person_id = r.person_id and h.day = (now() at time zone household_time_zone(r.household_id))::date
    ) then
      insert into houseplant_reminders (person_id, day)
      values (r.person_id, (now() at time zone household_time_zone(r.household_id))::date)
      on conflict do nothing;
      insert into notifications (person_id, household_id, kind, title, body)
      values (r.person_id, r.household_id, 'plant_care',
              case when r.n = 1 then 'A houseplant needs you today' else r.n || ' houseplant jobs today' end,
              upper(left(r.what, 1)) || substr(left(r.what, 400), 2) || '.');
    end if;
  end loop;
  delete from houseplant_reminders where day < current_date - 7;
end;
$$;
revoke execute on function send_houseplant_reminders() from public, anon, authenticated;
revoke execute on function houseplant_interval(houseplant_care, date) from public, anon;

select cron.schedule('houseplant-reminders', '30 13 * * *', 'select send_houseplant_reminders()');

-- ---------- Phones: plant care goes under Garden ----------
create or replace function push_category(n notifications)
returns text
language sql stable security definer set search_path = public
as $$
  select case
    when n.kind = 'message' then
      case when (select c.kind from conversations c where c.id = n.conversation_id) = 'household'
           then 'message_household' else 'message_direct' end
    when n.kind = 'recipe_comment' then 'recipe_comment'
    when n.kind in ('chore_pushed', 'chore_scheduled', 'reward_request', 'reward_decided', 'home_due') then 'chores'
    when n.kind = 'budget_due' then 'budget_due'
    when n.kind = 'chores_done' then 'chores_done'
    when n.kind = 'deals' then 'deals'
    when n.kind in ('garden_frost', 'garden_task', 'plant_care') then 'garden'
    when n.kind in ('med_due', 'med_missed', 'med_refill') then 'meds'
    else 'other'
  end
$$;
revoke execute on function push_category(notifications) from public, anon, authenticated;

-- ---------- Check queries (run after applying) ----------
-- select relname, relrowsecurity from pg_class where relname like 'houseplant%';
-- select jobname, schedule from cron.job where jobname = 'houseplant-reminders';
