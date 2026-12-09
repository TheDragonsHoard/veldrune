-- =====================================================================
-- Veldrune health_sharing_export_phase81: the last of the health build.
--
-- Part 5 closes the loop on privacy rather than opening a new surface:
--
--   * admin_health_counts() gives the platform dashboard counts and nothing
--     else, the same rule as the rest of /admin (no titles, no weights, no
--     foods, no exercises).
--   * export_my_data() carries the health build in the person's own download:
--     the settings, the journal, the foods and recipes they wrote, their goals,
--     and the routines and sessions they logged.
--   * close_my_account() removes that data with the account, even when the
--     person row stays behind as a former member of a household.
--
-- Sharing needed no new work here: health_fitness_phase80 already narrowed
-- health_goals to the person and, once health_settings.share_goals is on, the
-- Host of their household (can_see_health_goals), and it already returned the
-- Host's counts through health_household_summary(). security_rules.sql proves
-- both; this migration does not widen either.
-- =====================================================================

-- ---------------------------------------------------------------------------
-- 1. What a platform admin may know about health: counts, and only counts
-- ---------------------------------------------------------------------------
create or replace function admin_health_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    out jsonb;
begin
    -- A dashboard read: anyone else gets nothing back rather than an error, so
    -- an old page still loads.
    if not is_platform_admin() then
        return '{}'::jsonb;
    end if;

    select jsonb_build_object(
        'people_tracking', (select count(*) from health_settings),
        'goals_active', (select count(*) from health_goals where status = 'active'),
        'households_with_health', (
            select count(distinct m.household_id)
              from health_settings s
              join memberships m on m.person_id = s.person_id
             where m.starts_on <= current_date
               and (m.ends_on is null or m.ends_on >= current_date)
        ),
        'sessions_7d', (select count(*) from workout_sessions where day >= current_date - 6),
        'food_entries_7d', (select count(*) from food_log_entries where day >= current_date - 6),
        'measurements_7d', (select count(*) from health_measurements where day >= current_date - 6)
    ) into out;

    return out;
end
$$;

revoke all on function admin_health_counts() from public, anon;
grant execute on function admin_health_counts() to authenticated;

comment on function admin_health_counts() is
  'Counts only, for a platform admin: people tracking, active goals, households with health data, and the last seven days of sessions, food entries and measurements. No titles, weights, foods or exercises (health_sharing_export_phase81).';

-- ---------------------------------------------------------------------------
-- 2. The person's own download carries the health build
-- ---------------------------------------------------------------------------
create or replace function export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    me uuid := current_person_id();
begin
    return export_my_data_base() || jsonb_build_object(
        'weather_location', (select jsonb_build_object('mode', w.mode, 'zip', w.zip, 'lat', w.lat, 'lon', w.lon, 'updated_at', w.updated_at)
                             from person_weather w where w.user_id = auth.uid()),
        'emergency_card', (select to_jsonb(c) - 'person_id' - 'updated_by' from emergency_cards c where c.person_id = me),
        'appearance', (select jsonb_build_object('palette', a.palette, 'mode', a.mode, 'contrast', a.contrast, 'updated_at', a.updated_at)
                       from person_appearance a where a.user_id = auth.uid()),
        'email_notices', coalesce((select p.email_notices from people p where p.id = me), false),
        'support_digest', coalesce((select p.support_digest from people p where p.id = me), true),
        'support', coalesce((
            select jsonb_agg(
                       jsonb_build_object(
                           'id', i.id,
                           'title', i.title,
                           'category', i.category,
                           'status', i.status,
                           'created_at', i.created_at,
                           'messages', coalesce((
                               select jsonb_agg(jsonb_build_object(
                                          'kind', e.kind,
                                          'body', e.body,
                                          'at', e.created_at,
                                          'delivery', e.delivery,
                                          'delivery_at', e.delivery_at
                                      ) order by e.created_at)
                                 from issue_events e
                                where e.issue_id = i.id and e.kind in ('reply', 'reporter')
                           ), '[]'::jsonb),
                           'replies', coalesce((
                               select jsonb_agg(jsonb_build_object(
                                          'body', e.body,
                                          'at', e.created_at,
                                          'delivery', e.delivery,
                                          'delivery_at', e.delivery_at
                                      ) order by e.created_at)
                                 from issue_events e
                                where e.issue_id = i.id and e.kind = 'reply'
                           ), '[]'::jsonb)
                       ) order by i.created_at desc
                   )
              from issues i
             where i.reporter_user_id = auth.uid()
        ), '[]'::jsonb),
        -- The health build (health_foundation_phase78, _journal_phase79,
        -- _fitness_phase80): everything the person recorded, and nothing about
        -- anyone else. Rows are dumped as they stand, minus the person's id.
        'health', jsonb_build_object(
            'settings', (select to_jsonb(s) - 'person_id' from health_settings s where s.person_id = me),
            'measurements', coalesce((
                select jsonb_agg(to_jsonb(m) - 'person_id' order by m.day)
                  from health_measurements m where m.person_id = me
            ), '[]'::jsonb),
            'food_log', coalesce((
                select jsonb_agg(to_jsonb(e) - 'person_id' order by e.day, e.logged_at)
                  from food_log_entries e where e.person_id = me
            ), '[]'::jsonb),
            'custom_foods', coalesce((
                select jsonb_agg(to_jsonb(f) - 'person_id' order by f.name)
                  from custom_foods f where f.person_id = me
            ), '[]'::jsonb),
            'custom_recipes', coalesce((
                select jsonb_agg(
                           (to_jsonb(r) - 'person_id') || jsonb_build_object(
                               'ingredients', coalesce((
                                   select jsonb_agg(to_jsonb(ri) - 'recipe_id')
                                     from custom_recipe_ingredients ri where ri.recipe_id = r.id
                               ), '[]'::jsonb)
                           )
                           order by r.name
                       )
                  from custom_recipes r where r.person_id = me
            ), '[]'::jsonb),
            'food_favorites', coalesce((
                select jsonb_agg(to_jsonb(f) - 'person_id' order by f.name)
                  from food_favorites f where f.person_id = me
            ), '[]'::jsonb),
            'goals', coalesce((
                select jsonb_agg(to_jsonb(g) - 'person_id' order by g.created_at)
                  from health_goals g where g.person_id = me
            ), '[]'::jsonb),
            'household_goals_joined', coalesce((
                select jsonb_agg(hgm.goal_id)
                  from household_goal_members hgm where hgm.person_id = me
            ), '[]'::jsonb),
            'workout_routines', coalesce((
                select jsonb_agg(
                           (to_jsonb(rt) - 'person_id') || jsonb_build_object(
                               'items', coalesce((
                                   select jsonb_agg(to_jsonb(ri) - 'routine_id')
                                     from workout_routine_items ri where ri.routine_id = rt.id
                               ), '[]'::jsonb)
                           )
                           order by rt.name
                       )
                  from workout_routines rt where rt.person_id = me
            ), '[]'::jsonb),
            'workout_sessions', coalesce((
                select jsonb_agg(
                           (to_jsonb(s) - 'person_id') || jsonb_build_object(
                               'sets', coalesce((
                                   select jsonb_agg(to_jsonb(st) - 'session_id')
                                     from workout_sets st where st.session_id = s.id
                               ), '[]'::jsonb)
                           )
                           order by s.day
                       )
                  from workout_sessions s where s.person_id = me
            ), '[]'::jsonb)
        )
    );
end;
$$;
revoke all on function export_my_data() from public, anon;
grant execute on function export_my_data() to authenticated;

comment on function export_my_data() is
  'Everything about the signed-in person, including the health build, with no Google or push keys and nothing about anyone else (health_sharing_export_phase81).';

-- ---------------------------------------------------------------------------
-- 3. Closing the account takes the health data with it
-- ---------------------------------------------------------------------------
-- close_my_account_base() still owns the household and sign-in rules (and
-- raises, changing nothing, when a household blocks the close). This wrapper
-- only adds what the base cannot know about: the doctor's data that has to go
-- even when the person row survives as a former member.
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

    -- Children first, so no foreign key complains
    delete from custom_recipe_ingredients
     where recipe_id in (select id from custom_recipes where person_id = me);
    delete from workout_sets
     where session_id in (select id from workout_sessions where person_id = me);
    delete from workout_routine_items
     where routine_id in (select id from workout_routines where person_id = me);

    delete from food_log_entries where person_id = me;
    delete from food_favorites where person_id = me;
    delete from custom_recipes where person_id = me;
    delete from custom_foods where person_id = me;
    delete from health_measurements where person_id = me;
    delete from health_goals where person_id = me;
    delete from household_goal_members where person_id = me;
    delete from workout_sessions where person_id = me;
    delete from workout_routines where person_id = me;
    delete from health_settings where person_id = me;
    delete from emergency_cards where person_id = me;

    return result;
end;
$$;
revoke all on function close_my_account() from public, anon;
grant execute on function close_my_account() to authenticated;

comment on function close_my_account() is
  'Closes the signed-in person''s account through the household rules, then removes their health data, emergency card, appearance and sign-in (health_sharing_export_phase81).';

-- ---------------------------------------------------------------------------
-- Check:
--   select has_function_privilege('anon', 'admin_health_counts()', 'execute');       -- false
--   select has_function_privilege('anon', 'export_my_data()', 'execute');            -- false
--   select has_function_privilege('anon', 'close_my_account()', 'execute');          -- false
--   select admin_health_counts() as a_signed_in_member;                              -- {}
--   select public, proacl from pg_proc where proname in
--     ('admin_health_counts', 'export_my_data', 'close_my_account');
-- ---------------------------------------------------------------------------
