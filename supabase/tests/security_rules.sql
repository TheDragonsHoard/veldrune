-- =====================================================================
-- Veldrune: tests for the row-level security rules.
-- Run with:  npm run test:security   (tools/security-tests.mjs)
--
-- Row-level security is the real permission check, so these prove the
-- rules that protect private things hold: health conditions, private
-- lists, rewards cards, direct messages, the household's own data, and the
-- tables only Veldrune's functions may write.
--
-- Nothing is ever kept: the whole test is one block that ENDS BY RAISING an
-- error carrying the results, and an error undoes every change the block
-- made (the test people, household and rows), even if a step fails midway.
-- People act through the 'authenticated' role with their own sign-in
-- claims, exactly as the app does; setup runs as the database owner.
--
-- Cast:  Ana   the Host, who creates the household
--        Ben   a Member
--        Mia   a Manager (has Members permission)
--        Kit   a child with no login, managed by others
--        Cal   an outsider in a household of their own
-- =====================================================================
do $test$
declare
  ana  constant uuid := '10000000-0000-4000-8000-00000000000a';
  ben  constant uuid := '10000000-0000-4000-8000-00000000000b';
  mia  constant uuid := '10000000-0000-4000-8000-00000000000d';
  cal  constant uuid := '10000000-0000-4000-8000-00000000000c';
  kit  constant uuid := '10000000-0000-4000-8000-0000000000ff';
  card constant uuid := '20000000-0000-4000-8000-0000000000b1';
  dm   constant uuid := '30000000-0000-4000-8000-00000000000a';
  hid uuid;
  job uuid;
  plant uuid;
  care uuid;
  plant2 uuid;
  photo uuid;
  pet uuid;
  pet2 uuid;
  pet2_routine uuid;
  new_pet uuid;
  med_ana uuid;
  admin_issue uuid;
  support_issue uuid;
  no_household_issue uuid;
  host_membership uuid;
  med_kit uuid;
  book uuid;
  book2 uuid;
  book_recipe uuid;
  probe_store uuid;
  probe_branch uuid;
  kroger_store uuid;
  cal_hid uuid;
  other_cal_hid uuid;
  fr_private uuid;
  fr_public uuid;
  audience_all bigint;
  audience_hid bigint;
  offer_ours uuid;
  offer_theirs uuid;
  offer_shared uuid;
  offer_store uuid;
  offer_branch uuid;
  offer_item uuid;
  offer_item_again uuid;
  offer_butter uuid;
  obs_held bigint;
  obs_held_on date;
  obs_shared_held bigint;
  obs_shared_on date;
  price_purchase uuid;
  flyer_upload uuid;
  flyer_offer uuid;
  old_offer uuid;
  today date := (now() at time zone 'America/Chicago')::date;
  changed integer;
  broadcast_count integer;
  probe_invitation uuid;
  probe_role uuid;
  bits text;
  failed text;
begin
  create temp table results (n serial, test text, passed boolean);
  grant all on results to authenticated;
  grant usage on sequence results_n_seq to authenticated;

  -- ---------- Test people ----------
  insert into auth.users (id, email, aud, role) values
    ('00000000-0000-4000-8000-00000000000a', 'ana@test.invalid', 'authenticated', 'authenticated'),
    ('00000000-0000-4000-8000-00000000000b', 'ben@test.invalid', 'authenticated', 'authenticated'),
    ('00000000-0000-4000-8000-00000000000d', 'mia@test.invalid', 'authenticated', 'authenticated'),
    ('00000000-0000-4000-8000-00000000000c', 'cal@test.invalid', 'authenticated', 'authenticated');
  insert into people (id, display_name, user_id) values
    (ana, 'Test Ana', '00000000-0000-4000-8000-00000000000a'),
    (ben, 'Test Ben', '00000000-0000-4000-8000-00000000000b'),
    (mia, 'Test Mia', '00000000-0000-4000-8000-00000000000d'),
    (cal, 'Test Cal', '00000000-0000-4000-8000-00000000000c'),
    (kit, 'Test Kit', null);

  -- ---------- Ana and Cal each create a household, as the app does ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  hid := create_household('Security test household');
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
  perform create_household('Outsider household');
  reset role;

  -- Ben (Member), Mia (Manager) and Kit (Member, no login) join Ana's household
  insert into memberships (household_id, person_id, role_id)
  select hid, p.person_id, r.id
  from (values (ben, 'member'), (mia, 'manager'), (kit, 'member')) as p(person_id, role_key)
  join household_roles r on r.household_id = hid and r.system_key = p.role_key;

  -- ---------- Things to protect, made by their owners ----------
  insert into shopping_items (household_id, name, added_by) values (hid, 'Test milk', ana);
  insert into lists (household_id, scope, scope_ref, name, created_by) values (hid, 'person', ana, 'Ana''s private list', ana);
  insert into lists (household_id, scope, name, created_by) values (hid, 'household', 'Shared list', ana);
  insert into person_health (person_id, conditions, shared) values (ana, array['diabetes'], false), (kit, array['celiac'], false);
  insert into rewards_cards (id, household_id, owner_id, program_name, member_number, shared) values (card, hid, ben, 'Ben''s card', '1234567890', false);
  insert into conversations (id, kind, created_by) values (dm, 'direct', ana);
  insert into conversation_members (conversation_id, person_id) values (dm, ana), (dm, mia);
  insert into messages (conversation_id, sender_id, body) values (dm, ana, 'Just between Ana and Mia');
  insert into medications (household_id, person_id, name, times) values (hid, ana, 'Ana test medicine', array['08:00'::time]) returning id into med_ana;
  insert into medications (household_id, person_id, name, times) values (hid, kit, 'Kit test medicine', array['08:00'::time]) returning id into med_kit;
  insert into medications (household_id, person_id, name, times, supply, refill_at, ends_on)
    values (hid, ana, 'Ana test refill', array['20:00'::time], 2, 2, today + 5);
  insert into medications (household_id, person_id, name, times, ends_on)
    values (hid, ana, 'Ana test course', array['08:00'::time], today + 2);
  insert into pets (household_id, name, species, owner_id) values (hid, 'Test Biscuit', 'dog', ana) returning id into pet;
  insert into pet_conditions (household_id, pet_id, name, notes) values (hid, pet, 'Test arthritis', 'Stiff in the mornings');
  insert into pet_medications (household_id, pet_id, name, dose) values (hid, pet, 'Test carprofen', '25 mg');
  insert into pets (household_id, name, species, owner_id) values (hid, 'Test Bunny', 'other', ben) returning id into pet2;
  insert into pet_routines (household_id, pet_id, kind, title, time_of_day)
    values (hid, pet2, 'feed', 'Test bunny breakfast', 'morning') returning id into pet2_routine;
  insert into health_journal (household_id, person_id, kind, occurred_on, title, created_by) values
    (hid, ana, 'episode', today, 'Ana test seizure', ana),
    (hid, kit, 'question', today, 'Kit test question', ana);
  insert into events (household_id, scope, title, starts_at, created_by, health_person_id)
    values (hid, 'household', 'Ana test appointment', now() + interval '2 days', ana, ana);

  -- =====================================================================
  -- Ben, an ordinary Member
  -- =====================================================================
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);

  insert into results (test, passed) select 'Member sees the household''s shopping list', count(*) = 1 from shopping_items where name = 'Test milk';
  insert into results (test, passed) select 'Member sees shared lists', count(*) = 1 from lists where name = 'Shared list';
  insert into results (test, passed) select 'Member cannot see someone else''s private list', count(*) = 0 from lists where name = 'Ana''s private list';
  insert into results (test, passed) select 'Member cannot see another person''s private health conditions', count(*) = 0 from person_health where person_id = ana;
  insert into results (test, passed) select 'Member cannot see a managed child''s health conditions', count(*) = 0 from person_health where person_id = kit;
  insert into results (test, passed) select 'Member cannot read a direct conversation they are not in', count(*) = 0 from messages where conversation_id = dm;
  insert into results (test, passed) select 'Member sees their own rewards card', count(*) = 1 from rewards_cards where id = card;
  insert into results (test, passed) select 'Member cannot see a pet''s health information unless they look after it', count(*) = 0 from pet_conditions where pet_id = pet;
  insert into results (test, passed) select 'Member cannot see another person''s journal', count(*) = 0 from health_journal where person_id = ana;
  begin
    perform count(*) from health_appointment_reminders;
    insert into results (test, passed) values ('The appointment reminder log is read only by the job', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('The appointment reminder log is read only by the job', true);
  end;
  begin
    perform send_health_reminders();
    insert into results (test, passed) values ('Nobody can run the appointment reminders by hand', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('Nobody can run the appointment reminders by hand', true);
  end;

  -- Tables only Veldrune's functions write
  begin
    insert into deals (household_id, item_key, item_name, reason, source, product_name, sale_cents) values (hid, 'x', 'x', 'list', 'kroger', 'x', 100);
    insert into results (test, passed) values ('Member cannot write deals directly', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('Member cannot write deals directly', true);
  end;
  begin
    insert into weekly_ad_items (household_id, product_id, department, name, sale_cents, regular_cents) values (hid, 'x', 'Produce', 'x', 100, 200);
    insert into results (test, passed) values ('Member cannot write the weekly ad directly', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('Member cannot write the weekly ad directly', true);
  end;
  begin
    insert into person_health (person_id, conditions, shared) values (mia, array['gout'], true);
    insert into results (test, passed) values ('Member cannot write someone else''s health conditions', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('Member cannot write someone else''s health conditions', true);
  end;
  begin
    perform count(*) from app_errors;
    insert into results (test, passed) values ('Member cannot read the error log', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('Member cannot read the error log', true);
  end;
  update households set name = 'Renamed by Ben' where id = hid;
  get diagnostics changed = row_count;
  insert into results (test, passed) values ('Member cannot rename the household directly', changed = 0);

  -- Ben shares his card
  update rewards_cards set shared = true where id = card;
  get diagnostics changed = row_count;
  insert into results (test, passed) values ('Owner can share their own rewards card', changed = 1);
  reset role;

  -- ---------- Flipp flyers (flipp_flyers_phase68, Dec 7, 2026) ----------
  -- Back to the owner: the rate-limit tests above end signed in
  reset role;
  perform set_config('request.jwt.claims', '{"role":"postgres"}', true);

  -- A flyer and an item as the owner, then what each person may do with them
  insert into flipp_settings (household_id, enabled) values (hid, true)
    on conflict (household_id) do update set enabled = true;
  insert into flipp_flyers (household_id, flyer_id, merchant, thumbnail, item_count)
    values (hid, 900000001, 'Food Lion', 'https://example.invalid/flyer.jpg', 1);
  insert into flipp_items (household_id, item_id, flyer_id, name, price_cents)
    values (hid, 900000002, 900000001, 'Whole Milk', 249);
  insert into flipp_store_requests (household_id, merchant, requested_by)
    values (hid, 'Probe Market', ana);

  insert into results (test, passed)
    select 'The flyer was saved for the household', count(*) = 1
      from flipp_flyers where household_id = hid;

  -- A Manager (Mia) reads the flyers but has no Household settings, so she cannot
  -- turn them off: only the Host can.
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A member sees the household''s flyers', count(*) = 1
      from flipp_flyers where household_id = hid;
  insert into results (test, passed)
    select 'A member sees a flyer''s items', count(*) = 1
      from flipp_items where household_id = hid;
  begin
    perform set_flipp_settings(hid, false, null);
    insert into results (test, passed) values ('A member cannot turn flyers off', false);
  exception when others then
    insert into results (test, passed) values ('A member cannot turn flyers off', true);
  end;
  begin
    perform set_flipp_stores(hid, array['Food Lion']);
    insert into results (test, passed) values ('A member can choose the flyer stores', true);
  exception when others then
    insert into results (test, passed) values ('A member can choose the flyer stores', false);
  end;
  insert into results (test, passed)
    select 'A member sees who asked for a store', count(*) = 1
      from flipp_store_requests where household_id = hid;
  begin
    perform add_store_branch(follow_store(hid, 'Kroger'), 'kroger', '01400511', 'Kroger Hermitage', null, null, null, null, null, null);
    insert into results (test, passed) values ('A member can pick the store branch', true);
  exception when others then
    insert into results (test, passed) values ('A member can pick the store branch', false);
  end;
  insert into results (test, passed)
    select 'The branch picked is the store the prices come from', count(*) = 1
      from deal_settings
     where household_id = hid and kroger_location_id = '01400511';
  begin
    perform request_flipp_store(hid, 'Probe Store');
    insert into results (test, passed) values ('A member can ask for a store', true);
  exception when others then
    insert into results (test, passed) values ('A member can ask for a store', false);
  end;
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'An outsider sees no flyers', count(*) = 0 from flipp_flyers;
  insert into results (test, passed)
    select 'An outsider sees no flyer items', count(*) = 0 from flipp_items;
  insert into results (test, passed)
    select 'An outsider sees no store requests', count(*) = 0 from flipp_store_requests;
  begin
    perform request_flipp_store(hid, 'Outsider Store');
    insert into results (test, passed) values ('An outsider cannot ask for a store', false);
  exception when others then
    insert into results (test, passed) values ('An outsider cannot ask for a store', true);
  end;
  begin
    perform add_store_branch(follow_store(hid, 'Kroger'), 'kroger', '01400511', 'Kroger Hermitage', null, null, null, null, null, null);
    insert into results (test, passed) values ('An outsider cannot pick a store branch', false);
  exception when others then
    insert into results (test, passed) values ('An outsider cannot pick a store branch', true);
  end;
  begin
    perform set_flipp_stores(hid, array['Food Lion']);
    insert into results (test, passed) values ('An outsider cannot choose the flyer stores', false);
  exception when others then
    insert into results (test, passed) values ('An outsider cannot choose the flyer stores', true);
  end;
  begin
    insert into flipp_items (household_id, item_id, flyer_id, name, price_cents)
      values (hid, 900000003, 900000001, 'Fake price', 1);
    insert into results (test, passed) values ('Nobody writes flyer items directly', false);
  exception when others then
    insert into results (test, passed) values ('Nobody writes flyer items directly', true);
  end;
  reset role;

  insert into results (test, passed)
    select 'Only the function replaces the flyers',
           not has_function_privilege('authenticated', 'replace_household_flipp(uuid, jsonb, jsonb)', 'execute');
  insert into results (test, passed)
    select 'Nobody signed out can turn flyers on',
           not has_function_privilege('anon', 'set_flipp_settings(uuid, boolean, text)', 'execute');

  -- ---------- Our stores (store_picker_phase73, Dec 7, 2026) ----------
  -- Any member chooses the stores and branches; only the functions write them.
  -- The Flipp tests above left one Kroger branch (01400511) through add_store_branch.
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  begin
    probe_store := follow_store(hid, 'Probe Grocer');
    insert into results (test, passed) values ('A member can follow a store', probe_store is not null);
  exception when others then
    insert into results (test, passed) values ('A member can follow a store', false);
  end;
  begin
    probe_branch := add_store_branch(probe_store, 'manual', null, 'Probe Grocer Midtown', '1 Main St', 'Nashville', 'TN', '37203', null, null);
    insert into results (test, passed) values ('A member can choose a branch', probe_branch is not null);
  exception when others then
    insert into results (test, passed) values ('A member can choose a branch', false);
  end;
  insert into results (test, passed)
    select 'A member sees the household''s branches', count(*) >= 2
      from store_branches where household_id = hid;
  begin
    insert into store_branches (household_id, store_id, source, name)
      values (hid, probe_store, 'manual', 'Written directly');
    insert into results (test, passed) values ('Nobody writes branches directly', false);
  exception when others then
    insert into results (test, passed) values ('Nobody writes branches directly', true);
  end;
  begin
    update stores set following = false where id = probe_store;
    get diagnostics changed = row_count;
    insert into results (test, passed) values ('Nobody unfollows a store directly', changed = 0);
  exception when others then
    insert into results (test, passed) values ('Nobody unfollows a store directly', true);
  end;

  select s.id into kroger_store from stores s where s.household_id = hid and lower(s.name) = 'kroger';
  -- Everything here is one transaction, so now() gives every branch the same
  -- time; in the app each choice is its own. Put the first one first.
  reset role;
  update store_branches set created_at = created_at - interval '1 hour'
   where household_id = hid and source = 'kroger' and source_id = '01400511';
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  begin
    perform add_store_branch(kroger_store, 'kroger', '01400512', 'Kroger', '2 Main St', 'Nashville', 'TN', '37203', null, null);
    perform add_store_branch(kroger_store, 'kroger', '01400513', 'Kroger', '3 Main St', 'Nashville', 'TN', '37203', null, null);
    insert into results (test, passed) values ('A member can price up to three Kroger branches', true);
  exception when others then
    insert into results (test, passed) values ('A member can price up to three Kroger branches', false);
  end;
  begin
    perform add_store_branch(kroger_store, 'kroger', '01400514', 'Kroger', '4 Main St', 'Nashville', 'TN', '37203', null, null);
    insert into results (test, passed) values ('A fourth Kroger branch is refused', false);
  exception when others then
    insert into results (test, passed) values ('A fourth Kroger branch is refused', true);
  end;
  insert into results (test, passed)
    select 'The first Kroger branch chosen stays the store its prices come from', count(*) = 1
      from deal_settings where household_id = hid and kroger_location_id = '01400511';
  begin
    perform remove_store_branch(probe_branch);
    insert into results (test, passed)
      values ('A member can remove a branch', not exists (select 1 from store_branches b where b.id = probe_branch));
  exception when others then
    insert into results (test, passed) values ('A member can remove a branch', false);
  end;
  begin
    perform unfollow_store(kroger_store);
    insert into results (test, passed)
      values ('Stopping following a store removes its branches',
              not exists (select 1 from store_branches b where b.store_id = kroger_store));
  exception when others then
    insert into results (test, passed) values ('Stopping following a store removes its branches', false);
  end;
  insert into results (test, passed)
    select 'With no Kroger branch, Kroger prices stop', count(*) = 1
      from deal_settings where household_id = hid and kroger_location_id is null;
  begin
    perform count(*) from store_directory;
    insert into results (test, passed) values ('Nobody in the app reads the store directory', false);
  exception when others then
    insert into results (test, passed) values ('Nobody in the app reads the store directory', true);
  end;
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'An outsider sees no store branches', count(*) = 0 from store_branches;
  begin
    perform follow_store(hid, 'Outsider Mart');
    insert into results (test, passed) values ('An outsider cannot follow a store', false);
  exception when others then
    insert into results (test, passed) values ('An outsider cannot follow a store', true);
  end;
  begin
    perform add_store_branch(probe_store, 'manual', null, 'Outsider branch', null, null, null, null, null, null);
    insert into results (test, passed) values ('An outsider cannot choose a branch', false);
  exception when others then
    insert into results (test, passed) values ('An outsider cannot choose a branch', true);
  end;
  begin
    perform unfollow_store(probe_store);
    insert into results (test, passed) values ('An outsider cannot stop following a store', false);
  exception when others then
    insert into results (test, passed) values ('An outsider cannot stop following a store', true);
  end;
  reset role;

  -- ---------- The household's one location (one_location_phase74, Dec 7, 2026) ----------
  -- The Host sets the ZIP and radius; the location-lookup function's cache is
  -- nobody's to read; any member may say where the household is shopping now.
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  begin
    perform set_household_location(hid, '37203', 30, 36.15, -86.79, '37203, Nashville, Tennessee',
                                   '7a', '04-13', '10-25', true);
    insert into results (test, passed) values ('A Host can set the household location', true);
  exception when others then
    insert into results (test, passed) values ('A Host can set the household location', false);
  end;
  insert into results (test, passed)
    select 'The household location is one row with its radius', count(*) = 1
      from garden_settings
     where household_id = hid and zip = '37203' and radius_miles = 30;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  begin
    perform set_household_location(hid, '37076', 10, 36.19, -86.62, null, null, null, null, true);
    insert into results (test, passed) values ('A member cannot set the household location', false);
  exception when others then
    insert into results (test, passed) values ('A member cannot set the household location', true);
  end;
  begin
    probe_store := follow_store(hid, 'Probe Grocer');
    probe_branch := add_store_branch(probe_store, 'manual', null, 'Probe Grocer Midtown', '1 Main St',
                                     'Nashville', 'TN', '37203', null, null, 'Mo-Su 08:00-20:00');
    perform set_current_branch(probe_branch);
    insert into results (test, passed)
      select 'A member can say where we shop', exists (
        select 1 from store_branches where id = probe_branch and is_current
      );
  exception when others then
    insert into results (test, passed) values ('A member can say where we shop', false);
  end;
  begin
    perform count(*) from zip_lookups;
    insert into results (test, passed) values ('Nobody in the app reads the ZIP lookup cache', false);
  exception when others then
    insert into results (test, passed) values ('Nobody in the app reads the ZIP lookup cache', true);
  end;
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
  begin
    perform set_current_branch(probe_branch);
    insert into results (test, passed) values ('An outsider cannot say where we shop', false);
  exception when others then
    insert into results (test, passed) values ('An outsider cannot say where we shop', true);
  end;
  reset role;

  insert into results (test, passed)
    select 'Nobody signed out can set the location',
           not has_function_privilege('anon',
             'set_household_location(uuid,text,integer,numeric,numeric,text,text,text,text,boolean)', 'execute')
       and not has_function_privilege('anon', 'set_current_branch(uuid)', 'execute');

  insert into results (test, passed)
    select 'Nobody signed out can choose stores',
           not has_function_privilege('anon', 'follow_store(uuid, text)', 'execute')
       and not has_function_privilege('anon', 'unfollow_store(uuid)', 'execute')
       and not has_function_privilege('anon', 'remove_store_branch(uuid)', 'execute');
  insert into results (test, passed)
    select 'Only the database keeps the Kroger store in step',
           not has_function_privilege('authenticated', 'sync_kroger_deal_store(uuid)', 'execute');

  -- ---------- Kroger's per-store stock (kroger_stock_phase75, Dec 7, 2026) ----------
  -- Only find-deals writes it; members read their household's, nobody else sees it.
  reset role;
  insert into store_stock (household_id, location_id, item_key, item_name, product_name, stock_level)
    values (hid, '02600845', 'milk', 'Milk', 'Kroger 2% Milk', 'low');

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A member sees the household''s Kroger stock', count(*) = 1
      from store_stock
     where household_id = hid and stock_level = 'low';
  begin
    insert into store_stock (household_id, location_id, item_key, item_name, stock_level)
      values (hid, '02600845', 'eggs', 'Eggs', 'high');
    insert into results (test, passed) values ('Nobody in the app writes stock', false);
  exception when others then
    insert into results (test, passed) values ('Nobody in the app writes stock', true);
  end;
  begin
    perform replace_household_stock(hid, '[]'::jsonb);
    insert into results (test, passed) values ('A member cannot replace the stock', false);
  exception when others then
    insert into results (test, passed) values ('A member cannot replace the stock', true);
  end;
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'An outsider sees no stock', count(*) = 0 from store_stock where household_id = hid;
  reset role;

  insert into results (test, passed)
    select 'Only the deals look replaces the stock',
           not has_function_privilege('authenticated', 'replace_household_stock(uuid, jsonb)', 'execute')
       and not has_function_privilege('anon', 'replace_household_stock(uuid, jsonb)', 'execute');

  -- ---------- The admin dashboard (admin_dashboard_phase9, Dec 7, 2026) ----------
  -- Ana is the Host of a household but not a platform admin; Mia is made one.
  reset role;
  perform set_config('request.jwt.claims', '{"role":"postgres"}', true);
  insert into platform_admins (user_id) values ('00000000-0000-4000-8000-00000000000d');

  -- An Edge Function's error, written the way the functions write it
  set local role service_role;
  perform report_function_error('demo-function', 'TestError: a demo failure', null);
  reset role;
  insert into results (test, passed)
    select 'The service role can write a function error', count(*) = 1
      from app_errors where function_name = 'demo-function' and kind = 'function';

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into results (test, passed) values ('A Host is not a platform admin', is_platform_admin() = false);
  insert into results (test, passed)
    select 'A Host reads no admin users', count(*) = 0 from admin_users(null, null, 50);
  insert into results (test, passed)
    select 'A Host reads no household search', count(*) = 0 from admin_household_search('Security', false);
  insert into results (test, passed)
    select 'A Host reads no household summary', count(*) = 0 from admin_household_summary();
  insert into results (test, passed)
    select 'A Host reads no paged user list', count(*) = 0 from admin_users_page(null, null, 50, null);
  insert into results (test, passed)
    select 'A Host reads no weekly feature use', count(*) = 0 from admin_feature_use_weekly(12);
  insert into results (test, passed)
    select 'A Host reads no screen counts', count(*) = 0 from admin_screen_views(30);
  insert into results (test, passed)
    select 'A Host reads no weekly activity', count(*) = 0 from admin_activity_weekly(12);
  insert into results (test, passed)
    select 'A Host reads no retention', count(*) = 0 from admin_retention(12);
  insert into results (test, passed)
    select 'A Host reads no table sizes', count(*) = 0 from admin_table_sizes();
  insert into results (test, passed)
    select 'A Host reads no error groups', count(*) = 0 from admin_errors(null, null, 50);
  begin
    perform admin_error_triage('x', 'fixed', 'high', null, 'A reason long enough');
    insert into results (test, passed) values ('A Host cannot triage an error', false);
  exception when others then
    insert into results (test, passed) values ('A Host cannot triage an error', true);
  end;
  begin
    perform count(*) from screen_views;
    insert into results (test, passed) values ('A Host cannot read screen counts directly', false);
  exception when others then
    insert into results (test, passed) values ('A Host cannot read screen counts directly', true);
  end;
  begin
    perform count(*) from household_activity_weeks;
    insert into results (test, passed) values ('A Host cannot read weekly activity directly', false);
  exception when others then
    insert into results (test, passed) values ('A Host cannot read weekly activity directly', true);
  end;
  begin
    perform feature_activity_rows(now() - interval '1 day');
    insert into results (test, passed) values ('A Host cannot read the feature rows helper', false);
  exception when others then
    insert into results (test, passed) values ('A Host cannot read the feature rows helper', true);
  end;
  perform record_screen_view('/h/' || hid::text || '/kitchen');
  insert into results (test, passed)
    select 'A Host reads no audit log', count(*) = 0 from admin_audit(null, 10);
  insert into results (test, passed)
    select 'A Host cannot see who is an admin', count(*) = 0 from platform_admins;
  insert into results (test, passed)
    select 'A Host reads no growth numbers', count(*) = 0 from admin_growth(30);
  insert into results (test, passed)
    select 'A Host reads no issue trends', count(*) = 0 from admin_issue_trends(30);
  insert into results (test, passed)
    select 'A Host reads no table counts', count(*) = 0 from admin_data_used();
  insert into results (test, passed)
    select 'A Host reads no database size', admin_database_size() is null;
  insert into results (test, passed)
    select 'A Host reads no error log', count(*) = 0 from admin_recent_errors(10);
  perform touch_last_active();
  insert into results (test, passed)
    select 'A person can mark themselves active', last_active is not null from people where id = ana;
  insert into results (test, passed)
    select 'Being active does not touch anyone else', last_active is null from people where id = ben;
  reset role;
  insert into results (test, passed)
    select 'Being active marks the household active this week', count(*) = 1
      from household_activity_weeks where household_id = hid and week_start = date_trunc('week', now())::date;
  insert into results (test, passed)
    select 'A screen view is stored as a pattern, without the household id',
           exists (select 1 from screen_views where screen = '/h/:id/kitchen' and day = current_date)
       and not exists (select 1 from screen_views where screen like '%' || hid::text || '%');
  insert into results (test, passed)
    select 'Screen counts hold no person, household or account',
           not exists (select 1 from information_schema.columns
                        where table_schema = 'public' and table_name = 'screen_views'
                          and column_name not in ('screen', 'day', 'views'));
  insert into results (test, passed)
    select 'The error scrubber removes phone numbers and emails',
           scrub_error_text('Call 615-555-1234 or a@b.com', 200) = 'Call <phone> or <email>';
  insert into results (test, passed)
    select 'Similar errors share a group',
           error_group_key('app', 'error', 'Row 12 not found') = error_group_key('app', 'error', 'Row 9031 not found')
       and error_group_key('app', 'error', 'Row 12 not found') <> error_group_key('app', 'error', 'Table not found');
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  begin
    insert into admin_audit_log (admin_user_id, action, target_kind, target_id, reason)
      values ('00000000-0000-4000-8000-00000000000a', 'probe', 'user', 'x', 'A reason long enough');
    insert into results (test, passed) values ('Nobody writes the audit log directly', false);
  exception when others then
    insert into results (test, passed) values ('Nobody writes the audit log directly', true);
  end;
  begin
    perform admin_log('probe', 'user', 'x', 'A reason long enough');
    insert into results (test, passed) values ('A Host cannot log an admin action', false);
  exception when others then
    insert into results (test, passed) values ('A Host cannot log an admin action', true);
  end;
  begin
    update admin_audit_log set reason = 'changed';
    get diagnostics changed = row_count;
    insert into results (test, passed) values ('The audit log cannot be edited', changed = 0);
  exception when others then
    insert into results (test, passed) values ('The audit log cannot be edited', true);
  end;
  admin_issue := report_issue(hid, 'Shopping total is wrong', 'The total under the list doubled after a tick.');
  insert into results (test, passed) values ('A member can report a problem', admin_issue is not null);
  insert into results (test, passed)
    select 'A person sees their own report', count(*) = 1 from my_issues();
  begin
    insert into issues (reporter_person_id, reporter_user_id, household_id, title, description)
      values (ana, '00000000-0000-4000-8000-00000000000a', hid, 'Inserted directly', 'Skipping report_issue.');
    insert into results (test, passed) values ('A member cannot insert a report directly', false);
  exception when others then
    insert into results (test, passed) values ('A member cannot insert a report directly', true);
  end;
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Someone else''s report is not listed', count(*) = 0 from my_issues();
  insert into results (test, passed)
    select 'A member cannot read the support queue', count(*) = 0 from admin_issues(null, null);
  reset role;

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed) values ('A platform admin is recognised', is_platform_admin() = true);
  insert into results (test, passed)
    select 'A platform admin reads every account', count(*) >= 4 from admin_users(null, null, 50);
  insert into results (test, passed)
    select 'A platform admin finds a household by search', count(*) >= 1 from admin_household_search('Security test', false);
  insert into results (test, passed)
    select 'A household is not listed without a search', count(*) = 0 from admin_household_search('', false);
  insert into results (test, passed)
    select 'The household summary hides groups under the minimum',
           count(*) >= 1 and bool_and(households is null or households >= 10)
      from admin_household_summary();
  insert into results (test, passed)
    select 'A platform admin pages through accounts', count(*) >= 1 from admin_users_page(null, null, 2, null);
  insert into results (test, passed)
    select 'Weekly feature use hides groups under the minimum',
           coalesce(bool_and(households >= 10), true)
      from admin_feature_use_weekly(12);
  insert into results (test, passed)
    select 'A platform admin reads screen counts', count(*) >= 1 from admin_screen_views(30);
  insert into results (test, passed)
    select 'A platform admin reads weekly activity', count(*) = 12 from admin_activity_weekly(12);
  insert into results (test, passed)
    select 'Retention hides starting weeks under the minimum',
           coalesce(bool_and(households >= 10), true) from admin_retention(12);
  insert into results (test, passed)
    select 'A platform admin reads table sizes', count(*) >= 10 from admin_table_sizes();
  insert into results (test, passed)
    select 'A platform admin reads error groups', count(*) >= 1 from admin_errors(null, null, 50);
  insert into results (test, passed)
    select 'A platform admin reads the support queue', count(*) >= 1 from admin_issues(null, null);
  insert into results (test, passed)
    select 'A platform admin reads the calendar view', count(*) >= 1 from admin_calendar();
  insert into results (test, passed)
    select 'A platform admin reads the growth numbers', count(*) >= 1 from admin_growth(30);
  -- Runs the week-bucketed query too, which the overview always asks for on 90 days
  insert into results (test, passed)
    select 'A platform admin reads issue trends', count(*) >= 0 from admin_issue_trends(null);
  insert into results (test, passed)
    select 'A platform admin reads the error log', count(*) >= 1 from admin_recent_errors(10);
  insert into results (test, passed)
    select 'A platform admin reads every table''s count', count(*) >= 10 from admin_data_used();
  insert into results (test, passed)
    select 'A platform admin reads the database size', admin_database_size() > 0;
  perform admin_issue_set_status(admin_issue, 'in_progress', 'Looking into the total with the reporter');
  -- Only this run's rows: the live log holds real entries, and now() is this transaction's start.
  -- (The comment sits above the insert so tools/security-tests.mjs can read the test's name.)
  insert into results (test, passed)
    select 'An admin action is in the audit log', count(*) = 1 from admin_audit_log where created_at = now();
  insert into results (test, passed)
    select 'The audit log keeps the reason', count(*) = 1
      from admin_audit_log where reason like 'Looking into the total%';
  begin
    perform admin_issue_set_status(admin_issue, 'resolved', 'no');
    insert into results (test, passed) values ('An admin action needs a real reason', false);
  exception when others then
    insert into results (test, passed) values ('An admin action needs a real reason', true);
  end;
  -- Stage 3: error triage, after the single-entry audit checks above
  perform admin_error_triage(
    (select e.group_key from admin_errors(null, 'demo failure', 1) e), 'investigating', 'high', 'Looking at it',
    'Triaging the demo error for the run');
  insert into results (test, passed)
    select 'An error triage is kept and logged',
           exists (select 1 from admin_errors('investigating', 'demo failure', 5) e
                    where e.priority = 'high' and e.note = 'Looking at it')
       and exists (select 1 from admin_audit_log where action = 'error.triage' and created_at = now());
  perform admin_issue_reply(admin_issue, 'We found the doubling and fixed it.', 'Replying after fixing the total');
  insert into results (test, passed)
    select 'The reply reaches the reporter', count(*) = 1 from admin_issues(null, null)
      where id = admin_issue and status = 'in_progress';
  reset role;
  insert into results (test, passed)
    select 'A reply is a notification for the reporter', count(*) = 1
      from notifications where kind = 'issue_reply' and person_id = ana;
  reset role;

  -- ---------- The support desk: categories, email notices, templates, broadcasts ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  support_issue := report_issue(hid, 'Card charged twice', 'The budget shows the same charge twice.', 'billing');
  insert into results (test, passed)
    select 'A report keeps its category', category = 'billing'
      from issues where id = support_issue;
  support_issue := report_issue(hid, 'A small thing', 'Nothing serious, just checking the form.', 'nonsense');
  insert into results (test, passed)
    select 'An unknown category is filed as other', category = 'other'
      from issues where id = support_issue;
  insert into results (test, passed)
    select 'Email notices start off', my_email_notices() = false;
  perform set_email_notices(true);
  insert into results (test, passed)
    select 'A person can ask for email copies of replies', my_email_notices() = true;
  insert into results (test, passed)
    select 'A Host reads no reply templates', count(*) = 0 from admin_support_templates();
  insert into results (test, passed)
    select 'A Host counts no broadcast audience', admin_broadcast_audience(null) = 0;
  begin
    perform admin_broadcast(null, 'A notice', 'Words that no Host should be able to send.', 'Trying to send a notice as a Host');
    insert into results (test, passed) values ('A Host cannot send everyone a notice', false);
  exception when others then
    insert into results (test, passed) values ('A Host cannot send everyone a notice', true);
  end;
  begin
    perform admin_save_support_template(null, 'A template', 'Words.', 'Trying to edit a template as a Host');
    insert into results (test, passed) values ('A Host cannot edit reply templates', false);
  exception when others then
    insert into results (test, passed) values ('A Host cannot edit reply templates', true);
  end;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A platform admin reads the reply templates', count(*) = 5 from admin_support_templates();
  begin
    perform admin_save_support_template(null, 'Test template', 'Some words for the test.', 'no');
    insert into results (test, passed) values ('A template edit needs a real reason', false);
  exception when others then
    insert into results (test, passed) values ('A template edit needs a real reason', true);
  end;
  perform admin_save_support_template(null, 'Test template', 'Some words for the test.', 'Adding a template for the test run');
  insert into results (test, passed)
    select 'A saved template is kept', count(*) = 6 from admin_support_templates();
  insert into results (test, passed)
    select 'A template edit is in the audit log', count(*) = 1
      from admin_audit_log where action = 'support.template.create' and created_at = now();
  insert into results (test, passed)
    select 'A reply has no delivery until it is emailed', count(*) = 1
      from admin_issue_events(admin_issue) where kind = 'reply' and delivery is null;
  insert into results (test, passed)
    select 'A platform admin counts everyone who could hear a notice', admin_broadcast_audience(null) >= 4;
  begin
    perform admin_broadcast(null, 'A notice', 'Words that need a reason first.', 'no');
    insert into results (test, passed) values ('A broadcast needs a real reason', false);
  exception when others then
    insert into results (test, passed) values ('A broadcast needs a real reason', true);
  end;
  broadcast_count := admin_broadcast(
    null,
    'Planned maintenance Sunday',
    'Veldrune will be read-only for a few minutes early Sunday morning.',
    'Telling everyone about the maintenance window'
  );
  insert into results (test, passed) values ('A broadcast counts its recipients', broadcast_count > 0);
  insert into results (test, passed)
    select 'A broadcast is in the audit log', count(*) = 1
      from admin_audit_log where action = 'support.broadcast' and created_at = now();

  -- Stage 2: a household must keep at least one active Host (admin_dashboard_phase9).
  select id into host_membership from memberships where household_id = hid and person_id = ana;
  begin
    perform admin_member_remove(host_membership, 'Trying to remove the only Host');
    insert into results (test, passed) values ('A platform admin cannot remove the only Host', false);
  exception when others then
    insert into results (test, passed) values ('A platform admin cannot remove the only Host', true);
  end;
  begin
    perform admin_member_role(
      host_membership,
      (select id from household_roles where household_id = hid and system_key = 'manager'),
      'Trying to demote the only Host'
    );
    insert into results (test, passed) values ('A platform admin cannot demote the only Host', false);
  exception when others then
    insert into results (test, passed) values ('A platform admin cannot demote the only Host', true);
  end;
  insert into results (test, passed)
    select 'The only Host keeps their active Host role', count(*) = 1
      from memberships m join household_roles r on r.id = m.role_id
     where m.id = host_membership and m.ends_on is null and r.system_key = 'host';

  reset role;
  insert into results (test, passed)
    select 'Everyone with a sign-in hears the notice', count(*) >= 1
      from notifications where kind = 'support_broadcast' and person_id = ana;
  reset role;

  -- ---------- Stage 2: reports from outside a household, and matching broadcast counts ----------
  insert into auth.users (id, email, aud, role) values
    ('00000000-0000-4000-8000-0000000000f1', 'newbie@test.invalid', 'authenticated', 'authenticated'),
    ('00000000-0000-4000-8000-0000000000f2', 'futuremember@test.invalid', 'authenticated', 'authenticated'),
    ('00000000-0000-4000-8000-0000000000f3', 'futurestart@test.invalid', 'authenticated', 'authenticated');
  insert into people (id, display_name, user_id) values
    ('10000000-0000-4000-8000-0000000000f1', 'Test Newbie', '00000000-0000-4000-8000-0000000000f1'),
    ('10000000-0000-4000-8000-0000000000f2', 'Test Future Member', '00000000-0000-4000-8000-0000000000f2'),
    ('10000000-0000-4000-8000-0000000000f3', 'Test Future Start', '00000000-0000-4000-8000-0000000000f3');
  insert into memberships (household_id, person_id, role_id, starts_on, ends_on)
    select hid, '10000000-0000-4000-8000-0000000000f2', r.id, current_date, current_date + 5
      from household_roles r where r.household_id = hid and r.system_key = 'member';
  insert into memberships (household_id, person_id, role_id, starts_on, ends_on)
    select hid, '10000000-0000-4000-8000-0000000000f3', r.id, current_date + 5, null
      from household_roles r where r.household_id = hid and r.system_key = 'member';

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true);
  no_household_issue := report_issue(null, 'Cannot join a household', 'The invitation link says the household is gone.');
  insert into results (test, passed)
    select 'A signed-in person with no household can report a problem', no_household_issue is not null;
  insert into results (test, passed)
    select 'A household-less report is listed for its reporter', count(*) = 1
      from my_issues() where id = no_household_issue and household_name = 'No household';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A platform admin sees a household-less report in the queue', count(*) = 1
      from admin_issues(null, null) where id = no_household_issue and household_name = 'No household';
  perform admin_issue_reply(no_household_issue, 'We fixed the invitation link.', 'Replying to a household-less reporter');
  reset role;
  insert into results (test, passed)
    select 'A reply to a household-less report reaches the reporter bell', count(*) = 1
      from notifications where kind = 'issue_reply'
       and person_id = '10000000-0000-4000-8000-0000000000f1' and household_id is null;

  -- The expected counts are taken as the owner: counted as Mia, row-level
  -- security would hide every other household's people from the comparison
  select count(distinct p.id) into audience_all from people p
    join memberships m on m.person_id = p.id
   where p.user_id is not null
     and m.starts_on <= current_date
     and (m.ends_on is null or m.ends_on >= current_date);
  select count(distinct p.id) into audience_hid from people p
    join memberships m on m.person_id = p.id
   where p.user_id is not null
     and m.starts_on <= current_date
     and (m.ends_on is null or m.ends_on >= current_date)
     and m.household_id = hid;

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Audience counts match active memberships for everyone and one household',
           admin_broadcast_audience(null) = audience_all
       and admin_broadcast_audience(hid) = audience_hid;
  broadcast_count := admin_broadcast(
    hid,
    'Household notice',
    'Words for one household only, counted the same way.',
    'Checking that the audience count matches the send'
  );
  insert into results (test, passed)
    select 'A household broadcast sends to exactly the counted audience',
           broadcast_count = admin_broadcast_audience(hid);
  reset role;

  -- ---------- Account actions (admin_accounts_phase14, Dec 8, 2026) ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'The data download says the email-notice choice', (export_my_data()->>'email_notices') = 'true';
  insert into results (test, passed)
    select 'The data download keeps the support replies', jsonb_array_length(export_my_data()->'support') >= 1;
  -- A disposable role, so changing its permissions can't affect the built-in roles later in this run.
  reset role;
  insert into household_roles (household_id, name, permissions)
    values (hid, 'Support test role', array['manage_calendar', 'manage_members'])
    returning id into probe_role;
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  probe_invitation := invite_member(hid, 'cousin@example.com', probe_role);
  insert into results (test, passed)
    select 'A Host reads no invitation queue', count(*) = 0 from admin_invitations(hid);
  insert into results (test, passed)
    select 'A Host reads no role permissions', admin_role_permissions(probe_role) = '{}';
  insert into results (test, passed)
    select 'A Host has no timeline for someone', count(*) = 0 from admin_user_timeline('00000000-0000-4000-8000-00000000000b');
  begin
    perform admin_cancel_invitation(probe_invitation, 'Trying to cancel an invitation as a Host');
    insert into results (test, passed) values ('A Host cannot cancel an invitation', false);
  exception when others then
    insert into results (test, passed) values ('A Host cannot cancel an invitation', true);
  end;
  begin
    perform admin_set_role_permissions(probe_role, array['manage_calendar'], 'Trying to change a role as a Host');
    insert into results (test, passed) values ('A Host cannot change role permissions from the dashboard', false);
  exception when others then
    insert into results (test, passed) values ('A Host cannot change role permissions from the dashboard', true);
  end;
  begin
    perform admin_close_account('00000000-0000-4000-8000-00000000000b', 'Trying to close an account as a Host');
    insert into results (test, passed) values ('A Host cannot close someone else''s account', false);
  exception when others then
    insert into results (test, passed) values ('A Host cannot close someone else''s account', true);
  end;
  begin
    perform admin_reset_schedules(hid, true, false, false, 'Trying to reset a schedule as a Host');
    insert into results (test, passed) values ('A Host cannot reset a household''s schedules', false);
  exception when others then
    insert into results (test, passed) values ('A Host cannot reset a household''s schedules', true);
  end;
  begin
    perform admin_export_user('00000000-0000-4000-8000-00000000000a', 'Trying to export an account as a Host');
    insert into results (test, passed) values ('A Host cannot export an account', false);
  exception when others then
    insert into results (test, passed) values ('A Host cannot export an account', true);
  end;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A platform admin reads the invitation queue', count(*) >= 1 from admin_invitations(hid);
  perform admin_cancel_invitation(probe_invitation, 'Cancelling the test invitation for the run');
  insert into results (test, passed)
    select 'A cancelled invitation leaves the queue', count(*) = 0 from admin_invitations(hid) where id = probe_invitation;
  insert into results (test, passed)
    select 'An invitation cancellation is in the audit log', count(*) = 1
      from admin_audit_log where action = 'household.invitation.cancel' and created_at = now();
  insert into results (test, passed)
    select 'A platform admin reads a role''s permissions', cardinality(admin_role_permissions(probe_role)) >= 1;
  perform admin_set_role_permissions(probe_role, array['manage_calendar'], 'Narrowing the test role for the run');
  insert into results (test, passed)
    select 'A role change is kept and logged',
           admin_role_permissions(probe_role) = array['manage_calendar']
       and exists (select 1 from admin_audit_log where action = 'household.role.permissions');
  insert into results (test, passed)
    select 'A platform admin sees a schedule preview',
           (admin_schedule_preview(hid)->>'shopping_checked') is not null;
  insert into results (test, passed)
    select 'A schedule reset returns what it did',
           (admin_reset_schedules(hid, true, true, false, 'Resetting the test schedules for the run')->>'chores_scheduled') is not null;
  insert into results (test, passed)
    select 'A platform admin exports account metadata',
           admin_export_user('00000000-0000-4000-8000-00000000000a', 'Looking at the test account for the run')
             ->'account'->>'email' is not null;
  insert into results (test, passed)
    select 'A platform admin reads a timeline', count(*) >= 1
      from admin_user_timeline('00000000-0000-4000-8000-00000000000a');
  reset role;

  insert into calendar_connections (person_id, google_email, refresh_token)
    values (ana, 'ana@example.com', 'test-token');
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A platform admin disconnects Google', admin_google_disconnect(hid, 'Clearing the test connection for the run') = 1;
  reset role;
  insert into results (test, passed)
    select 'A disconnect clears the stored connection and tells the Hosts',
           not exists (select 1 from calendar_connections where person_id = ana)
       and exists (select 1 from notifications where kind = 'calendar_disconnect');

  -- Stage 2: the legacy disconnect wrapper uses the complete path too.
  insert into calendar_connections (person_id, google_email, refresh_token)
    values (ana, 'ana@example.com', 'test-token-2');
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  perform admin_calendar_disconnect(hid, 'Clearing the old test connection path');
  reset role;
  insert into results (test, passed)
    select 'The legacy admin calendar disconnect clears the connection and notifies again',
           not exists (select 1 from calendar_connections where person_id = ana)
       and (select count(*) from notifications
             where kind = 'calendar_disconnect' and person_id = ana) >= 2;

  -- Stage 2b: a disconnect touches only the chosen household. Ana's connection
  -- belongs to another household, so disconnecting hid leaves it alone.
  insert into households (name) values ('Disconnect scope household') returning id into other_cal_hid;
  insert into calendar_connections (person_id, household_id, google_email, refresh_token)
    values (ana, other_cal_hid, 'ana@example.com', 'test-token-3');
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A disconnect counts only the chosen household''s connections',
           admin_google_disconnect(hid, 'Checking the disconnect scope for the run') = 0;
  reset role;
  insert into results (test, passed)
    select 'A disconnect leaves a member''s connection for another household',
           exists (select 1 from calendar_connections where person_id = ana and household_id = other_cal_hid);
  delete from calendar_connections where person_id = ana;
  begin
    update issue_events set delivery = 'delivered'
     where kind = 'reply' and issue_id = admin_issue;
    insert into results (test, passed) values ('A delivery report can mark a reply delivered', true);
  exception when others then
    insert into results (test, passed) values ('A delivery report can mark a reply delivered', false);
  end;
  reset role;

  insert into results (test, passed)
    select 'Nobody signed out can run an admin function',
           not has_function_privilege('anon', 'admin_users(text, text, integer)', 'execute');
  insert into results (test, passed)
    select 'Nobody signed out can run the Stage 3 admin functions',
           not has_function_privilege('anon', 'admin_users_page(text, text, integer, timestamptz)', 'execute')
       and not has_function_privilege('anon', 'admin_household_search(text, boolean, integer, integer)', 'execute')
       and not has_function_privilege('anon', 'admin_errors(text, text, integer)', 'execute')
       and not has_function_privilege('anon', 'admin_error_triage(text, text, text, text, text)', 'execute')
       and not has_function_privilege('anon', 'record_screen_view(text)', 'execute')
       and not has_function_privilege('authenticated', 'feature_activity_rows(timestamptz)', 'execute');
  insert into results (test, passed)
    select 'The old household list with per-household counts is gone',
           to_regprocedure('admin_households(text, boolean)') is null;
  insert into results (test, passed)
    select 'Nobody signed out can write the log',
           not has_function_privilege('anon', 'admin_log(text, text, text, text, jsonb)', 'execute');
  insert into results (test, passed)
    select 'Nobody signed out can insert a report',
           not has_table_privilege('anon', 'issues', 'insert');
  insert into results (test, passed)
    select 'Nobody signed out can read the aggregates',
           not has_function_privilege('anon', 'admin_growth(integer)', 'execute');
  insert into results (test, passed)
    select 'Nobody signed out can mark activity',
           not has_function_privilege('anon', 'touch_last_active()', 'execute');
  insert into results (test, passed)
    select 'Nobody signed in can write a function error',
           not has_function_privilege('authenticated', 'report_function_error(text, text, text)', 'execute');
  insert into results (test, passed)
    select 'Only the functions can write a function error',
           has_function_privilege('service_role', 'report_function_error(text, text, text)', 'execute');
  reset role;

  -- =====================================================================
  -- Ana, the Host
  -- =====================================================================
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);

  insert into results (test, passed) select 'Host sees a rewards card once its owner shares it', count(*) = 1 from rewards_cards where id = card;
  update rewards_cards set points = '999' where id = card;
  get diagnostics changed = row_count;
  insert into results (test, passed) values ('Host cannot change someone else''s rewards card', changed = 0);
  insert into results (test, passed) select 'Host sees their own private list', count(*) = 1 from lists where name = 'Ana''s private list';

  -- Ana shares her health conditions with the household
  perform set_person_health(ana, array['diabetes'], true);
  -- A looked-up condition with her own food rules; leaving it out keeps it
  perform set_person_health(ana, array['diabetes'], true, '[{"name":"Gaucher disease","code":"E75.22","rules":[{"tag":"alcohol","severity":"avoid"}]}]'::jsonb);
  perform set_person_health(ana, array['diabetes'], true);
  insert into results (test, passed) select 'A looked-up condition is saved, and kept when not sent', count(*) = 1 from person_health
    where person_id = ana and custom -> 0 ->> 'name' = 'Gaucher disease';
  begin
    perform set_person_health(ana, array['diabetes'], true, '[{"name":"x","rules":[{"tag":"alcohol","severity":"ban"}]}]'::jsonb);
    insert into results (test, passed) values ('A looked-up condition with a rule that isn''t avoid, limit or watch is refused', false);
  exception when others then
    insert into results (test, passed) values ('A looked-up condition with a rule that isn''t avoid, limit or watch is refused', true);
  end;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  insert into results (test, passed) select 'Member sees health conditions once they are shared', count(*) = 1 from person_health where person_id = ana;
  begin
    perform set_person_health(ana, array['gout'], true);
    insert into results (test, passed) values ('Member cannot change another person''s health conditions', false);
  exception when others then
    insert into results (test, passed) values ('Member cannot change another person''s health conditions', true);
  end;
  begin
    perform set_person_health(ana, array['diabetes'], true, '[]'::jsonb);
    insert into results (test, passed) values ('Member cannot clear another person''s looked-up conditions', false);
  exception when others then
    insert into results (test, passed) values ('Member cannot clear another person''s looked-up conditions', true);
  end;

  -- =====================================================================
  -- Mia, a Manager with Members permission
  -- =====================================================================
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed) select 'Manager sees a managed child''s health conditions', count(*) = 1 from person_health where person_id = kit;
  insert into results (test, passed) select 'Manager cannot see someone else''s private list', count(*) = 0 from lists where name = 'Ana''s private list';
  insert into results (test, passed) select 'A conversation member reads its messages', count(*) = 1 from messages where conversation_id = dm;
  insert into results (test, passed) select 'Manager sees a managed child''s medicines', count(*) = 1 from medications where name = 'Kit test medicine';
  insert into results (test, passed) select 'Manager cannot see another adult''s medicines', count(*) = 0 from medications where name = 'Ana test medicine';
  insert into results (test, passed) select 'Manager sees a pet''s health information', count(*) = 1 from pet_conditions where pet_id = pet;
  insert into results (test, passed) select 'Manager sees a managed child''s journal', count(*) = 1 from health_journal where person_id = kit;
  insert into results (test, passed) select 'Manager cannot see another adult''s journal', count(*) = 0 from health_journal where person_id = ana;
  begin
    perform set_medication_caregivers(ana, array[mia]);
    insert into results (test, passed) values ('Only the person chooses their own caregivers', false);
  exception when others then
    insert into results (test, passed) values ('Only the person chooses their own caregivers', true);
  end;

  -- Ana makes Ben her caregiver
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  perform set_medication_caregivers(ana, array[ben]);
  perform set_pet_caregivers(pet, array[ben]);
  perform save_health_journal_entry(hid, ana, null, 'note', today, 'Own medicine', null, null, med_ana);
  insert into results (test, passed)
    select 'A journal entry can name one of the person''s medicines', count(*) = 1
      from health_journal where person_id = ana and medication_id = med_ana;
  begin
    perform save_health_journal_entry(hid, ana, null, 'note', today, 'Wrong medicine', null, null, med_kit);
    insert into results (test, passed) values ('A journal entry cannot name someone else''s medicine', false);
  exception when others then
    insert into results (test, passed) values ('A journal entry cannot name someone else''s medicine', true);
  end;
  perform set_health_morning_nudge(ana, true);
  insert into results (test, passed)
    select 'A person can ask for the morning nudge', count(*) = 1
      from health_nudge_settings where person_id = ana and morning_nudge;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  insert into results (test, passed) select 'A chosen caregiver sees the person''s medicines', count(*) = 1 from medications where name = 'Ana test medicine';
  insert into results (test, passed) select 'A caregiver cannot see someone else''s morning nudge', count(*) = 0 from health_nudge_settings where person_id = ana;
  begin
    perform set_health_morning_nudge(ana, false);
    insert into results (test, passed) values ('A caregiver cannot change someone else''s morning nudge', false);
  exception when others then
    insert into results (test, passed) values ('A caregiver cannot change someone else''s morning nudge', true);
  end;
  insert into results (test, passed) select 'A caregiver cannot see a managed child''s medicines unless chosen', count(*) = 0 from medications where name = 'Kit test medicine';
  insert into results (test, passed) select 'A chosen caregiver sees the person''s health journal', count(*) = 2 from health_journal where person_id = ana;
  update health_journal set title = 'Changed by Ben' where person_id = ana;
  get diagnostics changed = row_count;
  insert into results (test, passed) values ('A caregiver cannot change the journal directly', changed = 0);
  insert into results (test, passed) select 'Journal people lists yourself and anyone whose caregiver you are', count(*) = 2 from health_journal_people(hid);
  insert into results (test, passed) select 'A pet caregiver sees its health information', count(*) = 1 from pet_conditions where pet_id = pet;
  update pet_medications set name = 'Changed by Ben' where pet_id = pet;
  get diagnostics changed = row_count;
  insert into results (test, passed) values ('A pet caregiver cannot change its health information', changed = 0);
  begin
    perform save_pet_condition(hid, pet, null, 'Sneaky', null);
    insert into results (test, passed) values ('Only the pet''s owner or a manager changes its health information', false);
  exception when others then
    insert into results (test, passed) values ('Only the pet''s owner or a manager changes its health information', true);
  end;
  begin
    perform set_pet_caregivers(pet, array[mia]);
    insert into results (test, passed) values ('Only the pet''s owner or a manager chooses its caregivers', false);
  exception when others then
    insert into results (test, passed) values ('Only the pet''s owner or a manager chooses its caregivers', true);
  end;
  begin
    perform set_health_morning_nudge(ana, false);
    insert into results (test, passed) values ('A manager cannot choose another adult''s morning nudge', false);
  exception when others then
    insert into results (test, passed) values ('A manager cannot choose another adult''s morning nudge', true);
  end;
  begin
    insert into medication_doses (medication_id, due_at, status) select id, now(), 'taken' from medications where name = 'Ana test medicine';
    insert into results (test, passed) values ('Doses are only marked through the function', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('Doses are only marked through the function', true);
  end;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);

  -- =====================================================================
  -- Points and rewards
  -- =====================================================================
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  perform set_allowance_settings(hid, true, true);
  perform add_points(hid, ben, 500, 'bonus', 'Test bonus');
  perform add_points(hid, mia, 300, 'bonus', 'Test bonus');
  perform save_reward(null, hid, 'Test movie night', null, 400, true);

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  insert into results (test, passed) select 'Member sees their own points', count(*) = 1 from points_ledger where person_id = ben;
  insert into results (test, passed) select 'Member cannot see another member''s points', count(*) = 0 from points_ledger where person_id = mia;
  begin
    perform add_points(hid, ben, 1000, 'bonus', 'Sneaky');
    insert into results (test, passed) values ('Member cannot give themselves points', false);
  exception when others then
    insert into results (test, passed) values ('Member cannot give themselves points', true);
  end;
  begin
    insert into points_ledger (household_id, person_id, amount, kind) values (hid, ben, 1000, 'bonus');
    insert into results (test, passed) values ('Member cannot write points directly', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('Member cannot write points directly', true);
  end;
  perform request_reward((select id from rewards where title = 'Test movie night'), ben);
  begin
    perform request_reward((select id from rewards where title = 'Test movie night'), ben);
    insert into results (test, passed) values ('Points held by a request can''t be asked for twice', false);
  exception when others then
    insert into results (test, passed) values ('Points held by a request can''t be asked for twice', true);
  end;
  begin
    perform decide_reward((select id from reward_requests where person_id = ben), true);
    insert into results (test, passed) values ('Member cannot approve their own reward', false);
  exception when others then
    insert into results (test, passed) values ('Member cannot approve their own reward', true);
  end;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  perform decide_reward((select id from reward_requests where person_id = ben), true);
  insert into results (test, passed) select 'An approved reward spends the points', balance = 100 from points_balances(hid) where person_id = ben;

  -- =====================================================================
  -- Home maintenance: managers set jobs up, anyone does them, chores stay in step
  -- =====================================================================
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  job := save_home_task(hid, null, 'Test furnace filter', null, 'Heating and cooling', 3, 'done', today, 3, ben, 20, null, null, true);
  insert into results (test, passed)
    select 'A home job coming due becomes a chore for its person',
           count(*) = 1 from one_off_chores where home_task_id = job and assigned_to = ben and status = 'open';

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  begin
    perform save_home_task(hid, null, 'Sneaky job', null, null, 12, 'done', today, 3, null, 0, null, null, true);
    insert into results (test, passed) values ('Member cannot add home jobs', false);
  exception when others then
    insert into results (test, passed) values ('Member cannot add home jobs', sqlerrm like '%permission%');
  end;
  perform set_one_off_done((select id from one_off_chores where home_task_id = job), true);
  insert into results (test, passed)
    select 'Finishing the chore records the job and moves its date',
           t.next_due = (today + interval '3 months')::date and t.open_chore_id is null
       and (select count(*) from home_task_log where task_id = job) = 1
      from home_tasks t where t.id = job;
  perform set_one_off_done((select id from one_off_chores where home_task_id = job), false);
  insert into results (test, passed)
    select 'Reopening the chore puts the job back',
           t.next_due = today and t.open_chore_id is not null
       and (select count(*) from home_task_log where task_id = job) = 0
      from home_tasks t where t.id = job;
  perform complete_home_task(job, today, 'New filter', 1299);
  insert into results (test, passed)
    select 'Doing the job on the Home tab also finishes its chore',
           (select status from one_off_chores where home_task_id = job) = 'done'
       and (select count(*) from home_task_log where task_id = job and cost_cents = 1299) = 1;

  -- =====================================================================
  -- Houseplants: any member keeps them; care is logged through functions
  -- =====================================================================
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  insert into houseplants (household_id, scientific_name, classification, created_by)
    values (hid, 'Cattleya dowiana', '[{"rank":"family","name":"Orchidaceae"}]', ben) returning id into plant;
  insert into houseplant_care (household_id, plant_id, kind, every_days, next_due)
    values (hid, plant, 'water', 7, today) returning id into care;
  insert into results (test, passed) select 'Member can add a houseplant and its care', count(*) = 1 from houseplant_care where id = care;
  perform log_houseplant_care(care, today, null);
  insert into results (test, passed)
    select 'Logging care moves the date on', next_due = today + 7 from houseplant_care where id = care;
  perform undo_houseplant_care((select id from houseplant_log where care_id = care));
  insert into results (test, passed)
    select 'Undoing care puts the date back', next_due = today from houseplant_care where id = care;
  begin
    insert into houseplant_log (household_id, plant_id, kind, done_on) values (hid, plant, 'water', today);
    insert into results (test, passed) values ('Member cannot write the care log directly', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('Member cannot write the care log directly', true);
  end;
  -- Plant photos: any member adds them, filed in the plant's own folder; the cover is the plant's own
  insert into houseplant_photos (household_id, plant_id, storage_path, created_by)
    values (hid, plant, hid::text || '/' || plant::text || '/test.jpg', ben) returning id into photo;
  update houseplants set cover_photo_id = photo where id = plant;
  insert into results (test, passed)
    select 'Member can add a plant photo and make it the cover', cover_photo_id = photo from houseplants where id = plant;
  begin
    insert into houseplant_photos (household_id, plant_id, storage_path, created_by)
      values (hid, plant, hid::text || '/elsewhere/test.jpg', ben);
    insert into results (test, passed) values ('A plant photo must be filed in its plant''s folder', false);
  exception when others then
    insert into results (test, passed) values ('A plant photo must be filed in its plant''s folder', true);
  end;
  insert into houseplants (household_id, scientific_name, created_by) values (hid, 'Monstera deliciosa', ben) returning id into plant2;
  begin
    update houseplants set cover_photo_id = photo where id = plant2;
    insert into results (test, passed) values ('A plant''s cover cannot be another plant''s photo', false);
  exception when others then
    insert into results (test, passed) values ('A plant''s cover cannot be another plant''s photo', true);
  end;

  -- =====================================================================
  -- Cal, from another household
  -- =====================================================================
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
  insert into results (test, passed) select 'Outsider cannot see the household', count(*) = 0 from households where id = hid;
  insert into results (test, passed) select 'Outsider cannot see its members', count(*) = 0 from memberships where household_id = hid;
  insert into results (test, passed) select 'Outsider cannot see its shopping list', count(*) = 0 from shopping_items where household_id = hid;
  insert into results (test, passed) select 'Outsider cannot see its lists', count(*) = 0 from lists where household_id = hid;
  insert into results (test, passed) select 'Outsider cannot see a shared rewards card', count(*) = 0 from rewards_cards where id = card;
  insert into results (test, passed) select 'Outsider cannot see shared health conditions', count(*) = 0 from person_health where person_id = ana;
  insert into results (test, passed) select 'Outsider cannot read the direct conversation', count(*) = 0 from messages where conversation_id = dm;
  insert into results (test, passed) select 'Outsider cannot see the household''s medicines', count(*) = 0 from medications where household_id = hid;
  insert into results (test, passed) select 'Outsider sees no one''s medicines for today', count(*) = 0 from medication_day(hid, today);
  insert into results (test, passed) select 'Outsider cannot see the household''s points', count(*) = 0 from points_ledger where household_id = hid;
  insert into results (test, passed) select 'Outsider cannot see the household''s home jobs', count(*) = 0 from home_tasks where household_id = hid;
  insert into results (test, passed) select 'Outsider cannot see the household''s houseplants', count(*) = 0 from houseplants where household_id = hid;
  insert into results (test, passed) select 'Outsider cannot see the household''s plant photos', count(*) = 0 from houseplant_photos where household_id = hid;
  insert into results (test, passed) select 'Outsider cannot see a pet''s health information', count(*) = 0 from pet_conditions where household_id = hid;
  insert into results (test, passed) select 'Outsider cannot see a health journal', count(*) = 0 from health_journal where household_id = hid;
  begin
    perform save_health_journal_entry(hid, cal, null, 'episode', today, 'Sneaky', null, null);
    insert into results (test, passed) values ('Outsider cannot add to a health journal', false);
  exception when others then
    insert into results (test, passed) values ('Outsider cannot add to a health journal', true);
  end;
  delete from houseplant_photos where id = photo;
  get diagnostics changed = row_count;
  insert into results (test, passed) values ('Outsider cannot delete a plant photo', changed = 0);
  begin
    perform log_houseplant_care(care, null, null);
    insert into results (test, passed) values ('Outsider cannot log care for the household''s plants', false);
  exception when others then
    insert into results (test, passed) values ('Outsider cannot log care for the household''s plants', true);
  end;
  begin
    perform complete_home_task(job, null, null, null);
    insert into results (test, passed) values ('Outsider cannot mark a home job done', false);
  exception when others then
    insert into results (test, passed) values ('Outsider cannot mark a home job done', true);
  end;
  begin
    insert into shopping_items (household_id, name, added_by) values (hid, 'Sneaky item', cal);
    insert into results (test, passed) values ('Outsider cannot add to the shopping list', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('Outsider cannot add to the shopping list', true);
  end;
  reset role;

  -- =====================================================================
  -- The weekly digest: built for the person, never readable by the app
  -- =====================================================================
  insert into one_off_chores (household_id, title, assigned_to, due_on) values (hid, 'Digest test chore', ben, today);
  insert into results (test, passed)
    select 'The weekly digest counts a person''s chores', coalesce(weekly_digest_text(hid, ben, today) like '1 chore for you%', false);
  insert into results (test, passed)
    select 'The weekly digest names a person''s own health visit',
           coalesce(weekly_digest_text(hid, ana, today) ilike '%health visit:%Ana test appointment%', false);
  insert into results (test, passed)
    select 'A caregiver''s weekly digest names the visit they look after',
           coalesce(weekly_digest_text(hid, ben, today) ilike '%health visit:%Ana test appointment%', false);
  insert into results (test, passed)
    select 'The weekly digest leaves out a visit that isn''t yours',
           coalesce(weekly_digest_text(hid, mia, today), '') not like '%Ana test appointment%';
  insert into results (test, passed)
    select 'The weekly digest warns about a refill',
           coalesce(weekly_digest_text(hid, ana, today) ilike '%Ana test refill (2 left)%', false);
  insert into results (test, passed)
    select 'A caregiver''s weekly digest warns about the refill',
           coalesce(weekly_digest_text(hid, ben, today) ilike '%Ana test refill (2 left)%', false);
  insert into results (test, passed)
    select 'The weekly digest names a medicine course ending this week',
           coalesce(weekly_digest_text(hid, ana, today) ilike '%Ana test course ends%', false);
  insert into results (test, passed)
    select 'The weekly digest leaves out a refill that isn''t yours',
           coalesce(weekly_digest_text(hid, mia, today), '') not like '%Ana test refill%';
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  begin
    perform weekly_digest_text(hid, ana, today);
    insert into results (test, passed) values ('Members cannot read someone else''s weekly digest', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('Members cannot read someone else''s weekly digest', true);
  end;
  reset role;

  -- =====================================================================
  -- Emergency cards: read by the household unless private; medicines and
  -- conditions only when the person says so
  -- =====================================================================
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  perform save_emergency_card(ben, '{"blood_type":"O+","contacts":[{"name":"Test Contact","relation":"Sister","phone":"615-555-0100"}]}');
  begin
    perform save_emergency_card(ana, '{"blood_type":"A+"}');
    insert into results (test, passed) values ('Member cannot change someone else''s emergency card', false);
  exception when others then
    insert into results (test, passed) values ('Member cannot change someone else''s emergency card', true);
  end;
  begin
    perform save_emergency_card(kit, '{"blood_type":"A+"}');
    insert into results (test, passed) values ('Member without Members permission cannot change a child''s emergency card', false);
  exception when others then
    insert into results (test, passed) values ('Member without Members permission cannot change a child''s emergency card', true);
  end;
  begin
    perform save_emergency_card(ben, '{"contacts":[{"name":"No phone"}]}');
    insert into results (test, passed) values ('An emergency contact must have a phone number', false);
  exception when others then
    insert into results (test, passed) values ('An emergency contact must have a phone number', true);
  end;
  begin
    perform count(*) from emergency_cards;
    insert into results (test, passed) values ('Emergency cards are read only through emergency_cards()', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('Emergency cards are read only through emergency_cards()', true);
  end;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'The household reads a card shared with it', e.visible and e.card ->> 'blood_type' = 'O+' and e.card -> 'contacts' -> 0 ->> 'phone' = '615-555-0100'
      from emergency_cards(hid) e where e.person_id = ben;
  perform save_emergency_card(ana, '{"blood_type":"B-","show_meds":false}');

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A card shows medicines only when its person says so', medicines is null from emergency_cards(hid) where person_id = ana;
  perform save_emergency_card(kit, '{"blood_type":"AB+","show_conditions":true,"visibility":"household"}');
  insert into results (test, passed)
    select 'Members permission can fill in a child''s emergency card', count(*) = 1 from emergency_cards(hid) e where e.person_id = kit and e.card ->> 'blood_type' = 'AB+';

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  perform save_emergency_card(ana, '{"blood_type":"B-","show_meds":true}');
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Once allowed, the card lists their medicines', jsonb_array_length(medicines) = 3 from emergency_cards(hid) where person_id = ana;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  perform save_emergency_card(ana, '{"blood_type":"B-","visibility":"private"}');
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A private card is hidden from the household', not e.visible and e.card is null from emergency_cards(hid) e where e.person_id = ana;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A child''s card shows their conditions once allowed', conditions = array['celiac'] from emergency_cards(hid) where person_id = kit;
  insert into results (test, passed)
    select 'Data download includes your emergency card', export_my_data() -> 'emergency_card' ->> 'blood_type' = 'O+';
  begin
    perform close_my_account_base();
    insert into results (test, passed) values ('The old account closing is not callable', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('The old account closing is not callable', true);
  end;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Outsiders read no emergency cards', count(*) = 0 from emergency_cards(hid);
  reset role;

  -- =====================================================================
  -- Recipe books belong to their household
  -- =====================================================================
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  insert into recipe_books (household_id, name, created_by) values (hid, 'Test weeknights', ben) returning id into book;
  insert into results (test, passed)
    select 'A member makes a recipe book', count(*) = 1 from recipe_books where id = book;
  book_recipe := save_recipe(hid, 'Test filed recipe', 'to_try', null, null, '[]'::jsonb);
  perform set_recipe_book(book_recipe, book);
  insert into results (test, passed)
    select 'A recipe is filed in its household''s book', count(*) = 1 from recipes where id = book_recipe and book_id = book;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'The household sees its recipe books', count(*) = 1 from recipe_books where id = book;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Outsiders see no recipe books', count(*) = 0 from recipe_books where household_id = hid;
  insert into recipe_books (household_id, name, created_by)
    select household_id, 'Outsider book', cal from memberships where person_id = cal limit 1
    returning id into book2;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  begin
    perform set_recipe_book(book_recipe, book2);
    insert into results (test, passed) values ('A recipe cannot be filed in another household''s book', false);
  exception when others then
    insert into results (test, passed) values ('A recipe cannot be filed in another household''s book', true);
  end;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
  begin
    perform set_recipe_book(book_recipe, null);
    insert into results (test, passed) values ('Outsiders cannot file someone else''s recipe', false);
  exception when others then
    insert into results (test, passed) values ('Outsiders cannot file someone else''s recipe', true);
  end;
  begin
    insert into recipe_books (household_id, name, created_by) values (hid, 'Outsider sneak', cal);
    insert into results (test, passed) values ('Outsiders cannot make a book in a household they are not in', false);
  exception when others then
    insert into results (test, passed) values ('Outsiders cannot make a book in a household they are not in', true);
  end;
  reset role;

  -- =====================================================================
  -- Pet care notices go to the pet's owner alone; pets can be removed
  -- =====================================================================
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  perform log_pet_care(pet2_routine, today, null, false);
  perform log_pet_care(pet2_routine, today, null, true);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A pet''s owner hears about care once a day', count(*) = 1
      from notifications where kind = 'pet_care' and pet_id = pet2;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Pet care notices go to the owner alone', count(*) = 0
      from notifications where kind = 'pet_care';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  perform save_pet(hid, pet2, 'Test Bunny (owner edit)', 'other', 'Owner edit', null);
  insert into results (test, passed)
    select 'A pet''s owner edits its details without Everyone''s items',
           name = 'Test Bunny (owner edit)' and owner_id = ben
      from pets where id = pet2;
  begin
    perform save_pet(hid, pet, 'Not mine', 'dog', null, null);
    insert into results (test, passed) values ('A member who does not own a pet cannot edit it', false);
  exception when others then
    insert into results (test, passed) values ('A member who does not own a pet cannot edit it', true);
  end;
  begin
    perform save_pet(hid, pet2, 'Test Bunny', 'other', null, mia);
    insert into results (test, passed) values ('An owner cannot choose who their pet belongs to', false);
  exception when others then
    insert into results (test, passed) values ('An owner cannot choose who their pet belongs to', true);
  end;
  new_pet := save_pet(hid, null, 'Test Ben''s cat', 'cat', 'Added by its owner', null);
  insert into results (test, passed)
    select 'A pet''s owner adds another of their own', owner_id = ben
      from pets where id = new_pet;
  begin
    perform delete_pet(pet2);
    insert into results (test, passed) values ('A member without Everyone''s items cannot remove a pet', false);
  exception when others then
    insert into results (test, passed) values ('A member without Everyone''s items cannot remove a pet', true);
  end;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
  begin
    perform save_pet(hid, pet2, 'Sneaky rename', 'other', null, null);
    insert into results (test, passed) values ('Someone outside the household cannot edit a pet', false);
  exception when others then
    insert into results (test, passed) values ('Someone outside the household cannot edit a pet', true);
  end;
  begin
    perform delete_pet(pet2);
    insert into results (test, passed) values ('Outsiders cannot remove a pet', false);
  exception when others then
    insert into results (test, passed) values ('Outsiders cannot remove a pet', true);
  end;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  perform delete_pet(pet2);
  insert into results (test, passed)
    select 'Removing a pet takes its routines and history with it',
           not exists (select 1 from pets where id = pet2)
       and not exists (select 1 from pet_routines where pet_id = pet2)
       and not exists (select 1 from pet_logs where pet_id = pet2);
  reset role;

  -- =====================================================================
  -- Downloading your data and closing your account
  -- =====================================================================
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  -- Where your weather comes from: yours alone
  insert into person_weather (user_id, mode, zip, lat, lon) values ('00000000-0000-4000-8000-00000000000b', 'zip', '37201', 36.16, -86.78);
  insert into results (test, passed)
    select 'Data download includes your weather location', export_my_data() -> 'weather_location' ->> 'zip' = '37201';
  -- Appearance settings: yours alone, and in the download
  insert into person_appearance (user_id, palette, mode, contrast)
    values ('00000000-0000-4000-8000-00000000000b', 'ocean', 'dark', 'high');
  insert into results (test, passed)
    select 'Data download includes your appearance', export_my_data() -> 'appearance' ->> 'palette' = 'ocean';
  begin
    insert into person_appearance (user_id, palette, mode, contrast)
      values ('00000000-0000-4000-8000-00000000000a', 'forest', 'light', 'standard');
    insert into results (test, passed) values ('Nobody can set someone else''s appearance', false);
  exception when others then
    insert into results (test, passed) values ('Nobody can set someone else''s appearance', true);
  end;
  begin
    insert into person_weather (user_id, mode) values ('00000000-0000-4000-8000-00000000000a', 'device');
    insert into results (test, passed) values ('Nobody can set someone else''s weather location', false);
  exception when others then
    insert into results (test, passed) values ('Nobody can set someone else''s weather location', true);
  end;
  begin
    perform export_my_data_base();
    insert into results (test, passed) values ('The old data download is not callable', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('The old data download is not callable', true);
  end;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Nobody else can see your appearance', count(*) = 0 from person_appearance where user_id = '00000000-0000-4000-8000-00000000000b';
  insert into results (test, passed)
    select 'Nobody else can see your weather location', count(*) = 0 from person_weather where user_id = '00000000-0000-4000-8000-00000000000b';
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Data download holds your own things only',
           jsonb_array_length(d->'rewards_cards') = 1
       and d ? 'health'
       and jsonb_typeof(d->'health_data') = 'object'
       and jsonb_array_length(d->'health_data'->'goals') = 0
       and jsonb_array_length(d->'health_data'->'food_log') = 0
       and d->'profile'->>'id' = ben::text
      from export_my_data() d;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  begin
    perform close_my_account();
    insert into results (test, passed) values ('The only Host must hand over before deleting their account', false);
  exception when others then
    insert into results (test, passed) values ('The only Host must hand over before deleting their account', sqlerrm like '%only Host%');
  end;

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  perform close_my_account();
  reset role;
  insert into results (test, passed)
    select 'Closing an account removes its own things and leaves the household',
           not exists (select 1 from rewards_cards where id = card)
       and not exists (select 1 from memberships where person_id = ben and (ends_on is null or ends_on >= current_date))
       and (select display_name = 'Former member' and user_id is null from people where id = ben)
       and not exists (select 1 from emergency_cards where person_id = ben)
       and exists (select 1 from households where id = hid);

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
  perform close_my_account();
  reset role;
  insert into results (test, passed)
    select 'Closing the last login in a household deletes the household',
           not exists (select 1 from households where name = 'Outsider household');

  -- ---------- The reporter's replies and the paged audit log (phase 15) ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'The reporter sees the reply and its delivery', count(*) = 1
      from my_issue_replies() where issue_id = admin_issue and delivery = 'delivered';
  insert into results (test, passed)
    select 'A Host reads no audit page', count(*) = 0 from admin_audit_page(null, null, null, 50);
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Nobody else reads your support replies', count(*) = 0 from my_issue_replies();
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'The audit page filters account actions',
           (select bool_and(action like 'auth.%' or action like 'user.%')
              from admin_audit_page('accounts', null, null, 100));
  insert into results (test, passed)
    select 'The audit page pages older entries',
           (select count(*) from admin_audit_page(
                null, null,
                (select min(id) from (select id from admin_audit_page(null, null, null, 2)) first_page),
                2)) > 0;
  reset role;

  -- ---------- Writing back, the delivery in the download, and audit dates (phase 16) ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  perform reply_to_my_issue(admin_issue, 'The receipt total is in the photo I attached to the report.');
  insert into results (test, passed)
    select 'A reporter can write back on their own report', count(*) = 1
      from my_issue_replies() where issue_id = admin_issue and kind = 'reporter';
  insert into results (test, passed)
    select 'The reporter sees both sides of the thread', count(*) >= 2
      from my_issue_replies() where issue_id = admin_issue;
  insert into results (test, passed)
    select 'The download keeps each reply''s delivery',
           exists (select 1
                     from jsonb_array_elements(export_my_data()->'support') s,
                          jsonb_array_elements(s->'messages') m
                    where m->>'delivery' = 'delivered');
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  begin
    perform reply_to_my_issue(admin_issue, 'Trying to write on someone else''s report.');
    insert into results (test, passed) values ('Nobody can write on someone else''s report', false);
  exception when others then
    insert into results (test, passed) values ('Nobody can write on someone else''s report', true);
  end;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'The audit date range keeps today and leaves out tomorrow',
           (select count(*) from admin_audit_page(null, null, null, 100, current_date, current_date)) >= 1
       and (select count(*) from admin_audit_page(null, null, null, 100, current_date + 1, current_date + 1)) = 0;
  reset role;

  -- ---------- A reporter's message reopens a resolved report (phase 17) ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  perform admin_issue_set_status(admin_issue, 'resolved', 'The doubled total is fixed in the latest release');
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  perform reply_to_my_issue(admin_issue, 'It is still wrong on my phone after the update.');
  insert into results (test, passed)
    select 'A reporter''s message reopens a resolved report',
           (select status from my_issues() where id = admin_issue) = 'open';
  insert into results (test, passed)
    select 'A reporter cannot hide the team''s email',
           admins_notified_at is null from issues where id = admin_issue;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Reopening is kept on the report''s history',
           (select count(*) from admin_issue_events(admin_issue)
             where kind = 'status' and status = 'open') >= 1;
  reset role;

  -- ---------- Reopened markers, the account filter and the daily summary (phase 18) ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  begin
    perform send_support_digest();
    insert into results (test, passed) values ('A member cannot ask for the support summary', false);
  exception when others then
    insert into results (test, passed) values ('A member cannot ask for the support summary', true);
  end;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'The queue marks a report its reporter reopened',
           (select reopened_at is not null from admin_issues(null, null, null) where id = admin_issue);
  perform admin_log('user.test', 'user', '00000000-0000-4000-8000-00000000000d', 'Checking the account filter', null);
  insert into results (test, passed)
    select 'The audit log narrows to one target account',
           (select count(*) from admin_audit_page(null, null, null, 100, null, null, '00000000-0000-4000-8000-00000000000d')) >= 1
       and (select bool_and(target_id = '00000000-0000-4000-8000-00000000000d')
              from admin_audit_page(null, null, null, 100, null, null, '00000000-0000-4000-8000-00000000000d'));
  reset role;

  -- ---------- The daily summary's switch and secret (phase 19) ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  perform set_support_digest(false);
  insert into results (test, passed)
    select 'A person can turn the daily summary off', my_support_digest() = false;
  begin
    perform support_digest_secret();
    insert into results (test, passed) values ('Nobody but the job reads the summary secret', false);
  exception when others then
    insert into results (test, passed) values ('Nobody but the job reads the summary secret', true);
  end;
  reset role;

  -- ---------- The manual summary stays with admins (phase 20) ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  begin
    perform admin_send_support_digest('Trying to run the support summary as a Host');
    insert into results (test, passed) values ('Only a platform admin sends the support summary by hand', false);
  exception when others then
    insert into results (test, passed) values ('Only a platform admin sends the support summary by hand', true);
  end;
  insert into results (test, passed)
    select 'A Host does not see the summary runs in the audit log',
           (select count(*) from admin_audit_page(null, null, null, 20)) = 0;
  reset role;

  -- ---------- The last run, the channels and the weekly recap (phase 21) ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A Host reads no support summary runs', count(*) = 0 from admin_support_digest_status();
  begin
    perform send_support_resolved_weekly();
    insert into results (test, passed) values ('A member cannot ask for the weekly support recap', false);
  exception when others then
    insert into results (test, passed) values ('A member cannot ask for the weekly support recap', true);
  end;
  reset role;

  -- ---------- The recap day and the preview (phase 23) ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  begin
    perform admin_set_support_weekly_day(3, 'Trying to move the recap as a Host');
    insert into results (test, passed) values ('Only a platform admin chooses the recap day', false);
  exception when others then
    insert into results (test, passed) values ('Only a platform admin chooses the recap day', true);
  end;
  insert into results (test, passed)
    select 'A Host reads no summary preview', count(*) = 0 from admin_support_digest_preview();
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'An admin reads the recap day and the words a send would use',
           (select weekly_day between 1 and 7 from admin_support_digest_status())
       and (select count(*) from admin_support_digest_preview()) = 1;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  begin
    perform admin_send_support_resolved_weekly('Trying to send the recap as a Host');
    insert into results (test, passed) values ('Only a platform admin sends the weekly recap by hand', false);
  exception when others then
    insert into results (test, passed) values ('Only a platform admin sends the weekly recap by hand', true);
  end;
  insert into results (test, passed)
    select 'A Host reads neither the next runs nor the recap day',
           count(*) = 0 from admin_support_digest_status();
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  begin
    perform support_note_email('test', 'someone@example.com', 'sent', 'not the mail service', null);
    insert into results (test, passed) values ('Only the mail service records the last support email', false);
  exception when others then
    insert into results (test, passed) values ('Only the mail service records the last support email', true);
  end;
  reset role;

  -- ---------- Signing out never means permission to run or replace ----------
  reset role;
  insert into results (test, passed)
    select 'Nobody signed out can run a function',
           not exists (
             select 1 from pg_proc p
              where p.pronamespace = 'public'::regnamespace
                and p.prosecdef
                and has_function_privilege('anon', p.oid, 'execute')
                and p.proname <> 'report_app_error'
           );
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000b","role":"authenticated"}', true);
  begin
    perform replace_household_deals(hid, '[]'::jsonb);
    insert into results (test, passed) values ('Only the daily job replaces the deals', false);
  exception when others then
    insert into results (test, passed) values ('Only the daily job replaces the deals', true);
  end;
  begin
    perform replace_weekly_ad(hid, '[]'::jsonb);
    insert into results (test, passed) values ('Only the daily job replaces the weekly ad', false);
  exception when others then
    insert into results (test, passed) values ('Only the daily job replaces the weekly ad', true);
  end;

  -- =====================================================================
  -- Per-person rate limits for the functions that reach outside
  -- =====================================================================
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Only the functions count a rate limit',
           not has_function_privilege('authenticated', 'consume_rate_limit(text, integer, integer)', 'execute');
  insert into results (test, passed)
    select 'Only the functions count for a person',
           not has_function_privilege('authenticated', 'consume_rate_limit_for(uuid, text, integer, integer)', 'execute');
  begin
    perform count(*) from rate_limits;
    insert into results (test, passed) values ('Rate limits are read only by the functions', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('Rate limits are read only by the functions', true);
  end;
  begin
    perform consume_rate_limit_for(ben, 'test_limit', 5, 3600);
    insert into results (test, passed) values ('A person cannot spend someone else''s rate limit', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('A person cannot spend someone else''s rate limit', true);
  end;
  begin
    perform consume_rate_limit('test_limit', 2, 3600);
    insert into results (test, passed) values ('A person cannot count their own rate limit', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('A person cannot count their own rate limit', true);
  end;
  insert into results (test, passed)
    select 'Nobody signed out can spend a rate limit',
           not has_function_privilege('anon', 'consume_rate_limit(text, integer, integer)', 'execute');
  insert into results (test, passed)
    select 'Nobody signed out can count for someone',
           not has_function_privilege('anon', 'consume_rate_limit_for(uuid, text, integer, integer)', 'execute');

  -- ---------- Fitness and nutrition stay with their person (phase 78) ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into health_settings (person_id, share_goals) values (ana, true);
  insert into health_measurements (person_id, day, weight_kg) values (ana, today, 70);
  insert into results (test, passed)
    select 'A person reads their own health settings and measurements',
           (select count(*) from health_settings where person_id = ana) = 1
       and (select count(*) from health_measurements where person_id = ana) = 1;
  begin
    insert into health_settings (person_id) values (mia);
    insert into results (test, passed) values ('A person cannot write someone else''s health settings', false);
  exception when others then
    insert into results (test, passed) values ('A person cannot write someone else''s health settings', true);
  end;
  -- Mia, a Manager, keeps her own settings and shares her goals
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into health_settings (person_id, share_goals) values (mia, false);
  insert into results (test, passed)
    select 'A Manager reads her own health settings', count(*) = 1
      from health_settings where person_id = mia;
  insert into results (test, passed)
    select 'Nobody reads the Host''s settings', count(*) = 0
      from health_settings where person_id = ana;
  begin
    -- A day she has not logged, so only row-level security can stop it
    insert into health_measurements (person_id, day, weight_kg) values (ana, today - 1, 65);
    insert into results (test, passed) values ('A person cannot log someone else''s weight', false);
  exception when others then
    insert into results (test, passed) values ('A person cannot log someone else''s weight', true);
  end;
  update health_settings set share_goals = true where person_id = mia;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A Host reads no member''s health settings, shared or not', count(*) = 0
      from health_settings where person_id = mia;
  insert into results (test, passed)
    select 'A Host reads no member''s measurements', count(*) = 0
      from health_measurements where person_id <> ana;
  -- Eve is in no household at all
  reset role;
  insert into auth.users (id, email, aud, role) values
    ('00000000-0000-4000-8000-0000000000e1', 'eve@test.invalid', 'authenticated', 'authenticated');
  insert into people (id, display_name, user_id) values
    ('10000000-0000-4000-8000-0000000000e1', 'Test Eve', '00000000-0000-4000-8000-0000000000e1');
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Someone in no household reads no one''s health settings', count(*) = 0 from health_settings;
  insert into results (test, passed)
    select 'Someone in no household reads no one''s measurements', count(*) = 0 from health_measurements;
  reset role;

  insert into results (test, passed)
    select 'Nobody signed out reads health settings or measurements',
           not has_table_privilege('anon', 'health_settings', 'select')
       and not has_table_privilege('anon', 'health_measurements', 'select');
  insert into results (test, passed)
    select 'Only the functions read the health caches',
           not has_table_privilege('authenticated', 'food_search_cache', 'select')
       and not has_table_privilege('authenticated', 'gymfit_cache', 'select')
       and not has_table_privilege('anon', 'gymfit_cache', 'select');
  insert into results (test, passed)
    select 'The health caches have no policy at all',
           (select count(*) from pg_policies
             where tablename in ('food_search_cache', 'gymfit_cache')) = 0;
  insert into results (test, passed)
    select 'Health rows are never broadcast to a device',
           not exists (select 1 from pg_publication_tables
                        where pubname = 'supabase_realtime'
                          and schemaname = 'public'
                          and tablename in ('health_settings', 'health_measurements'));

  -- ---------- The food journal stays with its person (phase 79) ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into custom_foods (id, person_id, name, kcal) values
    ('00000000-0000-4000-8000-0000000000f1', ana, 'Journal oats', 150);
  insert into custom_recipes (id, person_id, name, servings) values
    ('00000000-0000-4000-8000-0000000000f2', ana, 'Journal soup', 2);
  insert into custom_recipe_ingredients (recipe_id, name, grams) values
    ('00000000-0000-4000-8000-0000000000f2', 'Carrot', 100);
  insert into food_log_entries (person_id, day, meal, source, description, amount, unit, kcal) values
    (ana, today, 'breakfast', 'manual', 'Journal oats', 1, 'bowl', 150);
  insert into food_favorites (person_id, name, source, default_amount, default_unit) values
    (ana, 'Journal oats', 'manual', 1, 'bowl');
  insert into results (test, passed)
    select 'A person keeps their own food journal',
           (select count(*) from food_log_entries where person_id = ana) = 1
       and (select count(*) from custom_foods where person_id = ana) = 1
       and (select count(*) from custom_recipes where person_id = ana) = 1
       and (select count(*) from custom_recipe_ingredients) = 1
       and (select count(*) from food_favorites where person_id = ana) = 1;
  begin
    -- Logging breakfast for someone else is not a share, it is a write
    insert into food_log_entries (person_id, day, source, description, amount, unit) values
      (mia, today, 'manual', 'Not mine to log', 1, 'bowl');
    insert into results (test, passed) values ('A person cannot log food for someone else', false);
  exception when others then
    insert into results (test, passed) values ('A person cannot log food for someone else', true);
  end;
  -- Mia, a Manager, sees none of it
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Nobody else reads a person''s food journal',
           (select count(*) from food_log_entries) = 0
       and (select count(*) from custom_foods) = 0
       and (select count(*) from custom_recipes) = 0
       and (select count(*) from custom_recipe_ingredients) = 0
       and (select count(*) from food_favorites) = 0;
  begin
    insert into custom_recipe_ingredients (recipe_id, name, grams) values
      ('00000000-0000-4000-8000-0000000000f2', 'Not my carrot', 100);
    insert into results (test, passed) values ('A person cannot add to someone else''s recipe', false);
  exception when others then
    insert into results (test, passed) values ('A person cannot add to someone else''s recipe', true);
  end;
  begin
    insert into food_log_entries (person_id, day, source, description, amount, unit) values
      (ana, today, 'manual', 'A Manager cannot write this', 1, 'bowl');
    insert into results (test, passed) values ('A Manager cannot write a Host''s food journal', false);
  exception when others then
    insert into results (test, passed) values ('A Manager cannot write a Host''s food journal', true);
  end;
  -- Eve is in no household at all
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Someone in no household reads nothing from a food journal',
           (select count(*) from food_log_entries) = 0
       and (select count(*) from custom_foods) = 0
       and (select count(*) from food_favorites) = 0;
  reset role;

  insert into results (test, passed)
    select 'Nobody signed out reads or writes a food journal',
           not has_table_privilege('anon', 'food_log_entries', 'select')
       and not has_table_privilege('anon', 'food_log_entries', 'insert')
       and not has_table_privilege('anon', 'custom_foods', 'select')
       and not has_table_privilege('anon', 'custom_recipes', 'select')
       and not has_table_privilege('anon', 'custom_recipe_ingredients', 'select')
       and not has_table_privilege('anon', 'food_favorites', 'select');
  insert into results (test, passed)
    select 'Every food journal table has a policy, and only one',
           (select count(distinct tablename) from pg_policies
             where tablename in ('food_log_entries', 'custom_foods', 'custom_recipes',
                                 'custom_recipe_ingredients', 'food_favorites')) = 5
       and (select count(*) from pg_policies
             where tablename in ('food_log_entries', 'custom_foods', 'custom_recipes',
                                 'custom_recipe_ingredients', 'food_favorites')) = 5;
  insert into results (test, passed)
    select 'Nobody signed out asks whether a recipe is theirs',
           not has_function_privilege('anon', 'owns_custom_recipe(uuid)', 'execute');
  insert into results (test, passed)
    select 'A food journal is never broadcast to a device',
           not exists (select 1 from pg_publication_tables
                        where pubname = 'supabase_realtime'
                          and schemaname = 'public'
                          and tablename in ('food_log_entries', 'custom_foods', 'custom_recipes',
                                            'custom_recipe_ingredients', 'food_favorites'));

  -- ---------- Goals and workouts stay with their person (phase 80) ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  -- Mia, a Manager, keeps a goal of her own and shares it
  insert into health_goals (id, person_id, kind, title, start_value, current_value, target_value, target_unit) values
    ('00000000-0000-4000-8000-0000000000b1', mia, 'weight', 'Mia''s private goal', 70, 69, 65, 'kg');
  insert into health_settings (person_id, share_goals) values (mia, true)
    on conflict (person_id) do update set share_goals = true;
  insert into results (test, passed)
    select 'A person reads their own goal', count(*) = 1
      from health_goals where person_id = mia;
  -- Ana, the Host, may read it *because Mia shared it*
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A Host reads a goal that was shared', count(*) = 1
      from health_goals where person_id = mia;
  begin
    insert into health_goals (person_id, kind, title) values (mia, 'habit', 'A Host cannot write this');
    insert into results (test, passed) values ('A Host cannot write a member''s goal', false);
  exception when others then
    insert into results (test, passed) values ('A Host cannot write a member''s goal', true);
  end;
  -- Mia takes the sharing back, and the Host stops seeing it
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  update health_settings set share_goals = false where person_id = mia;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A Host reads nothing once sharing is off', count(*) = 0
      from health_goals where person_id = mia;
  -- Workouts are the person's own, always
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into workout_routines (id, person_id, name, days_per_week, minutes) values
    ('00000000-0000-4000-8000-0000000000b2', mia, 'Mia''s week', 3, 45);
  insert into workout_routine_items (routine_id, exercise_name, sets, reps) values
    ('00000000-0000-4000-8000-0000000000b2', 'Squat', 3, 8);
  insert into workout_sessions (id, person_id, day, name, minutes) values
    ('00000000-0000-4000-8000-0000000000b3', mia, today, 'A session', 45);
  insert into workout_sets (session_id, exercise_name, sets, reps, weight_kg) values
    ('00000000-0000-4000-8000-0000000000b3', 'Squat', 3, 8, 20);
  insert into results (test, passed)
    select 'A person keeps their own routines and workouts',
           (select count(*) from workout_routines where person_id = mia) = 1
       and (select count(*) from workout_routine_items) = 1
       and (select count(*) from workout_sessions where person_id = mia) = 1
       and (select count(*) from workout_sets) = 1;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Even a Host reads no one else''s workouts',
           (select count(*) from workout_routines) = 0
       and (select count(*) from workout_sessions) = 0
       and (select count(*) from workout_sets) = 0;
  begin
    insert into workout_sets (session_id, exercise_name) values ('00000000-0000-4000-8000-0000000000b3', 'Not mine');
    insert into results (test, passed) values ('A Host cannot add to someone else''s workout', false);
  exception when others then
    insert into results (test, passed) values ('A Host cannot add to someone else''s workout', true);
  end;
  -- The household goal: anyone joins for themselves, only the Host writes it
  insert into household_goals (id, household_id, title) values
    ('00000000-0000-4000-8000-0000000000b4', hid, 'Everyone outside once a week');
  insert into results (test, passed)
    select 'The Host sets the household goal', count(*) = 1 from household_goals;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A member reads the household goal', count(*) = 1 from household_goals;
  insert into household_goal_members (goal_id, person_id) values ('00000000-0000-4000-8000-0000000000b4', mia);
  insert into results (test, passed)
    select 'A member joins the household goal for themselves', count(*) = 1
      from household_goal_members where person_id = mia;
  begin
    insert into household_goal_members (goal_id, person_id) values ('00000000-0000-4000-8000-0000000000b4', ana);
    insert into results (test, passed) values ('A member cannot join for someone else', false);
  exception when others then
    insert into results (test, passed) values ('A member cannot join for someone else', true);
  end;
  -- An update the policy refuses matches no rows rather than raising, so the
  -- test is that the row is still exactly as the Host wrote it
  update household_goals set title = 'A member cannot rename this' where id = '00000000-0000-4000-8000-0000000000b4';
  insert into results (test, passed)
    select 'A member cannot rewrite the household goal',
           (select title from household_goals where id = '00000000-0000-4000-8000-0000000000b4') = 'Everyone outside once a week';
  -- The Host's summary is counts, and only the Host may ask
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'The Host reads a summary of counts',
           (health_household_summary(hid) ->> 'people')::int >= 1
       and (health_household_summary(hid) ->> 'with_goals')::int >= 1;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  begin
    perform health_household_summary(hid);
    insert into results (test, passed) values ('A Manager cannot ask for the household summary', false);
  exception when others then
    insert into results (test, passed) values ('A Manager cannot ask for the household summary', true);
  end;
  -- Eve is in no household
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Someone in no household reads no goals or workouts',
           (select count(*) from health_goals) = 0
       and (select count(*) from workout_sessions) = 0
       and (select count(*) from household_goals) = 0;
  reset role;

  insert into results (test, passed)
    select 'Nobody signed out reads goals or workouts',
           not has_table_privilege('anon', 'health_goals', 'select')
       and not has_table_privilege('anon', 'workout_sessions', 'select')
       and not has_table_privilege('anon', 'workout_sets', 'select')
       and not has_table_privilege('anon', 'household_goals', 'select');
  insert into results (test, passed)
    select 'Nobody signed out asks for the household summary',
           not has_function_privilege('anon', 'health_household_summary(uuid)', 'execute');
  insert into results (test, passed)
    select 'Goals and workouts are never broadcast to a device',
           not exists (select 1 from pg_publication_tables
                        where pubname = 'supabase_realtime'
                          and schemaname = 'public'
                          and tablename in ('health_goals', 'household_goals', 'household_goal_members',
                                            'workout_routines', 'workout_routine_items',
                                            'workout_sessions', 'workout_sets'));

  -- ---------- Weekly offers (offers_phase82, Dec 10, 2026) ----------
  -- Mia acts as the member here (Ben closed his account above). A household's offers
  -- are its own, shared ones are everyone's, only functions
  -- write them, and add_offer_to_list() is the one way an offer reaches a list.
  -- A household nobody in the test belongs to, for an offer that isn't ours
  insert into households (name) values ('Offers outsider household') returning id into cal_hid;
  insert into offers (household_id, source, product_name, price_cents, unit, store_label, ends_on, fetched_at)
    values (hid, 'manual', 'Test milk', 299, 'gal', 'Test Grocer', today + 3, now() - interval '2 days')
    returning id into offer_ours;
  insert into offers (household_id, source, product_name, price_cents, store_label, ends_on)
    values (cal_hid, 'manual', 'Outsider test bread', 199, 'Test Grocer', today + 3)
    returning id into offer_theirs;
  insert into offers (household_id, source, product_name, price_cents, store_label, ends_on)
    values (null, 'licensed_test', 'Shared test eggs', 349, 'Test Grocer', today + 3)
    returning id into offer_shared;
  -- The same shared item seen again a day later at a new price: a change in the history
  update offers set price_cents = 399, fetched_at = now() + interval '1 day' where id = offer_shared;
  -- Our milk drops in price on a later day
  update offers set price_cents = 249, fetched_at = now() where id = offer_ours;
  insert into offer_source_runs (source, household_id, finished_at, offers_found)
    values ('manual', hid, now(), 1);
  insert into offer_source_runs (source, household_id, finished_at, offers_found)
    values ('licensed_test', null, now(), 1);

  -- ---------- Price observations (price_observations_phase83, Dec 10, 2026) ----------
  -- Butter jumps 150% overnight: held until the household reviews it
  insert into offers (household_id, source, product_name, price_cents, store_label, fetched_at)
    values (hid, 'manual', 'Test butter', 400, 'Test Grocer', now() - interval '1 day')
    returning id into offer_butter;
  update offers set price_cents = 1000, fetched_at = now() where id = offer_butter;
  select id, observed_on into obs_held, obs_held_on
    from price_observations where offer_id = offer_butter and price_cents = 1000;
  -- The shared eggs jump too: held for the platform admin
  update offers set price_cents = 2000, fetched_at = now() + interval '2 days' where id = offer_shared;
  select id, observed_on into obs_shared_held, obs_shared_on
    from price_observations where offer_id = offer_shared and price_cents = 2000;
  -- A price of zero is rejected on the way in
  update offers set price_cents = 0, fetched_at = now() + interval '1 hour' where id = offer_theirs;
  perform analytics_price_history_run();
  insert into results (test, passed)
    select 'Every price seen is kept, and a jump is held, a zero rejected',
           (select count(*) from price_observations where offer_id = offer_ours) = 2
       and (select quality from price_observations where id = obs_held and observed_on = obs_held_on) = 'held'
       and (select quality from price_observations where id = obs_shared_held and observed_on = obs_shared_on) = 'held'
       and exists (select 1 from price_observations where offer_id = offer_theirs and quality = 'rejected');
  insert into results (test, passed)
    select 'A held or rejected price stays out of the history',
           not exists (select 1 from price_history where observation_id in (obs_held, obs_shared_held))
       and not exists (select 1 from price_history h join price_observations o on o.id = h.observation_id
                        where o.offer_id = offer_theirs and o.price_cents = 0);
  begin
    update price_observations set price_cents = 1 where offer_id = offer_ours;
    insert into results (test, passed) values ('A price observation is never changed, even by the owner', false);
  exception when others then
    insert into results (test, passed) values ('A price observation is never changed, even by the owner', true);
  end;
  begin
    update price_observations set quality = 'held' where offer_id = offer_ours and quality = 'ok';
    insert into results (test, passed) values ('An accepted price can only be withdrawn, never held again', false);
  exception when others then
    insert into results (test, passed) values ('An accepted price can only be withdrawn, never held again', true);
  end;
  -- A purchase is observed, and unchecking it withdraws the observation
  insert into shopping_prices (household_id, item_key, item_name, price_cents, quantity)
    values (hid, 'test oat', 'Test oats', 450, '1 box')
    returning id into price_purchase;
  insert into results (test, passed)
    select 'A purchase becomes a price observation',
           exists (select 1 from price_observations
                    where purchase_id = price_purchase and kind = 'purchase' and unit = '1 box' and quality = 'ok');
  delete from shopping_prices where id = price_purchase;
  insert into results (test, passed)
    select 'Unchecking a purchase withdraws its price and keeps the record',
           exists (select 1 from price_observations where purchase_id = price_purchase and quality = 'withdrawn');

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A member sees the household''s offers and shared ones, not another household''s',
           (select count(*) from offers where id in (offer_ours, offer_shared)) = 2
       and (select count(*) from offers where id = offer_theirs) = 0;
  begin
    insert into offers (household_id, source, product_name, price_cents, store_label)
      values (hid, 'manual', 'Written directly', 100, 'Test Grocer');
    insert into results (test, passed) values ('Nobody in the app writes offers directly', false);
  exception when others then
    insert into results (test, passed) values ('Nobody in the app writes offers directly', true);
  end;
  begin
    update offers set price_cents = 1 where id = offer_ours;
    get diagnostics changed = row_count;
    insert into results (test, passed) values ('Nobody in the app changes an offer', changed = 0);
  exception when others then
    insert into results (test, passed) values ('Nobody in the app changes an offer', true);
  end;
  insert into results (test, passed)
    select 'A list item that a current offer matches is found',
           exists (select 1 from shopping_offer_matches(hid) where offer_id = offer_ours and item_name = 'Test milk');

  offer_item := add_offer_to_list(hid, offer_ours);
  offer_item_again := add_offer_to_list(hid, offer_ours);
  insert into results (test, passed)
    select 'Adding an offer puts it on the list with its link, once',
           offer_item = offer_item_again
       and exists (select 1 from shopping_items
                    where id = offer_item and offer_id = offer_ours and offer_ends_on = today + 3
                      and price_cents = 249 and price_is_estimate and added_by = mia);
  begin
    update shopping_items set offer_id = offer_theirs where id = offer_item;
    insert into results (test, passed) values ('A list item cannot point at another household''s offer', false);
  exception when others then
    insert into results (test, passed) values ('A list item cannot point at another household''s offer', true);
  end;
  begin
    perform add_offer_to_list(hid, offer_theirs);
    insert into results (test, passed) values ('A member cannot add another household''s offer', false);
  exception when others then
    insert into results (test, passed) values ('A member cannot add another household''s offer', true);
  end;
  begin
    perform set_offer_settings(hid, 60, 7);
    insert into results (test, passed) values ('A member cannot change the offer settings', false);
  exception when others then
    insert into results (test, passed) values ('A member cannot change the offer settings', true);
  end;
  insert into results (test, passed)
    select 'A member sees the household''s price changes and shared ones',
           exists (select 1 from price_changes(hid) where product_name = 'Test milk' and previous_cents = 299 and price_cents = 249)
       and exists (select 1 from price_changes(hid) where product_name = 'Shared test eggs' and change_cents = 50);
  insert into results (test, passed)
    select 'A member sees the household''s source runs', count(*) = 1 from offer_source_runs where household_id = hid;
  begin
    perform count(*) from price_observations;
    insert into results (test, passed) values ('Nobody in the app reads price observations directly', false);
  exception when others then
    insert into results (test, passed) values ('Nobody in the app reads price observations directly', true);
  end;
  begin
    perform count(*) from price_history;
    insert into results (test, passed) values ('Nobody in the app reads the price history directly', false);
  exception when others then
    insert into results (test, passed) values ('Nobody in the app reads the price history directly', true);
  end;
  insert into results (test, passed)
    select 'A member sees an item''s prices and the household''s held one, waiting',
           exists (select 1 from item_price_history(hid, 'Test butter') where price_cents = 400 and quality = 'ok')
       and exists (select 1 from item_price_history(hid, 'Test butter')
                    where observation_id = obs_held and quality = 'held')
       and not exists (select 1 from item_price_history(hid, 'Shared test eggs') where quality = 'held');
  begin
    perform admin_review_price(obs_held, obs_held_on, 'ok', 'Trying it as a member of the household');
    insert into results (test, passed) values ('A household''s own held price is never the platform admin''s to review', false);
  exception when others then
    insert into results (test, passed) values ('A household''s own held price is never the platform admin''s to review', true);
  end;
  perform review_household_price(hid, obs_held, obs_held_on, 'ok');

  -- Following a store links it to the shared catalogue; a typed branch shares its ZIP, never its address
  offer_store := follow_store(hid, 'Offer  Test   Grocer');
  offer_branch := add_store_branch(offer_store, 'manual', null, 'Offer Test Grocer Midtown', '12 Private Lane',
                                   'Nashville', 'TN', '37203', null, null);
  insert into results (test, passed)
    select 'A followed store joins the shared catalogue by name',
           exists (select 1 from stores s join retail_stores r on r.id = s.retail_store_id
                    where s.id = offer_store and r.name_key = 'offer test grocer');
  insert into results (test, passed)
    select 'A typed branch shares its ZIP and no address',
           exists (select 1 from store_branches b join retail_locations l on l.id = b.retail_location_id
                    where b.id = offer_branch and l.postal_code = '37203' and l.address is null and l.city is null);
  -- A branch claiming a source id is still the caller's word: the catalogue takes its town, never its street
  offer_branch := add_store_branch(offer_store, 'osm', 'made-up-' || gen_random_uuid()::text, 'Offer Test Grocer Home',
                                   '34 Private Lane', 'Nashville', 'TN', '37203', 36.1, -86.7);
  insert into results (test, passed)
    select 'A branch with a source id shares its town and no address or point',
           exists (select 1 from store_branches b join retail_locations l on l.id = b.retail_location_id
                    where b.id = offer_branch and l.city = 'Nashville' and l.address is null
                      and l.lat is null and l.lon is null)
       and exists (select 1 from store_branches where id = offer_branch and address = '34 Private Lane');
  begin
    update retail_locations set address = 'Written directly' where id = (select retail_location_id from store_branches where id = offer_branch);
    insert into results (test, passed) values ('Nobody in the app writes an address into the store catalogue', false);
  exception when others then
    insert into results (test, passed) values ('Nobody in the app writes an address into the store catalogue', true);
  end;
  begin
    insert into retail_stores (name) values ('Written directly');
    insert into results (test, passed) values ('Nobody in the app writes the store catalogue', false);
  exception when others then
    insert into results (test, passed) values ('Nobody in the app writes the store catalogue', true);
  end;
  reset role;

  perform analytics_price_history_run();
  insert into results (test, passed)
    select 'A price the household kept joins its history with the change',
           exists (select 1 from price_history where observation_id = obs_held and previous_cents = 400)
       and exists (select 1 from price_observations
                    where id = obs_held and observed_on = obs_held_on and quality = 'ok' and reviewed_by is not null);

  -- The Host may change the settings
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  perform set_offer_settings(hid, 60, 7);
  insert into results (test, passed)
    select 'The Host sets the trend window and flyer retention',
           exists (select 1 from offer_settings where household_id = hid and trend_days = 60 and flyer_retention_days = 7);
  insert into results (test, passed)
    select 'A Host gets no platform offer totals',
           (select count(*) from admin_offer_sources()) = 0 and (select count(*) from admin_price_trends()) = 0
       and (select count(*) from admin_held_prices()) = 0 and (select count(*) from admin_analytics_runs()) = 0
       and admin_analytics_status() = '{}'::jsonb;
  begin
    perform admin_set_analytics_settings(60, 30, 10, 30, 24, 10, 'Trying the settings as a Host');
    insert into results (test, passed) values ('A Host cannot change the analytics settings', false);
  exception when others then
    insert into results (test, passed) values ('A Host cannot change the analytics settings', true);
  end;
  reset role;

  -- An outsider sees none of it
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
  begin
    perform review_household_price(hid, obs_held, obs_held_on, 'rejected');
    insert into results (test, passed) values ('An outsider cannot review a household''s prices', false);
  exception when others then
    insert into results (test, passed) values ('An outsider cannot review a household''s prices', true);
  end;
  insert into results (test, passed)
    select 'An outsider sees no offers, history, runs or settings of the household',
           (select count(*) from offers where household_id = hid) = 0
       and (select count(*) from item_price_history(hid, 'Test butter')) = 0
       and (select count(*) from offer_source_runs where household_id = hid) = 0
       and (select count(*) from offer_settings where household_id = hid) = 0;
  insert into results (test, passed)
    select 'An outsider gets no matches, trends or price changes for the household',
           (select count(*) from shopping_offer_matches(hid)) = 0
       and (select count(*) from purchase_trends(hid)) = 0
       and (select count(*) from price_changes(hid)) = 0;
  reset role;

  -- The platform admin sees totals: shared prices, never one household's own
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A platform admin sees a shared source''s runs and nothing of a source fewer than 10 households use',
           exists (select 1 from admin_offer_sources() where source = 'licensed_test' and last_offers_found = 1)
       and exists (select 1 from admin_offer_sources()
                    where source = 'manual' and last_run_at is null and households_7d is null);
  insert into results (test, passed)
    select 'A platform admin reviews held shared prices and never a household''s',
           exists (select 1 from admin_held_prices() where observation_id = obs_shared_held)
       and not exists (select 1 from admin_held_prices() where product_name = 'Test butter');
  begin
    perform admin_review_price(obs_shared_held, obs_shared_on, 'rejected', 'short');
    insert into results (test, passed) values ('A price review needs a reason of 10 characters', false);
  exception when others then
    insert into results (test, passed) values ('A price review needs a reason of 10 characters', true);
  end;
  perform admin_review_price(obs_shared_held, obs_shared_on, 'rejected', 'The feed misread the egg price');
  insert into results (test, passed)
    select 'A platform admin''s price review is logged with its reason',
           exists (select 1 from admin_audit_log
                    where action = 'prices.review.rejected' and target_kind = 'prices'
                      and target_id = obs_shared_held::text);
  begin
    perform admin_set_analytics_settings(60, 30, 10, 30, 24, 5, 'Trying a smaller group size');
    insert into results (test, passed) values ('Nobody can show groups under 10 households', false);
  exception when others then
    insert into results (test, passed) values ('Nobody can show groups under 10 households', true);
  end;
  insert into results (test, passed)
    select 'A platform admin sees the job runs and the queue in counts',
           exists (select 1 from admin_analytics_runs() r where r.job = 'price-history')
       and (admin_analytics_status() ->> 'min_households')::integer = 10;
  insert into results (test, passed)
    select 'A platform admin sees shared price trends and no single household''s prices',
           exists (select 1 from admin_price_trends() where item_key = 'shared test egg' and first_cents = 349 and last_cents = 399)
       and not exists (select 1 from admin_price_trends() where item_key = 'test milk');
  reset role;

  insert into results (test, passed)
    select 'Nobody signed out reads offers or runs the offer functions',
           not has_table_privilege('anon', 'offers', 'select')
       and not has_table_privilege('anon', 'retail_stores', 'select')
       and not has_table_privilege('anon', 'price_observations', 'select')
       and not has_table_privilege('anon', 'price_history', 'select')
       and not has_table_privilege('authenticated', 'price_observations_default', 'select')
       and not has_function_privilege('anon', 'item_price_history(uuid, text, integer)', 'execute')
       and not has_function_privilege('anon', 'review_household_price(uuid, bigint, date, text)', 'execute')
       and not has_function_privilege('anon', 'admin_held_prices(integer)', 'execute')
       and not has_function_privilege('authenticated', 'analytics_price_history_run(integer)', 'execute')
       and not has_function_privilege('authenticated', 'analytics_retention_run()', 'execute')
       and not has_function_privilege('anon', 'add_offer_to_list(uuid, uuid, uuid)', 'execute')
       and not has_function_privilege('anon', 'purchase_trends(uuid, integer)', 'execute')
       and not has_function_privilege('anon', 'price_changes(uuid, integer)', 'execute')
       and not has_function_privilege('anon', 'admin_price_trends(integer)', 'execute')
       and not has_function_privilege('authenticated', 'retail_store_for(text)', 'execute');
  insert into results (test, passed)
    select 'Offers and their history are never broadcast to a device',
           not exists (select 1 from pg_publication_tables
                        where pubname = 'supabase_realtime' and schemaname = 'public'
                          and tablename in ('offers', 'offer_source_runs', 'price_observations',
                                            'price_history', 'price_current'));

  -- ---------- Typed deals and flyers (offer_sources_phase84, Dec 10, 2026) ----------
  insert into flyer_uploads (household_id, uploaded_by, store_label, valid_from, valid_to, offers_saved)
    values (hid, mia, 'Test Grocer', today, today + 6, 1)
    returning id into flyer_upload;
  insert into offers (household_id, source, product_name, price_cents, store_label, ends_on, upload_id, created_by)
    values (hid, 'flyer_upload', 'Flyer test grapes', 199, 'Test Grocer', today + 6, flyer_upload, mia)
    returning id into flyer_offer;
  insert into offers (household_id, source, product_name, price_cents, store_label, ends_on, created_by)
    values (hid, 'manual', 'Long gone test deal', 150, 'Test Grocer', today - 40, mia)
    returning id into old_offer;

  -- An outsider sees no flyer and removes nothing
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000c","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'An outsider sees none of a household''s flyers', count(*) = 0 from flyer_uploads where household_id = hid;
  begin
    perform delete_flyer_upload(hid, flyer_upload);
    insert into results (test, passed) values ('An outsider cannot remove a household''s flyer', false);
  exception when others then
    insert into results (test, passed) values ('An outsider cannot remove a household''s flyer', true);
  end;
  begin
    perform delete_household_offer(hid, old_offer);
    insert into results (test, passed) values ('An outsider cannot remove a household''s deal', false);
  exception when others then
    insert into results (test, passed) values ('An outsider cannot remove a household''s deal', true);
  end;
  reset role;

  -- Whoever read the flyer sees it, can't write one directly, and removes it with its deals
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A member sees the household''s flyers', count(*) = 1 from flyer_uploads where id = flyer_upload;
  begin
    insert into flyer_uploads (household_id, store_label) values (hid, 'Written directly');
    insert into results (test, passed) values ('Nobody in the app writes a flyer directly', false);
  exception when others then
    insert into results (test, passed) values ('Nobody in the app writes a flyer directly', true);
  end;
  insert into results (test, passed)
    select 'Removing a flyer takes its deals with it', delete_flyer_upload(hid, flyer_upload) = 1;
  reset role;
  insert into results (test, passed)
    select 'A removed flyer''s prices leave the history and keep the record',
           not exists (select 1 from offers where id = flyer_offer)
       and exists (select 1 from price_observations where offer_id = flyer_offer and quality = 'withdrawn');

  -- The daily tidy removes typed deals past the household's retention, and logs its run
  perform offers_retention_run();
  insert into results (test, passed)
    select 'A typed deal past its retention is removed, its price kept',
           not exists (select 1 from offers where id = old_offer)
       and exists (select 1 from price_observations where offer_id = old_offer and quality = 'ok')
       and exists (select 1 from analytics_runs r where r.job = 'offers-retention' and r.error is null);
  insert into results (test, passed)
    select 'Nobody signed out removes deals or flyers, and nobody in the app runs the tidy',
           not has_function_privilege('anon', 'delete_household_offer(uuid, uuid)', 'execute')
       and not has_function_privilege('anon', 'delete_flyer_upload(uuid, uuid)', 'execute')
       and not has_table_privilege('anon', 'flyer_uploads', 'select')
       and not has_function_privilege('authenticated', 'offers_retention_run()', 'execute');

  -- ---------- Where households shop (store_usage_phase85, Dec 11, 2026) ----------
  -- Ten households buy chicken at one store last week, and our household alone buys
  -- milk at another. Only the group of ten is counted; ours never is, on its own.
  insert into households (name) select 'Store usage test ' || g from generate_series(1, 10) g;
  insert into price_observations (observed_on, observed_at, kind, source, household_id, store_label,
                                  item_key, product_name, unit, price_cents)
    select date_trunc('week', current_date)::date - 3, now() - interval '3 days', 'purchase', 'list', h.id,
           'Usage Test Mart', 'chicken breast', 'Chicken breasts', 'lb', 499
      from households h where h.name like 'Store usage test %';
  insert into price_observations (observed_on, observed_at, kind, source, household_id, store_label,
                                  item_key, product_name, unit, price_cents)
    values (date_trunc('week', current_date)::date - 3, now() - interval '3 days', 'purchase', 'list', hid,
            'Lonely Test Shop', 'milk', 'Milk', 'gal', 359);
  perform store_usage_run(2);
  insert into results (test, passed)
    select 'Store usage counts a group of ten households, by kind of item, and never a smaller one',
           exists (select 1 from store_usage_weekly
                    where store_key = 'name:usage test mart' and department = 'Meat & Seafood' and households = 10)
       and exists (select 1 from store_usage_weekly
                    where store_key = 'name:usage test mart' and department = 'All kinds' and households = 10)
       and not exists (select 1 from store_usage_weekly where store_key = 'name:lonely test shop')
       and exists (select 1 from analytics_runs r
                    where r.job = 'store-usage' and r.error is null and (r.detail ->> 'groups_hidden')::integer >= 1);
  insert into results (test, passed)
    select 'An item is filed by its longest known word, and an unknown one as Other',
           item_category('Corn tortillas') = 'Bakery' and item_category('Whole milk') = 'Dairy & Eggs'
       and item_category('Tomatoes') = 'Produce' and item_category('Test widget') = 'Other';

  -- A Manager can't take the household out of the totals; the Host can, and the
  -- next count leaves the household out, which takes the group under ten
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  begin
    perform set_count_in_totals(hid, false);
    insert into results (test, passed) values ('Only the Host takes the household out of the totals', false);
  exception when others then
    insert into results (test, passed) values ('Only the Host takes the household out of the totals', true);
  end;
  insert into results (test, passed)
    select 'A platform admin reads store usage in groups of ten or more',
           exists (select 1 from admin_store_usage(4) where store_name = 'Usage Test Mart' and households = 10)
       and not exists (select 1 from admin_store_usage(4) where store_name = 'Lonely Test Shop');
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  perform set_count_in_totals(hid, true);
  insert into results (test, passed)
    select 'A Host who isn''t a platform admin reads no store usage', count(*) = 0 from admin_store_usage(4);
  begin
    select count(*) into changed from store_usage_weekly;
    insert into results (test, passed) values ('Nobody in the app reads the weekly counts directly', false);
  exception when others then
    insert into results (test, passed) values ('Nobody in the app reads the weekly counts directly', true);
  end;
  reset role;
  insert into offer_settings (household_id, count_in_totals)
    select h.id, false from households h where h.name = 'Store usage test 1'
  on conflict (household_id) do update set count_in_totals = false;
  perform store_usage_run(2);
  insert into results (test, passed)
    select 'A household taken out of the totals is left out of the next count',
           not exists (select 1 from store_usage_weekly where store_key = 'name:usage test mart')
       and (select count_in_totals from offer_settings where household_id = hid);
  insert into results (test, passed)
    select 'Nobody signed out reads store usage or changes the switch, and nobody in the app runs the count',
           not has_function_privilege('anon', 'admin_store_usage(integer)', 'execute')
       and not has_function_privilege('anon', 'set_count_in_totals(uuid, boolean)', 'execute')
       and not has_function_privilege('authenticated', 'store_usage_run(integer)', 'execute')
       and not has_function_privilege('authenticated', 'item_category(text)', 'execute')
       and not has_table_privilege('authenticated', 'item_categories', 'select')
       and not has_table_privilege('anon', 'store_usage_weekly', 'select');

  -- ---------- The owner's read-only role (analyst_role_phase86, Dec 11, 2026) ----------
  -- Store feeds and uploaded flyers, never a typed deal, a household's id or one
  -- whose Host left the totals; totals only in groups of the minimum.
  insert into offers (household_id, source, product_name, price_cents, store_label, ends_on)
    values (null, 'licensed', 'Analyst shared oats', 299, 'Analyst Mart', today + 5);
  insert into offers (household_id, source, product_name, price_cents, store_label, ends_on, created_by)
    values (hid, 'manual', 'Analyst typed pears', 199, 'Analyst Mart', today + 5, mia),
           (hid, 'flyer_upload', 'Analyst flyer plums', 249, 'Analyst Mart', today + 5, mia);
  insert into offers (household_id, source, product_name, price_cents, store_label, ends_on)
    select h.id, 'flyer_upload', 'Analyst opted out figs', 399, 'Analyst Mart', today + 5
      from households h where h.name = 'Store usage test 1';
  insert into store_usage_weekly (week_start, store_key, store_name, department, households, purchases)
    values (date_trunc('week', current_date)::date - 14, 'name:analyst mart', 'Analyst Mart', 'Pantry', 10, 12);

  -- The role can't write the results table, so each answer is read into a variable first
  set local role veldrune_analyst;
  select case when exists (select 1 from analyst.offer_facts where product_name = 'Analyst shared oats')
               and exists (select 1 from analyst.offer_facts where product_name = 'Analyst flyer plums')
               and not exists (select 1 from analyst.offer_facts where product_name = 'Analyst typed pears')
               and not exists (select 1 from analyst.offer_facts where product_name = 'Analyst opted out figs')
               and exists (select 1 from analyst.price_observations where product_name = 'Analyst flyer plums')
               and not exists (select 1 from analyst.price_observations
                                where product_name in ('Analyst typed pears', 'Analyst opted out figs'))
              then 1 else 0 end
    into changed;
  reset role;
  insert into results (test, passed)
    values ('The owner''s role reads store feeds and uploaded flyers, never a typed deal or an opted-out household''s flyer', changed = 1);

  set local role veldrune_analyst;
  select count(*) into changed from analyst.store_usage_weekly where store_name = 'Analyst Mart' and households = 10;
  reset role;
  insert into results (test, passed) values ('The owner''s role reads store usage in groups of the minimum', changed = 1);

  set local role veldrune_analyst;
  begin
    perform 1 from public.offers limit 1;
    changed := 0;
  exception when others then
    changed := 1;
  end;
  reset role;
  insert into results (test, passed) values ('The owner''s role reads no household table', changed = 1);

  -- Raising the minimum hides a group of 10 from the views at once
  update analytics_settings set min_households = 11 where id;
  set local role veldrune_analyst;
  select count(*) into changed from analyst.store_usage_weekly where store_name = 'Analyst Mart';
  reset role;
  insert into results (test, passed) values ('Raising the minimum hides smaller groups from the owner''s role', changed = 0);
  update analytics_settings set min_households = 10 where id;

  insert into results (test, passed)
    select 'No analyst view has a household, person, offer or upload column',
           not exists (select 1 from information_schema.columns
                        where table_schema = 'analyst'
                          and (column_name like '%household_id%' or column_name like '%person%'
                               or column_name in ('created_by', 'uploaded_by', 'offer_id', 'upload_id', 'purchase_id',
                                                  'series_key', 'address', 'lat', 'lon')));
  insert into results (test, passed)
    select 'The owner''s role reads nothing in public, auth or storage and runs no definer function',
           not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                        where n.nspname in ('public', 'auth', 'storage', 'vault')
                          and c.relkind in ('r', 'v', 'm', 'p', 'f')
                          and has_table_privilege('veldrune_analyst', c.oid, 'select'))
       and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                        where n.nspname not in ('pg_catalog', 'information_schema') and p.prosecdef
                          and has_function_privilege('veldrune_analyst', p.oid, 'execute'));
  insert into results (test, passed)
    select 'The owner''s role is read-only, time-limited and holds no special powers',
           exists (select 1 from pg_roles r
                    where r.rolname = 'veldrune_analyst' and not r.rolsuper and not r.rolbypassrls
                      and not r.rolcreaterole and not r.rolcreatedb and not r.rolreplication and not r.rolinherit
                      and r.rolconnlimit = 5
                      and 'default_transaction_read_only=on' = any (r.rolconfig)
                      and 'statement_timeout=60s' = any (r.rolconfig));
  insert into results (test, passed)
    select 'Nobody in the app, signed out or as the service role reads the analyst views',
           not has_schema_privilege('anon', 'analyst', 'usage')
       and not has_schema_privilege('authenticated', 'analyst', 'usage')
       and not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                        where n.nspname = 'analyst'
                          and (has_table_privilege('anon', c.oid, 'select')
                               or has_table_privilege('authenticated', c.oid, 'select')
                               or has_table_privilege('service_role', c.oid, 'select')));

  -- ---------- Stage 3: feature-use minimum, and analyst downloads need a reason ----------
  reset role;
  insert into budget_bills (household_id, name, amount_cents, frequency, due_day)
    select h.id, 'Stage 3 test bill', 100, 'monthly', 1
      from households h where h.name like 'Store usage test %';
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Feature use shows a group of 10 households and hides smaller groups',
           exists (select 1 from admin_feature_use(null) where feature = 'budget' and households = 10)
       and not exists (select 1 from admin_feature_use(null) where households < 10);
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A Host reads no feature use', count(*) = 0 from admin_feature_use(30);
  reset role;

  -- ---------- The analyst views as downloads (analyst_downloads_phase86b) ----------
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A Host who isn''t a platform admin downloads nothing',
           jsonb_array_length(admin_analyst_export('offer_facts', 30, 'Trying to download as a Host') -> 'rows') = 0;
  reset role;
  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A platform admin downloads store and flyer offers, never a typed deal or a household id',
           (admin_analyst_export('offer_facts', 30, 'Checking the offer facts download') -> 'rows') @> '[{"product_name": "Analyst shared oats"}]'
       and not (admin_analyst_export('offer_facts', 30, 'Checking the offer facts download') -> 'rows') @> '[{"product_name": "Analyst typed pears"}]'
       and not exists (select 1 from jsonb_array_elements(admin_analyst_export('offer_facts', 30, 'Checking the offer facts download') -> 'rows') e
                        where e ? 'household_id' or e ? 'created_by' or e ? 'upload_id');
  begin
    perform admin_analyst_export('households', 30, 'Checking a download that does not exist');
    insert into results (test, passed) values ('Only the four analyst views can be downloaded', false);
  exception when others then
    insert into results (test, passed) values ('Only the four analyst views can be downloaded', true);
  end;
  begin
    perform admin_analyst_export('offer_facts', 30, 'short');
    insert into results (test, passed) values ('An analyst download needs a real reason', false);
  exception when others then
    insert into results (test, passed) values ('An analyst download needs a real reason', true);
  end;
  reset role;
  insert into results (test, passed)
    select 'Every download is in the audit log with the reason given',
           exists (select 1 from admin_audit_log
                    where action = 'prices.export' and target_id = 'offer_facts'
                      and reason = 'Checking the offer facts download' and created_at = now());
  insert into results (test, passed)
    select 'The analyst role can''t log in, and nobody signed out downloads',
           not (select rolcanlogin from pg_roles where rolname = 'veldrune_analyst')
       and not has_function_privilege('anon', 'admin_analyst_export(text, integer, text)', 'execute');

  -- ---------- The source register (data_sources_phase87, Dec 11, 2026) ----------
  -- A source's terms are the platform's business, not a household's: the table is
  -- closed to the app, only a platform admin reads it through its function, the
  -- function names the secret a source needs and never a value, and a kept store
  -- answer belongs to one provider (store_directory is keyed by source).
  reset role;
  insert into store_directory (area_key, source, lat, lon, places)
  values ('zip:99999:r1', 'osm', 36.0, -86.0, '[]'::jsonb),
         ('zip:99999:r1', 'test_provider', 36.0, -86.0, '[]'::jsonb);
  insert into results (test, passed)
    select 'A kept store answer belongs to one provider', count(*) = 2
      from store_directory where area_key = 'zip:99999:r1';

  set local role authenticated;
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  begin
    perform count(*) from data_sources;
    insert into results (test, passed) values ('Nobody in the app reads the source register', false);
  exception when others then
    insert into results (test, passed) values ('Nobody in the app reads the source register', true);
  end;
  insert into results (test, passed)
    select 'A Host gets no source register from its function', count(*) = 0 from admin_data_sources();

  -- Mia is this test's platform admin
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A platform admin reads the register, and it names no household',
           (select count(*) from admin_data_sources()) > 0
       and not exists (select 1 from admin_data_sources() d where to_jsonb(d) ? 'household_id');
  insert into results (test, passed)
    select 'The register names the secret a source needs, never its value',
           exists (select 1 from admin_data_sources() r where r.requires_key and cardinality(r.secret_names) > 0)
       and not exists (select 1 from admin_data_sources() r where r.requires_key and cardinality(r.secret_names) = 0);
  reset role;
  insert into results (test, passed)
    select 'Nobody signed out reads the register or its function',
           not has_table_privilege('anon', 'data_sources', 'select')
       and not has_function_privilege('anon', 'admin_data_sources()', 'execute');

  -- ---------- The health build leaves with the account, and names nobody (phase 81) ----------
  set local role authenticated;
  -- Mia (000d) is the test's platform admin on purpose, so the negative check
  -- is Eve: signed in, in no household, and not an admin.
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000e1","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'Someone outside any household gets no platform health totals', admin_health_counts() = '{}'::jsonb;
  -- and neither does the Host of a household
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A Host gets no platform health totals', admin_health_counts() = '{}'::jsonb;
  -- The platform admin does get the totals, with two people keeping health rows,
  -- and only counts: nothing that names a goal, a food or a person
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A platform admin gets health counts, and only counts',
           (admin_health_counts() ->> 'people_tracking')::int >= 2
       and (admin_health_counts() ->> 'goals_active')::int >= 1
       and not (admin_health_counts() ? 'goals')
       and not (admin_health_counts() ? 'food');

  -- ---------- Feature requests (stage4_feature_requests) ----------
  -- Ana asks for one thing privately, shared with her household, and one in public
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000a","role":"authenticated"}', true);
  fr_private := submit_feature_request(hid, 'Security test private idea', 'Only our household should read this.', 'kitchen', false, null);
  fr_public := submit_feature_request(null, 'Security test public idea', 'Everyone may vote on the title.', 'shopping', true, null);
  insert into results (test, passed)
    select 'The author votes for their own request', count(*) = 2
      from my_feature_requests() r where r.id in (fr_private, fr_public) and r.votes = 1 and r.mine;
  begin
    perform submit_feature_request(null, 'Security test screenshot', 'Someone else''s screenshot path.', 'other', true,
                                   '00000000-0000-4000-8000-00000000000c/x.png');
    insert into results (test, passed) values ('A request cannot attach someone else''s screenshot', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('A request cannot attach someone else''s screenshot', true);
  end;
  begin
    perform submit_feature_request(cal_hid, 'Security test wrong household', 'Not a household Ana is in.', 'other', true, null);
    insert into results (test, passed) values ('A request cannot be shared with someone else''s household', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('A request cannot be shared with someone else''s household', true);
  end;

  -- Mia is in Ana's household (Ben and Cal closed their accounts earlier): she reads the private one
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A household member sees a request shared with the household', count(*) = 1
      from my_feature_requests() r where r.id = fr_private and r.description like 'Only our household%' and not r.mine;

  -- The newbie is signed in and in no household: the public title, status and votes only
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000f1","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'An outsider does not see another household''s requests', count(*) = 0
      from my_feature_requests() r where r.id in (fr_private, fr_public);
  insert into results (test, passed)
    select 'An outsider sees a public request on the board', count(*) = 1
      from public_feature_requests('new', null, 100, 0) b where b.id = fr_public;
  insert into results (test, passed)
    select 'A private request is not on the board', count(*) = 0
      from public_feature_requests('new', null, 100, 0) b where b.id = fr_private;
  insert into results (test, passed)
    select 'The board shows no description or author',
           not exists (select 1 from information_schema.parameters p
                        join information_schema.routines r on r.specific_name = p.specific_name
                       where r.routine_name = 'public_feature_requests' and p.parameter_mode = 'OUT'
                         and p.parameter_name in ('description', 'author_email', 'author_user_id', 'household_name'));
  insert into results (test, passed)
    select 'An outsider reads nothing of a private request''s thread', count(*) = 0
      from feature_request_thread(fr_private);
  insert into results (test, passed)
    select 'An outsider can vote for a public request', vote_feature_request(fr_public, true, true) = 2;
  begin
    perform vote_feature_request(fr_private, true, true);
    insert into results (test, passed) values ('An outsider cannot vote for a private request', false);
  exception when no_data_found then
    insert into results (test, passed) values ('An outsider cannot vote for a private request', true);
  end;
  insert into results (test, passed)
    select 'Similar requests find a public title', count(*) >= 1
      from similar_feature_requests('security test public') s where s.id = fr_public;
  insert into results (test, passed)
    select 'Similar requests never show a private title', count(*) = 0
      from similar_feature_requests('security test private idea') s where s.id = fr_private;
  begin
    perform count(*) from feature_requests;
    insert into results (test, passed) values ('Nobody reads the request tables directly', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('Nobody reads the request tables directly', true);
  end;
  begin
    insert into feature_request_votes (request_id, user_id) values (fr_private, '00000000-0000-4000-8000-0000000000f1');
    insert into results (test, passed) values ('Nobody writes votes directly', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('Nobody writes votes directly', true);
  end;
  begin
    perform notify_feature_request_voters(fr_public, 'x', 'x');
    insert into results (test, passed) values ('Nobody sends voter notices by hand', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('Nobody sends voter notices by hand', true);
  end;
  insert into results (test, passed)
    select 'A non-admin reads no requests in the admin inbox', count(*) = 0 from admin_feature_requests(null, null, 200);
  begin
    perform admin_feature_request_status(fr_public, 'planned', null, 'Trying to change a status');
    insert into results (test, passed) values ('A non-admin cannot change a request''s status', false);
  exception when insufficient_privilege then
    insert into results (test, passed) values ('A non-admin cannot change a request''s status', true);
  end;

  -- Mia, the admin: a status change tells the voters who asked, a note stays internal
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'An admin sees requests with their description', count(*) = 2
      from admin_feature_requests(null, 'Security test', 200) r where r.description is not null;
  insert into results (test, passed)
    select 'A status change notifies the voters who asked', admin_feature_request_status(fr_public, 'planned', 'On the list.', 'Planned for the next release') = 2;
  perform admin_feature_request_reply(fr_private, 'Internal: check the pantry code', true, 'Note for the team only');
  perform admin_feature_request_merge(fr_private, fr_public, 'Same idea as the public one');

  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A household never sees an internal note on its request', count(*) = 0
      from feature_request_thread(fr_private) t where t.kind = 'note' or t.body like 'Internal:%';
  insert into results (test, passed)
    select 'A merge is shown to the household that asked', count(*) = 1
      from feature_request_thread(fr_private) t where t.kind = 'merge';
  reset role;
  insert into results (test, passed)
    select 'A merge moves the votes to the request it joins',
           (select count(*) from feature_request_votes where request_id = fr_public) = 2
       and (select merged_into from feature_requests where id = fr_private) = fr_public;
  insert into results (test, passed)
    select 'Admin request actions are in the audit log', count(*) = 3
      from admin_audit_log where target_kind = 'request' and target_id in (fr_private::text, fr_public::text);
  insert into results (test, passed)
    select 'The screenshot bucket is private and holds 2 MB at most',
           (select not public and file_size_limit = 2097152 from storage.buckets where id = 'request-screenshots');
  insert into results (test, passed)
    select 'Nobody signed out reaches feature requests',
           not has_function_privilege('anon', 'public_feature_requests(text, text, integer, integer)', 'execute')
       and not has_function_privilege('anon', 'submit_feature_request(uuid, text, text, text, boolean, text)', 'execute')
       and not has_function_privilege('anon', 'vote_feature_request(uuid, boolean, boolean)', 'execute')
       and not has_function_privilege('anon', 'admin_feature_requests(text, text, integer)', 'execute');
  set local role authenticated;

  -- Mia's own download carries her health build, and only hers
  perform set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-00000000000d","role":"authenticated"}', true);
  insert into results (test, passed)
    select 'A person''s download carries their health build',
           jsonb_typeof(export_my_data() -> 'health_data') = 'object'
       and jsonb_array_length(export_my_data() -> 'health_data' -> 'goals') >= 1
       and jsonb_array_length(export_my_data() -> 'health_data' -> 'workout_sessions') >= 1
       and jsonb_array_length(export_my_data() -> 'health_data' -> 'food_log') =
           (select count(*) from food_log_entries where person_id = current_person_id());

  -- Closing the account takes the health data with it
  perform close_my_account();
  reset role;
  insert into results (test, passed)
    select 'Closing an account removes its health data',
           (select count(*) from health_settings where person_id = mia) = 0
       and (select count(*) from health_goals where person_id = mia) = 0
       and (select count(*) from health_measurements where person_id = mia) = 0
       and (select count(*) from workout_sessions where person_id = mia) = 0
       and (select count(*) from workout_routines where person_id = mia) = 0
       and (select count(*) from workout_routine_items
             where routine_id not in (select id from workout_routines)) = 0;

  insert into results (test, passed)
    select 'Nobody signed out asks for totals, a download or a close',
           not has_function_privilege('anon', 'admin_health_counts()', 'execute')
       and not has_function_privilege('anon', 'export_my_data()', 'execute')
       and not has_function_privilege('anon', 'close_my_account()', 'execute');

  -- ---------- Report by raising, which also undoes everything above ----------
  -- One digit per test in order (1 held, 0 failed), then the names of any that failed:
  -- the API shortens long error messages, so the report stays compact.
  select string_agg(case when passed then '1' else '0' end, '' order by n),
         coalesce(string_agg(case when not passed then test end, ' | ' order by n), '')
    into bits, failed
    from results;
  raise exception 'SECURITY_RESULTS % FAILED %', bits, failed;
end
$test$;
