-- The Tunglist: persistent run submissions and moderator review.
-- Apply once in the Supabase SQL Editor if the migration was not applied through the connected project.

create table if not exists public.run_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  level_id text not null check (length(level_id) between 1 and 100),
  level_name text not null check (length(btrim(level_name)) between 1 and 100),
  video_url text not null check (length(video_url) <= 2048 and left(lower(video_url), 8) = 'https://'),
  notes text check (notes is null or length(notes) <= 500),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  review_note text check (review_note is null or length(review_note) <= 500),
  reviewed_by uuid references public.profiles(id) on delete restrict,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint run_submissions_review_state_check check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null and review_note is null)
    or (status = 'accepted' and reviewed_by is not null and reviewed_at is not null)
    or (status = 'rejected' and reviewed_by is not null and reviewed_at is not null and nullif(btrim(review_note), '') is not null)
  )
);

create index if not exists run_submissions_user_created_idx on public.run_submissions (user_id, created_at desc);
create index if not exists run_submissions_status_created_idx on public.run_submissions (status, created_at desc);
alter table public.run_submissions enable row level security;
revoke all on table public.run_submissions from public, anon, authenticated;
grant select on table public.run_submissions to authenticated;
grant insert (level_id, level_name, video_url, notes) on public.run_submissions to authenticated;
grant update (status, review_note) on public.run_submissions to authenticated;

drop policy if exists "Players and moderators can read run submissions" on public.run_submissions;
create policy "Players and moderators can read run submissions" on public.run_submissions for select to authenticated using (
  not private.current_user_is_banned() and (
    user_id = (select auth.uid()) or exists (
      select 1 from public.profiles reviewer where reviewer.id = (select auth.uid()) and reviewer.role in ('admin', 'moderator')
    )
  )
);

drop policy if exists "Players can submit their own runs" on public.run_submissions;
create policy "Players can submit their own runs" on public.run_submissions for insert to authenticated with check (
  user_id = (select auth.uid()) and not private.current_user_is_banned()
  and not exists (
    select 1 from public.player_sanctions restriction
    where restriction.user_id = (select auth.uid())
      and (restriction.sanction_type = 'ban' or (restriction.sanction_type = 'timeout' and restriction.expires_at > now()))
  )
  and status = 'pending' and reviewed_by is null and reviewed_at is null and review_note is null
);

drop policy if exists "Moderators can decide pending submissions" on public.run_submissions;
create policy "Moderators can decide pending submissions" on public.run_submissions for update to authenticated
using (status in ('pending', 'accepted') and not private.current_user_is_banned() and exists (
  select 1 from public.profiles reviewer where reviewer.id = (select auth.uid()) and reviewer.role in ('admin', 'moderator')
))
with check (status in ('accepted', 'rejected') and reviewed_by = (select auth.uid()) and reviewed_at is not null and not private.current_user_is_banned() and exists (
  select 1 from public.profiles reviewer where reviewer.id = (select auth.uid()) and reviewer.role in ('admin', 'moderator')
));

create or replace function private.stamp_run_submission_review()
returns trigger language plpgsql set search_path = '' as $$
begin
  if old.status is distinct from new.status and old.status in ('pending', 'accepted') and new.status in ('accepted', 'rejected') then
    new.reviewed_by := auth.uid();
    new.reviewed_at := transaction_timestamp();
  end if;
  return new;
end;
$$;
revoke all on function private.stamp_run_submission_review() from public, anon, authenticated;
drop trigger if exists stamp_run_submission_review_trigger on public.run_submissions;
create trigger stamp_run_submission_review_trigger before update of status on public.run_submissions
for each row when (old.status is distinct from new.status) execute function private.stamp_run_submission_review();
comment on table public.run_submissions is 'Player run proofs submitted for Tunglist moderator review. Access is enforced by RLS.';


-- Public profile history is mirrored into a separate table containing only
-- display fields. Private notes and moderation metadata remain on run_submissions.
-- Apply supabase/public-player-runs.sql after this base schema.
