-- The Tunglist: safe public player run history mirror.
-- This table contains no player notes or moderator review metadata.

create table if not exists public.public_player_runs (
  submission_id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  level_name text not null,
  video_url text not null,
  status text not null check (status in ('pending', 'accepted')),
  created_at timestamptz not null
);

alter table public.public_player_runs enable row level security;
revoke all on table public.public_player_runs from public, anon, authenticated;
grant select on table public.public_player_runs to anon, authenticated;

drop policy if exists "Public can read player run history" on public.public_player_runs;
create policy "Public can read player run history"
  on public.public_player_runs for select to anon, authenticated
  using (true);

create or replace function private.sync_public_player_run()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    delete from public.public_player_runs where submission_id = old.id;
    return old;
  end if;

  if new.status in ('pending', 'accepted') then
    insert into public.public_player_runs (submission_id, user_id, level_name, video_url, status, created_at)
    values (new.id, new.user_id, new.level_name, new.video_url, new.status, new.created_at)
    on conflict (submission_id) do update
      set user_id = excluded.user_id,
          level_name = excluded.level_name,
          video_url = excluded.video_url,
          status = excluded.status,
          created_at = excluded.created_at;
  else
    delete from public.public_player_runs where submission_id = new.id;
  end if;

  return new;
end;
$$;

revoke all on function private.sync_public_player_run() from public, anon, authenticated;

drop trigger if exists sync_public_player_run_trigger on public.run_submissions;
create trigger sync_public_player_run_trigger
  after insert or update of user_id, level_name, video_url, status, created_at or delete
  on public.run_submissions
  for each row execute function private.sync_public_player_run();

insert into public.public_player_runs (submission_id, user_id, level_name, video_url, status, created_at)
select id, user_id, level_name, video_url, status, created_at
from public.run_submissions
where status in ('pending', 'accepted')
on conflict (submission_id) do update
  set user_id = excluded.user_id,
      level_name = excluded.level_name,
      video_url = excluded.video_url,
      status = excluded.status,
      created_at = excluded.created_at;

comment on table public.public_player_runs is
  'Public-safe mirror of pending and accepted runs; contains no private notes or review metadata.';
