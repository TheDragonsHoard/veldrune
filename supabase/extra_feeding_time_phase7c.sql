-- =====================================================================
-- Veldrune: extra feedings at a chosen time
-- Replaces log_extra_pet_feeding() to accept a time and a label.
-- =====================================================================

drop function if exists log_extra_pet_feeding(uuid, date, text);

create or replace function log_extra_pet_feeding(
  pet_id_input uuid,
  day_input date,
  note_input text,
  done_at_input timestamptz default null,
  label_input text default 'Extra feeding'
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  p pets%rowtype;
  caller uuid := current_person_id();
  when_value timestamptz := coalesce(done_at_input, now());
  title_value text := coalesce(nullif(trim(coalesce(label_input, '')), ''), 'Extra feeding');
  new_id uuid;
begin
  select * into p from pets where id = pet_id_input;
  if p.id is null then
    raise exception 'That pet was not found.';
  end if;
  if caller is null or not is_active_member(p.household_id) then
    raise exception 'You are not a member of this household.';
  end if;

  -- Compared as instants, so the server's time zone doesn't matter
  if when_value > now() + interval '5 minutes' then
    raise exception 'That time hasn''t happened yet. Choose the current time or earlier.';
  end if;
  if when_value < now() - interval '7 days' then
    raise exception 'Feedings can only be logged for the past week.';
  end if;
  if char_length(title_value) > 60 then
    raise exception 'That label is too long.';
  end if;

  insert into pet_logs
    (household_id, pet_id, routine_id, kind, title, done_at, done_by, logged_on, note)
  values
    (p.household_id, p.id, null, 'feed', title_value, when_value, caller, day_input,
     nullif(trim(coalesce(note_input, '')), ''))
  returning id into new_id;

  return new_id;
end;
$$;
