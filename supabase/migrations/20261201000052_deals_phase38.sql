-- =====================================================================
-- Veldrune: deals on what you buy
-- Run after shopping_prices_phase22.sql, pantry_barcodes_phase30.sql,
-- receipts_phase31.sql, push_phase34.sql and push_prefs_phase37.sql, and
-- BEFORE the app that reads deals is deployed.
--
-- Owner, Dec 3, 2026: look for the best deals on the shopping list and on
-- the things the household buys most, and say once a day when they're on
-- sale. Free sources first, with a switch for a paid weekly-ad provider
-- later. Stores: Kroger, Walmart, Aldi, Dollar General, H.G. Hill, Food Lion.
--
--   * Watched items (watched_items()): everything still on the shopping list,
--     the household's usuals (bought at least twice in 180 days, from list
--     prices and receipts), and anything someone pins (deal_watches).
--   * The find-deals Edge Function looks them up: Kroger's free API at the
--     household's chosen store (deal_settings, set by the Host), and Open
--     Prices for items with a barcode Veldrune remembers. Results replace the
--     household's rows in deals. Only item names, barcodes and the Kroger
--     store number are sent; nothing about people.
--   * Daily at 12:00 UTC (6 or 7 in the morning, Central) pg_cron calls
--     find-deals for every household (run_deal_check()), using the Vault
--     entries deals_function_url and deals_hook_secret. Each person with a
--     login then gets at most one notification a day (kind 'deals', its own
--     switch under Choose what buzzes your phone).
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------
create table if not exists deal_settings (
  household_id        uuid primary key references households(id) on delete cascade,
  kroger_location_id  text check (kroger_location_id is null or kroger_location_id ~ '^[0-9A-Za-z]{1,20}$'),
  kroger_store_label  text check (kroger_store_label is null or char_length(kroger_store_label) <= 120),
  updated_at          timestamptz not null default now()
);

create table if not exists deal_watches (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  name          text not null check (char_length(trim(name)) between 2 and 80),
  item_key      text not null,
  created_by    uuid references people(id) on delete set null,
  created_at    timestamptz not null default now(),
  unique (household_id, item_key)
);

create table if not exists deals (
  id             uuid primary key default gen_random_uuid(),
  household_id   uuid not null references households(id) on delete cascade,
  item_key       text not null,
  item_name      text not null,
  reason         text not null check (reason in ('list', 'pinned', 'usual')),
  source         text not null check (source in ('kroger', 'open_prices', 'provider')),
  product_name   text not null,
  brand          text,
  size           text,
  store_label    text,
  sale_cents     integer not null check (sale_cents > 0),
  regular_cents  integer check (regular_cents is null or regular_cents > 0),
  seen_on        date,
  link           text check (link is null or link ~ '^https://'),
  found_at       timestamptz not null default now()
);
create index if not exists deals_household_idx on deals (household_id, item_key);

create table if not exists deal_runs (
  household_id   uuid primary key references households(id) on delete cascade,
  last_run_at    timestamptz,
  items_checked  integer not null default 0,
  sources        text[] not null default '{}',
  last_error     text
);

alter table deal_settings enable row level security;
alter table deal_watches enable row level security;
alter table deals enable row level security;
alter table deal_runs enable row level security;

drop policy if exists deal_settings_select on deal_settings;
create policy deal_settings_select on deal_settings for select using (is_active_member(household_id));
drop policy if exists deals_select on deals;
create policy deals_select on deals for select using (is_active_member(household_id));
drop policy if exists deal_runs_select on deal_runs;
create policy deal_runs_select on deal_runs for select using (is_active_member(household_id));

-- Anyone in the household pins and unpins
drop policy if exists deal_watches_select on deal_watches;
create policy deal_watches_select on deal_watches for select using (is_active_member(household_id));
drop policy if exists deal_watches_insert on deal_watches;
create policy deal_watches_insert on deal_watches for insert
  with check (is_active_member(household_id) and created_by = current_person_id() and item_key = ingredient_key(name));
drop policy if exists deal_watches_delete on deal_watches;
create policy deal_watches_delete on deal_watches for delete using (is_active_member(household_id));

-- ---------------------------------------------------------------------
-- 2. The Host picks the Kroger store (null to turn Kroger off)
-- ---------------------------------------------------------------------
create or replace function set_deal_store(household_id_input uuid, location_id_input text, label_input text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not has_permission(household_id_input, 'manage_household') then
    raise exception 'Only the Host can choose the store for deals.';
  end if;
  insert into deal_settings (household_id, kroger_location_id, kroger_store_label, updated_at)
  values (household_id_input, nullif(trim(location_id_input), ''), nullif(left(trim(label_input), 120), ''), now())
  on conflict (household_id) do update
    set kroger_location_id = excluded.kroger_location_id,
        kroger_store_label = excluded.kroger_store_label,
        updated_at = now();
  -- Deals from the old store no longer apply
  delete from deals where household_id = household_id_input and source = 'kroger';
end;
$$;

grant execute on function set_deal_store(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 3. What to look for: the list, pins, and usuals, one row per item
-- ---------------------------------------------------------------------
create or replace function watched_items(household_id_input uuid)
returns table (item_key text, item_name text, reason text, barcode text)
language plpgsql stable security definer set search_path = public
as $$
begin
  -- Members, or the find-deals function (service role, no person)
  if current_person_id() is not null and not is_active_member(household_id_input) then
    raise exception 'You are not a member of this household.';
  end if;
  if current_person_id() is null and coalesce(auth.role(), '') <> 'service_role' then
    raise exception 'Not allowed.';
  end if;

  return query
  with candidates as (
    select ingredient_key(si.name) as k, si.name as n, 'list'::text as r, 1 as rank_order, 0::bigint as times
    from shopping_items si
    where si.household_id = household_id_input and si.checked_at is null
    union all
    select w.item_key, w.name, 'pinned', 2, 0
    from deal_watches w
    where w.household_id = household_id_input
    union all
    select u.item_key, u.item_name, 'usual', 3, u.times
    from (
      select sp.item_key,
             (array_agg(sp.item_name order by sp.recorded_at desc))[1] as item_name,
             count(*) as times
      from shopping_prices sp
      where sp.household_id = household_id_input
        and sp.replaced_by_receipt is null
        and sp.item_key <> '__tax'
        and sp.recorded_at >= now() - interval '180 days'
      group by sp.item_key
      having count(*) >= 2
      order by count(*) desc
      limit 20
    ) u
  ),
  best as (
    select distinct on (c.k) c.k, c.n, c.r
    from candidates c
    where c.k is not null and char_length(c.k) >= 2
    order by c.k, c.rank_order, c.times desc
  )
  select b.k, b.n, b.r,
         (select pb.barcode from pantry_barcodes pb
          where pb.household_id = household_id_input and ingredient_key(pb.name) = b.k
          order by pb.updated_at desc limit 1)
  from best b
  order by case b.r when 'list' then 1 when 'pinned' then 2 else 3 end, b.n
  limit 40;
end;
$$;

grant execute on function watched_items(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 4. The daily digest, called by find-deals after a scheduled run
-- ---------------------------------------------------------------------
create or replace function notify_household_deals(household_id_input uuid)
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  item_count integer;
  names text;
  person uuid;
  sent integer := 0;
begin
  select count(distinct d.item_key),
         string_agg(distinct d.item_name, ', ')
  into item_count, names
  from deals d
  where d.household_id = household_id_input and d.found_at >= now() - interval '1 day';

  if coalesce(item_count, 0) = 0 then
    return 0;
  end if;

  for person in
    select m.person_id from memberships m join people p on p.id = m.person_id
    where m.household_id = household_id_input and p.user_id is not null
      and m.starts_on <= current_date and (m.ends_on is null or m.ends_on >= current_date)
  loop
    -- One a day per person per household
    if exists (
      select 1 from notifications n
      where n.person_id = person and n.household_id = household_id_input and n.kind = 'deals'
        and n.created_at >= date_trunc('day', now())
    ) then
      continue;
    end if;
    insert into notifications (person_id, household_id, kind, title, body)
    values (person, household_id_input, 'deals',
            case when item_count = 1 then '1 thing you buy is on sale'
                 else item_count || ' things you buy are on sale' end,
            left(names, 200));
    sent := sent + 1;
  end loop;
  return sent;
end;
$$;

revoke execute on function notify_household_deals(uuid) from public, anon, authenticated;
grant execute on function notify_household_deals(uuid) to service_role;

-- ---------------------------------------------------------------------
-- 5. Every morning: ask find-deals to check every household
-- ---------------------------------------------------------------------
create or replace function run_deal_check()
returns void
language plpgsql security definer set search_path = public
as $$
declare
  fn_url text;
  hook_secret text;
begin
  select decrypted_secret into fn_url from vault.decrypted_secrets where name = 'deals_function_url';
  select decrypted_secret into hook_secret from vault.decrypted_secrets where name = 'deals_hook_secret';
  if fn_url is null or hook_secret is null then
    return;
  end if;
  perform net.http_post(
    url := fn_url,
    body := jsonb_build_object('action', 'all'),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-deals-secret', hook_secret),
    timeout_milliseconds := 120000
  );
end;
$$;

revoke execute on function run_deal_check() from public, anon, authenticated;

select cron.unschedule('find-deals') where exists (select 1 from cron.job where jobname = 'find-deals');
select cron.schedule('find-deals', '0 12 * * *', 'select run_deal_check()');

-- ---------------------------------------------------------------------
-- 6. Deals get their own switch for phones (push_prefs_phase37.sql)
-- ---------------------------------------------------------------------
alter table push_preferences drop constraint if exists push_preferences_muted_check;
alter table push_preferences add constraint push_preferences_muted_check
  check (muted <@ array['message_direct', 'message_household', 'recipe_comment', 'chores', 'budget_due', 'chores_done', 'deals', 'other']::text[]);

create or replace function push_category(n notifications)
returns text
language sql stable security definer set search_path = public
as $$
  select case
    when n.kind = 'message' then
      case when (select c.kind from conversations c where c.id = n.conversation_id) = 'household'
           then 'message_household' else 'message_direct' end
    when n.kind = 'recipe_comment' then 'recipe_comment'
    when n.kind in ('chore_pushed', 'chore_scheduled') then 'chores'
    when n.kind = 'budget_due' then 'budget_due'
    when n.kind = 'chores_done' then 'chores_done'
    when n.kind = 'deals' then 'deals'
    else 'other'
  end
$$;

revoke execute on function push_category(notifications) from public, anon, authenticated;
