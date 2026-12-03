-- =====================================================================
-- Veldrune: the household's own crop varieties
-- Run after garden_phase39.sql, and BEFORE the app that reads
-- garden_varieties is deployed.
--
-- Owner, Dec 3, 2026: every kind of tomato (and of everything else). The
-- library ships curated varieties for each crop and can search Wikidata for
-- more names; this table holds the ones a household adds itself, from
-- Wikidata or typed in, with its own notes. Everyone in the household can add,
-- change and remove them, like the rest of the garden.
-- =====================================================================

create table if not exists garden_varieties (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  crop_key      text not null check (crop_key ~ '^[a-z][a-z-]{1,29}$'),
  name          text not null check (char_length(trim(name)) between 1 and 80),
  notes         text check (notes is null or char_length(notes) <= 500),
  days          integer check (days is null or days between 1 and 2000),
  -- Where it came from: typed in, or a Wikidata item (Q123)
  wikidata_id   text check (wikidata_id is null or wikidata_id ~ '^Q[0-9]{1,12}$'),
  created_by    uuid references people(id) on delete set null,
  created_at    timestamptz not null default now()
);
create unique index if not exists garden_varieties_unique_name on garden_varieties (household_id, crop_key, lower(trim(name)));

alter table garden_varieties enable row level security;

drop policy if exists garden_varieties_select on garden_varieties;
create policy garden_varieties_select on garden_varieties for select using (is_active_member(household_id));
drop policy if exists garden_varieties_insert on garden_varieties;
create policy garden_varieties_insert on garden_varieties for insert
  with check (is_active_member(household_id) and created_by = current_person_id());
drop policy if exists garden_varieties_update on garden_varieties;
create policy garden_varieties_update on garden_varieties for update
  using (is_active_member(household_id)) with check (is_active_member(household_id));
drop policy if exists garden_varieties_delete on garden_varieties;
create policy garden_varieties_delete on garden_varieties for delete using (is_active_member(household_id));

-- Varieties stay in their household
drop trigger if exists garden_varieties_keep_household on garden_varieties;
create trigger garden_varieties_keep_household before update on garden_varieties
  for each row execute function garden_keep_household();
