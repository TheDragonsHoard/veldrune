-- =====================================================================
-- Veldrune: budget due-date reminders
-- Run after budget_phase28.sql, and BEFORE the app that sends the new
-- settings (reminder days, time zone) is deployed.
--
--   * Every morning at 7 AM Central (13:00 UTC), send_budget_reminders()
--     notifies each person whose share of a bill isn't covered yet, a few days
--     before it's due ("Rent is due Friday: your share is $720.00, $0.00 paid").
--     Once per person per bill. It goes to the notifications bell and links to
--     the Budget page. People without a login aren't notified.
--   * The Host chooses how many days ahead (0 turns reminders off; default 3).
--     The household's time zone comes from the Host's browser when they save
--     the budget settings, so "tomorrow" is tomorrow where they live.
--   * Monthly bills normally appear when someone opens the month; the job opens
--     the months it needs itself, through prepare_budget_month_internal().
--   * Runs on pg_cron, which this enables. Free on Supabase's plans.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Settings: how far ahead, and the household's time zone
-- ---------------------------------------------------------------------
alter table budget_settings
  add column if not exists reminder_days smallint not null default 3 check (reminder_days between 0 and 14),
  add column if not exists time_zone text not null default 'America/Chicago';

-- Who has been reminded about which charge, so nobody hears twice
create table if not exists budget_reminders (
  charge_id  uuid not null references budget_charges(id) on delete cascade,
  person_id  uuid not null references people(id) on delete cascade,
  sent_at    timestamptz not null default now(),
  primary key (charge_id, person_id)
);
-- Only the reminder job reads and writes it
alter table budget_reminders enable row level security;

-- The settings function gains the two new choices. Both have defaults, so an
-- app that sends only visibility and start date keeps working.
drop function if exists set_budget_settings(uuid, text, date);
create or replace function set_budget_settings(
  hid uuid,
  visibility_input text,
  started_on_input date,
  reminder_days_input integer default null,
  time_zone_input text default null
)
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
  if reminder_days_input is not null and reminder_days_input not between 0 and 14 then
    raise exception 'Reminders can go out up to 14 days ahead.';
  end if;
  if time_zone_input is not null then
    perform now() at time zone time_zone_input;  -- an unknown time zone stops here
  end if;

  insert into budget_settings (household_id, visibility, started_on, reminder_days, time_zone)
  values (hid, visibility_input, coalesce(started_on_input, date_trunc('month', current_date)::date),
          coalesce(reminder_days_input, 3), coalesce(time_zone_input, 'America/Chicago'))
  on conflict (household_id) do update set
    visibility = excluded.visibility,
    started_on = excluded.started_on,
    reminder_days = coalesce(reminder_days_input, budget_settings.reminder_days),
    time_zone = coalesce(time_zone_input, budget_settings.time_zone),
    updated_at = now();
end;
$$;

grant execute on function set_budget_settings(uuid, text, date, integer, text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Opening a month, split so the reminder job can do it without a sign-in.
--    The body is unchanged from budget_phase28.sql.
-- ---------------------------------------------------------------------
create or replace function prepare_budget_month_internal(hid uuid, month_input text, tz_input text)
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
  month_start := to_date(month_input || '-01', 'YYYY-MM-DD');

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

revoke execute on function prepare_budget_month_internal(uuid, text, text) from public, anon, authenticated;

-- What the app calls: the same checks as before, then the shared body
create or replace function prepare_budget_month(hid uuid, month_input text, tz_input text)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not is_active_member(hid) then
    raise exception 'That household was not found.';
  end if;
  if month_input !~ '^\d{4}-(0[1-9]|1[0-2])$' then
    raise exception 'Months look like 2026-12.';
  end if;
  perform now() at time zone tz_input;  -- an unknown time zone stops here
  if to_date(month_input || '-01', 'YYYY-MM-DD') > (date_trunc('month', now() at time zone tz_input) + interval '12 months')::date then
    raise exception 'The budget only looks a year ahead.';
  end if;
  perform prepare_budget_month_internal(hid, month_input, tz_input);
end;
$$;

-- ---------------------------------------------------------------------
-- 3. The reminders
-- ---------------------------------------------------------------------

-- "$720.00"
create or replace function budget_money(cents integer)
returns text
language sql immutable
as $$
  select to_char(cents / 100.0, 'FM$999,999,990.00');
$$;

-- Sends any reminders that are due now. Returns how many went out.
create or replace function send_budget_reminders()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  s record;
  r record;
  today date;
  sent integer := 0;
  when_text text;
begin
  for s in select * from budget_settings where reminder_days > 0 loop
    today := (now() at time zone s.time_zone)::date;

    -- Make sure the bills in the window exist (this month, and next if the window reaches it)
    perform prepare_budget_month_internal(s.household_id, to_char(today, 'YYYY-MM'), s.time_zone);
    if to_char(today + s.reminder_days, 'YYYY-MM') <> to_char(today, 'YYYY-MM') then
      perform prepare_budget_month_internal(s.household_id, to_char(today + s.reminder_days, 'YYYY-MM'), s.time_zone);
    end if;

    for r in
      select c.id as charge_id, c.title, c.due_on, cs.person_id, cs.share_cents, cs.paid_cents
      from budget_charges c
      join budget_charge_shares cs on cs.charge_id = c.id
      join people p on p.id = cs.person_id
      where c.household_id = s.household_id
        and c.kind = 'bill'
        and c.due_on between today and today + s.reminder_days
        and c.due_on >= s.started_on
        and cs.share_cents > 0
        and cs.paid_cents < cs.share_cents
        -- The bill as a whole isn't already paid by someone else
        and (select coalesce(sum(x.paid_cents), 0) from budget_charge_shares x where x.charge_id = c.id) < c.amount_cents
        and p.user_id is not null
        and budget_is_member(s.household_id, cs.person_id)
        and not exists (select 1 from budget_reminders br where br.charge_id = c.id and br.person_id = cs.person_id)
    loop
      when_text := case
        when r.due_on = today then 'today'
        when r.due_on = today + 1 then 'tomorrow'
        when r.due_on < today + 7 then to_char(r.due_on, 'FMDay')
        else to_char(r.due_on, 'FMMon FMDD')
      end;

      insert into notifications (person_id, household_id, kind, title, body)
      values (
        r.person_id,
        s.household_id,
        'budget_due',
        r.title || ' is due ' || when_text,
        'Your share is ' || budget_money(r.share_cents)
          || case when r.paid_cents > 0 then ', and ' || budget_money(r.paid_cents) || ' is paid.' else '.' end
      );
      insert into budget_reminders (charge_id, person_id) values (r.charge_id, r.person_id);
      sent := sent + 1;
    end loop;
  end loop;

  return sent;
end;
$$;

-- Only the scheduler runs it
revoke execute on function send_budget_reminders() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Every morning at 13:00 UTC (7 AM Central standard, 8 AM daylight)
-- ---------------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'budget-reminders') then
    perform cron.unschedule('budget-reminders');
  end if;
  perform cron.schedule('budget-reminders', '0 13 * * *', 'select public.send_budget_reminders()');
end;
$$;
