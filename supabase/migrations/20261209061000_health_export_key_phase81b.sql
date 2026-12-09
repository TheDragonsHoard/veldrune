-- =====================================================================
-- Veldrune health_export_key_phase81b: a fix to the download, found by the
-- security tests.
--
-- export_my_data_base() has returned a 'health' key since account_phase46: the
-- person's person_health row (conditions and whether they are shared). The
-- wrapper added in health_sharing_export_phase81 used the same key for the new
-- journal, goals and workouts, so jsonb's || replaced the conditions with it.
--
-- The build's block is now 'health_data', and 'health' means what it always
-- did. Nothing else about the download changes.
-- =====================================================================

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
        -- _fitness_phase80). 'health' stays the person's conditions, as
        -- account_phase46 set it; this is everything else they recorded.
        'health_data', jsonb_build_object(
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
  'Everything about the signed-in person: profile, households, diets and conditions, the health build as health_data, weather, rewards, support and appearance. No Google or push keys and nothing about anyone else (health_export_key_phase81b).';

-- Check:
--   select jsonb_typeof(export_my_data() -> 'health') as conditions,
--          jsonb_typeof(export_my_data() -> 'health_data') as build;
--     -- 'object' (or 'null') and 'object'
