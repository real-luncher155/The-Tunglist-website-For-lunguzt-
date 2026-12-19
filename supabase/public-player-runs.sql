-- The Tunglist: expose safe public player run history.
-- Pending and accepted submissions are visible on public player profiles.
-- Rejected submissions remain hidden. Anonymous visitors cannot read player
-- notes or moderator review metadata.

grant select (user_id, level_name, video_url, status, created_at)
  on table public.run_submissions to anon;

drop policy if exists "Public can read pending and accepted runs" on public.run_submissions;
create policy "Public can read pending and accepted runs"
  on public.run_submissions
  for select
  to anon, authenticated
  using (status in ('pending', 'accepted'));

comment on policy "Public can read pending and accepted runs" on public.run_submissions
  is 'Allows public profile history to show pending and accepted submissions only.';
