-- Add Geometry Dash numeric level IDs to the shared Tunglist leaderboard.
alter table public.list_levels add column if not exists gd_id text;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid='public.list_levels'::regclass and conname='list_levels_gd_id_digits_check') then
    alter table public.list_levels add constraint list_levels_gd_id_digits_check
      check (gd_id is null or gd_id ~ '^[0-9]{1,20}$');
  end if;
end;
$$;

create unique index if not exists list_levels_gd_id_unique
  on public.list_levels(gd_id) where gd_id is not null;

drop function if exists public.add_list_level(text,text,text,integer);
create or replace function public.add_list_level(
  p_level_name text,p_creator text,p_verifier text,p_position integer,p_gd_id text
)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare level_count integer; created_level_id uuid;
begin
  if (select auth.uid()) is null or not exists (
    select 1 from public.profiles actor
    where actor.id=(select auth.uid()) and actor.role in ('admin','moderator')
  ) then raise exception 'Only moderators and administrators can manage list levels.' using errcode='42501'; end if;
  if p_level_name is null or length(btrim(p_level_name)) not between 1 and 80
    or p_creator is null or length(btrim(p_creator)) not between 1 and 50
    or p_verifier is null or length(btrim(p_verifier)) not between 1 and 50
  then raise exception 'Enter a level name, creator and verifier within the allowed lengths.' using errcode='22023'; end if;
  if p_gd_id is null or p_gd_id !~ '^[0-9]{1,20}$' then
    raise exception 'Geometry Dash level ID must contain 1 to 20 digits.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtext('tunglist_level_order'));
  if exists(select 1 from public.list_levels where gd_id=p_gd_id) then
    raise exception 'That Geometry Dash level ID is already on the list.' using errcode='23505'; end if;
  select count(*) into level_count from public.list_levels;
  if p_position is null or p_position < 1 or p_position > level_count+1 then
    raise exception 'Choose a position between 1 and %.',level_count+1 using errcode='22023'; end if;
  update public.list_levels set position=position+1, points=greatest(0,1000-(position*40)) where position>=p_position;
  insert into public.list_levels(name,gd_id,creator,verifier,position,points,created_by)
  values(btrim(p_level_name),p_gd_id,btrim(p_creator),btrim(p_verifier),p_position,greatest(0,1000-((p_position-1)*40)),(select auth.uid()))
  returning id into created_level_id;
  return created_level_id;
end; $$;
revoke all on function public.add_list_level(text,text,text,integer,text) from public,anon;
grant execute on function public.add_list_level(text,text,text,integer,text) to authenticated;
