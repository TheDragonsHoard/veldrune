-- =====================================================================
-- Veldrune emergency_cards_phase56: an emergency info card for each person.
--
-- Owner chose it on Dec 4, 2026: one page per person with what a
-- babysitter, a paramedic or the ER needs, readable offline and printable.
--
--   emergency_cards   one per person: pronouns, language, communication
--                     needs, blood type, date of birth, organ donor, medical
--                     notes (devices, implants, past surgery), where their
--                     wishes are kept, hospital, pharmacy, insurance,
--                     emergency contacts and doctors; who may read it
--                     (visibility) and whether it also shows their medicines
--                     and health conditions to those readers.
--
-- Who reads a card: the person, those who manage them (can_manage_person),
-- and, when visibility is 'household' (the default, since that's its
-- purpose), everyone in a household they share. Private cards are read
-- only by the person and those who manage them.
-- Medicines show to readers when the person ticks show_meds (otherwise
-- only to those who may already see them, can_see_meds); health conditions
-- likewise with show_conditions (otherwise only when shared, or to the
-- person and those who manage them). Allergies and diets always show,
-- since the household already sees them.
--
-- The table has no policies: emergency_cards(hid) reads, and
-- save_emergency_card() writes, as the person or someone who manages them.
-- export_my_data() adds the card; close_my_account() deletes it (the
-- earlier function is kept as close_my_account_base, internal).
-- =====================================================================

create or replace function emergency_people_ok(v jsonb, need_phone boolean)
returns boolean
language sql immutable
as $$
  select jsonb_typeof(v) = 'array'
     and jsonb_array_length(v) <= 6
     and not exists (
       select 1 from jsonb_array_elements(v) e
        where jsonb_typeof(e) <> 'object'
           or jsonb_typeof(e -> 'name') is distinct from 'string'
           or length(btrim(e ->> 'name')) not between 1 and 120
           or (e ? 'relation' and e -> 'relation' <> 'null'::jsonb and (jsonb_typeof(e -> 'relation') <> 'string' or length(e ->> 'relation') > 60))
           or (e ? 'phone' and e -> 'phone' <> 'null'::jsonb and (jsonb_typeof(e -> 'phone') <> 'string' or (e ->> 'phone') !~ '^[0-9+() .x#*-]{3,40}$'))
           or (need_phone and coalesce(e ->> 'phone', '') = '')
           or (select count(*) from jsonb_object_keys(e) k where k not in ('name', 'relation', 'phone')) > 0
     )
$$;

create table if not exists emergency_cards (
  person_id           uuid primary key references people(id) on delete cascade,
  visibility          text not null default 'household' check (visibility in ('household', 'private')),
  pronouns            text check (pronouns is null or length(pronouns) <= 40),
  language            text check (language is null or length(language) <= 80),
  communication       text check (communication is null or length(communication) <= 500),
  date_of_birth       date check (date_of_birth is null or date_of_birth >= date '1900-01-01'),
  blood_type          text check (blood_type is null or blood_type in ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')),
  organ_donor         boolean,
  medical_notes       text check (medical_notes is null or length(medical_notes) <= 1000),
  wishes              text check (wishes is null or length(wishes) <= 300),
  hospital            text check (hospital is null or length(hospital) <= 200),
  pharmacy            text check (pharmacy is null or length(pharmacy) <= 200),
  insurance_provider  text check (insurance_provider is null or length(insurance_provider) <= 120),
  insurance_member_id text check (insurance_member_id is null or length(insurance_member_id) <= 60),
  insurance_group     text check (insurance_group is null or length(insurance_group) <= 60),
  contacts            jsonb not null default '[]' check (emergency_people_ok(contacts, true)),
  doctors             jsonb not null default '[]' check (emergency_people_ok(doctors, false)),
  show_meds           boolean not null default false,
  show_conditions     boolean not null default false,
  updated_at          timestamptz not null default now(),
  updated_by          uuid references people(id) on delete set null
);

alter table emergency_cards enable row level security;
-- No policies: read through emergency_cards(hid), written by save_emergency_card()
revoke all on emergency_cards from authenticated, anon;

-- ---------------------------------------------------------------------
-- Everyone in a household, with what the viewer may read of their card
-- ---------------------------------------------------------------------
create or replace function emergency_cards(hid uuid)
returns table (
  person_id uuid,
  display_name text,
  has_login boolean,
  can_edit boolean,
  visible boolean,
  card jsonb,
  diets text[],
  allergies text[],
  avoid text[],
  conditions text[],
  custom_conditions text[],
  medicines jsonb
)
language sql stable security definer set search_path = public
as $$
  with members as (
    select p.id, p.display_name, p.user_id is not null as has_login, can_manage_person(p.id) as manages
      from memberships m join people p on p.id = m.person_id
     where m.household_id = hid
       and is_active_member(hid)
       and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
  ), seen as (
    select mb.*, c as card_row,
           (c.person_id is not null and (mb.manages or c.visibility = 'household')) as can_read
      from members mb left join emergency_cards c on c.person_id = mb.id
  )
  select s.id,
         s.display_name,
         s.has_login,
         s.manages,
         s.can_read,
         case when s.can_read then to_jsonb(s.card_row) - 'person_id' - 'updated_by' end,
         coalesce(d.diets, '{}'),
         coalesce(d.allergies, '{}'),
         coalesce(d.avoid, '{}'),
         case when s.manages or h.shared or (s.can_read and (s.card_row).show_conditions) then coalesce(h.conditions, '{}') else '{}' end,
         case when s.manages or h.shared or (s.can_read and (s.card_row).show_conditions)
              then coalesce((select array_agg(x ->> 'name') from jsonb_array_elements(h.custom) x), '{}') else '{}' end,
         case when can_see_meds(s.id) or (s.can_read and (s.card_row).show_meds) then
           coalesce((select jsonb_agg(jsonb_build_object('name', md.name, 'dose', md.dose, 'instructions', md.instructions, 'as_needed', cardinality(md.times) = 0) order by md.name)
                       from medications md
                      where md.person_id = s.id and md.household_id = hid and md.active
                        and md.starts_on <= current_date and (md.ends_on is null or md.ends_on >= current_date)), '[]'::jsonb)
         end
    from seen s
    left join person_diets d on d.person_id = s.id
    left join person_health h on h.person_id = s.id
   order by s.id <> current_person_id(), s.display_name
$$;
revoke all on function emergency_cards(uuid) from public, anon;
grant execute on function emergency_cards(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- Saving a card: the person, or someone who manages a person without a login
-- ---------------------------------------------------------------------
create or replace function save_emergency_card(person_id_input uuid, card_input jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  dob date := nullif(card_input ->> 'date_of_birth', '')::date;
  clean text;
begin
  if current_person_id() is null or not can_manage_person(person_id_input) then
    raise exception 'Only this person, or someone who manages them, can change their emergency card.';
  end if;
  if jsonb_typeof(card_input) <> 'object' then
    raise exception 'The card must be an object.';
  end if;
  if dob is not null and dob > current_date then
    raise exception 'The date of birth can''t be in the future.';
  end if;

  insert into emergency_cards as c (
    person_id, visibility, pronouns, language, communication, date_of_birth, blood_type, organ_donor,
    medical_notes, wishes, hospital, pharmacy, insurance_provider, insurance_member_id, insurance_group,
    contacts, doctors, show_meds, show_conditions, updated_at, updated_by)
  values (
    person_id_input,
    coalesce(card_input ->> 'visibility', 'household'),
    nullif(btrim(card_input ->> 'pronouns'), ''),
    nullif(btrim(card_input ->> 'language'), ''),
    nullif(btrim(card_input ->> 'communication'), ''),
    dob,
    nullif(card_input ->> 'blood_type', ''),
    (card_input ->> 'organ_donor')::boolean,
    nullif(btrim(card_input ->> 'medical_notes'), ''),
    nullif(btrim(card_input ->> 'wishes'), ''),
    nullif(btrim(card_input ->> 'hospital'), ''),
    nullif(btrim(card_input ->> 'pharmacy'), ''),
    nullif(btrim(card_input ->> 'insurance_provider'), ''),
    nullif(btrim(card_input ->> 'insurance_member_id'), ''),
    nullif(btrim(card_input ->> 'insurance_group'), ''),
    coalesce(card_input -> 'contacts', '[]'::jsonb),
    coalesce(card_input -> 'doctors', '[]'::jsonb),
    coalesce((card_input ->> 'show_meds')::boolean, false),
    coalesce((card_input ->> 'show_conditions')::boolean, false),
    now(),
    current_person_id())
  on conflict (person_id) do update set
    visibility = excluded.visibility, pronouns = excluded.pronouns, language = excluded.language,
    communication = excluded.communication, date_of_birth = excluded.date_of_birth, blood_type = excluded.blood_type,
    organ_donor = excluded.organ_donor, medical_notes = excluded.medical_notes, wishes = excluded.wishes,
    hospital = excluded.hospital, pharmacy = excluded.pharmacy, insurance_provider = excluded.insurance_provider,
    insurance_member_id = excluded.insurance_member_id, insurance_group = excluded.insurance_group,
    contacts = excluded.contacts, doctors = excluded.doctors, show_meds = excluded.show_meds,
    show_conditions = excluded.show_conditions, updated_at = now(), updated_by = excluded.updated_by;
end;
$$;
revoke all on function save_emergency_card(uuid, jsonb) from public, anon;
grant execute on function save_emergency_card(uuid, jsonb) to authenticated;

-- ---------------------------------------------------------------------
-- Your data download includes your card
-- ---------------------------------------------------------------------
create or replace function export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return export_my_data_base() || jsonb_build_object(
    'weather_location', (select jsonb_build_object('mode', w.mode, 'zip', w.zip, 'lat', w.lat, 'lon', w.lon, 'updated_at', w.updated_at)
                         from person_weather w where w.user_id = auth.uid()),
    'emergency_card', (select to_jsonb(c) - 'person_id' - 'updated_by' from emergency_cards c where c.person_id = current_person_id())
  );
end;
$$;
revoke all on function export_my_data() from public, anon;
grant execute on function export_my_data() to authenticated;

-- ---------------------------------------------------------------------
-- Closing an account deletes its card (the person row stays as "Former member")
-- ---------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_proc where proname = 'close_my_account_base') then
    alter function close_my_account() rename to close_my_account_base;
  end if;
end $$;
revoke all on function close_my_account_base() from public, anon, authenticated;

create or replace function close_my_account()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  me uuid := current_person_id();
  result jsonb;
begin
  result := close_my_account_base();   -- raises, changing nothing, if a household blocks it
  delete from emergency_cards where person_id = me;
  return result;
end;
$$;
revoke all on function close_my_account() from public, anon;
grant execute on function close_my_account() to authenticated;

-- Check:
--   select count(*) from emergency_cards;                       -- 0
--   select proname from pg_proc where proname in ('emergency_cards', 'save_emergency_card', 'close_my_account_base', 'emergency_people_ok');
