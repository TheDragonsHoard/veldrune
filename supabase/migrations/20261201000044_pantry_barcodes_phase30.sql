-- =====================================================================
-- Veldrune: stocking the pantry by barcode
-- Run after pantry_units_phase21.sql, and BEFORE the app that reads the new
-- pantry_items columns is deployed.
--
--   * Pantry items can carry a barcode, a brand, a product photo link, and the
--     store they came from ("where each item comes from").
--   * pantry_barcodes is the household's memory of each barcode: the name,
--     brand, usual amount, place and store it was last stocked with. Scanning
--     the same product again fills all of that in, even if Open Food Facts
--     (the free product database the app asks first) doesn't know it.
--   * stock_pantry_from_scan() adds what was scanned: to the given pantry
--     item, or to one with the same barcode, or as a new item. It remembers
--     the barcode either way.
-- =====================================================================

alter table pantry_items
  add column if not exists barcode text check (barcode is null or barcode ~ '^[0-9]{6,14}$'),
  add column if not exists brand text check (brand is null or char_length(brand) <= 80),
  add column if not exists store_id uuid references stores(id) on delete set null,
  add column if not exists image_url text check (image_url is null or (image_url ~ '^https://' and char_length(image_url) <= 500));

create index if not exists pantry_items_barcode_idx on pantry_items (household_id, barcode) where barcode is not null;

create table if not exists pantry_barcodes (
  household_id  uuid not null references households(id) on delete cascade,
  barcode       text not null check (barcode ~ '^[0-9]{6,14}$'),
  name          text not null check (char_length(trim(name)) between 1 and 120),
  brand         text check (brand is null or char_length(brand) <= 80),
  quantity      numeric check (quantity is null or quantity > 0),
  unit          text check (unit is null or char_length(unit) <= 20),
  location      text check (location is null or location in ('pantry', 'fridge', 'freezer')),
  store_id      uuid references stores(id) on delete set null,
  image_url     text check (image_url is null or (image_url ~ '^https://' and char_length(image_url) <= 500)),
  updated_at    timestamptz not null default now(),
  primary key (household_id, barcode)
);

alter table pantry_barcodes enable row level security;
drop policy if exists pantry_barcodes_select on pantry_barcodes;
create policy pantry_barcodes_select on pantry_barcodes for select
  using (is_active_member(household_id));

-- Adds a scanned product to the pantry. Returns the pantry item's id and
-- whether it topped up an existing item.
create or replace function stock_pantry_from_scan(
  hid uuid,
  barcode_input text,
  name_input text,
  brand_input text,
  amount_input numeric,
  unit_input text,
  location_input text,
  store_input uuid,
  expires_input date,
  image_input text,
  pantry_item_input uuid
)
returns table (pantry_item_id uuid, added_to_existing boolean)
language plpgsql security definer set search_path = public
as $$
#variable_conflict use_column
declare
  me uuid := current_person_id();
  code text := nullif(regexp_replace(coalesce(barcode_input, ''), '\s', '', 'g'), '');
  item_id uuid := pantry_item_input;
  clean_name text := trim(coalesce(name_input, ''));
  clean_brand text := nullif(trim(coalesce(brand_input, '')), '');
  clean_unit text := coalesce(nullif(trim(coalesce(unit_input, '')), ''), 'each');
  clean_image text := case when image_input ~ '^https://' then left(image_input, 500) end;
  existing boolean := false;
begin
  if not is_active_member(hid) then
    raise exception 'That household was not found.';
  end if;
  if code is not null and code !~ '^[0-9]{6,14}$' then
    raise exception 'That doesn''t look like a barcode. They''re 6 to 14 digits.';
  end if;
  if char_length(clean_name) not between 1 and 120 then
    raise exception 'Give the item a name.';
  end if;
  if amount_input is null or amount_input <= 0 or amount_input > 100000 then
    raise exception 'Enter how much to add.';
  end if;
  if location_input not in ('pantry', 'fridge', 'freezer') then
    raise exception 'Choose pantry, fridge or freezer.';
  end if;
  if store_input is not null and not exists (select 1 from stores where id = store_input and household_id = hid) then
    raise exception 'That store isn''t one of this household''s.';
  end if;

  -- Which item it goes to: the one chosen, else one with this barcode
  if item_id is not null then
    if not exists (select 1 from pantry_items where id = item_id and household_id = hid) then
      raise exception 'That pantry item was not found.';
    end if;
  elsif code is not null then
    select id into item_id from pantry_items
    where household_id = hid and barcode = code
    order by updated_at desc limit 1;
  end if;

  if item_id is not null then
    existing := true;
    update pantry_items set
      quantity = quantity + amount_input,
      barcode = coalesce(barcode, code),
      brand = coalesce(brand, clean_brand),
      store_id = coalesce(store_input, store_id),
      image_url = coalesce(image_url, clean_image),
      expires_on = coalesce(expires_input, expires_on),
      updated_at = now()
    where id = item_id;
  else
    insert into pantry_items (household_id, name, quantity, unit, location, expires_on, added_by,
                              barcode, brand, store_id, image_url)
    values (hid, clean_name, amount_input, left(clean_unit, 20), location_input, expires_input, me,
            code, clean_brand, store_input, clean_image)
    returning id into item_id;
  end if;

  -- Remember this product for next time
  if code is not null then
    insert into pantry_barcodes (household_id, barcode, name, brand, quantity, unit, location, store_id, image_url, updated_at)
    values (hid, code, clean_name, clean_brand, amount_input, left(clean_unit, 20), location_input, store_input, clean_image, now())
    on conflict (household_id, barcode) do update set
      name = excluded.name,
      brand = coalesce(excluded.brand, pantry_barcodes.brand),
      quantity = excluded.quantity,
      unit = excluded.unit,
      location = excluded.location,
      store_id = coalesce(excluded.store_id, pantry_barcodes.store_id),
      image_url = coalesce(excluded.image_url, pantry_barcodes.image_url),
      updated_at = now();
  end if;

  pantry_item_id := item_id;
  added_to_existing := existing;
  return next;
end;
$$;

grant execute on function stock_pantry_from_scan(uuid, text, text, text, numeric, text, text, uuid, date, text, uuid) to authenticated;
