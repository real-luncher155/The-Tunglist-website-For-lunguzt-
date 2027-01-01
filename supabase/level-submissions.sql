-- The Tunglist: player level suggestions and moderator-controlled placement.
-- Apply once to the connected Supabase project.

create table if not exists public.level_submissions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  gd_id text not null check (gd_id ~ '^[0-9]{1,20}$'),
  level_name text not null check (length(btrim(level_name)) between 1 and 80),
  creator text not null check (length(btrim(creator)) between 1 and 50),
  verifier text not null check (length(btrim(verifier)) between 1 and 50),
  verification_video_url text not null check (length(verification_video_url) <= 500 and verification_video_url ~* '^https://[^[:space:]]+$'),
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  review_note text check (review_note is null or length(review_note) <= 500),
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint level_submissions_review_state_check check (
    (status = 'pending' and reviewed_by is null and reviewed_at is null and review_note is null)
    or (status in ('accepted', 'rejected') and reviewed_by is not null and reviewed_at is not null)
  )
);
create index if not exists level_submissions_user_created_idx on public.level_submissions (user_id, created_at desc);
create index if not exists level_submissions_status_created_idx on public.level_submissions (status, created_at desc);
create unique index if not exists level_submissions_one_pending_gd_id_idx on public.level_submissions (gd_id) where status = 'pending';

alter table public.level_submissions enable row level security;
revoke all on table public.level_submissions from public, anon, authenticated;
grant select on table public.level_submissions to authenticated;
grant insert (gd_id, level_name, creator, verifier, verification_video_url) on public.level_submissions to authenticated;

drop policy if exists "Players and moderators can read level submissions" on public.level_submissions;
create policy "Players and moderators can read level submissions"
on public.level_submissions for select to authenticated
using (not private.current_user_is_banned() and (
  user_id = (select auth.uid())
  or exists (select 1 from public.profiles reviewer where reviewer.id = (select auth.uid()) and reviewer.role in ('admin', 'moderator'))
));

drop policy if exists "Players can submit their own level suggestions" on public.level_submissions;
create policy "Players can submit their own level suggestions"
on public.level_submissions for insert to authenticated
with check (
  user_id = (select auth.uid()) and status = 'pending'
  and reviewed_by is null and reviewed_at is null and review_note is null
  and not private.current_user_is_banned()
  and not exists (
    select 1 from public.player_sanctions sanction
    where sanction.user_id = (select auth.uid())
      and (sanction.sanction_type = 'ban'
        or (sanction.sanction_type = 'timeout' and (sanction.expires_at is null or sanction.expires_at > now())))
  )
  and not exists (select 1 from public.list_levels listed where listed.gd_id = level_submissions.gd_id)
);

create or replace function private.review_level_submission(p_submission_id uuid, p_decision text, p_position integer default null, p_review_note text default null)
returns uuid language plpgsql security definer set search_path = ''
as $function$
declare
  actor_id uuid := (select auth.uid());
  suggestion public.level_submissions%rowtype;
  created_level_id uuid;
begin
  if actor_id is null then raise exception 'You must be signed in to review level suggestions.' using errcode = '42501'; end if;
  if private.current_user_is_banned() or exists (
    select 1 from public.player_sanctions sanction where sanction.user_id = actor_id
    and (sanction.sanction_type = 'ban' or (sanction.sanction_type = 'timeout' and (sanction.expires_at is null or sanction.expires_at > now())))
  ) then raise exception 'Restricted accounts cannot review level suggestions.' using errcode = '42501'; end if;
  if not exists (select 1 from public.profiles actor where actor.id = actor_id and actor.role in ('admin', 'moderator')) then
    raise exception 'Only moderators and administrators can review level suggestions.' using errcode = '42501';
  end if;
  if p_decision is null or p_decision not in ('accepted', 'rejected') then
    raise exception 'Choose accept or reject.' using errcode = '22023';
  end if;

  select * into suggestion from public.level_submissions where id = p_submission_id for update;
  if not found or suggestion.status <> 'pending' then
    raise exception 'That level suggestion is no longer pending.' using errcode = 'P0002';
  end if;

  if p_decision = 'accepted' then
    if p_position is null then raise exception 'Choose a leaderboard position before accepting.' using errcode = '22023'; end if;
    created_level_id := public.add_list_level(suggestion.level_name, suggestion.creator, suggestion.verifier, p_position, suggestion.gd_id);
    update public.list_levels
    set showcase_url = suggestion.verification_video_url
    where id = created_level_id;
  end if;

  update public.level_submissions
  set status = p_decision, review_note = nullif(left(btrim(coalesce(p_review_note, '')), 500), ''),
      reviewed_by = actor_id, reviewed_at = transaction_timestamp()
  where id = p_submission_id;
  return created_level_id;
end;
$function$;
revoke all on function private.review_level_submission(uuid, text, integer, text) from public, anon, authenticated;
grant execute on function private.review_level_submission(uuid, text, integer, text) to authenticated;

create or replace function public.review_level_submission(p_submission_id uuid, p_decision text, p_position integer default null, p_review_note text default null)
returns uuid language sql security invoker set search_path = ''
as $function$
  select private.review_level_submission(p_submission_id, p_decision, p_position, p_review_note);
$function$;
revoke all on function public.review_level_submission(uuid, text, integer, text) from public, anon;
grant execute on function public.review_level_submission(uuid, text, integer, text) to authenticated;

comment on table public.level_submissions is 'Player suggestions for new Tunglist levels. Mods/admins review and choose the final leaderboard placement.';
notify pgrst, 'reload schema';
