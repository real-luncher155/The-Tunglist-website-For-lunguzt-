-- Tunglist dynamic leaderboard points.
-- Keep ranks unique while the list grows or shrinks.
-- Formula: #1 = 1,000; last listed level = 100; ranks are evenly spaced
-- across the current list size (integer-rounded). Supports up to 901 levels.

create or replace function private.sync_level_points_from_position()
returns trigger
language plpgsql
set search_path to ''
as $function$
declare
  total_levels integer;
  calculated_points integer;
begin
  select count(*)::integer into total_levels from public.list_levels;
  if tg_op = 'INSERT' then total_levels := total_levels + 1; end if;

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
$function$;

revoke all on function private.sync_level_points_from_position() from public, anon, authenticated;
drop trigger if exists sync_level_points_from_position on public.list_levels;
create trigger sync_level_points_from_position
before insert or update of position on public.list_levels
for each row execute function private.sync_level_points_from_position();

create or replace function private.recalculate_list_points_after_rank_change()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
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
$function$;

revoke all on function private.recalculate_list_points_after_rank_change() from public, anon, authenticated;
drop trigger if exists recalculate_list_points_after_rank_change on public.list_levels;
create trigger recalculate_list_points_after_rank_change
after insert or delete or update of position on public.list_levels
for each statement execute function private.recalculate_list_points_after_rank_change();

update public.list_levels set position = position;

comment on column public.list_levels.points is
  'Dynamic rank points: 1,000 for the top level, 100 for the bottom level, evenly spaced across the current list size.';
