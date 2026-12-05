-- =====================================================================
-- Multiple recipe books (owner, Dec 4, 2026)
--
-- A household can keep more than one named recipe book ("Weeknights",
-- "Holidays", "Grandma's"), and each recipe sits in at most one. A book
-- belongs to one household; a recipe can only be filed in a book of its
-- own household. Deleting a book keeps its recipes: they simply leave the
-- book.
-- =====================================================================

create table recipe_books (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references households(id) on delete cascade,
  name         text not null check (char_length(trim(name)) between 1 and 80),
  created_by   uuid references people(id) on delete set null,
  created_at   timestamptz not null default now()
);
create index recipe_books_household_idx on recipe_books (household_id, name);

alter table recipe_books enable row level security;
create policy recipe_books_select on recipe_books for select
  using (is_active_member(household_id));
create policy recipe_books_insert on recipe_books for insert
  with check (is_active_member(household_id) and created_by = current_person_id());
create policy recipe_books_update on recipe_books for update
  using (is_active_member(household_id))
  with check (is_active_member(household_id));
create policy recipe_books_delete on recipe_books for delete
  using (is_active_member(household_id));

alter table recipes add column book_id uuid references recipe_books(id) on delete set null;
create index recipes_book_idx on recipes (book_id) where book_id is not null;

-- A recipe's book has to be one of its own household's, whatever route
-- writes book_id (the function below, or a manager's update).
create or replace function check_recipe_book()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  if new.book_id is not null and not exists (
    select 1 from recipe_books b
    where b.id = new.book_id and b.household_id = new.household_id
  ) then
    raise exception 'That recipe book is not in this household.';
  end if;
  return new;
end;
$$;

create trigger recipes_book_check
  before insert or update of book_id, household_id on recipes
  for each row execute function check_recipe_book();

-- Files a recipe in a book (or takes it out, with null). The same rule as
-- editing the recipe: its creator while it is to try, or a manager.
create or replace function set_recipe_book(recipe_id_input uuid, book_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  r recipes;
begin
  select * into r from recipes where id = recipe_id_input;
  if r.id is null then
    raise exception 'That recipe was not found.';
  end if;
  if not can_edit_recipe(r.id) then
    raise exception 'You cannot change this recipe.';
  end if;
  update recipes set book_id = book_id_input where id = r.id;
end;
$$;
