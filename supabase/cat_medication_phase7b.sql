-- =====================================================================
-- Veldrune: add the cat's medication to the default routine
-- Adds the pill to existing households and to the setup function.
-- =====================================================================

-- Add the pill to any cat that doesn't already have a medication task
insert into pet_routines
  (household_id, pet_id, kind, title, detail, time_of_day, frequency, weekdays, sort_order)
select
  p.household_id,
  p.id,
  'medication',
  'Morning pill',
  'Given with the morning meal. Dose per the vet''s label.',
  'morning',
  'daily',
  null,
  12
from pets p
where p.species = 'cat'
  and not exists (
    select 1 from pet_routines r
    where r.pet_id = p.id and r.kind = 'medication' and r.time_of_day = 'morning'
  );

insert into pet_routines
  (household_id, pet_id, kind, title, detail, time_of_day, frequency, weekdays, sort_order)
select
  p.household_id,
  p.id,
  'medication',
  'Evening pill',
  'Given with the evening meal. Dose per the vet''s label.',
  'evening',
  'daily',
  null,
  22
from pets p
where p.species = 'cat'
  and not exists (
    select 1 from pet_routines r
    where r.pet_id = p.id and r.kind = 'medication' and r.time_of_day = 'evening'
  );

-- Update the default setup for households created later.
-- The setup function only runs when a household has no pets yet.
create or replace function add_default_pets(hid uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  dog_id uuid;
  cat_id uuid;
begin
  if not has_permission(hid, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to set up pets.';
  end if;
  if exists (select 1 from pets where household_id = hid) then
    return;
  end if;

  insert into pets (household_id, name, species, notes)
  values (hid, 'Dog', 'dog', 'Goes outside, and also uses puppy pads.')
  returning id into dog_id;

  insert into pets (household_id, name, species)
  values (hid, 'Cat', 'cat')
  returning id into cat_id;

  insert into pet_routines
    (household_id, pet_id, kind, title, detail, time_of_day, frequency, weekdays, sort_order)
  values
    (hid, dog_id, 'feed', 'Morning feeding (half can)',
      'Half a can of wet food, given with the morning pill.', 'morning', 'daily', null, 10),
    (hid, dog_id, 'medication', 'Morning pill',
      'Given with the morning meal. Dose per the vet''s label.', 'morning', 'daily', null, 11),
    (hid, dog_id, 'feed', 'Morning feeding (split can, 1 of 2)',
      'First of two portions from one can.', 'morning', 'daily', null, 20),
    (hid, dog_id, 'feed', 'Morning feeding (split can, 2 of 2)',
      'Second portion from the same can.', 'morning', 'daily', null, 21),
    (hid, dog_id, 'feed', 'Evening feeding (can)',
      'One can of wet food.', 'evening', 'daily', null, 30),
    (hid, dog_id, 'feed', 'Night feeding (half can)',
      'Half a can of wet food, given with the night pill.', 'night', 'daily', null, 40),
    (hid, dog_id, 'medication', 'Night pill',
      'Given with the night meal. Dose per the vet''s label.', 'night', 'daily', null, 41),
    (hid, dog_id, 'puppy_pads', 'Change puppy pads (morning)',
      'Swap soiled pads for clean ones.', 'morning', 'daily', null, 50),
    (hid, dog_id, 'puppy_pads', 'Change puppy pads (evening)',
      'Swap soiled pads for clean ones.', 'evening', 'daily', null, 51),
    (hid, dog_id, 'puppy_pads', 'Deep clean pad area and bin',
      'Wash the bin and the floor under the pads.', 'anytime', 'weekly', '{0}', 60),
    (hid, cat_id, 'feed', 'Morning feeding (canned)',
      'Canned food. Set the portion to match the usual amount.', 'morning', 'daily', null, 10),
    (hid, cat_id, 'medication', 'Morning pill',
      'Given with the morning meal. Dose per the vet''s label.', 'morning', 'daily', null, 12),
    (hid, cat_id, 'feed', 'Evening feeding (canned)',
      'Canned food. Set the portion to match the usual amount.', 'evening', 'daily', null, 20),
    (hid, cat_id, 'medication', 'Evening pill',
      'Given with the evening meal. Dose per the vet''s label.', 'evening', 'daily', null, 22),
    (hid, cat_id, 'litter', 'Scoop litter box',
      null, 'anytime', 'daily', null, 30),
    (hid, cat_id, 'litter', 'Full litter change',
      'Empty and refill the box.', 'anytime', 'weekly', '{6}', 40);
end;
$$;
