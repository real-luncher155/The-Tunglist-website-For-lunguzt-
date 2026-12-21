-- The Tunglist: moderation tools and account restrictions.
-- Apply after schema.sql, run-submissions.sql, shared-leaderboard.sql,
-- player-stats.sql and public-player-runs.sql.

-- Staff-assigned public names can be locked to prevent an immediate revert.
alter table public.profiles
  add column if not exists name_locked boolean not null default false;

-- One active ban or timeout per player. History of run decisions remains in
-- run_submissions; this table stores the current account restriction only.
create table if not exists public.player_sanctions (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  sanction_type text not null check (sanction_type in ('ban', 'timeout')),
  reason text not null check (length(btrim(reason)) between 1 and 500),
  expires_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint player_sanctions_expiry_check check (
    (sanction_type = 'ban' and expires_at is null)
    or (sanction_type = 'timeout' and expires_at is not null)
  )
);

alter table public.player_sanctions enable row level security;
revoke all on table public.player_sanctions from public, anon, authenticated;
grant select on table public.player_sanctions to authenticated;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

create or replace function private.current_user_is_banned()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.player_sanctions restriction
    where restriction.user_id = (select auth.uid())
      and restriction.sanction_type = 'ban'
  );
$$;

revoke all on function private.current_user_is_banned() from public, anon, authenticated;
grant execute on function private.current_user_is_banned() to authenticated;

drop policy if exists "Players and staff can read player sanctions" on public.player_sanctions;
create policy "Players and staff can read player sanctions"
  on public.player_sanctions
  for select
  to authenticated
  using (
    user_id = (select auth.uid())
    or (
      not private.current_user_is_banned()
      and exists (
        select 1 from public.profiles actor
        where actor.id = (select auth.uid())
          and actor.role in ('admin', 'moderator')
      )
    )
  );

-- Keep the existing owner-only profile editing, but prevent a banned account
-- from changing any editable profile field.
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles
  for update
  to authenticated
  using (
    id = (select auth.uid())
    and not private.current_user_is_banned()
  )
  with check (
    id = (select auth.uid())
    and not private.current_user_is_banned()
  );

-- Extend the existing guard: users cannot change staff-managed names after
-- a moderator/admin has locked them. Service-role Edge Function changes are
-- performed without an end-user auth.uid(), so staff can still update names.
create or replace function private.protect_profile_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null
    and new.role is distinct from old.role
    and current_user <> 'postgres'
  then
    raise exception 'Profile roles can only be changed through the protected administrator action.'
      using errcode = '42501';
  end if;

  if auth.uid() is not null
    and current_user <> 'postgres'
    and old.name_locked
    and (
      new.username is distinct from old.username
      or new.display_name is distinct from old.display_name
    )
  then
    raise exception 'Your public name was set by Tunglist staff and cannot be changed.'
      using errcode = '42501';
  end if;

  new.updated_at := now();
  return new;
end;
$$;
revoke all on function private.protect_profile_role() from public, anon, authenticated;

-- Ban checks apply to private submission reads and moderation actions. Timeouts
-- block new run submissions but do not prevent normal browsing.
drop policy if exists "Players and moderators can read run submissions" on public.run_submissions;
create policy "Players and moderators can read run submissions"
  on public.run_submissions
  for select
  to authenticated
  using (
    not private.current_user_is_banned()
    and (
      user_id = (select auth.uid())
      or exists (
        select 1 from public.profiles reviewer
        where reviewer.id = (select auth.uid())
          and reviewer.role in ('admin', 'moderator')
      )
    )
  );

drop policy if exists "Players can submit their own runs" on public.run_submissions;
create policy "Players can submit their own runs"
  on public.run_submissions
  for insert
  to authenticated
  with check (
    user_id = (select auth.uid())
    and not private.current_user_is_banned()
    and not exists (
      select 1 from public.player_sanctions restriction
      where restriction.user_id = (select auth.uid())
        and (
          restriction.sanction_type = 'ban'
          or (restriction.sanction_type = 'timeout' and restriction.expires_at > now())
        )
    )
    and status = 'pending'
    and reviewed_by is null
    and reviewed_at is null
    and review_note is null
  );

-- Pending runs can be accepted/rejected. Previously accepted runs can also be
-- rejected later if cheating or other invalid evidence is discovered. Rejected
-- runs cannot be reopened from the client.
drop policy if exists "Moderators can decide pending submissions" on public.run_submissions;
create policy "Moderators can decide pending submissions"
  on public.run_submissions
  for update
  to authenticated
  using (
    status in ('pending', 'accepted')
    and not private.current_user_is_banned()
    and exists (
      select 1 from public.profiles reviewer
      where reviewer.id = (select auth.uid())
        and reviewer.role in ('admin', 'moderator')
    )
  )
  with check (
    status in ('accepted', 'rejected')
    and reviewed_by = (select auth.uid())
    and reviewed_at is not null
    and not private.current_user_is_banned()
    and exists (
      select 1 from public.profiles reviewer
      where reviewer.id = (select auth.uid())
        and reviewer.role in ('admin', 'moderator')
    )
  );

-- Refresh the reviewer identity/time for both first decisions and later
-- reversals from accepted to rejected.
create or replace function private.stamp_run_submission_review()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status is distinct from new.status
    and old.status in ('pending', 'accepted')
    and new.status in ('accepted', 'rejected')
  then
    new.reviewed_by := auth.uid();
    new.reviewed_at := transaction_timestamp();
  end if;
  return new;
end;
$$;
revoke all on function private.stamp_run_submission_review() from public, anon, authenticated;

drop trigger if exists stamp_run_submission_review_trigger on public.run_submissions;
create trigger stamp_run_submission_review_trigger
  before update of status on public.run_submissions
  for each row
  when (old.status is distinct from new.status)
  execute function private.stamp_run_submission_review();

-- Prevent banned staff accounts from editing the shared list through direct
-- table access or the existing SECURITY INVOKER level-management RPCs.
drop policy if exists "Staff can insert leaderboard levels" on public.list_levels;
create policy "Staff can insert leaderboard levels"
  on public.list_levels
  for insert
  to authenticated
  with check (
    created_by = (select auth.uid())
    and not private.current_user_is_banned()
    and exists (
      select 1 from public.profiles actor
      where actor.id = (select auth.uid())
        and actor.role in ('admin', 'moderator')
    )
  );

drop policy if exists "Staff can reorder leaderboard levels" on public.list_levels;
create policy "Staff can reorder leaderboard levels"
  on public.list_levels
  for update
  to authenticated
  using (
    not private.current_user_is_banned()
    and exists (
      select 1 from public.profiles actor
      where actor.id = (select auth.uid())
        and actor.role in ('admin', 'moderator')
    )
  )
  with check (
    not private.current_user_is_banned()
    and exists (
      select 1 from public.profiles actor
      where actor.id = (select auth.uid())
        and actor.role in ('admin', 'moderator')
    )
  );

drop policy if exists "Staff can delete leaderboard levels" on public.list_levels;
create policy "Staff can delete leaderboard levels"
  on public.list_levels
  for delete
  to authenticated
  using (
    not private.current_user_is_banned()
    and exists (
      select 1 from public.profiles actor
      where actor.id = (select auth.uid())
        and actor.role in ('admin', 'moderator')
    )
  );

comment on table public.player_sanctions is
  'Current site ban or temporary run-submission timeout for a player; managed only by the protected manage-player Edge Function.';


-- Banned admins are blocked inside the role-management RPC.
-- Keep the role-change implementation private and SECURITY DEFINER. The public
-- RPC remains an invoker wrapper, while the private function enforces the caller.
create or replace function private.admin_set_profile_role(target_user_id uuid, new_role text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  admin_total integer;
begin
  if (select auth.uid()) is null then
    raise exception 'You must be signed in to manage staff.'
      using errcode = '42501';
  end if;

  if private.current_user_is_banned() then
    raise exception 'A banned account cannot manage staff roles.'
      using errcode = '42501';
  end if;

  if target_user_id is null then
    raise exception 'Choose a valid player account.'
      using errcode = '22023';
  end if;

  if new_role is null or new_role not in ('player', 'helper', 'moderator', 'admin') then
    raise exception 'Choose a valid Tunglist role.'
      using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.profiles as actor
    where actor.id = (select auth.uid()) and actor.role = 'admin'
  ) then
    raise exception 'Only Tunglist administrators can manage staff roles.'
      using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtext('tunglist_admin_role_management'));

  select count(*) into admin_total
  from public.profiles where role = 'admin';

  if new_role <> 'admin'
    and exists (
      select 1 from public.profiles as target_profile
      where target_profile.id = target_user_id and target_profile.role = 'admin'
    )
    and admin_total <= 1
  then
    raise exception 'The last administrator cannot be demoted.'
      using errcode = '23514';
  end if;

  update public.profiles as target_profile
  set role = new_role
  where target_profile.id = target_user_id;

  if not found then
    raise exception 'That player account could not be found.'
      using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function private.admin_set_profile_role(uuid, text) from public, anon, authenticated;
grant execute on function private.admin_set_profile_role(uuid, text) to authenticated;

create or replace function public.admin_set_profile_role(target_user_id uuid, new_role text)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.admin_set_profile_role(target_user_id, new_role);
$$;

revoke all on function public.admin_set_profile_role(uuid, text) from public, anon;
grant execute on function public.admin_set_profile_role(uuid, text) to authenticated;


-- Dedicated staff rename RPC. It avoids sending profile edits through
-- the Auth-admin Edge Function and keeps all permission checks in Postgres.
create or replace function private.admin_rename_profile(
  p_target_user_id uuid,
  p_new_username text,
  p_new_display_name text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_role text;
  target_role text;
  existing_username text;
  existing_display_name text;
  clean_username text;
  clean_display_name text;
begin
  if (select auth.uid()) is null then
    raise exception 'You must be signed in to rename players.'
      using errcode = '42501';
  end if;

  if private.current_user_is_banned() then
    raise exception 'A banned account cannot manage player profiles.'
      using errcode = '42501';
  end if;

  select role into actor_role
  from public.profiles
  where id = (select auth.uid());

  if actor_role is null or actor_role not in ('admin', 'moderator') then
    raise exception 'Only moderators and administrators can rename players.'
      using errcode = '42501';
  end if;

  if p_target_user_id is null then
    raise exception 'Choose a valid player account.'
      using errcode = '22023';
  end if;

  clean_username := lower(btrim(coalesce(p_new_username, '')));
  clean_display_name := btrim(coalesce(p_new_display_name, ''));

  if clean_username !~ '^[a-z0-9_]{3,24}$' then
    raise exception 'Username must be 3–24 characters: letters, numbers or underscores.'
      using errcode = '22023';
  end if;

  if length(clean_display_name) > 40 then
    raise exception 'Display names can be up to 40 characters.'
      using errcode = '22023';
  end if;

  select role, username, display_name
  into target_role, existing_username, existing_display_name
  from public.profiles
  where id = p_target_user_id;

  if target_role is null then
    raise exception 'That player account could not be found.'
      using errcode = 'P0002';
  end if;

  if actor_role <> 'admin' and target_role in ('admin', 'moderator') then
    raise exception 'Only administrators can rename moderators or administrators.'
      using errcode = '42501';
  end if;

  -- Enforce one-field-at-a-time changes at the database boundary.
  if clean_username is distinct from existing_username
    and clean_display_name is distinct from existing_display_name
  then
    raise exception 'Change the display name and username separately.'
      using errcode = '22023';
  elsif clean_username is distinct from existing_username then
    update public.profiles
    set username = clean_username,
        name_locked = true
    where id = p_target_user_id;
  elsif clean_display_name is distinct from existing_display_name then
    update public.profiles
    set display_name = clean_display_name,
        name_locked = true
    where id = p_target_user_id;
  else
    raise exception 'No name changes were provided.'
      using errcode = '22023';
  end if;
end;
$$;

revoke all on function private.admin_rename_profile(uuid, text, text) from public, anon, authenticated;
grant execute on function private.admin_rename_profile(uuid, text, text) to authenticated;

create or replace function public.admin_rename_profile(
  p_target_user_id uuid,
  p_new_username text,
  p_new_display_name text
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.admin_rename_profile(p_target_user_id, p_new_username, p_new_display_name);
$$;

revoke all on function public.admin_rename_profile(uuid, text, text) from public, anon;
grant execute on function public.admin_rename_profile(uuid, text, text) to authenticated;
