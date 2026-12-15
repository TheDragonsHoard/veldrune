-- =====================================================================
-- Veldrune stage4_feature_requests (Dec 15, 2026)
--
-- People can ask for a feature, see what others asked for, and vote.
--
--   feature_requests         one request: title, description, category, an
--                            optional household (whose members see it too),
--                            whether its title is public, and its status
--                            (new, planned, in progress, shipped, declined).
--   feature_request_votes    one vote per account per request, and whether
--                            that voter wants a notice when the status changes.
--   feature_request_events   status changes, merges and replies from
--                            "Veldrune Support" (and admin-only notes).
--   request-screenshots      a private bucket: one optional screenshot per
--                            request, 2 MB at most, in the author's own folder.
--
-- Every table is deny-all; people and admins go through the functions below.
-- A public request shows only its title, status and vote count to other
-- people. Admin actions need a reason and are written to the audit log.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------
create table if not exists feature_requests (
    id uuid primary key default gen_random_uuid(),
    author_user_id uuid references auth.users (id) on delete set null,
    author_person_id uuid references people (id) on delete set null,
    household_id uuid references households (id) on delete set null,
    title text not null check (length(btrim(title)) between 3 and 120),
    description text not null check (length(btrim(description)) between 10 and 4000),
    category text not null default 'other'
        check (category in ('shopping', 'kitchen', 'calendar', 'chores', 'pets', 'budget', 'health', 'garden',
                            'messages', 'account', 'other')),
    is_public boolean not null default true,
    hidden boolean not null default false,
    status text not null default 'new'
        check (status in ('new', 'planned', 'in_progress', 'shipped', 'declined')),
    merged_into uuid references feature_requests (id) on delete set null,
    screenshot_path text check (screenshot_path is null or length(screenshot_path) <= 200),
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    check (merged_into is null or merged_into <> id)
);

create index if not exists feature_requests_status_idx on feature_requests (status, created_at desc);
create index if not exists feature_requests_author_idx on feature_requests (author_user_id, created_at desc);
create index if not exists feature_requests_household_idx on feature_requests (household_id) where household_id is not null;
create index if not exists feature_requests_title_trgm_idx
    on feature_requests using gin (lower(title) extensions.gin_trgm_ops);

create table if not exists feature_request_votes (
    request_id uuid not null references feature_requests (id) on delete cascade,
    user_id uuid not null references auth.users (id) on delete cascade,
    notify boolean not null default true,
    created_at timestamptz not null default now(),
    primary key (request_id, user_id)
);
create index if not exists feature_request_votes_user_idx on feature_request_votes (user_id);

create table if not exists feature_request_events (
    id uuid primary key default gen_random_uuid(),
    request_id uuid not null references feature_requests (id) on delete cascade,
    kind text not null check (kind in ('status', 'reply', 'merge', 'note')),
    admin_user_id uuid references auth.users (id) on delete set null,
    status text,
    body text check (body is null or length(body) <= 4000),
    created_at timestamptz not null default now()
);
create index if not exists feature_request_events_request_idx on feature_request_events (request_id, created_at);

alter table feature_requests enable row level security;
alter table feature_request_votes enable row level security;
alter table feature_request_events enable row level security;
revoke all on feature_requests, feature_request_votes, feature_request_events from anon, authenticated;

-- Admin actions on a request are audited against it
alter table admin_audit_log drop constraint if exists admin_audit_log_target_kind_check;
alter table admin_audit_log
    add constraint admin_audit_log_target_kind_check
    check (target_kind in ('user', 'household', 'issue', 'integration', 'support', 'prices', 'error', 'request'));

-- ---------------------------------------------------------------------
-- 2. The screenshot bucket: private, 2 MB, images only, own folder
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('request-screenshots', 'request-screenshots', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- recipe_photo_folder() (recipes_book_phase19) reads a uuid out of a folder name
drop policy if exists request_screenshots_add on storage.objects;
create policy request_screenshots_add on storage.objects for insert to authenticated
    with check (bucket_id = 'request-screenshots' and recipe_photo_folder(name, 1) = auth.uid());

drop policy if exists request_screenshots_read on storage.objects;
create policy request_screenshots_read on storage.objects for select to authenticated
    using (bucket_id = 'request-screenshots' and (recipe_photo_folder(name, 1) = auth.uid() or is_platform_admin()));

drop policy if exists request_screenshots_remove on storage.objects;
create policy request_screenshots_remove on storage.objects for delete to authenticated
    using (bucket_id = 'request-screenshots' and (recipe_photo_folder(name, 1) = auth.uid() or is_platform_admin()));

-- ---------------------------------------------------------------------
-- 3. Helpers (internal)
-- ---------------------------------------------------------------------

-- Whether the signed-in person may read a request in full: they wrote it, or it
-- belongs to a household they are in.
create or replace function can_read_feature_request(p_request uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
    select exists (
        select 1 from feature_requests r
         where r.id = p_request
           and ((r.author_user_id is not null and r.author_user_id = auth.uid())
                or (r.household_id is not null and is_active_member(r.household_id)))
    )
$$;
revoke all on function can_read_feature_request(uuid) from public, anon;
grant execute on function can_read_feature_request(uuid) to authenticated;

-- A bell notice to every voter who asked for one (the author votes on their
-- own request when they send it). Push follows the person's push settings
-- under "other".
create or replace function notify_feature_request_voters(p_request uuid, p_title text, p_body text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_count integer;
begin
    insert into notifications (person_id, household_id, kind, title, body)
    select p.id, null, 'feature_request', left(p_title, 120), left(p_body, 500)
      from feature_request_votes v
      join people p on p.user_id = v.user_id
     where v.request_id = p_request
       and v.notify;
    get diagnostics v_count = row_count;
    return v_count;
end;
$$;
revoke all on function notify_feature_request_voters(uuid, text, text) from public, anon, authenticated;

create or replace function feature_request_status_label(p_status text)
returns text
language sql
immutable
as $$
    select case p_status
        when 'new' then 'New'
        when 'planned' then 'Planned'
        when 'in_progress' then 'In progress'
        when 'shipped' then 'Shipped'
        when 'declined' then 'Declined'
        else p_status
    end
$$;
revoke all on function feature_request_status_label(text) from public, anon;
grant execute on function feature_request_status_label(text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. For everyone signed in
-- ---------------------------------------------------------------------
create or replace function submit_feature_request(
    p_household uuid,
    p_title text,
    p_description text,
    p_category text default 'other',
    p_public boolean default true,
    p_screenshot_path text default null
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_person uuid := current_person_id();
    v_id uuid;
    v_category text := coalesce(nullif(btrim(lower(p_category)), ''), 'other');
    v_path text := nullif(btrim(coalesce(p_screenshot_path, '')), '');
begin
    if auth.uid() is null or v_person is null then
        raise exception 'Sign in first.' using errcode = '42501';
    end if;
    if p_household is not null and not is_active_member(p_household) then
        raise exception 'You can only share a request with a household you belong to.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_title, ''))) < 3 or length(btrim(coalesce(p_description, ''))) < 10 then
        raise exception 'Give the request a short title and a few words about it.' using errcode = '22023';
    end if;
    if v_category not in ('shopping', 'kitchen', 'calendar', 'chores', 'pets', 'budget', 'health', 'garden',
                          'messages', 'account', 'other') then
        v_category := 'other';
    end if;
    -- A screenshot must be the author's own upload
    if v_path is not null and v_path not like auth.uid()::text || '/%' then
        raise exception 'That screenshot is not yours to attach.' using errcode = '42501';
    end if;
    if (select count(*) from feature_requests
         where author_user_id = auth.uid() and created_at > now() - interval '1 day') >= 10 then
        raise exception 'That''s 10 requests today. Vote for one already there, or come back tomorrow.'
            using errcode = '22023';
    end if;

    insert into feature_requests (author_user_id, author_person_id, household_id, title, description, category,
                                  is_public, screenshot_path)
    values (auth.uid(), v_person, p_household, left(btrim(p_title), 120), left(btrim(p_description), 4000),
            v_category, coalesce(p_public, true), v_path)
    returning id into v_id;

    -- The author's own vote, which also brings them status notices
    insert into feature_request_votes (request_id, user_id, notify) values (v_id, auth.uid(), true);
    return v_id;
end;
$$;
revoke all on function submit_feature_request(uuid, text, text, text, boolean, text) from public, anon;
grant execute on function submit_feature_request(uuid, text, text, text, boolean, text) to authenticated;

-- Public requests whose titles look like the words given: shown before saving,
-- so people vote instead of asking again. Title, status and votes only.
create or replace function similar_feature_requests(p_text text)
returns table (id uuid, title text, status text, votes bigint, my_vote boolean)
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
declare
    v_q text := lower(btrim(coalesce(p_text, '')));
begin
    if auth.uid() is null or length(v_q) < 4 then
        return;
    end if;
    return query
    select r.id, r.title, r.status,
           (select count(*) from feature_request_votes v where v.request_id = r.id),
           exists (select 1 from feature_request_votes v where v.request_id = r.id and v.user_id = auth.uid())
      from feature_requests r
     where r.is_public and not r.hidden and r.merged_into is null
       and (similarity(lower(r.title), v_q) > 0.2 or word_similarity(v_q, lower(r.title)) > 0.4)
     order by greatest(similarity(lower(r.title), v_q), word_similarity(v_q, lower(r.title))) desc
     limit 5;
end;
$$;
revoke all on function similar_feature_requests(text) from public, anon;
grant execute on function similar_feature_requests(text) to authenticated;

-- The public board: title, status and votes, never the description or who asked.
create or replace function public_feature_requests(
    p_sort text default 'top',
    p_status text default null,
    p_limit integer default 50,
    p_offset integer default 0
)
returns table (id uuid, title text, status text, votes bigint, my_vote boolean, my_notify boolean, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if auth.uid() is null then
        return;
    end if;
    return query
    with board as (
        select r.id, r.title, r.status, r.created_at,
               (select count(*) from feature_request_votes v where v.request_id = r.id) as votes,
               (select v.notify from feature_request_votes v where v.request_id = r.id and v.user_id = auth.uid()) as mine
          from feature_requests r
         where r.is_public and not r.hidden and r.merged_into is null
           and (p_status is null or r.status = p_status)
    )
    select b.id, b.title, b.status, b.votes, b.mine is not null, coalesce(b.mine, false), b.created_at
      from board b
     order by case when p_sort = 'new' then null else b.votes end desc nulls last, b.created_at desc, b.id
     limit least(greatest(coalesce(p_limit, 50), 1), 100)
    offset greatest(coalesce(p_offset, 0), 0);
end;
$$;
revoke all on function public_feature_requests(text, text, integer, integer) from public, anon;
grant execute on function public_feature_requests(text, text, integer, integer) to authenticated;

create or replace function vote_feature_request(p_request uuid, p_vote boolean, p_notify boolean default true)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
begin
    if auth.uid() is null then
        raise exception 'Sign in first.' using errcode = '42501';
    end if;
    if not exists (select 1 from feature_requests r
                    where r.id = p_request and r.merged_into is null
                      and ((r.is_public and not r.hidden) or can_read_feature_request(r.id))) then
        raise exception 'That request isn''t open for votes.' using errcode = 'P0002';
    end if;
    if p_vote then
        insert into feature_request_votes (request_id, user_id, notify)
        values (p_request, auth.uid(), coalesce(p_notify, true))
        on conflict (request_id, user_id) do update set notify = excluded.notify;
    else
        delete from feature_request_votes where request_id = p_request and user_id = auth.uid();
    end if;
    return (select count(*) from feature_request_votes where request_id = p_request);
end;
$$;
revoke all on function vote_feature_request(uuid, boolean, boolean) from public, anon;
grant execute on function vote_feature_request(uuid, boolean, boolean) to authenticated;

-- Requests the person wrote, and those shared with a household they are in.
create or replace function my_feature_requests()
returns table (
    id uuid,
    title text,
    description text,
    category text,
    status text,
    is_public boolean,
    household_name text,
    mine boolean,
    votes bigint,
    merged_into_title text,
    has_screenshot boolean,
    created_at timestamptz,
    updated_at timestamptz
)
language sql
stable
security definer
set search_path = public
as $$
    select r.id, r.title, r.description, r.category, r.status, r.is_public, h.name,
           coalesce(r.author_user_id = auth.uid(), false),
           (select count(*) from feature_request_votes v where v.request_id = r.id),
           (select t.title from feature_requests t where t.id = r.merged_into),
           r.screenshot_path is not null,
           r.created_at, r.updated_at
      from feature_requests r
      left join households h on h.id = r.household_id
     where auth.uid() is not null
       and ((r.author_user_id = auth.uid()) or (r.household_id is not null and is_active_member(r.household_id)))
     order by r.updated_at desc
     limit 200
$$;
revoke all on function my_feature_requests() from public, anon;
grant execute on function my_feature_requests() to authenticated;

-- What happened to a request: status changes, merges and replies. Never an
-- admin's internal note, and never which admin did it.
create or replace function feature_request_thread(p_request uuid)
returns table (id uuid, kind text, status text, body text, created_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
    select e.id, e.kind, e.status, e.body, e.created_at
      from feature_request_events e
     where e.request_id = p_request
       and e.kind <> 'note'
       and can_read_feature_request(p_request)
     order by e.created_at
$$;
revoke all on function feature_request_thread(uuid) from public, anon;
grant execute on function feature_request_thread(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 5. For platform admins
-- ---------------------------------------------------------------------
create or replace function admin_feature_requests(
    p_status text default null,
    p_search text default null,
    p_limit integer default 100
)
returns table (
    id uuid,
    title text,
    description text,
    category text,
    status text,
    is_public boolean,
    hidden boolean,
    votes bigint,
    author_email text,
    household_name text,
    merged_into uuid,
    merged_into_title text,
    screenshot_path text,
    created_at timestamptz,
    updated_at timestamptz
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
    v_q text := nullif(btrim(coalesce(p_search, '')), '');
begin
    if not is_platform_admin() then
        return;
    end if;
    return query
    select r.id, r.title, r.description, r.category, r.status, r.is_public, r.hidden,
           (select count(*) from feature_request_votes v where v.request_id = r.id),
           u.email::text, h.name, r.merged_into,
           (select t.title from feature_requests t where t.id = r.merged_into),
           r.screenshot_path, r.created_at, r.updated_at
      from feature_requests r
      left join auth.users u on u.id = r.author_user_id
      left join households h on h.id = r.household_id
     where (p_status is null
            or (p_status = 'merged' and r.merged_into is not null)
            or (p_status <> 'merged' and r.status = p_status and r.merged_into is null))
       and (v_q is null or r.title ilike '%' || v_q || '%' or r.description ilike '%' || v_q || '%'
            or r.id::text = v_q)
     order by case r.status when 'new' then 0 when 'planned' then 1 when 'in_progress' then 2 else 3 end,
              r.updated_at desc
     limit least(greatest(coalesce(p_limit, 100), 1), 200);
end;
$$;
revoke all on function admin_feature_requests(text, text, integer) from public, anon;
grant execute on function admin_feature_requests(text, text, integer) to authenticated;

create or replace function admin_feature_request_events(p_request uuid)
returns table (id uuid, kind text, status text, body text, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not is_platform_admin() then
        return;
    end if;
    return query
    select e.id, e.kind, e.status, e.body, e.created_at
      from feature_request_events e
     where e.request_id = p_request
     order by e.created_at;
end;
$$;
revoke all on function admin_feature_request_events(uuid) from public, anon;
grant execute on function admin_feature_request_events(uuid) to authenticated;

-- A new status, with an optional reply. Voters who asked are told.
create or replace function admin_feature_request_status(
    p_request uuid,
    p_status text,
    p_reply text,
    p_reason text
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_request feature_requests%rowtype;
    v_reply text := nullif(left(btrim(coalesce(p_reply, '')), 4000), '');
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if p_status not in ('new', 'planned', 'in_progress', 'shipped', 'declined') then
        raise exception 'Choose new, planned, in progress, shipped or declined.' using errcode = '22023';
    end if;
    select * into v_request from feature_requests where id = p_request;
    if not found then
        raise exception 'That request is gone.' using errcode = 'P0002';
    end if;

    perform admin_log('request.status', 'request', p_request::text, p_reason,
                      jsonb_build_object('from', v_request.status, 'to', p_status));

    update feature_requests set status = p_status, updated_at = now() where id = p_request;
    insert into feature_request_events (request_id, kind, admin_user_id, status, body)
    values (p_request, 'status', auth.uid(), p_status, v_reply);

    if p_status = v_request.status then
        return 0;
    end if;
    return notify_feature_request_voters(
        p_request,
        feature_request_status_label(p_status) || ': ' || left(v_request.title, 80),
        coalesce(v_reply, 'Veldrune Support changed the status of a request you voted for.'));
end;
$$;
revoke all on function admin_feature_request_status(uuid, text, text, text) from public, anon;
grant execute on function admin_feature_request_status(uuid, text, text, text) to authenticated;

-- A reply from "Veldrune Support" to the author and their household; an
-- internal note (p_internal) is seen by admins alone.
create or replace function admin_feature_request_reply(
    p_request uuid,
    p_body text,
    p_internal boolean,
    p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
    v_request feature_requests%rowtype;
    v_event uuid;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if length(btrim(coalesce(p_body, ''))) = 0 then
        raise exception 'Write the reply first.' using errcode = '22023';
    end if;
    select * into v_request from feature_requests where id = p_request;
    if not found then
        raise exception 'That request is gone.' using errcode = 'P0002';
    end if;

    perform admin_log(case when p_internal then 'request.note' else 'request.reply' end,
                      'request', p_request::text, p_reason, null);

    insert into feature_request_events (request_id, kind, admin_user_id, body)
    values (p_request, case when p_internal then 'note' else 'reply' end, auth.uid(), left(btrim(p_body), 4000))
    returning id into v_event;

    if not coalesce(p_internal, false) and v_request.author_person_id is not null
       and v_request.author_user_id is not null then
        insert into notifications (person_id, household_id, kind, title, body)
        values (v_request.author_person_id, null, 'feature_request',
                'About your request: ' || left(v_request.title, 60), left(btrim(p_body), 500));
    end if;
    update feature_requests set updated_at = now() where id = p_request;
    return v_event;
end;
$$;
revoke all on function admin_feature_request_reply(uuid, text, boolean, text) from public, anon;
grant execute on function admin_feature_request_reply(uuid, text, boolean, text) to authenticated;

-- Folds one request into another: votes move across (once each), the merged
-- request leaves the public board, and its voters are told where it went.
create or replace function admin_feature_request_merge(p_from uuid, p_into uuid, p_reason text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_from feature_requests%rowtype;
    v_into feature_requests%rowtype;
    v_told integer;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if p_from = p_into then
        raise exception 'Choose a different request to merge into.' using errcode = '22023';
    end if;
    select * into v_from from feature_requests where id = p_from;
    select * into v_into from feature_requests where id = p_into;
    if v_from.id is null or v_into.id is null then
        raise exception 'That request is gone.' using errcode = 'P0002';
    end if;
    if v_into.merged_into is not null then
        raise exception 'That request was itself merged. Merge into the one it went to.' using errcode = '22023';
    end if;

    perform admin_log('request.merge', 'request', p_from::text, p_reason, jsonb_build_object('into', p_into));

    insert into feature_request_votes (request_id, user_id, notify, created_at)
    select p_into, v.user_id, v.notify, v.created_at from feature_request_votes v where v.request_id = p_from
    on conflict (request_id, user_id) do nothing;

    v_told := notify_feature_request_voters(
        p_from,
        'Merged: ' || left(v_from.title, 80),
        'It is now part of "' || left(v_into.title, 100) || '", and your vote moved with it.');

    -- Requests already merged into this one follow it
    update feature_requests set merged_into = p_into, updated_at = now()
     where id = p_from or merged_into = p_from;
    insert into feature_request_events (request_id, kind, admin_user_id, body)
    values (p_from, 'merge', auth.uid(), 'Merged into "' || left(v_into.title, 100) || '".');
    update feature_requests set updated_at = now() where id = p_into;
    return v_told;
end;
$$;
revoke all on function admin_feature_request_merge(uuid, uuid, text) from public, anon;
grant execute on function admin_feature_request_merge(uuid, uuid, text) to authenticated;

-- Keeps a public title off the board (or puts it back), say if it names someone.
create or replace function admin_feature_request_hide(p_request uuid, p_hidden boolean, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    if not exists (select 1 from feature_requests where id = p_request) then
        raise exception 'That request is gone.' using errcode = 'P0002';
    end if;
    perform admin_log(case when p_hidden then 'request.hide' else 'request.show' end,
                      'request', p_request::text, p_reason, null);
    update feature_requests set hidden = coalesce(p_hidden, true), updated_at = now() where id = p_request;
end;
$$;
revoke all on function admin_feature_request_hide(uuid, boolean, text) from public, anon;
grant execute on function admin_feature_request_hide(uuid, boolean, text) to authenticated;

-- Screenshots older than 90 days. The database can't remove a stored file, so
-- the admin page removes these through Storage and then clears them here.
create or replace function admin_expired_request_screenshots()
returns table (id uuid, screenshot_path text)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
    if not is_platform_admin() then
        return;
    end if;
    return query
    select r.id, r.screenshot_path
      from feature_requests r
     where r.screenshot_path is not null
       and r.created_at < now() - interval '90 days'
     order by r.created_at
     limit 500;
end;
$$;
revoke all on function admin_expired_request_screenshots() from public, anon;
grant execute on function admin_expired_request_screenshots() to authenticated;

create or replace function admin_clear_request_screenshots(p_requests uuid[], p_reason text)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
    v_count integer;
begin
    if not is_platform_admin() then
        raise exception 'Only a platform admin can do that.' using errcode = '42501';
    end if;
    perform admin_log('request.screenshots.clear', 'request', coalesce(array_length(p_requests, 1), 0)::text,
                      p_reason, null);
    update feature_requests set screenshot_path = null where id = any (coalesce(p_requests, '{}'));
    get diagnostics v_count = row_count;
    return v_count;
end;
$$;
revoke all on function admin_clear_request_screenshots(uuid[], text) from public, anon;
grant execute on function admin_clear_request_screenshots(uuid[], text) to authenticated;

-- ---------- Check queries (run after applying) ----------
-- select relrowsecurity from pg_class where relname in ('feature_requests', 'feature_request_votes', 'feature_request_events');  -- all true
-- select public, file_size_limit from storage.buckets where id = 'request-screenshots';    -- false, 2097152
-- select has_function_privilege('anon', 'public_feature_requests(text, text, integer, integer)', 'execute');  -- false
-- select has_function_privilege('authenticated', 'notify_feature_request_voters(uuid, text, text)', 'execute');  -- false
