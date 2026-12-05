-- The data download keeps everything it had (Dec 5, 2026).
--
-- Phase 62's export_my_data() rebuilt the function without the emergency card
-- that phase 56 added, so the card vanished from the download. This leaves the
-- same wrapper with the card back, plus the appearance setting.

create or replace function export_my_data()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return export_my_data_base() || jsonb_build_object(
    'weather_location', (select jsonb_build_object('mode', w.mode, 'zip', w.zip, 'lat', w.lat, 'lon', w.lon, 'updated_at', w.updated_at)
                         from person_weather w where w.user_id = auth.uid()),
    'emergency_card', (select to_jsonb(c) - 'person_id' - 'updated_by' from emergency_cards c where c.person_id = current_person_id()),
    'appearance', (select jsonb_build_object('palette', a.palette, 'mode', a.mode, 'contrast', a.contrast, 'updated_at', a.updated_at)
                   from person_appearance a where a.user_id = auth.uid())
  );
end;
$$;
revoke all on function export_my_data() from public, anon;
grant execute on function export_my_data() to authenticated;
