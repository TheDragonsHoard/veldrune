-- =====================================================================
-- flipp_stores_anyone_phase70: any member picks the flyer stores.
--
-- flipp_stores_phase69 made choosing the stores the Host's, alongside the
-- switch. Which flyers a household reads is a preference, not a permission:
-- the stores are the household's own and nothing leaves the app by choosing
-- them, so anyone in the household sets the list. Turning flyers on or off,
-- and the ZIP that goes to Flipp with them, stays with the Host.
-- =====================================================================

create or replace function set_flipp_stores(household_id_input uuid, merchants_input text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    clean text[];
begin
    if current_person_id() is null or not is_active_member(household_id_input) then
        raise exception 'Not your household';
    end if;

    -- Trim, drop blanks and duplicates, and keep it to a length the tab can show
    select coalesce(array_agg(distinct btrim(one) order by btrim(one)), '{}')
      into clean
      from unnest(coalesce(merchants_input, '{}')) as one
     where btrim(one) <> ''
       and length(btrim(one)) <= 80;

    if coalesce(array_length(clean, 1), 0) > 30 then
        raise exception 'Choose up to 30 stores';
    end if;

    insert into flipp_settings (household_id, merchants)
    values (household_id_input, clean)
    on conflict (household_id) do update set merchants = excluded.merchants;
end
$$;

revoke all on function set_flipp_stores(uuid, text[]) from public, anon;
grant execute on function set_flipp_stores(uuid, text[]) to authenticated;

-- Check queries
-- select has_function_privilege('anon', 'set_flipp_stores(uuid, text[])', 'execute');   -- false
-- select proname, proacl from pg_proc where proname = 'set_flipp_stores';
