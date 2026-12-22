-- The Tunglist: level details, showcases, and public accepted victors.
-- Apply after public-player-runs.sql and player-moderation.sql.

alter table public.list_levels
  add column if not exists showcase_url text;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.list_levels'::regclass
      and conname = 'list_levels_showcase_url_check'
  ) then
    alter table public.list_levels
      add constraint list_levels_showcase_url_check
      check (
        showcase_url is null
        or (
          length(showcase_url) <= 500
          and showcase_url ~* '^https://[^[:space:]]+$'
        )
      );
  end if;
end;
$$;

-- Keep the public run-history mirror tied to the exact level UUID, not just
-- its name (two levels may share a name).
alter table public.public_player_runs
  add column if not exists level_id text;

update public.public_player_runs public_run
set level_id = submission.level_id
from public.run_submissions submission
where public_run.submission_id = submission.id
  and public_run.level_id is distinct from submission.level_id;

create index if not exists public_player_runs_level_victors_idx
  on public.public_player_runs (level_id, created_at desc)
  where status = 'accepted';

-- Keep the public mirror updated whenever a submission changes status,
-- proof URL, player, or level.
create or replace function private.sync_public_player_run()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.public_player_runs
    where submission_id = old.id;
    return old;
  end if;

  if new.status in ('pending', 'accepted') then
    insert into public.public_player_runs (
      submission_id,
      user_id,
      level_id,
      level_name,
      video_url,
      status,
      created_at
    )
    values (
      new.id,
      new.user_id,
      new.level_id,
      new.level_name,
      new.video_url,
      new.status,
      new.created_at
    )
    on conflict (submission_id) do update
      set user_id = excluded.user_id,
          level_id = excluded.level_id,
          level_name = excluded.level_name,
          video_url = excluded.video_url,
          status = excluded.status,
          created_at = excluded.created_at;
  else
    delete from public.public_player_runs
    where submission_id = new.id;
  end if;

  return new;
end;
$$;

revoke all on function private.sync_public_player_run() from public, anon, authenticated;

-- Staff can set or clear a showcase, but the operation is isolated from the
-- general level reorder/update permissions.
create or replace function private.set_list_level_showcase(
  p_level_id uuid,
  p_showcase_url text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_role text;
  clean_url text;
begin
  if (select auth.uid()) is null then
    raise exception 'You must be signed in to edit a level showcase.'
      using errcode = '42501';
  end if;

  if private.current_user_is_banned() then
    raise exception 'A banned account cannot manage level details.'
      using errcode = '42501';
  end if;

  select role
  into actor_role
  from public.profiles
  where id = (select auth.uid());

  if actor_role is null or actor_role not in ('admin', 'moderator') then
    raise exception 'Only moderators and administrators can edit level showcases.'
      using errcode = '42501';
  end if;

  if p_level_id is null then
    raise exception 'Choose a valid level.'
      using errcode = '22023';
  end if;

  clean_url := nullif(btrim(coalesce(p_showcase_url, '')), '');

  if clean_url is not null and (
    length(clean_url) > 500
    or clean_url !~* '^https://[^[:space:]]+$'
  ) then
    raise exception 'Showcase links must be valid HTTPS URLs up to 500 characters.'
      using errcode = '22023';
  end if;

  update public.list_levels
  set showcase_url = clean_url
  where id = p_level_id;

  if not found then
    raise exception 'That leaderboard level could not be found.'
      using errcode = 'P0002';
  end if;
end;
$$;

revoke all on function private.set_list_level_showcase(uuid, text) from public, anon, authenticated;
grant execute on function private.set_list_level_showcase(uuid, text) to authenticated;

-- Exposed invoker wrapper; all authorization and URL validation stay in the
-- non-exposed private function above.
create or replace function public.set_list_level_showcase(
  p_level_id uuid,
  p_showcase_url text
)
returns void
language sql
security invoker
set search_path = ''
as $$
  select private.set_list_level_showcase(p_level_id, p_showcase_url);
$$;

revoke all on function public.set_list_level_showcase(uuid, text) from public, anon;
grant execute on function public.set_list_level_showcase(uuid, text) to authenticated;

notify pgrst, 'reload schema';
