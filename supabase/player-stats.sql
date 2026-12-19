-- The Tunglist: competitive player statistics.
-- Run after the account, run-submission and shared-leaderboard SQL.
alter table public.profiles
  add column if not exists total_points bigint not null default 0,
  add column if not exists completed_levels integer not null default 0;

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.refresh_player_points(p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles as profile
  set total_points = totals.total_points,
      completed_levels = totals.completed_levels
  from (
    select coalesce(sum(completion.points), 0)::bigint as total_points,
           count(*)::integer as completed_levels
    from (
      select distinct submission.level_id, level.points
      from public.run_submissions submission
      join public.list_levels level on level.id::text = submission.level_id
      where submission.user_id = p_user_id
        and submission.status = 'accepted'
    ) completion
  ) totals
  where profile.id = p_user_id;
end;
$$;
revoke all on function private.refresh_player_points(uuid) from public, anon, authenticated;

create or replace function private.refresh_points_after_run_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    perform private.refresh_player_points(old.user_id);
    return old;
  end if;
  if tg_op = 'UPDATE' and old.user_id is distinct from new.user_id then
    perform private.refresh_player_points(old.user_id);
  end if;
  perform private.refresh_player_points(new.user_id);
  return new;
end;
$$;
revoke all on function private.refresh_points_after_run_change() from public, anon, authenticated;

drop trigger if exists refresh_points_after_run_change on public.run_submissions;
create trigger refresh_points_after_run_change
after insert or update of status, user_id, level_id or delete
on public.run_submissions
for each row execute function private.refresh_points_after_run_change();

create or replace function private.refresh_points_after_level_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  affected_level_id uuid;
  affected_user_id uuid;
begin
  if tg_op = 'DELETE' then affected_level_id := old.id;
  else affected_level_id := new.id;
  end if;

  for affected_user_id in
    select distinct submission.user_id
    from public.run_submissions submission
    where submission.level_id = affected_level_id::text
      and submission.status = 'accepted'
  loop
    perform private.refresh_player_points(affected_user_id);
  end loop;

  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function private.refresh_points_after_level_change() from public, anon, authenticated;

drop trigger if exists refresh_points_after_level_change on public.list_levels;
create trigger refresh_points_after_level_change
after update of points or delete
on public.list_levels
for each row execute function private.refresh_points_after_level_change();

do $$
declare profile_row record;
begin
  for profile_row in select id from public.profiles loop
    perform private.refresh_player_points(profile_row.id);
  end loop;
end;
$$;

comment on column public.profiles.total_points is
  'Database-calculated points from distinct accepted runs on currently listed levels.';
comment on column public.profiles.completed_levels is
  'Database-calculated count of distinct currently listed levels with an accepted run.';
