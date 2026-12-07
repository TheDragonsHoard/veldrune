-- flipp_store_locations_phase71: the exact store a household shops, per chain.
--
-- Dec 7, 2026, owner's request: choosing a chain isn't enough, a person wants
-- their own branch (Kroger Hermitage, not "Kroger"). This records the branch
-- under the Flipp name the tab already shows, so the flyer chips can say where,
-- and so a store whose own API takes a location (Kroger's does: filter.locationId)
-- has one to work from instead of guessing from a ZIP.
--
-- What it does not do, and the tab says so: Flipp's flyer answers carry a chain,
-- not a branch, and no per-branch stock — the same flyer is served for every
-- store of the chain near a ZIP. Branch-level prices only exist where the store
-- publishes them; that is the Kroger API's job (KROGER_CLIENT_ID/SECRET), which
-- is still off.

create table if not exists flipp_store_locations (
    household_id uuid not null references households (id) on delete cascade,
    -- The chain exactly as Flipp names it ("Food Lion", "Kroger").
    merchant text not null check (length(btrim(merchant)) between 1 and 80),
    store_name text,
    address text,
    postal_code text,
    updated_by uuid references people (id) on delete set null,
    updated_at timestamptz not null default now(),
    primary key (household_id, merchant)
);

alter table flipp_store_locations enable row level security;

-- Any member may read and keep their household's branches: it is a preference,
-- like the store list itself (flipp_stores_anyone_phase70).
drop policy if exists flipp_store_locations_select on flipp_store_locations;
create policy flipp_store_locations_select on flipp_store_locations
    for select using (is_active_member(household_id));

drop policy if exists flipp_store_locations_insert on flipp_store_locations;
create policy flipp_store_locations_insert on flipp_store_locations
    for insert with check (is_active_member(household_id));

drop policy if exists flipp_store_locations_update on flipp_store_locations;
create policy flipp_store_locations_update on flipp_store_locations
    for update using (is_active_member(household_id)) with check (is_active_member(household_id));

drop policy if exists flipp_store_locations_delete on flipp_store_locations;
create policy flipp_store_locations_delete on flipp_store_locations
    for delete using (is_active_member(household_id));
