-- The Tunglist: manual level movement and player profile customization.
-- Positions remain authoritative: every level's points are derived from its current rank.

alter table public.profiles
  add column if not exists avatar_emoji text not null default '🎮',
  add column if not exists avatar_color text not null default '#a78bfa';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_avatar_emoji_check'
  ) then
    alter table public.profiles
      add constraint profiles_avatar_emoji_check
      check (avatar_emoji in ('🎮', '👾', '⚡', '🔥', '💎', '🌙', '🐉', '🌸'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.profiles'::regclass
      and conname = 'profiles_avatar_color_check'
  ) then
    alter table public.profiles
      add constraint profiles_avatar_color_check
      check (avatar_color in ('#a78bfa', '#d7ff54', '#62d9f5', '#ff75ed', '#77e6b2', '#f5a65b'));
  end if;
end;
$$;

-- Users may edit only their own avatar choices; the existing profile RLS policy
-- still enforces ownership, while the CHECK constraints restrict valid choices.
grant update (avatar_emoji, avatar_color) on table public.profiles to authenticated;

-- Keep points synchronized even if a moderator changes a level's position
-- directly in the database rather than using the website's move controls.
create or replace function private.sync_level_points_from_position()
returns trigger
language plpgsql
set search_path = ''
as $
declare
  total_levels integer;
  calculated_points integer;
begin
  select count(*)::integer into total_levels from public.list_levels;
  if tg_op = 'INSERT' then
    total_levels := total_levels + 1;
  end if;

  if total_levels > 901 then
    raise exception 'The Tunglist supports at most 901 levels while keeping every point value unique.'
      using errcode = '22023';
  end if;

  if total_levels <= 1 then
    calculated_points := 1000;
  else
    calculated_points := 1000 - round(((new.position - 1) * 900.0) / (total_levels - 1))::integer;
  end if;

  new.points := greatest(0, calculated_points);
  return new;
end;
$;

revoke all on function private.sync_level_points_from_position() from public, anon, authenticated;

drop trigger if exists sync_level_points_from_position on public.list_levels;
create trigger sync_level_points_from_position
before insert or update of position on public.list_levels
for each row execute function private.sync_level_points_from_position();

-- Recalculate every rank after a complete add, move or delete statement.
create or replace function private.recalculate_list_points_after_rank_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $
declare
  total_levels integer;
begin
  select count(*)::integer into total_levels from public.list_levels;

  if total_levels > 901 then
    raise exception 'The Tunglist supports at most 901 levels while keeping every point value unique.'
      using errcode = '22023';
  end if;

  if total_levels <= 1 then
    update public.list_levels set points = 1000 where points is distinct from 1000;
  else
    update public.list_levels as level
    set points = 1000 - round(((level.position - 1) * 900.0) / (total_levels - 1))::integer
    where level.points is distinct from
      (1000 - round(((level.position - 1) * 900.0) / (total_levels - 1))::integer);
  end if;

  return null;
end;
$;

revoke all on function private.recalculate_list_points_after_rank_change() from public, anon, authenticated;
drop trigger if exists recalculate_list_points_after_rank_change on public.list_levels;
create trigger recalculate_list_points_after_rank_change
after insert or delete or update of position on public.list_levels
for each statement execute function private.recalculate_list_points_after_rank_change();

-- Backfill rank points for any already-present levels.
update public.list_levels set position = position;

-- A position change also refreshes totals for players who completed that level.
drop trigger if exists refresh_points_after_level_change on public.list_levels;
create trigger refresh_points_after_level_change
after update of position, points or delete
on public.list_levels
for each row execute function private.refresh_points_after_level_change();

create or replace function public.move_list_level(
  p_level_id uuid,
  p_position integer
)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  current_position integer;
  level_count integer;
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.profiles as actor
    where actor.id = (select auth.uid())
      and actor.role in ('admin', 'moderator')
  ) then
    raise exception 'Only moderators and administrators can reorder list levels.'
      using errcode = '42501';
  end if;

  if p_level_id is null or p_position is null then
    raise exception 'Choose a level and a valid destination position.'
      using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('tunglist_level_order'));

  select position into current_position
  from public.list_levels
  where id = p_level_id;

  if current_position is null then
    raise exception 'That level could not be found.'
      using errcode = 'P0002';
  end if;

  select count(*) into level_count from public.list_levels;
  if p_position < 1 or p_position > level_count then
    raise exception 'Choose a position between 1 and %.', level_count
      using errcode = '22023';
  end if;

  if p_position = current_position then
    return;
  end if;

  if p_position < current_position then
    -- The moved level goes up; intervening levels shift down by one.
    update public.list_levels
    set position = position + 1
    where position >= p_position
      and position < current_position;
  else
    -- The moved level goes down; intervening levels shift up by one.
    update public.list_levels
    set position = position - 1
    where position > current_position
      and position <= p_position;
  end if;

  update public.list_levels
  set position = p_position
  where id = p_level_id;
end;
$$;

revoke all on function public.move_list_level(uuid, integer) from public, anon;
grant execute on function public.move_list_level(uuid, integer) to authenticated;

comment on function public.move_list_level(uuid, integer) is
  'Moves a listed level to a new rank, shifts intervening levels, and recalculates rank-based points.';
comment on column public.profiles.avatar_emoji is
  'Player-selected avatar from the approved Tunglist emoji set.';
comment on column public.profiles.avatar_color is
  'Player-selected accent color from the approved Tunglist palette.';
