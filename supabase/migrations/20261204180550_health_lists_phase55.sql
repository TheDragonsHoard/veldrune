-- Fuller diets, allergies and health conditions, and any condition looked up (Dec 4, 2026).
--
-- Owner: the lists should be extensive and considerate of everyone, and people
-- should be able to look up any health condition and have the app use it.
--   * person_diets.diets and allergies, and person_health.conditions, accept the
--     longer lists in src/features/health/rules.ts (faith and culture, eating
--     styles, the EU's 14 major allergens and red-meat allergy, and more
--     conditions and medicines). The keys must match rules.ts.
--   * person_health.custom: conditions looked up at the National Library of
--     Medicine that Veldrune has no built-in rules for, each with its name, its
--     ICD-10 code and the foods the person chose to avoid, limit or watch:
--     [{"name": "...", "code": "E75.21", "rules": [{"tag": "dairy", "severity": "avoid"}]}].
--     It sits in person_health, so it's private or shared exactly like the
--     other conditions.
--   * set_person_health() gains custom_input (null keeps what's saved).

alter table person_diets drop constraint if exists person_diets_diets_check;
alter table person_diets add constraint person_diets_diets_check check (diets <@ array[
  'vegetarian', 'vegan', 'pescatarian', 'gluten_free', 'dairy_free', 'low_carb', 'low_sodium',
  'halal', 'kosher', 'no_pork', 'no_alcohol', 'low_fodmap',
  'lacto_vegetarian', 'ovo_vegetarian', 'jain', 'buddhist_vegetarian', 'ital', 'no_beef', 'no_red_meat',
  'keto', 'paleo', 'mediterranean', 'dash', 'low_fat', 'low_sugar', 'no_caffeine', 'no_nightshades', 'no_allium']::text[]);

alter table person_diets drop constraint if exists person_diets_allergies_check;
alter table person_diets add constraint person_diets_allergies_check check (allergies <@ array[
  'milk', 'egg', 'peanut', 'tree_nut', 'soy', 'wheat', 'fish', 'shellfish', 'sesame',
  'corn', 'mustard', 'celery', 'lupin', 'sulfites', 'coconut', 'buckwheat', 'alpha_gal']::text[]);

alter table person_health drop constraint if exists person_health_conditions_check;
alter table person_health add constraint person_health_conditions_check check (conditions <@ array[
  'diabetes', 'high_blood_pressure', 'high_cholesterol', 'celiac', 'lactose_intolerance',
  'kidney_disease', 'kidney_stones', 'gout', 'reflux', 'ibs', 'blood_thinners', 'pregnancy',
  'heart_disease', 'heart_failure', 'fructose_intolerance', 'histamine_intolerance', 'ibd', 'fatty_liver',
  'liver_disease', 'pcos', 'migraine', 'pku', 'hypothyroidism', 'osteoporosis', 'anemia',
  'weakened_immunity', 'maoi', 'grapefruit_meds', 'breastfeeding']::text[]);

alter table person_health add column if not exists custom jsonb not null default '[]';

-- What a looked-up condition may hold
create or replace function health_custom_ok(custom jsonb)
returns boolean
language plpgsql immutable
as $$
declare
  item jsonb;
  rule jsonb;
begin
  if jsonb_typeof(custom) <> 'array' or jsonb_array_length(custom) > 20 then
    return false;
  end if;
  for item in select * from jsonb_array_elements(custom) loop
    if jsonb_typeof(item) <> 'object'
       or jsonb_typeof(item -> 'name') <> 'string'
       or length(item ->> 'name') not between 1 and 160
       or (item ? 'code' and jsonb_typeof(item -> 'code') not in ('string', 'null'))
       or coalesce(length(item ->> 'code'), 0) > 40
       or jsonb_typeof(coalesce(item -> 'rules', '[]')) <> 'array'
       or jsonb_array_length(coalesce(item -> 'rules', '[]')) > 40 then
      return false;
    end if;
    for rule in select * from jsonb_array_elements(coalesce(item -> 'rules', '[]')) loop
      if coalesce(rule ->> 'tag', '') !~ '^[a-z_]{1,30}$'
         or coalesce(rule ->> 'severity', '') not in ('avoid', 'limit', 'watch') then
        return false;
      end if;
    end loop;
  end loop;
  return true;
end;
$$;

alter table person_health drop constraint if exists person_health_custom_check;
alter table person_health add constraint person_health_custom_check check (health_custom_ok(custom));

drop function if exists set_person_health(uuid, text[], boolean);
create or replace function set_person_health(person_id_input uuid, conditions_input text[], shared_input boolean, custom_input jsonb default null)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not can_manage_person(person_id_input) then
    raise exception 'You can only change your own health information, or that of someone you manage.';
  end if;
  insert into person_health (person_id, conditions, shared, custom, updated_at)
  values (person_id_input, coalesce(conditions_input, '{}'), coalesce(shared_input, false), coalesce(custom_input, '[]'), now())
  on conflict (person_id) do update
    set conditions = excluded.conditions,
        shared = excluded.shared,
        custom = coalesce(custom_input, person_health.custom),
        updated_at = now();
end;
$$;
revoke all on function set_person_health(uuid, text[], boolean, jsonb) from public, anon;
grant execute on function set_person_health(uuid, text[], boolean, jsonb) to authenticated;

-- ---------- Check queries (run after applying) ----------
-- select conname from pg_constraint where conname like 'person_%_check' and conrelid in ('person_diets'::regclass, 'person_health'::regclass);
-- select pg_get_function_identity_arguments(oid) from pg_proc where proname = 'set_person_health';
-- select count(*) from person_health where custom <> '[]';
