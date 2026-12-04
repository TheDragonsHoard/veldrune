-- =====================================================================
-- Veldrune: household budget
-- Bills, one-off expenses, who pays what, and who owes whom.
-- Run after shopping_spending_phase26.sql, and BEFORE the app that reads
-- the budget tables is deployed.
--
-- Decisions (owner, Dec 2, 2026):
--   * The budget is set up by people with Household settings (the Host):
--     bills, their amounts, each person's starting share, groceries split,
--     and whether money is visible to everyone or private.
--   * Every member controls their own contribution: they can change their own
--     share of a bill or a month's charge, and log what they've paid. They can't
--     change anyone else's. Shares that no longer add up show as over or under.
--   * Visibility, set by the Host:
--       shared   everyone sees all shares, payments and who owes whom
--       private  members see the bills, their own shares and payments, and only
--                the balances that involve them; the Host sees everything
--   * Balances and settling up: paying a bill puts others in your debt for their
--     shares; "record a payment" between people settles it. No money moves.
--   * Groceries come from the shopping list: each month, prices someone entered
--     on checked-off items (shopping_prices) become a Groceries charge, paid by
--     whoever checked the item off and split by percentages the Host sets.
--
-- How amounts work: each charge has one row per person with share_cents (what
-- they should pay) and paid_cents (what they've paid toward the bill itself).
-- A person's balance is paid - share across charges, adjusted by payments
-- between people. Positive: others owe them. Negative: they owe.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------
create table if not exists budget_settings (
  household_id  uuid primary key references households(id) on delete cascade,
  visibility    text not null default 'shared' check (visibility in ('shared', 'private')),
  -- Charges and groceries before this date aren't part of the budget
  started_on    date not null default current_date,
  updated_at    timestamptz not null default now()
);

create table if not exists budget_bills (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  name          text not null check (char_length(trim(name)) between 1 and 80),
  category      text not null default 'other' check (category in (
                  'housing', 'utilities', 'internet', 'insurance', 'transport',
                  'subscriptions', 'childcare', 'pets', 'other')),
  amount_cents  integer not null check (amount_cents between 0 and 100000000),
  -- 'once' is a one-off expense
  frequency     text not null check (frequency in ('monthly', 'yearly', 'once')),
  due_day       smallint check (due_day between 1 and 31),
  due_month     smallint check (due_month between 1 and 12),
  due_on        date,
  notes         text check (notes is null or char_length(notes) <= 500),
  active        boolean not null default true,
  created_by    uuid references people(id) on delete set null,
  created_at    timestamptz not null default now(),
  constraint budget_bills_when check (
    (frequency = 'monthly' and due_day is not null)
    or (frequency = 'yearly' and due_day is not null and due_month is not null)
    or (frequency = 'once' and due_on is not null)
  )
);
create index if not exists budget_bills_household_idx on budget_bills (household_id);

-- Each person's standing share of a bill, copied into each month's charge
create table if not exists budget_bill_shares (
  bill_id      uuid not null references budget_bills(id) on delete cascade,
  person_id    uuid not null references people(id) on delete cascade,
  share_cents  integer not null check (share_cents between 0 and 100000000),
  primary key (bill_id, person_id)
);

-- One bill in one period (or a one-off expense, or a month's groceries)
create table if not exists budget_charges (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  -- Kept when the bill is deleted, so past months and balances don't change
  bill_id       uuid references budget_bills(id) on delete set null,
  kind          text not null check (kind in ('bill', 'groceries')),
  -- 'YYYY-MM' for monthly bills and groceries, 'YYYY' for yearly, 'once' for expenses
  period        text not null,
  title         text not null,
  category      text not null,
  amount_cents  integer not null check (amount_cents between 0 and 100000000),
  due_on        date not null,
  created_at    timestamptz not null default now()
);
create unique index if not exists budget_charges_bill_period_idx on budget_charges (bill_id, period) where bill_id is not null;
create unique index if not exists budget_charges_groceries_idx on budget_charges (household_id, period) where kind = 'groceries';
create index if not exists budget_charges_household_idx on budget_charges (household_id, due_on);

create table if not exists budget_charge_shares (
  charge_id    uuid not null references budget_charges(id) on delete cascade,
  person_id    uuid not null references people(id) on delete cascade,
  share_cents  integer not null default 0 check (share_cents between 0 and 100000000),
  paid_cents   integer not null default 0 check (paid_cents between 0 and 100000000),
  updated_at   timestamptz not null default now(),
  primary key (charge_id, person_id)
);

-- Paying each other back
create table if not exists budget_settlements (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references households(id) on delete cascade,
  from_person   uuid not null references people(id) on delete cascade,
  to_person     uuid not null references people(id) on delete cascade,
  amount_cents  integer not null check (amount_cents between 1 and 100000000),
  note          text check (note is null or char_length(note) <= 200),
  settled_on    date not null default current_date,
  recorded_by   uuid references people(id) on delete set null,
  created_at    timestamptz not null default now(),
  check (from_person <> to_person)
);
create index if not exists budget_settlements_household_idx on budget_settlements (household_id, settled_on desc);

-- How groceries are split, as percentages adding up to 100 (none: groceries aren't split)
create table if not exists budget_grocery_shares (
  household_id  uuid not null references households(id) on delete cascade,
  person_id     uuid not null references people(id) on delete cascade,
  percent       numeric(5, 2) not null check (percent between 0 and 100),
  primary key (household_id, person_id)
);

-- ---------------------------------------------------------------------
-- 2. Who can do and see what
-- ---------------------------------------------------------------------
create or replace function budget_can_manage(hid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select is_active_member(hid) and has_permission(hid, 'manage_household');
$$;

-- Can the signed-in person see this person's shares and payments?
create or replace function budget_can_see_person(hid uuid, pid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select is_active_member(hid) and (
    pid = current_person_id()
    or has_permission(hid, 'manage_household')
    or coalesce((select s.visibility = 'shared' from budget_settings s where s.household_id = hid), true)
  );
$$;

-- Is this person an active member of the household? (Shares go only to members.)
create or replace function budget_is_member(hid uuid, pid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from memberships m
    where m.household_id = hid
      and m.person_id = pid
      and m.starts_on <= current_date
      and (m.ends_on is null or m.ends_on >= current_date)
  );
$$;

alter table budget_settings enable row level security;
alter table budget_bills enable row level security;
alter table budget_bill_shares enable row level security;
alter table budget_charges enable row level security;
alter table budget_charge_shares enable row level security;
alter table budget_settlements enable row level security;
alter table budget_grocery_shares enable row level security;

-- Every member sees the settings, the bills and the charges themselves.
-- Who pays what is visible per the household's setting. All writes go through functions.
drop policy if exists budget_settings_select on budget_settings;
create policy budget_settings_select on budget_settings for select
  using (is_active_member(household_id));

drop policy if exists budget_bills_select on budget_bills;
create policy budget_bills_select on budget_bills for select
  using (is_active_member(household_id));

drop policy if exists budget_bill_shares_select on budget_bill_shares;
create policy budget_bill_shares_select on budget_bill_shares for select
  using (exists (
    select 1 from budget_bills b
    where b.id = bill_id and budget_can_see_person(b.household_id, person_id)
  ));

drop policy if exists budget_charges_select on budget_charges;
create policy budget_charges_select on budget_charges for select
  using (is_active_member(household_id));

drop policy if exists budget_charge_shares_select on budget_charge_shares;
create policy budget_charge_shares_select on budget_charge_shares for select
  using (exists (
    select 1 from budget_charges c
    where c.id = charge_id and budget_can_see_person(c.household_id, person_id)
  ));

drop policy if exists budget_settlements_select on budget_settlements;
create policy budget_settlements_select on budget_settlements for select
  using (
    is_active_member(household_id) and (
      from_person = current_person_id() or to_person = current_person_id()
      or (budget_can_see_person(household_id, from_person) and budget_can_see_person(household_id, to_person))
    )
  );

drop policy if exists budget_grocery_shares_select on budget_grocery_shares;
create policy budget_grocery_shares_select on budget_grocery_shares for select
  using (budget_can_see_person(household_id, person_id));

-- ---------------------------------------------------------------------
-- 3. Settings (Host)
-- ---------------------------------------------------------------------
create or replace function set_budget_settings(hid uuid, visibility_input text, started_on_input date)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not budget_can_manage(hid) then
    raise exception 'Only someone with Household settings can set up the budget.';
  end if;
  if visibility_input not in ('shared', 'private') then
    raise exception 'Choose shared or private.';
  end if;
  insert into budget_settings (household_id, visibility, started_on)
  values (hid, visibility_input, coalesce(started_on_input, date_trunc('month', current_date)::date))
  on conflict (household_id) do update
    set visibility = excluded.visibility, started_on = excluded.started_on, updated_at = now();
end;
$$;

-- shares_input: [{ "person_id": uuid, "percent": number }], adding up to 100, or [] to stop splitting
create or replace function set_grocery_shares(hid uuid, shares_input jsonb)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  s jsonb;
  total numeric := 0;
begin
  if not budget_can_manage(hid) then
    raise exception 'Only someone with Household settings can set the groceries split.';
  end if;
  for s in select value from jsonb_array_elements(coalesce(shares_input, '[]')) loop
    if not budget_is_member(hid, (s ->> 'person_id')::uuid) then
      raise exception 'Groceries can only be split among household members.';
    end if;
    total := total + coalesce((s ->> 'percent')::numeric, 0);
  end loop;
  if jsonb_array_length(coalesce(shares_input, '[]')) > 0 and abs(total - 100) > 0.01 then
    raise exception 'The groceries split must add up to 100%%.';
  end if;

  delete from budget_grocery_shares where household_id = hid;
  insert into budget_grocery_shares (household_id, person_id, percent)
  select hid, (value ->> 'person_id')::uuid, (value ->> 'percent')::numeric
  from jsonb_array_elements(coalesce(shares_input, '[]'))
  where (value ->> 'percent')::numeric > 0;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Bills (Host), and each person's own standing share (anyone, for themselves)
-- ---------------------------------------------------------------------

-- The date a bill is due in a month, moving the 31st to the month's last day
create or replace function budget_due_in_month(month_start date, day_input int)
returns date
language sql immutable
as $$
  select month_start + (least(day_input, extract(day from (month_start + interval '1 month' - interval '1 day'))::int) - 1);
$$;

-- shares_input: [{ "person_id": uuid, "share_cents": int }]. Returns the bill id.
create or replace function save_budget_bill(
  hid uuid,
  bill_id_input uuid,
  name_input text,
  category_input text,
  amount_input integer,
  frequency_input text,
  due_day_input integer,
  due_month_input integer,
  due_on_input date,
  notes_input text,
  active_input boolean,
  shares_input jsonb
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  bid uuid := bill_id_input;
  s jsonb;
  c record;
  cid uuid;
begin
  if not budget_can_manage(hid) then
    raise exception 'Only someone with Household settings can add or change bills.';
  end if;
  -- The budget starts with the month its first bill is added, unless the Host says otherwise
  insert into budget_settings (household_id, started_on)
  values (hid, date_trunc('month', current_date)::date)
  on conflict (household_id) do nothing;
  for s in select value from jsonb_array_elements(coalesce(shares_input, '[]')) loop
    if not budget_is_member(hid, (s ->> 'person_id')::uuid) then
      raise exception 'Bills can only be split among household members.';
    end if;
  end loop;

  if bid is null then
    insert into budget_bills (household_id, name, category, amount_cents, frequency, due_day, due_month,
                              due_on, notes, active, created_by)
    values (hid, trim(name_input), category_input, amount_input, frequency_input,
            case when frequency_input <> 'once' then due_day_input end,
            case when frequency_input = 'yearly' then due_month_input end,
            case when frequency_input = 'once' then due_on_input end,
            nullif(trim(coalesce(notes_input, '')), ''), coalesce(active_input, true), current_person_id())
    returning id into bid;
  else
    update budget_bills set
      name = trim(name_input),
      category = category_input,
      amount_cents = amount_input,
      frequency = frequency_input,
      due_day = case when frequency_input <> 'once' then due_day_input end,
      due_month = case when frequency_input = 'yearly' then due_month_input end,
      due_on = case when frequency_input = 'once' then due_on_input end,
      notes = nullif(trim(coalesce(notes_input, '')), ''),
      active = coalesce(active_input, true)
    where id = bid and household_id = hid;
    if not found then raise exception 'That bill was not found.'; end if;
  end if;

  delete from budget_bill_shares where bill_id = bid;
  insert into budget_bill_shares (bill_id, person_id, share_cents)
  select bid, (value ->> 'person_id')::uuid, greatest(0, (value ->> 'share_cents')::int)
  from jsonb_array_elements(coalesce(shares_input, '[]'));

  -- Charges nobody has paid toward yet follow the change; paid ones stay as they were
  for c in
    select ch.id, ch.period from budget_charges ch
    where ch.bill_id = bid
      and not exists (select 1 from budget_charge_shares cs where cs.charge_id = ch.id and cs.paid_cents > 0)
  loop
    update budget_charges set
      title = trim(name_input), category = category_input, amount_cents = amount_input,
      due_on = case
        when frequency_input = 'once' then due_on_input
        when frequency_input = 'monthly' and c.period ~ '^\d{4}-\d{2}$'
          then budget_due_in_month(to_date(c.period || '-01', 'YYYY-MM-DD'), due_day_input)
        when frequency_input = 'yearly' and c.period ~ '^\d{4}$'
          then budget_due_in_month(make_date(c.period::int, due_month_input, 1), due_day_input)
        else due_on
      end
    where id = c.id;
    delete from budget_charge_shares where charge_id = c.id;
    insert into budget_charge_shares (charge_id, person_id, share_cents)
    select c.id, bs.person_id, bs.share_cents from budget_bill_shares bs where bs.bill_id = bid;
  end loop;

  -- A one-off expense is its own single charge
  if frequency_input = 'once' and not exists (select 1 from budget_charges where bill_id = bid) then
    insert into budget_charges (household_id, bill_id, kind, period, title, category, amount_cents, due_on)
    values (hid, bid, 'bill', 'once', trim(name_input), category_input, amount_input, due_on_input)
    returning id into cid;
    insert into budget_charge_shares (charge_id, person_id, share_cents)
    select cid, bs.person_id, bs.share_cents from budget_bill_shares bs where bs.bill_id = bid;
  end if;

  return bid;
end;
$$;

-- Removes a bill. Its past charges and payments stay, so balances don't change.
create or replace function delete_budget_bill(bill_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  hid uuid;
begin
  select household_id into hid from budget_bills where id = bill_id_input;
  if hid is null or not budget_can_manage(hid) then
    raise exception 'Only someone with Household settings can remove bills.';
  end if;
  -- Charges nobody has paid toward go with it
  delete from budget_charges ch
  where ch.bill_id = bill_id_input
    and not exists (select 1 from budget_charge_shares cs where cs.charge_id = ch.id and cs.paid_cents > 0);
  delete from budget_bills where id = bill_id_input;
end;
$$;

-- A person's standing share of a bill. Members can set their own; the Host anyone's.
create or replace function set_bill_share(bill_id_input uuid, person_id_input uuid, share_input integer)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  hid uuid;
begin
  select household_id into hid from budget_bills where id = bill_id_input;
  if hid is null or not is_active_member(hid) then
    raise exception 'That bill was not found.';
  end if;
  if person_id_input is distinct from current_person_id() and not budget_can_manage(hid) then
    raise exception 'You can only change your own share.';
  end if;
  if not budget_is_member(hid, person_id_input) then
    raise exception 'Bills can only be split among household members.';
  end if;
  if share_input is null or share_input < 0 then
    raise exception 'Enter a share of zero or more.';
  end if;
  insert into budget_bill_shares (bill_id, person_id, share_cents)
  values (bill_id_input, person_id_input, share_input)
  on conflict (bill_id, person_id) do update set share_cents = excluded.share_cents;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. Months: charges for each bill, and the month's groceries
-- ---------------------------------------------------------------------

-- Groceries for one month, from prices entered on checked-off shopping items.
-- Paid by whoever checked each item off; split by the Host's percentages.
-- tz_input is the viewer's time zone, so the month matches their calendar.
create or replace function refresh_budget_groceries(hid uuid, month_input text, tz_input text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  month_start date := to_date(month_input || '-01', 'YYYY-MM-DD');
  from_ts timestamptz;
  to_ts timestamptz;
  total integer;
  cid uuid;
  split_total integer := 0;
  biggest uuid;
begin
  from_ts := month_start::timestamp at time zone tz_input;
  to_ts := (month_start + interval '1 month')::timestamp at time zone tz_input;

  -- Each purchase once: the latest price recorded for each shopping item
  create temp table if not exists pg_temp.budget_purchases (person_id uuid, net integer) on commit drop;
  truncate pg_temp.budget_purchases;
  insert into pg_temp.budget_purchases
  select distinct on (coalesce(sp.shopping_item_id, sp.id)) sp.recorded_by,
         greatest(0, sp.price_cents - coalesce(sp.coupon_cents, 0))
  from shopping_prices sp
  where sp.household_id = hid and sp.recorded_at >= from_ts and sp.recorded_at < to_ts
  order by coalesce(sp.shopping_item_id, sp.id), sp.recorded_at desc;

  select coalesce(sum(net), 0) into total from pg_temp.budget_purchases;

  -- No split set, or nothing bought: no groceries charge this month
  if total = 0 or not exists (select 1 from budget_grocery_shares where household_id = hid) then
    delete from budget_charges where household_id = hid and kind = 'groceries' and period = month_input;
    return;
  end if;

  insert into budget_charges (household_id, kind, period, title, category, amount_cents, due_on)
  values (hid, 'groceries', month_input, 'Groceries', 'groceries', total,
          (month_start + interval '1 month' - interval '1 day')::date)
  on conflict (household_id, period) where kind = 'groceries'
    do update set amount_cents = excluded.amount_cents
  returning id into cid;

  delete from budget_charge_shares where charge_id = cid;

  -- Shares by percentage; any rounding cent goes to the largest share
  insert into budget_charge_shares (charge_id, person_id, share_cents)
  select cid, gs.person_id, floor(total * gs.percent / 100)::int
  from budget_grocery_shares gs where gs.household_id = hid;
  select coalesce(sum(share_cents), 0) into split_total from budget_charge_shares where charge_id = cid;
  select gs.person_id into biggest from budget_grocery_shares gs
  where gs.household_id = hid order by gs.percent desc, gs.person_id limit 1;
  update budget_charge_shares set share_cents = share_cents + (total - split_total)
  where charge_id = cid and person_id = biggest;

  -- What each person paid at the store
  insert into budget_charge_shares (charge_id, person_id, paid_cents)
  select cid, p.person_id, sum(p.net)::int
  from pg_temp.budget_purchases p
  where p.person_id is not null and budget_is_member(hid, p.person_id)
  group by p.person_id
  on conflict (charge_id, person_id) do update set paid_cents = excluded.paid_cents;
end;
$$;

-- Not for the app to call directly; prepare_budget_month and budget_balances use it
revoke execute on function refresh_budget_groceries(uuid, text, text) from public, anon, authenticated;

-- Makes sure a month has its charges: each active monthly bill, yearly bills due
-- that month, and the groceries. Any member can call it. month_input: 'YYYY-MM'.
create or replace function prepare_budget_month(hid uuid, month_input text, tz_input text)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  month_start date;
  started date;
  b record;
  cid uuid;
  period_key text;
begin
  if not is_active_member(hid) then
    raise exception 'That household was not found.';
  end if;
  if month_input !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Months look like 2026-12.';
  end if;
  perform now() at time zone tz_input;  -- an unknown time zone stops here
  month_start := to_date(month_input || '-01', 'YYYY-MM-DD');
  if month_start > (date_trunc('month', now() at time zone tz_input) + interval '12 months')::date then
    raise exception 'The budget only looks a year ahead.';
  end if;

  select coalesce((select s.started_on from budget_settings s where s.household_id = hid),
                  date_trunc('month', current_date)::date) into started;
  -- Months before the budget began stay empty
  if month_start + interval '1 month' <= date_trunc('month', started) then
    return;
  end if;

  for b in
    select * from budget_bills
    where household_id = hid and active
      and (frequency = 'monthly' or (frequency = 'yearly' and due_month = extract(month from month_start)))
      -- A bill starts in the month it was added
      and date_trunc('month', created_at at time zone tz_input) <= month_start
  loop
    period_key := case when b.frequency = 'monthly' then month_input else to_char(month_start, 'YYYY') end;
    if exists (select 1 from budget_charges where bill_id = b.id and period = period_key) then
      continue;
    end if;
    insert into budget_charges (household_id, bill_id, kind, period, title, category, amount_cents, due_on)
    values (hid, b.id, 'bill', period_key, b.name, b.category, b.amount_cents,
            budget_due_in_month(month_start, b.due_day))
    returning id into cid;
    insert into budget_charge_shares (charge_id, person_id, share_cents)
    select cid, bs.person_id, bs.share_cents from budget_bill_shares bs where bs.bill_id = b.id;
  end loop;

  perform refresh_budget_groceries(hid, month_input, tz_input);
end;
$$;

-- ---------------------------------------------------------------------
-- 6. A person's share of a month's charge, and what they've paid toward it.
--    Members change their own; the Host anyone's. Groceries come from the
--    shopping list and the Host's split, so they can't be changed here.
-- ---------------------------------------------------------------------
create or replace function set_charge_share(charge_id_input uuid, person_id_input uuid, share_input integer, paid_input integer)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  ch budget_charges%rowtype;
begin
  select * into ch from budget_charges where id = charge_id_input;
  if ch.id is null or not is_active_member(ch.household_id) then
    raise exception 'That charge was not found.';
  end if;
  if ch.kind = 'groceries' then
    raise exception 'Groceries come from the shopping list. Change the split in the budget settings.';
  end if;
  if person_id_input is distinct from current_person_id() and not budget_can_manage(ch.household_id) then
    raise exception 'You can only change your own share and payments.';
  end if;
  if not budget_is_member(ch.household_id, person_id_input) then
    raise exception 'Only household members can share a bill.';
  end if;
  if share_input is null or share_input < 0 or paid_input is null or paid_input < 0 then
    raise exception 'Amounts can''t be negative.';
  end if;
  insert into budget_charge_shares (charge_id, person_id, share_cents, paid_cents, updated_at)
  values (charge_id_input, person_id_input, share_input, paid_input, now())
  on conflict (charge_id, person_id) do update
    set share_cents = excluded.share_cents, paid_cents = excluded.paid_cents, updated_at = now();
end;
$$;

-- ---------------------------------------------------------------------
-- 7. Paying each other back
-- ---------------------------------------------------------------------
create or replace function record_budget_settlement(
  hid uuid, from_input uuid, to_input uuid, amount_input integer, note_input text, settled_on_input date
)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  me uuid := current_person_id();
  sid uuid;
begin
  if not is_active_member(hid) then
    raise exception 'That household was not found.';
  end if;
  if me not in (from_input, to_input) and not budget_can_manage(hid) then
    raise exception 'You can only record payments you made or received.';
  end if;
  if not budget_is_member(hid, from_input) or not budget_is_member(hid, to_input) then
    raise exception 'Payments are between household members.';
  end if;
  if from_input = to_input then
    raise exception 'Choose two different people.';
  end if;
  if amount_input is null or amount_input <= 0 then
    raise exception 'Enter an amount above zero.';
  end if;
  insert into budget_settlements (household_id, from_person, to_person, amount_cents, note, settled_on, recorded_by)
  values (hid, from_input, to_input, amount_input, nullif(trim(coalesce(note_input, '')), ''),
          coalesce(settled_on_input, current_date), me)
  returning id into sid;
  return sid;
end;
$$;

create or replace function delete_budget_settlement(settlement_id_input uuid)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  s budget_settlements%rowtype;
begin
  select * into s from budget_settlements where id = settlement_id_input;
  if s.id is null or not is_active_member(s.household_id) then
    raise exception 'That payment was not found.';
  end if;
  if s.recorded_by is distinct from current_person_id() and not budget_can_manage(s.household_id) then
    raise exception 'Only whoever recorded a payment, or the Host, can remove it.';
  end if;
  delete from budget_settlements where id = s.id;
end;
$$;

-- ---------------------------------------------------------------------
-- 8. Balances: who owes whom
--    Rows: kind 'net'  person_a's balance (positive: others owe them)
--          kind 'owe'  person_a owes person_b amount_cents
--    The fewest payments that settle everything. A charge counts once it's
--    due or someone has paid toward it. Private: a member gets only their own
--    net and the rows that involve them.
-- ---------------------------------------------------------------------
create or replace function budget_balances(hid uuid, tz_input text)
returns table (kind text, person_a uuid, person_b uuid, amount_cents integer)
language plpgsql security definer set search_path = public
as $$
#variable_conflict use_column
declare
  me uuid := current_person_id();
  sees_all boolean;
  started date;
  m date;
  today date;
  row_person uuid;
  row_net integer;
  c_id uuid; c_net integer;
  d_id uuid; d_net integer;
  move integer;
begin
  if not is_active_member(hid) then
    raise exception 'That household was not found.';
  end if;
  perform now() at time zone tz_input;
  today := (now() at time zone tz_input)::date;
  sees_all := budget_can_manage(hid)
    or coalesce((select s.visibility = 'shared' from budget_settings s where s.household_id = hid), true);

  -- Groceries for every month of the budget so far, so balances include them
  select coalesce((select s.started_on from budget_settings s where s.household_id = hid),
                  date_trunc('month', today)::date) into started;
  m := date_trunc('month', started)::date;
  while m <= today loop
    perform refresh_budget_groceries(hid, to_char(m, 'YYYY-MM'), tz_input);
    m := (m + interval '1 month')::date;
  end loop;

  create temp table if not exists pg_temp.budget_net (person_id uuid primary key, net integer) on commit drop;
  truncate pg_temp.budget_net;

  insert into pg_temp.budget_net
  select d.pid, sum(d.delta)::int from (
    select cs.person_id as pid, cs.paid_cents - cs.share_cents as delta
    from budget_charge_shares cs
    join budget_charges c on c.id = cs.charge_id
    where c.household_id = hid
      and c.due_on >= started
      and (c.due_on <= today or exists (select 1 from budget_charge_shares p where p.charge_id = c.id and p.paid_cents > 0))
    union all
    select st.from_person, st.amount_cents from budget_settlements st where st.household_id = hid
    union all
    select st.to_person, -st.amount_cents from budget_settlements st where st.household_id = hid
  ) d
  where budget_is_member(hid, d.pid)
  group by d.pid;

  for row_person, row_net in select bn.person_id, bn.net from pg_temp.budget_net bn order by bn.person_id loop
    if sees_all or row_person = me then
      kind := 'net'; person_a := row_person; person_b := null; amount_cents := row_net;
      return next;
    end if;
  end loop;

  -- Settle: the largest debt to the largest credit, until everything is even
  loop
    c_id := null; d_id := null;
    select bn.person_id, bn.net into c_id, c_net from pg_temp.budget_net bn where bn.net > 0 order by bn.net desc, bn.person_id limit 1;
    select bn.person_id, bn.net into d_id, d_net from pg_temp.budget_net bn where bn.net < 0 order by bn.net asc, bn.person_id limit 1;
    exit when c_id is null or d_id is null;
    move := least(c_net, -d_net);
    update pg_temp.budget_net bn set net = bn.net - move where bn.person_id = c_id;
    update pg_temp.budget_net bn set net = bn.net + move where bn.person_id = d_id;
    if sees_all or me in (d_id, c_id) then
      kind := 'owe'; person_a := d_id; person_b := c_id; amount_cents := move;
      return next;
    end if;
  end loop;
end;
$$;

grant execute on function
  set_budget_settings(uuid, text, date),
  set_grocery_shares(uuid, jsonb),
  save_budget_bill(uuid, uuid, text, text, integer, text, integer, integer, date, text, boolean, jsonb),
  delete_budget_bill(uuid),
  set_bill_share(uuid, uuid, integer),
  prepare_budget_month(uuid, text, text),
  set_charge_share(uuid, uuid, integer, integer),
  record_budget_settlement(uuid, uuid, uuid, integer, text, date),
  delete_budget_settlement(uuid),
  budget_balances(uuid, text)
to authenticated;
