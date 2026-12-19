-- The Tunglist: initial account and profile schema.
-- This migration creates public player profiles with database-enforced roles.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null
    check (username = lower(username))
    check (username ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null default '',
  role text not null default 'player'
    check (role in ('player', 'helper', 'moderator', 'admin')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists profiles_username_lower_unique
  on public.profiles (lower(username));

alter table public.profiles enable row level security;

-- API access is deliberately granted explicitly because automatic API grants
-- for newly created tables were turned off in this project's setup.
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to anon, authenticated;
grant update (username, display_name) on table public.profiles to authenticated;

drop policy if exists "Profiles are publicly readable" on public.profiles;
create policy "Profiles are publicly readable"
  on public.profiles
  for select
  to anon, authenticated
  using (true);

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles
  for update
  to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- The profile creation trigger runs with its owner's privileges, but the
-- trigger function lives outside the exposed public schema and isn't executable
-- as a normal API function by anon/authenticated users.
create or replace function private.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_username text;
  new_display_name text;
begin
  new_username := lower(coalesce(new.raw_user_meta_data ->> 'username', ''));

  if new_username !~ '^[a-z0-9_]{3,24}$' then
    new_username := 'player_' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;

  new_display_name := left(
    coalesce(nullif(new.raw_user_meta_data ->> 'display_name', ''), new_username),
    40
  );

  insert into public.profiles (id, username, display_name, role)
  values (new.id, new_username, new_display_name, 'player');

  return new;
end;
$$;

revoke all on function private.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure private.handle_new_user();

-- Protect the role column in addition to the column-level UPDATE grant.
-- The Supabase project owner can still promote staff from the SQL Editor,
-- where there is no end-user auth.uid() context.
create or replace function private.protect_profile_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if auth.uid() is not null and new.role is distinct from old.role then
    raise exception 'Profile roles can only be changed by a database administrator.'
      using errcode = '42501';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

revoke all on function private.protect_profile_role() from public, anon, authenticated;

drop trigger if exists protect_profile_role_trigger on public.profiles;
create trigger protect_profile_role_trigger
  before update on public.profiles
  for each row execute procedure private.protect_profile_role();

-- After creating your first user, promote your account from the SQL Editor:
-- update public.profiles set role = 'admin' where username = 'your_username';
