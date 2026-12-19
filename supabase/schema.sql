-- The Tunglist: initial account and profile schema
-- Run this in Supabase Dashboard -> SQL Editor.
-- This creates account profiles only. Level and run-submission tables are a later milestone.

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique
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

-- Remove broad default access, then grant only the operations the app needs.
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

-- Create a profile automatically whenever Supabase Auth creates an account.
create or replace function public.handle_new_user()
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
  values (new.id, new_username, new_display_name, 'player')
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke all on function public.handle_new_user() from public, anon, authenticated;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Keep the role field immutable through normal profile updates.
create or replace function public.protect_profile_role()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- Normal signed-in users cannot alter roles. SQL Editor / trusted
  -- administrative operations have no end-user auth.uid() and can promote staff.
  if auth.uid() is not null and new.role is distinct from old.role then
    raise exception 'Profile roles can only be changed by a database administrator.'
      using errcode = '42501';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists protect_profile_role_trigger on public.profiles;
create trigger protect_profile_role_trigger
  before update on public.profiles
  for each row execute procedure public.protect_profile_role();

-- Assign the first admin manually after creating that account:
-- update public.profiles set role = 'admin' where username = 'your_username';
-- Run that statement in the Supabase SQL Editor as the project owner.
