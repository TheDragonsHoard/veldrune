-- Appearance follows the person to other devices (Dec 5, 2026).
--
-- person_appearance: the colour scheme, brightness and contrast each person
--   chose, keyed by the sign-in so closing an account removes it. The device
--   keeps its own copy (veldrune-theme) so the first paint is right and a
--   shared computer can look different; signing in loads this row over it.
--   Only its person reads or writes it, through row-level security.
-- export_my_data(): now includes it (the weather line is unchanged, since the
--   earlier function already carries it).

create table if not exists person_appearance (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  palette    text not null default 'forest'
             check (palette in ('forest', 'lavender', 'ocean', 'terracotta', 'rose', 'slate',
                                'plum', 'sage', 'sand', 'coastal', 'ember', 'ink')),
  mode       text not null default 'system' check (mode in ('light', 'dark', 'system')),
  contrast   text not null default 'standard' check (contrast in ('soft', 'standard', 'high')),
  updated_at timestamptz not null default now()
);
alter table person_appearance enable row level security;

drop policy if exists person_appearance_own on person_appearance;
create policy person_appearance_own on person_appearance for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

-- ---------- Download my data: add the appearance setting ----------
do $$
begin
  if not exists (select 1 from pg_proc where proname = 'export_my_data_base') then
    alter function export_my_data() rename to export_my_data_base;
  end if;
end $$;
revoke all on function export_my_data_base() from public, anon, authenticated;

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
    'appearance', (select jsonb_build_object('palette', a.palette, 'mode', a.mode, 'contrast', a.contrast, 'updated_at', a.updated_at)
                   from person_appearance a where a.user_id = auth.uid())
  );
end;
$$;
revoke all on function export_my_data() from public, anon;
grant execute on function export_my_data() to authenticated;
