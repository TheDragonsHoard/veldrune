-- =====================================================================
-- Veldrune: store rewards cards
-- Run after shopping_kitchen_phase5.sql (stores), and BEFORE the app that
-- reads rewards_cards is deployed.
--
-- Owner, Dec 2, 2026: each person keeps their own cards, private by default,
-- and can share a card with the household (a family Costco or Kroger card
-- anyone can show at the checkout).
--
--   * Only the owner can add, change or remove their cards.
--   * A card is seen by its owner, and by everyone in the household once shared.
--     Nobody else, Host included, sees a card that isn't shared.
--   * The barcode is stored as read (value and format) so the app can draw it
--     for the cashier to scan. Points and balances are typed in by the person;
--     stores have no public way to fetch them, and nothing is sent anywhere.
-- =====================================================================

create table if not exists rewards_cards (
  id              uuid primary key default gen_random_uuid(),
  household_id    uuid not null references households(id) on delete cascade,
  owner_id        uuid not null references people(id) on delete cascade,
  store_id        uuid references stores(id) on delete set null,
  program_name    text not null check (char_length(trim(program_name)) between 1 and 60),
  member_number   text check (member_number is null or char_length(member_number) <= 60),
  barcode_value   text check (barcode_value is null or char_length(barcode_value) <= 200),
  -- As the scanner names it: code_128, ean_13, qr_code, ...; null draws the number as Code 128
  barcode_format  text check (barcode_format is null or barcode_format ~ '^[a-z0-9_]{2,20}$'),
  points          numeric check (points is null or (points >= 0 and points <= 100000000)),
  points_label    text check (points_label is null or char_length(points_label) <= 30),
  expires_on      date,
  notes           text check (notes is null or char_length(notes) <= 300),
  shared          boolean not null default false,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  check (member_number is not null or barcode_value is not null)
);
create index if not exists rewards_cards_household_idx on rewards_cards (household_id, owner_id);

alter table rewards_cards enable row level security;

drop policy if exists rewards_cards_select on rewards_cards;
create policy rewards_cards_select on rewards_cards for select
  using (is_active_member(household_id) and (owner_id = current_person_id() or shared));

drop policy if exists rewards_cards_insert on rewards_cards;
create policy rewards_cards_insert on rewards_cards for insert
  with check (
    is_active_member(household_id)
    and owner_id = current_person_id()
    and (store_id is null or exists (select 1 from stores s where s.id = store_id and s.household_id = rewards_cards.household_id))
  );

drop policy if exists rewards_cards_update on rewards_cards;
create policy rewards_cards_update on rewards_cards for update
  using (owner_id = current_person_id() and is_active_member(household_id))
  with check (
    owner_id = current_person_id()
    and is_active_member(household_id)
    and (store_id is null or exists (select 1 from stores s where s.id = store_id and s.household_id = rewards_cards.household_id))
  );

drop policy if exists rewards_cards_delete on rewards_cards;
create policy rewards_cards_delete on rewards_cards for delete
  using (owner_id = current_person_id());
