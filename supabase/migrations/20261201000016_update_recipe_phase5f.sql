-- =====================================================================
-- Veldrune: edit recipes
-- Updates a recipe's details, course, and ingredients in one step.
-- =====================================================================

create or replace function update_recipe(
  recipe_id_input uuid,
  title_input text,
  status_input text,
  servings_input integer,
  instructions_input text,
  ingredients_input jsonb,
  source_url_input text default null,
  course_input text default null
)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  r recipes%rowtype;
  caller uuid := current_person_id();
  course_value text := nullif(trim(coalesce(course_input, '')), '');
  ing jsonb;
  pos integer := 0;
begin
  select * into r from recipes where id = recipe_id_input;
  if r.id is null then
    raise exception 'That recipe was not found.';
  end if;
  if caller is null or not is_active_member(r.household_id) then
    raise exception 'You are not a member of this household.';
  end if;

  -- Managers can edit any recipe. Creators can edit their own to-try recipes.
  if not (
    has_permission(r.household_id, 'manage_content')
    or (r.created_by = caller and r.status = 'to_try')
  ) then
    raise exception 'You can only edit your own to-try recipes.';
  end if;

  if status_input not in ('to_try', 'house') then
    raise exception 'Unknown recipe type.';
  end if;

  -- Moving a recipe onto or off the house list needs the Everyone's items permission
  if (status_input = 'house' or r.status = 'house')
     and not has_permission(r.household_id, 'manage_content') then
    raise exception 'You need the Everyone''s items permission to change house recipes.';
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

  update recipes
  set title = trim(title_input),
      status = status_input,
      servings = servings_input,
      instructions = nullif(trim(coalesce(instructions_input, '')), ''),
      source_url = nullif(trim(coalesce(source_url_input, '')), ''),
      course = course_value
  where id = r.id;

  -- Replace the ingredient list with the edited one
  delete from recipe_ingredients where recipe_id = r.id;

  for ing in select value from jsonb_array_elements(coalesce(ingredients_input, '[]'::jsonb)) loop
    if char_length(trim(coalesce(ing ->> 'name', ''))) > 0 then
      insert into recipe_ingredients (recipe_id, name, quantity, position)
      values (
        r.id,
        trim(ing ->> 'name'),
        nullif(trim(coalesce(ing ->> 'quantity', '')), ''),
        pos
      );
      pos := pos + 1;
    end if;
  end loop;
end;
$$;
