-- =====================================================================
-- retail_locations_coarse_phase82b
--
-- The shared store catalogue keeps a location's ZIP, city and state, never a
-- street address or a point.
--
-- offers_phase82 copied a branch's address and coordinates into
-- retail_locations whenever the branch named a source id. Both the source and
-- its id come from the caller of add_store_branch(), so a member could send a
-- made-up 'osm' id with their own street address and publish it to every
-- signed-in person (retail_locations is readable by all of them). Nothing reads
-- the address or the point from the catalogue (the analyst views take city,
-- state and ZIP only), so they are no longer copied, the ones already copied
-- are cleared, and a check keeps them out.
--
-- A household's own branch keeps its address in store_branches, which only
-- its members read. Works with the app before or after; nothing to redeploy.
-- =====================================================================

create or replace function retail_location_for(branch store_branches)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_store uuid;
  v_source text := coalesce(nullif(btrim(branch.source), ''), 'manual');
  v_typed boolean := branch.source_id is null or v_source = 'manual';
  v_postal text := nullif(btrim(coalesce(branch.postal_code, '')), '');
  v_id uuid;
begin
  select retail_store_id into v_store from stores where id = branch.store_id;
  if v_store is null then
    return null;
  end if;

  if v_typed then
    select id into v_id
      from retail_locations
     where retail_store_id = v_store and source = v_source and source_id is null
       and coalesce(postal_code, '') = coalesce(v_postal, '');
    if v_id is null then
      insert into retail_locations (retail_store_id, source, postal_code)
      values (v_store, v_source, v_postal)
      on conflict do nothing
      returning id into v_id;
    end if;
    if v_id is null then
      -- Another branch added the same place a moment ago
      select id into v_id
        from retail_locations
       where retail_store_id = v_store and source = v_source and source_id is null
         and coalesce(postal_code, '') = coalesce(v_postal, '');
    end if;
    return v_id;
  end if;

  -- A place a source names: the town and ZIP only, since the source id is the
  -- caller's word and the catalogue is read by everyone signed in
  select id into v_id from retail_locations where source = v_source and source_id = branch.source_id;
  if v_id is null then
    insert into retail_locations (retail_store_id, source, source_id, city, state, postal_code)
    values (v_store, v_source, left(branch.source_id, 120), left(branch.city, 80),
            left(branch.state, 40), left(v_postal, 12))
    on conflict do nothing
    returning id into v_id;
    if v_id is null then
      select id into v_id from retail_locations where source = v_source and source_id = branch.source_id;
    end if;
  end if;
  return v_id;
end;
$$;
revoke all on function retail_location_for(store_branches) from public, anon, authenticated;

update retail_locations
   set address = null, lat = null, lon = null
 where address is not null or lat is not null or lon is not null;

alter table retail_locations drop constraint if exists retail_locations_no_street;
alter table retail_locations add constraint retail_locations_no_street
  check (address is null and lat is null and lon is null);

comment on table retail_locations is
  'Shared catalogue of store locations (offers_phase82, coarse since phase82b): ZIP, city and state only, never a street address or a point.';
