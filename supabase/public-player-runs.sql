-- The Tunglist: expose safe public player run history through a narrow view.
-- The source run_submissions table keeps its existing owner/moderator RLS rules.
-- Public visitors cannot query player notes or moderator review metadata.

create or replace view public.public_player_runs as
select user_id, level_name, video_url, status, created_at
from public.run_submissions
where status in ('pending', 'accepted');

revoke all on table public.public_player_runs from public, anon, authenticated;
grant select on table public.public_player_runs to anon, authenticated;
