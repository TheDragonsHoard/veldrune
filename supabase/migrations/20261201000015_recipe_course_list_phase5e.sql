-- =====================================================================
-- Veldrune: revised recipe course list
-- Replaces the meal-based courses with dish-type courses.
-- Existing recipes are moved to the closest new course.
-- =====================================================================

-- Remove the old course rule so existing rows can be updated
alter table recipes drop constraint if exists recipes_course_check;

-- Move existing recipes to the closest new course
update recipes set course = 'main_course' where course in ('lunch', 'dinner');
update recipes set course = 'side_dish' where course = 'side';
update recipes set course = 'beverage' where course = 'drink';

-- Add the new course rule
alter table recipes add constraint recipes_course_check check (
  course is null or course in (
    'main_course', 'side_dish', 'appetizer', 'soup_salad', 'bread',
    'breakfast', 'dessert', 'snack', 'beverage', 'sauce'
  )
);

-- Recreate save_recipe with the new course list
drop function if exists save_recipe(uuid, text, text, integer, text, jsonb, text, text);

create or replace function save_recipe(
  hid uuid,
  title_input text,
  status_input text,
  servings_input integer,
  instructions_input text,
  ingredients_input jsonb,
  source_url_input text default null,
  course_input text default null
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  caller uuid := current_person_id();
  new_id uuid;
  ing jsonb;
  pos integer := 0;
  course_value text := nullif(trim(coalesce(course_input, '')), '');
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
  if course_value is not null and course_value not in (
    'main_course', 'side_dish', 'appetizer', 'soup_salad', 'bread',
    'breakfast', 'dessert', 'snack', 'beverage', 'sauce'
  ) then
    raise exception 'Choose a course from the list.';
  end if;

  insert into recipes (household_id, title, status, servings, instructions, source_url, course, created_by)
  values (
    hid,
    trim(title_input),
    status_input,
    servings_input,
    nullif(trim(coalesce(instructions_input, '')), ''),
    nullif(trim(coalesce(source_url_input, '')), ''),
    course_value,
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
