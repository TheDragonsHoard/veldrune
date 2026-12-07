-- kroger_branch_phase72: the exact Kroger store a household picks is the store
-- its prices come from.
--
-- Dec 7, 2026. Kroger is the one chain that publishes branch-level prices (its
-- Products API takes filter.locationId), and find-deals already asks it about
-- deal_settings.kroger_location_id. The Flipp tab's branch picker now feeds that:
-- choosing the branch there sets the deal store too, so a person sees the prices
-- of the shop they actually walk into, not of a chain or a ZIP.
--
-- Decided Dec 7, 2026: choosing the branch is a member's preference (like the
-- flyer stores, flipp_stores_anyone_phase70), while the Deals tab's own store
-- setting stays Host-only (set_deal_store).

alter table flipp_store_locations add column if not exists location_id text;
alter table flipp_store_locations add column if not exists location_label text;

create or replace function set_flipp_branch(
    p_household uuid,
    p_merchant text,
    p_location_id text,
    p_location_label text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
    v_merchant text := left(btrim(coalesce(p_merchant, '')), 80);
    v_location text := nullif(btrim(coalesce(p_location_id, '')), '');
    v_label text := nullif(left(btrim(coalesce(p_location_label, '')), 160), '');
begin
    if not is_active_member(p_household) then
        raise exception 'Only someone in this household can choose its store.' using errcode = '42501';
    end if;
    if v_merchant = '' then
        raise exception 'Say which store.' using errcode = '22023';
    end if;
    if v_location is null then
        raise exception 'Pick one of the branches.' using errcode = '22023';
    end if;

    insert into flipp_store_locations (household_id, merchant, location_id, location_label, updated_by, updated_at)
    values (p_household, v_merchant, v_location, v_label, current_person_id(), now())
    on conflict (household_id, merchant) do update
        set location_id = excluded.location_id,
            location_label = excluded.location_label,
            updated_by = excluded.updated_by,
            updated_at = now();

    -- Kroger's branch is also what its prices are asked about, and the prices
    -- held for the old branch no longer apply.
    if lower(v_merchant) like '%kroger%' then
        insert into deal_settings (household_id, kroger_location_id, kroger_store_label, updated_at)
        values (p_household, v_location, v_label, now())
        on conflict (household_id) do update
            set kroger_location_id = excluded.kroger_location_id,
                kroger_store_label = excluded.kroger_store_label,
                updated_at = now();

        delete from deals where household_id = p_household and source = 'kroger';
    end if;
end;
$$;

revoke all on function set_flipp_branch(uuid, text, text, text) from public, anon;
grant execute on function set_flipp_branch(uuid, text, text, text) to authenticated;
