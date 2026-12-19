-- Shared Tunglist leaderboard and moderator-only level management.
-- Applied to the connected Supabase project on 2026-12-19.

create table if not exists public.list_levels (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 80),
  gd_id text check (gd_id is null or gd_id ~ '^[0-9]{1,20}
  creator text not null check (length(btrim(creator)) between 1 and 50),
  verifier text not null check (length(btrim(verifier)) between 1 and 50),
  position integer not null check (position >= 1),
  points integer not null default 0 check (points >= 0),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint list_levels_position_unique unique (position) deferrable initially deferred
);
create unique index if not exists list_levels_name_lower_unique on public.list_levels (lower(name));
create unique index if not exists list_levels_gd_id_unique on public.list_levels (gd_id) where gd_id is not null;
alter table public.list_levels enable row level security;
revoke all on table public.list_levels from public, anon, authenticated;
grant select on table public.list_levels to anon, authenticated;
grant insert, update, delete on table public.list_levels to authenticated;

drop policy if exists "Leaderboard levels are publicly readable" on public.list_levels;
create policy "Leaderboard levels are publicly readable" on public.list_levels for select to anon, authenticated using (true);
drop policy if exists "Staff can insert leaderboard levels" on public.list_levels;
create policy "Staff can insert leaderboard levels" on public.list_levels for insert to authenticated with check (
  created_by = (select auth.uid()) and exists (
    select 1 from public.profiles actor where actor.id = (select auth.uid()) and actor.role in ('admin','moderator')
  )
);
drop policy if exists "Staff can reorder leaderboard levels" on public.list_levels;
create policy "Staff can reorder leaderboard levels" on public.list_levels for update to authenticated using (
  exists (select 1 from public.profiles actor where actor.id = (select auth.uid()) and actor.role in ('admin','moderator'))
) with check (
  exists (select 1 from public.profiles actor where actor.id = (select auth.uid()) and actor.role in ('admin','moderator'))
);
drop policy if exists "Staff can delete leaderboard levels" on public.list_levels;
create policy "Staff can delete leaderboard levels" on public.list_levels for delete to authenticated using (
  exists (select 1 from public.profiles actor where actor.id = (select auth.uid()) and actor.role in ('admin','moderator'))
);

drop function if exists public.add_list_level(text,text,text,integer);
create or replace function public.add_list_level(p_level_name text,p_creator text,p_verifier text,p_position integer,p_gd_id text)
returns uuid language plpgsql security invoker set search_path = '' as $$
declare level_count integer; created_level_id uuid;
begin
  if (select auth.uid()) is null or not exists (select 1 from public.profiles actor where actor.id=(select auth.uid()) and actor.role in ('admin','moderator')) then
    raise exception 'Only moderators and administrators can manage list levels.' using errcode='42501';
  end if;
  if p_level_name is null or length(btrim(p_level_name)) not between 1 and 80 or p_creator is null or length(btrim(p_creator)) not between 1 and 50 or p_verifier is null or length(btrim(p_verifier)) not between 1 and 50 then
    raise exception 'Enter a level name, creator and verifier within the allowed lengths.' using errcode='22023';
  end if;
  if p_gd_id is null or p_gd_id !~ '^[0-9]{1,20}$' then
    raise exception 'Geometry Dash level ID must contain 1 to 20 digits.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('tunglist_level_order'));
  if exists(select 1 from public.list_levels where gd_id=p_gd_id) then
    raise exception 'That Geometry Dash level ID is already on the list.' using errcode='23505';
  end if;
  select count(*) into level_count from public.list_levels;
  if p_position is null or p_position < 1 or p_position > level_count+1 then raise exception 'Choose a position between 1 and %.',level_count+1 using errcode='22023'; end if;
  update public.list_levels set position=position+1, points=greatest(0,1000-(position*40)) where position>=p_position;
  insert into public.list_levels(name,gd_id,creator,verifier,position,points,created_by)
  values(btrim(p_level_name),p_gd_id,btrim(p_creator),btrim(p_verifier),p_position,greatest(0,1000-((p_position-1)*40)),(select auth.uid()))
  returning id into created_level_id;
  return created_level_id;
end; $$;
create or replace function public.delete_list_level(p_level_id uuid)
returns void language plpgsql security invoker set search_path = '' as $
declare deleted_position integer;
begin
  if (select auth.uid()) is null or not exists (select 1 from public.profiles actor where actor.id=(select auth.uid()) and actor.role in ('admin','moderator')) then
    raise exception 'Only moderators and administrators can manage list levels.' using errcode='42501';
  end if;
  if p_level_id is null then raise exception 'Choose a valid level.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtext('tunglist_level_order'));
  select position into deleted_position from public.list_levels where id=p_level_id;
  if deleted_position is null then raise exception 'That level could not be found.' using errcode='P0002'; end if;
  delete from public.list_levels where id=p_level_id;
  -- Shift only lower ranks; points are recalculated from each row's previous rank.
  update public.list_levels
  set position = position - 1,
      points = greatest(0, 1000 - ((position - 2) * 40))
  where position > deleted_position;
end; $;


revoke all on function public.add_list_level(text,text,text,integer) from public,anon;
revoke all on function public.delete_list_level(uuid) from public,anon;
grant execute on function public.add_list_level(text,text,text,integer) to authenticated;
grant execute on function public.delete_list_level(uuid) to authenticated;

insert into public.list_levels(name,creator,verifier,position,points)
select seed.name,seed.creator,seed.verifier,seed.position,greatest(0,1000-((seed.position-1)*40))
from (values ('Oblivion Engine','Lunaris','Nyx',1),('Crimson Veil','Kairo','Kairo',2),('Null Sector','Vanta','Solace',3),('Afterglow','Morrow','Morrow',4),('Dreadnought','Aster','Nyx',5),('Glass Cathedral','Lunaris','Aster',6),('Blackout Protocol','Kairo','Vanta',7),('Starless','Solace','Solace',8)) seed(name,creator,verifier,position)
where not exists(select 1 from public.list_levels);
),
  creator text not null check (length(btrim(creator)) between 1 and 50),
  verifier text not null check (length(btrim(verifier)) between 1 and 50),
  position integer not null check (position >= 1),
  points integer not null default 0 check (points >= 0),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint list_levels_position_unique unique (position) deferrable initially deferred
);
create unique index if not exists list_levels_name_lower_unique on public.list_levels (lower(name));
alter table public.list_levels enable row level security;
revoke all on table public.list_levels from public, anon, authenticated;
grant select on table public.list_levels to anon, authenticated;
grant insert, update, delete on table public.list_levels to authenticated;

drop policy if exists "Leaderboard levels are publicly readable" on public.list_levels;
create policy "Leaderboard levels are publicly readable" on public.list_levels for select to anon, authenticated using (true);
drop policy if exists "Staff can insert leaderboard levels" on public.list_levels;
create policy "Staff can insert leaderboard levels" on public.list_levels for insert to authenticated with check (
  created_by = (select auth.uid()) and exists (
    select 1 from public.profiles actor where actor.id = (select auth.uid()) and actor.role in ('admin','moderator')
  )
);
drop policy if exists "Staff can reorder leaderboard levels" on public.list_levels;
create policy "Staff can reorder leaderboard levels" on public.list_levels for update to authenticated using (
  exists (select 1 from public.profiles actor where actor.id = (select auth.uid()) and actor.role in ('admin','moderator'))
) with check (
  exists (select 1 from public.profiles actor where actor.id = (select auth.uid()) and actor.role in ('admin','moderator'))
);
drop policy if exists "Staff can delete leaderboard levels" on public.list_levels;
create policy "Staff can delete leaderboard levels" on public.list_levels for delete to authenticated using (
  exists (select 1 from public.profiles actor where actor.id = (select auth.uid()) and actor.role in ('admin','moderator'))
);

create or replace function public.add_list_level(p_level_name text,p_creator text,p_verifier text,p_position integer)
returns uuid language plpgsql security invoker set search_path = '' as $
declare level_count integer; created_level_id uuid;
begin
  if (select auth.uid()) is null or not exists (select 1 from public.profiles actor where actor.id=(select auth.uid()) and actor.role in ('admin','moderator')) then
    raise exception 'Only moderators and administrators can manage list levels.' using errcode='42501';
  end if;
  if p_level_name is null or length(btrim(p_level_name)) not between 1 and 80 or p_creator is null or length(btrim(p_creator)) not between 1 and 50 or p_verifier is null or length(btrim(p_verifier)) not between 1 and 50 then
    raise exception 'Enter a level name, creator and verifier within the allowed lengths.' using errcode='22023';
  end if;
  perform pg_advisory_xact_lock(hashtext('tunglist_level_order'));
  select count(*) into level_count from public.list_levels;
  if p_position is null or p_position < 1 or p_position > level_count+1 then raise exception 'Choose a position between 1 and %.',level_count+1 using errcode='22023'; end if;
  -- Shift affected ranks and recalculate points in the same filtered UPDATE.
  update public.list_levels
  set position = position + 1,
      points = greatest(0, 1000 - (position * 40))
  where position >= p_position;
  insert into public.list_levels(name,creator,verifier,position,points,created_by)
  values(btrim(p_level_name),btrim(p_creator),btrim(p_verifier),p_position,greatest(0,1000-((p_position-1)*40)),(select auth.uid()))
  returning id into created_level_id;
  return created_level_id;
end; $;

create or replace function public.delete_list_level(p_level_id uuid)
returns void language plpgsql security invoker set search_path = '' as $
declare deleted_position integer;
begin
  if (select auth.uid()) is null or not exists (select 1 from public.profiles actor where actor.id=(select auth.uid()) and actor.role in ('admin','moderator')) then
    raise exception 'Only moderators and administrators can manage list levels.' using errcode='42501';
  end if;
  if p_level_id is null then raise exception 'Choose a valid level.' using errcode='22023'; end if;
  perform pg_advisory_xact_lock(hashtext('tunglist_level_order'));
  select position into deleted_position from public.list_levels where id=p_level_id;
  if deleted_position is null then raise exception 'That level could not be found.' using errcode='P0002'; end if;
  delete from public.list_levels where id=p_level_id;
  -- Shift only lower ranks; points are recalculated from each row's previous rank.
  update public.list_levels
  set position = position - 1,
      points = greatest(0, 1000 - ((position - 2) * 40))
  where position > deleted_position;
end; $;


revoke all on function public.add_list_level(text,text,text,integer) from public,anon;
revoke all on function public.delete_list_level(uuid) from public,anon;
grant execute on function public.add_list_level(text,text,text,integer) to authenticated;
grant execute on function public.delete_list_level(uuid) to authenticated;

insert into public.list_levels(name,creator,verifier,position,points)
select seed.name,seed.creator,seed.verifier,seed.position,greatest(0,1000-((seed.position-1)*40))
from (values ('Oblivion Engine','Lunaris','Nyx',1),('Crimson Veil','Kairo','Kairo',2),('Null Sector','Vanta','Solace',3),('Afterglow','Morrow','Morrow',4),('Dreadnought','Aster','Nyx',5),('Glass Cathedral','Lunaris','Aster',6),('Blackout Protocol','Kairo','Vanta',7),('Starless','Solace','Solace',8)) seed(name,creator,verifier,position)
where not exists(select 1 from public.list_levels);
