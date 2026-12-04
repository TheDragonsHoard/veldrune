-- =====================================================================
-- Veldrune: recipe source links
-- Adds a source_url to recipes and updates save_recipe to store it.
-- =====================================================================

alter table recipes
  add column if not exists source_url text
  check (source_url is null or source_url ~* '^https?://');

-- Replace the old save_recipe so the new parameter can be added cleanly
drop function if exists save_recipe(uuid, text, text, integer, text, jsonb);

create or replace function save_recipe(
  hid uuid,
  title_input text,
  status_input text,
  servings_input integer,
  instructions_input text,
  ingredients_input jsonb,
  source_url_input text default null
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  new_id uuid;
  ing jsonb;
  pos integer := 0;
begin
  if caller is null then raise exception 'Create a profile first.'; end if;
  if not is_active_member(hid) then
    raise exception 'You are not a member of this household.';
  end if;
  if status_input not in ('to_try', 'house') then
    raise exception 'Unknown recipe type.';
  end if;
  if status_input = 'house' and not has_permission(hid, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to add a house recipe.';
  end if;
  if char_length(trim(coalesce(title_input, ''))) = 0 then
    raise exception 'Give the recipe a title.';
  end if;

  insert into recipes (household_id, title, status, servings, instructions, source_url, created_by)
  values (
    hid,
    trim(title_input),
    status_input,
    servings_input,
    nullif(trim(coalesce(instructions_input, '')), ''),
    nullif(trim(coalesce(source_url_input, '')), ''),
    caller
  )
  returning id into new_id;

  for ing in select value from jsonb_array_elements(coalesce(ingredients_input, '[]'::jsonb)) loop
    if char_length(trim(coalesce(ing ->> 'name', ''))) > 0 then
      insert into recipe_ingredients (recipe_id, name, quantity, position)
      values (
        new_id,
        trim(ing ->> 'name'),
        nullif(trim(coalesce(ing ->> 'quantity', '')), ''),
        pos
      );
      pos := pos + 1;
    end if;
  end loop;

  return new_id;
end;
$$;
