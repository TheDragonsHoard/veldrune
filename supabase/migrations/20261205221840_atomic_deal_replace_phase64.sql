-- A look replaces the last one all at once (Dec 5, 2026).
--
-- find-deals used to delete a household's deals (and weekly ad) and then
-- insert the new rows. A failed insert between the two left the household with
-- an empty Deals tab until the next daily run. These two functions do both in
-- one transaction, so the old rows stay if the new ones can't be written.
--
-- Only the daily job and the Edge Function (the service role) may call them;
-- the app reads the tables through row-level security.

create or replace function replace_household_deals(household_id_input uuid, rows_input jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted integer;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the daily deals job replaces the deals.';
  end if;

  delete from deals where household_id = household_id_input;
  insert into deals (household_id, item_key, item_name, reason, source, product_name, brand, size, store_label, sale_cents, regular_cents, seen_on, link)
  select household_id_input, r.item_key, r.item_name, r.reason, r.source, r.product_name, r.brand, r.size, r.store_label, r.sale_cents, r.regular_cents, r.seen_on, r.link
    from jsonb_to_recordset(coalesce(rows_input, '[]'::jsonb)) as r(
      item_key text,
      item_name text,
      reason text,
      source text,
      product_name text,
      brand text,
      size text,
      store_label text,
      sale_cents integer,
      regular_cents integer,
      seen_on date,
      link text
    );
  get diagnostics inserted = row_count;
  return inserted;
end;
$$;
revoke all on function replace_household_deals(uuid, jsonb) from public, anon, authenticated;
grant execute on function replace_household_deals(uuid, jsonb) to service_role;

create or replace function replace_weekly_ad(household_id_input uuid, rows_input jsonb)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  inserted integer;
begin
  if auth.role() <> 'service_role' then
    raise exception 'Only the daily deals job replaces the weekly ad.';
  end if;

  delete from weekly_ad_items where household_id = household_id_input;
  insert into weekly_ad_items (household_id, product_id, department, name, brand, size, sale_cents, regular_cents, image_url, link)
  select household_id_input, r.product_id, r.department, r.name, r.brand, r.size, r.sale_cents, r.regular_cents, r.image_url, r.link
    from jsonb_to_recordset(coalesce(rows_input, '[]'::jsonb)) as r(
      product_id text,
      department text,
      name text,
      brand text,
      size text,
      sale_cents integer,
      regular_cents integer,
      image_url text,
      link text
    );
  get diagnostics inserted = row_count;
  return inserted;
end;
$$;
revoke all on function replace_weekly_ad(uuid, jsonb) from public, anon, authenticated;
grant execute on function replace_weekly_ad(uuid, jsonb) to service_role;
